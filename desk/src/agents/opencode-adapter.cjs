// @ts-check
'use strict';

/* Adaptador do motor OpenCode (#57; porte da branch t3/opencode-provider,
   refeito no estilo do main e medido no binário 2.0.32). Fala HTTP com o
   `opencode serve` que a Mesa é dona (`opencode-serve-owner.cjs`); nada de
   ACP e nenhum processo do Pi.

   Sessão: `POST /api/session` com a pasta da conversa (`location.directory`),
   as permissões de estudo (sem editar, sem shell, sem subagente, sem
   navegador) e o modelo escolhido. Na primeira vez vai SEM `id`: o servidor
   cunha o `ses_` e o adaptador o entrega a `onSessionId` para o descritor
   (o Zen recusa o grátis com id de fora; veja `native-identity.cjs`). Depois
   o POST leva esse id, e repetir o mesmo id devolve a MESMA sessão (medido),
   então recriar depois de um servidor novo é seguro.

   Entrega (prompt e comando) segue `agentdelivery.bend`: aceite comprovado
   (200 + item `user` da inbox, ou 204 no comando) abre o turno, que só fecha
   pelo SSE; recusa comprovada (400/401/404/409) pode ser repetida; o resto é
   INCERTEZA e nunca é reenviado sozinho. Queda do SSE com turno em voo também
   vira incerteza.

   As instruções da Mesa vão no canal da sessão
   (`PUT …/instructions/entries/mesa`). O `serve` 2.0.32 não tem essa rota:
   aí o prompt vai marcado no envio e sai de TODA mensagem de usuário na leitura
   — não só da primeira, e mesmo se o texto do prompt tiver mudado. */

const {EventEmitter} = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createOpenCodeClient, wireItem} = require('./opencode-http.cjs');
const {OpenCodeEventReader} = require('./opencode-events.cjs');
const {CompactionTracker, autoCompactionNotice, runCompaction} = require('./opencode-compaction.cjs');
const {listCommands} = require('./opencode-commands.cjs');
const {OpenCodeControls} = require('./opencode-controls.cjs');
const {registerMesaMcp, mcpFailureMessage} = require('./opencode-mcp.cjs');
const {allMessages, messageList, normalizeHistory} = require('./opencode-history.cjs');
const {reinsertMarkedImages} = require('../pdf/marked-pages.mjs');
const {publishSessionInstructions} = require('./opencode-instructions.cjs');
const {markTutorPrompt, visibleHistory} = require('./tutor-prompt-text.mjs');
const {contextUsage} = require('./opencode-usage.cjs');
const {WIRE_SESSION_RE, wireMessageId} = require('./opencode-ids.mts');
const {materializeImages} = require('./opencode-images.mts');
const {PROMPT_TIMEOUT_MS, admitTurn, failure, inboxUser, redactErrorDetail} = require('./opencode-delivery.cjs');
const {trackDelivery, cancel: cancelAdapter, cancelledAcceptance: settleCancelledAcceptance} = require('./opencode-cancel.cjs');
const {createTurnGuard} = require('./opencode-turn-guard.cjs');
const {readOpenCodeVersion, oldOpenCode} = require('./opencode-version.cjs');
const {installPrototypeMethods} = require('../prototype-mixins.cjs'); const {OpenCodeRevert} = require('./opencode-revert.cjs'); const {adoptSession, recordSessionId} = require('./opencode-session-record.mts');
const {initializeControls, setControls, applyModel, recoverModelChoice, isModelRefusal} = require('./opencode-adapter-controls.mts');
const {handleProviderAuth, handleProviderError, logCompactionFailure} = require('./opencode-provider-auth.mts');
const {ensureMesaMcp} = require('./opencode-mcp-recovery.cjs');
const {message} = require('../i18n.mjs');
/**
 * @typedef {import('./opencode-serve-owner.cjs').ServeLease} ServeLease
 * @typedef {import('./opencode-http.cjs').OpenCodeClient} OpenCodeClient
 * @typedef {{conversationId?: string, sessionId: string, acquire: () => Promise<ServeLease>, directory: string,
 *   resume?: boolean, systemPrompt?: string | (() => string), onSessionId?: (id: string) => unknown, sessionTitle?: string, selection?: unknown, fetch?: typeof globalThis.fetch,
 *   persistDelivery?: (patch: {id: string, status: string}) => unknown, log?: (area: string, line: string) => void,
 *   mcpConfig?: () => Record<string, unknown>|null, mcpTimeoutMs?: number, mcpPollMs?: number,
 *   mcpUnavailableNote?: () => string, compactTimeoutMs?: number,
 *   cancelAcquire?: (options?: {reason?: string, keepStarting?: boolean}) => void, readVersion?: (binary: string) => Promise<string>, deleteSessionOnStop?: boolean,
 *   catalogTimeoutMs?: number}} OpenCodeAdapterOptions
 */

class OpenCodeAdapter extends EventEmitter {
  /** @param {OpenCodeAdapterOptions} options */
  constructor(options) {
    super();
    if (options.sessionId && !WIRE_SESSION_RE.test(String(options.sessionId))) {
      options.log?.('opencode', `sessão inválida recebida: ${JSON.stringify(options.sessionId)}`);
      throw failure('err.opencode.badSession', {}, {notSent: true});
    }
    this.options = options;
    this.conversationId = options.conversationId || '';
    /** @type {string} vazio até o servidor cunhar o `ses_` */
    this.sessionId = options.sessionId || '';
    this.sessionIdRecorded = Boolean(this.sessionId); /* já está no descritor? quem nasce com ele, sim; o cunhado, só após gravar (#767) */
    this.log = options.log || (() => {});
    /** @type {''|'channel'|'prefix'|'none'} vazio até o `bind` publicar o prompt */
    this.instructionMode = '';
    this.prefixArmed = false;
    /* O MCP `mesa` da pasta: false quando o registro falhou ou o handshake
       não chegou a `connected` (#55). */
    this.mcpUnavailable = false;
    /** @type {ServeLease|null} */
    this.lease = null;
    /** @type {OpenCodeClient|null} */
    this.client = null;
    /** @type {import('./opencode-http.cjs').EventStream|null} */
    this.stream = null;
    /** @type {Promise<void>|null} */
    this.binding = null;
    this.turnGuard = createTurnGuard({cancelled: () => failure('tutor.error.cancelled', {}, {notSent: true})});
    this.busy = false;
    /** @type {{id: string, token?: import('./opencode-delivery.cjs').DeliveryToken, model?: string}|null} */
    this.turn = null;
    /* O `turn` some no `endTurn` antes do `execution.failed` da recusa (#528):
       guardar id/modelo/época deixa o aviso só agir se nada mudou. */
    this.lastTurnId = ''; this.lastTurnModel = '';
    this.selectionEpoch = 0; this.deliveryEpoch = 0; this.recoveryTurn = '';
    /** @type {Promise<void>|null} */
    this.modelRecovery = null;
    /** @type {Set<import('./opencode-delivery.cjs').DeliveryToken>} */
    this.pendingDeliveries = new Set();
    this.runId = '';
    this.tempDir = '';
    /** @type {import('./opencode-commands.cjs').SlashCommand[]|null} */
    this.commandCache = null;
    this.compactions = new CompactionTracker({timeoutMs: options.compactTimeoutMs, onAuto: (signal, payload) => { const notice = autoCompactionNotice(signal, payload); if (notice) this.emitEvent(notice.type, notice.payload); }});
    this.controls = new OpenCodeControls({request: () => this.http().request, selection: options.selection, catalogTimeoutMs: options.catalogTimeoutMs});
    /* A escolha já foi aplicada ao servidor? A recusa do motor muda a escolha
       ativa para o padrão uma vez por turno (#528). */
    this.modelApplied = false;
    this.reader = new OpenCodeEventReader({emit: (type, payload) => this.fromReader(type, /** @type {Record<string, unknown>} */ (payload || {})), sessionId: this.sessionId});
  }

  /* ---------- servidor e sessão ---------- */

  /** @returns {OpenCodeClient} */
  http() {
    if (!this.client) throw failure('err.opencode.notConnected', {}, {notSent: true});
    return this.client;
  }

  /** @param {string} suffix */
  route(suffix) {
    return `/api/session/${encodeURIComponent(this.sessionId)}${suffix}`;
  }

  location() {
    return {'location[directory]': this.options.directory};
  }

  /* O servidor pode ter sido trocado (chave nova ou queda): a sessão é
     religada no servidor que o dono entregar agora. */
  async connect() {
    if (this.binding) return this.binding;
    this.binding = this.bind().finally(() => { this.binding = null; });
    return this.binding;
  }

  async bind() {
    const generation = this.turnGuard.capture();
    const lease = await this.options.acquire();
    this.turnGuard.throwIfStale(generation);
    /* O turno usa a API v2 do `serve`: o 1.19.5 estável recusa todo pedido com
       400 Missing key ["prompt"] e nem expõe o MCP `mesa`. Isso vem de antes
       da #91; versão ilegível segue sem bloquear. */
    const versionText = await (this.options.readVersion || readOpenCodeVersion)(lease.binary).catch(() => '');
    this.turnGuard.throwIfStale(generation);
    const old = oldOpenCode(versionText);
    if (old) throw failure('err.opencode.versionUnsupported', {version: old.text}, {notSent: true});
    /* Mesmo servidor E mesma senha: a ligação de pé é reaproveitada (#641). */
    if (this.lease && lease.baseUrl === this.lease.baseUrl && lease.password === this.lease.password && this.client) { await this.recordSessionId(); return; }
    this.closeStream();
    this.lease = lease;
    this.client = createOpenCodeClient({baseUrl: lease.baseUrl, password: lease.password, fetch: this.options.fetch, log: this.log});
    this.commandCache = null;
    this.modelApplied = false;
    this.recoveryTurn = ''; this.modelRecovery = null;
    this.lastTurnId = ''; this.lastTurnModel = '';
    try {
      await this.openSession(lease, generation);
    } catch (error) {
      /* Sem isto o próximo connect veria o lease e voltaria cedo: "online" sobre
         uma sessão que nunca existiu, com todo envio recusado. */
      this.closeStream();
      this.lease = null;
      this.client = null;
      throw error;
    }
  }

  async openSession(lease, generation) {
    /* O MCP é da pasta, não da sessão: sobe junto com o catálogo e o admit.
       O SSE espera o ses_ — antes disso o evento de outra conversa no mesmo
       servidor entraria neste leitor. As instruções precisam do ses_. */
    const mcp = this.registerMcp();
    try {
      /* O MCP é da pasta e a sessão nasce com as ferramentas que ele já
         registrou: esperar aqui, ANTES do admit, evita o primeiro turno sem
         `mesa_*` quando o handshake passa do retorno do PUT. */
      await mcp;
      await this.admitSession(generation);
    } finally {
      await mcp;
    }
    this.turnGuard.throwIfStale(generation);
    await this.publishTutorPrompt();
    this.emitEvent('init', {executable: lease.binary, sessionId: this.sessionId});
    await this.ensureEvents();
  }

  async admitSession(generation) {
    this.turnGuard.throwIfStale(generation);
    const found = this.options.resume ? await this.http().request('GET', this.route('')) : null;
    if (found?.ok) {
      /* Sessão já no servidor: a escolha é reaplicada (o catálogo pode ter
         assentado depois do primeiro bind) e o resultado diz se o modelo
         ficou de fato na sessão (#528). */
      await applyModel(this);
      if (!this.controls.selection.model) this.modelApplied = true;
      return;
    }
    if (found) this.emitEvent('warning', {code: 'OPENCODE_SESSION_MISSING', message: message('opencode.session.missing')});
    const ref = this.controls.ref();
    const body = {...(this.sessionId ? {id: this.sessionId} : {}), title: this.options.sessionTitle || message('opencode.session.title'), location: {directory: this.options.directory},
      ...(ref ? {model: ref} : {})};
    const created = await this.http().request('POST', '/api/session', {body});
    this.turnGuard.throwIfStale(generation); // POST tardio não adota após stop/troca (#r5-C)
    const id = String(wireItem(created.payload).id || '');
    if (created.ok && id && id === this.sessionId) { this.modelApplied = Boolean(ref) || !this.controls.selection.model; return; }
    if (created.ok && !this.sessionId && WIRE_SESSION_RE.test(id)) { this.modelApplied = Boolean(ref) || !this.controls.selection.model; return this.adoptSession(id); }
    this.log('opencode', `sessão não criada: HTTP ${created.status}, id recebido ${JSON.stringify(id)}`);
    throw failure(created.ok ? 'err.opencode.otherSession' : 'err.opencode.sessionRefused', {}, {notSent: true});
  }

  /* Adoção e gravação do ses_: `opencode-session-record.mts` (#767). */
  /** @param {string} id */
  async adoptSession(id) { return adoptSession(this, id); }
  async recordSessionId() { return recordSessionId(this); }

  /* Prompt do tutor: as instruções da Mesa e, quando o MCP `mesa` não entrou
     nesta sessão, a linha curta de indisponibilidade (#55). A frase vem do
     idioma do tutor no host; sem ela, o prompt segue como sempre. */
  tutorPrompt() {
    const {systemPrompt} = this.options;
    const prompt = (typeof systemPrompt === 'function' ? systemPrompt() : systemPrompt || '').trim();
    if (!this.mcpUnavailable) return prompt;
    let note = '';
    try { note = String(this.options.mcpUnavailableNote?.() || '').trim(); } catch { /* sem nota: o prompt segue como sempre */ }
    return [prompt, note].filter(Boolean).join('\n\n');
  }

  /* Canal de instruções. Falha (404 do binário antigo, 413, rede) não derruba
     o estudo: o envio leva o prompt marcado e a leitura o tira. */
  async publishTutorPrompt() {
    const prompt = this.tutorPrompt();
    this.prefixArmed = false;
    if (!prompt) { this.instructionMode = 'none'; return; }
    const ok = await publishSessionInstructions(this.http().request, this.sessionId, prompt).catch(() => false);
    this.instructionMode = ok ? 'channel' : 'prefix';
  }

  /* As ferramentas da Mesa (GeoGebra, atividades) entram como MCP `mesa` na
     pasta da conversa. Falhar aqui não derruba o estudo: o resultado vai ao
     log e a indisponibilidade acompanha o prompt do tutor (#55). `replace` é
     o religar do meio da sessão (#63); `notify: false` não repete o toast
     quando o MCP já estava indisponível. */
  async registerMcp({replace = false, notify = true} = {}) {
    const config = this.options.mcpConfig?.() || null;
    this.mcpUnavailable = false;
    if (!config) return;
    const outcome = await registerMesaMcp({
      request: this.http().request,
      location: () => this.location(),
      config,
      log: (line) => this.log('opencode', line),
      timeoutMs: this.options.mcpTimeoutMs,
      pollMs: this.options.mcpPollMs,
      replace,
    });
    this.mcpUnavailable = !outcome.connected;
    if (outcome.connected || !notify) return;
    this.emitEvent('warning', {code: 'OPENCODE_MCP_FAILED', message: mcpFailureMessage(outcome.status)});
  }

  /* ---------- eventos ---------- */

  /** @param {string} type @param {Record<string, unknown>} [payload] */
  emitEvent(type, payload = {}) {
    this.emit('event', {type, conversationId: this.conversationId, runId: this.runId, adapter: 'opencode', at: new Date().toISOString(), ...payload});
  }

  /** @param {string} type @param {Record<string, unknown>} payload */
  receive(type, payload) { return this.fromReader(type, payload); }

  /** @param {string} type @param {Record<string, unknown>} payload */
  fromReader(type, payload) {
    if (type.startsWith('compaction_')) {
      if (type === 'compaction_failed') logCompactionFailure(this, payload);
      this.compactions.receive(type, payload);
      if (type !== 'compaction_delta') this.emitEvent(type, payload);
      return;
    }
    if (type === 'execution') {
      if (payload.status === 'failed' && isModelRefusal(payload.error)) {
        this.log('opencode', `erro do provedor: ${redactErrorDetail(JSON.stringify(payload.error))}`);
        /* #551: marca na recusa, com a chave da pergunta; o aviso atrasado só atualiza. */
        this.emitEvent('model_refusal', {turnKey: String(this.runId || this.turn?.id || this.lastTurnId || ''), at: Date.now(), message: message('opencode.controls.turnUnavailable')});
        void recoverModelChoice(this);
      }
      return this.turnGuard.settleExecution((end) => this.settleTurn(end), payload.status);
    }
    if (type === 'idle') return this.settleTurn({});
    if (type === 'permission_request') return void this.refusePermission(payload);
    if (type === 'error' && payload.auth === true) return handleProviderAuth(this, payload);
    if (type === 'error') return handleProviderError(this, payload);
    this.emitEvent(type, payload);
  }

  /* Pedido de permissão inesperado: o tutor não tem ferramenta nativa que
     devesse pedir. A recusa é imediata e o aviso vai ao log/UI; nunca abre
     diálogo nem aprova por engano. */
  async refusePermission(request) {
    const id = String(request?.id || '');
    if (!id) return;
    this.emitEvent('warning', {code: 'OPENCODE_PERMISSION_REFUSED', message: message('opencode.permission.refused')});
    try {
      const route = this.route(`/permission/${encodeURIComponent(id)}/reply`);
      let response = await this.http().request('POST', route, {body: {decision: 'reject'}});
      if (response.status === 400) response = await this.http().request('POST', route, {body: {reply: 'reject'}});
    } catch (error) {
      this.log('opencode', `pedido de permissão recusado sem resposta do servidor: ${error?.message || error}`);
    }
  }

  /** @param {string} status @param {string} id */
  async delivery(status, id) {
    this.emitEvent('delivery', {status, id});
    try { await this.options.persistDelivery?.({id, status}); } catch (error) { this.log('opencode', `fase da entrega não gravada: ${error?.message || error}`); }
    await this.recordSessionId();
  }

  /** @param {{isError?: boolean, cancelled?: boolean, uncertain?: boolean}} end @param {{force?: boolean}} [options] */
  endTurn({isError = false, cancelled = false, uncertain = false}, {force = false} = {}) {
    if (!this.turn && !force) return;
    if (this.turn?.id) this.lastTurnId = this.turn.id;
    if (this.turn?.model) this.lastTurnModel = this.turn.model;
    this.turn = null;
    this.busy = false;
    this.emitEvent('turn_end', {isError, cancelled, uncertain});
  }

  /** Fim comprovado: `settled` é terminal e não reenvia. @param {{isError?: boolean, cancelled?: boolean}} end */
  settleTurn(end) {
    if (this.turn?.id) void this.delivery('settled', this.turn.id);
    this.endTurn(end);
  }

  /** O SSE vivo; reabre se caiu. @returns {Promise<boolean>} */
  async ensureEvents() {
    if (this.stream) return true;
    const stream = await this.http().openEvents((event) => this.reader.handle(event.type, event.data));
    if (!stream) return false;
    this.stream = stream;
    void stream.closed.then(() => this.streamClosed(stream));
    return true;
  }

  /** @param {import('./opencode-http.cjs').EventStream} stream */
  streamClosed(stream) {
    if (this.stream !== stream) return;
    this.stream = null; this.turnGuard.forgetEchoes();
    this.compactions.abandon(this.compactions.current);
    /* Queda depois do aceite: a entrega fica incerta e NUNCA é reenviada. */
    const id = this.turn?.id;
    if (!id) return;
    void this.delivery('uncertain', id);
    this.endTurn({uncertain: true});
  }

  closeStream() {
    const stream = this.stream;
    this.stream = null; this.turnGuard.forgetEchoes();
    try { stream?.abort(); } catch { /* já fechado */ }
  }

  /* ---------- entrega ---------- */

  /** @param {unknown} images */
  files(images) {
    return materializeImages(images, {
      tempDir: () => this.tempDir || (this.tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-opencode-'))),
      warn: (code, text) => this.emitEvent('warning', {code, message: text}),
    });
  }

  /* O Parar de todo envio (prompt ou comando) mora em `opencode-cancel.cjs`. */
  _trackDelivery(start) { return trackDelivery(this, start); }
  /**
   * Envia uma mensagem do aluno; `delivery: 'steer'` interrompe o turno em voo.
   * @param {{id?: string, text?: string, images?: unknown[], delivery?: 'steer'}} input
   */
  async send(input) {
    const id = String(input.id || '');
    return this._trackDelivery((token) => this.deliverPrompt(input, id, token));
  }
  async deliverPrompt(input, id, token) {
    if (input.delivery !== 'steer') this.deliveryEpoch += 1;
    await this.connect();
    /* Steer só é steer com turno em voo; ocioso, é um envio normal (o serviço
       já decide assim, e o adaptador repete a regra para quem o chama direto). */
    const steer = input.delivery === 'steer' && this.busy && Boolean(this.turn);
    await ensureMesaMcp(this);
    let text = String(input.text || '');
    const prefix = this.instructionMode === 'prefix' && !this.prefixArmed ? this.tutorPrompt() : '';
    if (prefix) { this.prefixArmed = true; text = markTutorPrompt(prefix, text); }
    const files = this.files(input.images);
    const body = {id: wireMessageId(id), text, resume: true, ...(input.delivery === 'steer' ? {delivery: 'steer'} : {}), ...(files.length ? {files} : {})};
    /* Recusa comprovada desfaz a marca: a retentativa ainda leva as instruções. */
    return admitTurn(this, {id, route: this.route('/prompt'), body, action: 'opencode.action.prompt', steer, token,
      accepts: (response) => response.status === 200 && inboxUser(response.payload),
      onRefused: () => { if (prefix) this.prefixArmed = false; }});
  }
  /** @param {{id?: string, name: string, text?: string, images?: unknown[]}} input */
  async command(input) {
    const id = String(input.id || '');
    return this._trackDelivery((token) => this.deliverCommand(input, id, token));
  }

  async deliverCommand(input, id, token) {
    this.deliveryEpoch += 1;
    await this.connect();
    await ensureMesaMcp(this);
    const files = this.files(input.images);
    const body = {name: String(input.name || '').replace(/^\/+/, ''), text: String(input.text || ''), ...(files.length ? {files} : {})};
    return admitTurn(this, {id, route: this.route('/command'), body, action: 'opencode.action.command', token,
      accepts: (response) => response.status === 204 || (response.status === 200 && inboxUser(response.payload))});
  }
  /** @param {{id?: string}} [input] */
  async compact(input = {}) {
    await this.connect();
    return runCompaction({request: this.http().request, route: (suffix) => this.route(suffix), ensureEvents: () => this.ensureEvents(), compactions: this.compactions}, input);
  }

  async cancel() { return cancelAdapter(this); }

  async cancelledAcceptance(token, id) { return settleCancelledAcceptance(this, token, id); }

  /* ---------- leitura ---------- */

  async history() {
    await this.connect();
    const native = visibleHistory(normalizeHistory(await allMessages(this.http().request, this.route('/message'))), this.tutorPrompt());
    return reinsertMarkedImages(native, this._priorMessages || []); /* #113: servidor é a base; do descritor só voltam as páginas marcadas. */
  }

  async commands() {
    await this.connect();
    if (!this.commandCache) this.commandCache = await listCommands({request: this.http().request, location: () => this.location()});
    return this.commandCache;
  }

  /* Página nova-primeiro + catálogo. Sem tokens reais ou sem `limit.context`,
     null: o medidor some em vez de inventar. */
  async sessionUsage() {
    if (!this.client) return null;
    try {
      const [messages, models] = await Promise.all([
        this.http().request('GET', this.route('/message'), {query: {limit: '50', order: 'desc'}}),
        this.http().request('GET', '/api/model'),
      ]);
      return messages.ok && models.ok ? contextUsage(messageList(messages.payload), models.payload) : null;
    } catch {
      return null;
    }
  }

  snapshot() {
    return {busy: this.busy, compacting: Boolean(this.compactions.current), ...this.controls.view()};
  }

  controlsSnapshot() { return this.controls.snapshot(); }

  /** @returns {Promise<Record<string, any>>} */
  async initializeControls(options) { return initializeControls(this, options); }

  /** @param {unknown} selection @param {Record<string, any>} [options] @returns {Promise<Record<string, any>>} */
  async setControls(selection, options) { return setControls(this, selection, options); }

  cacheHistory(messages) { this._priorMessages = Array.isArray(messages) ? messages.slice() : []; }

  stop(reason) {
    /* A subida em voo não pode ficar pendurada: sem isto, cancelar a chamada
       deixava a coluna em "Chamando…" até o servidor responder. */
    this.turnGuard.invalidate();
    for (const token of this.pendingDeliveries) { token.cancelled = true; token.closed = true; }
    try { this.options.cancelAcquire?.(reason); } catch { /* já cancelado */ }
    const deletion = this.deleteTemporarySession();
    this.closeStream();
    this.compactions.abandon(this.compactions.current);
    this.turn = null;
    this.busy = false;
    if (this.tempDir) { try { fs.rmSync(this.tempDir, {recursive: true, force: true}); } catch { /* temporário já saiu */ } }
    this.tempDir = '';
    return deletion;
  }

  /* Só o rascunho de revisão (#93) pede a sessão descartável: a conversa de
     estudo continua no histórico da pessoa. O `DELETE` é do servidor da Mesa
     e não apaga arquivo local nenhum. */
  async deleteTemporarySession() {
    if (this.options.deleteSessionOnStop !== true || !this.sessionId || !this.client) return;
    const id = this.sessionId;
    try {
      /* O 2.2.7 só acha a sessão com a pasta na query: sem ela o DELETE dá 404
         e a sessão fica (medido no binário real). */
      const response = await this.client.request('DELETE', `/api/session/${encodeURIComponent(id)}`, {timeoutMs: 5000, query: this.location()});
      if (!response.ok) this.log('opencode', `sessão temporária ${id} não apagada: HTTP ${response.status}`);
    } catch (error) { this.log('opencode', `sessão temporária ${id} não apagada: ${error?.message || error}`); }
  }
}
installPrototypeMethods(OpenCodeAdapter, [OpenCodeRevert]); module.exports = {OpenCodeAdapter, PROMPT_TIMEOUT_MS};
