// @ts-check
'use strict';

/* Motores do chat lateral: um canal por chat, com o MESMO transporte do motor
 * principal e ZERO fallback escondido.
 *
 * - Claude: `ClaudeAdapter` + `ClaudeService` próprios, com o descritor nativo
 *   do próprio chat; a preparação (cwd/workspace e system prompt) é injetada
 *   pelo main para reaproveitar exatamente a política do principal (auth
 *   original, `deliveryUncertain`, catálogo/controles e permissões).
 * - OpenCode: o mesmo `opencode serve` da principal, com descritor e pasta
 *   próprios.
 *
 * O canal só nasce quando o manager pede (envio/aborto/aquecer); abrir/ler não
 * inicia processo. `warm` sobe o processo sem mensagem. Fechar não apaga nada:
 * sessão/descritor continuam recuperáveis. */

const fs = require('node:fs');
const {message} = require('./src/i18n.mjs');
const {invalidValue} = require('./src/error-detail.mjs');
const {displayUserText} = require('./sidechat-manager.cjs');
const conversations = require('./src/agents/conversations.cjs');
const attachments = require('./src/agents/conversation-attachments.cjs');
const {selectionFromChange} = require('./src/agents/opencode-controls.cjs');
const {ClaudeAdapter} = require('./src/agents/claude-adapter.cjs');
const {ClaudeService} = require('./src/agents/service.cjs');

function previewFromMessages(messages, fallback = '') {
  const first = (Array.isArray(messages) ? messages : []).find((message) => message?.role === 'user');
  const text = first?.content?.find?.((part) => part?.type === 'text')?.text;
  /* O cache do Claude guarda o texto que foi ao motor (com o envelope de
     contexto); a prévia mostra a fala, nunca o bloco interno. */
  const visible = typeof text === 'string' ? displayUserText(text) : '';
  return visible ? visible.slice(0, 160) : fallback;
}

/**
 * Canal Claude de um chat lateral. `deps` troca o adaptador e o serviço nos testes.
 * @param {{id: string, descriptor: string, runtime: string, prepare: (record: Record<string, any>) => Record<string, any>,
 *   sdkLoader?: unknown, claudePath?: string, detectClaude?: unknown, onEvent: (event: object) => void,
 *   log: (scope: string, line: string) => void, readPdf?: (raw: object) => Promise<object>,
 *   readNotebook?: (raw: object) => Promise<object>,
 *   readBook?: ((raw: object) => Promise<object>)|null,
 *   viewFigure?: ((raw: object) => Promise<object>)|null,
 *   tutorLanguage?: (()=>string)|null,
 *   searchMaterial?: (raw: object) => Promise<object>,
 *   listMaterials?: (raw: object) => Promise<object>,
 *   showCard?: (kind: 'quiz'|'ask', args: object) => Promise<object>,
 *   deps?: {Adapter?: typeof ClaudeAdapter, Service?: typeof ClaudeService}}} options
 */
function createClaudeSideEngine({
  id,
  descriptor,
  runtime,
  prepare,
  sdkLoader,
  claudePath,
  detectClaude,
  onEvent,
  log,
  readPdf = null,
  readBook = null,
  viewFigure = null,
  tutorLanguage = null,
  readNotebook = null,
  searchMaterial = null,
  listMaterials = null,
  showCard = null,
  deps = {},
} = /** @type {any} */ ({})) {
  const Adapter = deps.Adapter || ClaudeAdapter;
  const Service = deps.Service || ClaudeService;
  if (typeof prepare !== 'function') throw Error(invalidValue('prepare', prepare, 'function (preparação do Claude no chat lateral)'));
  conversations.recoverNativeConversation(descriptor, {runtime});
  const record = conversations.readNativeConversation(descriptor, {runtime});
  if (!record) throw Error(message('err.sidechat.recordMissing'));
  const {cwd, systemPrompt} = prepare(record);
  const deliveryUncertain = record.delivery?.status === 'uncertain';
  const adapter = new Adapter({
    conversationId: descriptor,
    sessionId: record.nativeSessionId,
    resume: record.nativeEstablished,
    cwd,
    // Follow the user's current launcher on reconnect; the descriptor only
    // remembers the last observed binary. Session identity is the native ID.
    claudePath: claudePath || record.pinnedExecutable || null,
    detectClaude,
    systemPrompt,
    sdkLoader,
    deliveryUncertain,
    selection: {model: record.model || null, effort: record.effort || null},
    priorMessages:record.messages||[],
    readPdf: typeof readPdf === 'function' ? readPdf : null,
    readBook,
    viewFigure,
    tutorLanguage,
    readNotebook: typeof readNotebook === 'function' ? readNotebook : null,
    searchMaterial: typeof searchMaterial === 'function' ? searchMaterial : null,
    listMaterials: typeof listMaterials === 'function' ? listMaterials : null,
    showCard: typeof showCard === 'function' ? showCard : null,
    persistDelivery(delivery) {
      conversations.updateNativeConversation(descriptor, {
        delivery,
        ...(delivery.status === 'accepted' ? {nativeEstablished: true} : {}),
      }, {runtime});
    },
  });
  const service = new Service({
    adapter,
    uncertain: deliveryUncertain,
    messages: record.messages || [],
    resolveImages: parts => attachments.resolveImageParts(parts, {runtime, descriptor}),
    onMessages(messages) {
      conversations.updateNativeConversation(descriptor, {
        messages,
        preview: previewFromMessages(messages, record.preview),
      }, {runtime});
    },
    onSelection(patch) {
      conversations.updateNativeConversation(descriptor, patch, {runtime});
    },
    onInit(event) {
      const patch = {};
      if (event?.executable && fs.existsSync(event.executable)) patch.pinnedExecutable = fs.realpathSync(event.executable);
      if (Object.keys(patch).length) conversations.updateNativeConversation(descriptor, patch, {runtime});
      if (event?.executableNote) log?.('sidechat', event.executableNote);
    },
  });
  return nativeSideChannel({engine: 'claude', id, service, onEvent, log});
}

/**
 * O canal lateral sobre um serviço nativo (Claude ou OpenCode). Só o Claude lê
 * os PDFs do contexto pela política de ferramentas; o OpenCode recebe o texto.
 * @param {{engine: 'claude'|'opencode', id: string, service: InstanceType<typeof import('./src/agents/service.cjs').NativeService>,
 *   onEvent: (event: object) => void,
 *   log: (scope: string, line: string) => void}} options
 * @example nativeSideChannel({engine: 'opencode', id: 'sc-1', service, onEvent, log})
 */
function nativeSideChannel({engine, id, service, onEvent, log}) {
  let closed = false;
  service.on('event', (event) => {
    if (!closed) onEvent?.(event);
  });
  let warming = null;
  return {
    engine,
    async warm() {
      if (closed || service.uncertain === true) return;
      if (!warming) {
        warming = service.request('initialize_controls').catch((error) => {
          warming = null;
          throw error;
        });
      }
      await warming;
    },
    /** @param {{text?: any, images?: any}} options */
    async prompt({text, images}) {
      const result = await service.request('prompt', {message: text, ...(Array.isArray(images) && images.length ? {images} : {})});
      return {accepted: true, result};
    },
    async abort() {
      return service.request('abort');
    },
    respond(data) {
      return service.respond(data);
    },
    close() {
      closed = true;
      try {
        service.stop();
      } catch (error) {
        log?.('sidechat', `${id}: falha ao encerrar o ${engine} (${error?.message || error})`);
      }
    },
    isBusy() {
      return service.isRunning();
    },
    isUncertain() {
      return service.uncertain === true;
    },
    messages() {
      /* #653: com as marcas de turno recusado injetadas, como o `get_messages`
         do tutor principal; sem o método (serviço antigo/fake), a lista crua. */
      const list = typeof service.markedMessages === 'function' ? service.markedMessages() : service.messages;
      return Array.isArray(list) ? list : [];
    },
  };
}

/**
 * Canal OpenCode de um chat lateral (#74): descritor nativo próprio no mesmo
 * `opencode serve` da principal. `connect` vem do host do tutor OpenCode, que
 * é o dono do servidor, e devolve o serviço já ligado ao adaptador.
 * @param {{id: string, descriptor: string, runtime: string,
 *   connect: (request: {descriptor: string, record: object, id?: string}) => InstanceType<typeof import('./src/agents/service.cjs').NativeService>,
 *   onEvent: (event: object) => void, log: (scope: string, line: string) => void}} options
 * @example createOpenCodeSideEngine({id, descriptor: descriptor.nativePath, runtime, connect: openCodeTutor.connectSide, onEvent, log})
 */
function createOpenCodeSideEngine({id, descriptor, runtime, connect, onEvent, log} = /** @type {any} */ ({})) {
  if (typeof connect !== 'function') throw Error(invalidValue('connect', connect, 'function (serviço OpenCode do chat lateral)'));
  conversations.recoverNativeConversation(descriptor, {runtime});
  const record = conversations.readNativeConversation(descriptor, {runtime});
  if (!record) throw Error(message('err.sidechat.recordMissing'));
  const service = connect({descriptor, record, id});
  const channel = nativeSideChannel({engine: 'opencode', id, service, onEvent, log});
  /* A troca de modelo do LATERAL (#144) e do tutor do livro (#521): a mesma
     seleção `provider/id` do tutor (`selectionFromChange`), aplicada ao
     serviço deste chat. O patch pode trazer só o modelo, só o esforço, ou os
     dois; o descritor grava o que o motor confirmou pelo `onSelection`. */
  channel.setSelection = async (change) => {
    const controls = await service.request('get_controls');
    const selection = selectionFromChange(controls.selection || {model: null, effort: null}, change);
    await service.request('set_controls', {selection});
    return selection;
  };
  channel.setModel = async (model) => channel.setSelection({model});
  return channel;
}

module.exports = {createClaudeSideEngine, createOpenCodeSideEngine};
