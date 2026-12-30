// @ts-check
/* Metadados da conversa como a fiel (`tutor-engine-host.cjs:192-209`,
   `service.cjs:30-34`) e a janela `_configuring` do `set_controls`
   (`service.cjs:280,329-343`, `tutor-session-ipc.cjs:141-160`):
   - `caps` é o mesmo objeto de `capabilities`;
   - `detectedOpenCodeOldVersion` vem dos fatos do tutor e zera
     `detectedOpenCode`, como `openCodeBinary()` fiel;
   - `visibleEngines` vai em todo payload de conversa;
   - `cards` é a lista resolvida da conversa corrente (não Promise);
   - `conversationStatus` é `{uncertain, invalid}` do descritor/ponte;
   - durante `set_controls` (`settings` com modelo/esforço), `isRunning` é
     verdadeiro sem `isStreaming`/`isCompacting`, envio e controles são
     recusados e a janela fecha ao fim do POST /model. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';
import {gravarCartaoFake} from './apoio-cartoes.mjs';

const MODELOS = [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [{id: 'low'}, {id: 'high'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'gpt-5.5', providerID: 'opencode', name: 'GPT 5.5', capabilities: {input: ['text']}, variants: [{id: 'high'}], cost: [{input: 1, output: 1}], limit: {context: 400000}},
];
const CARD_ID = 'card-00000000-0000-4000-8000-000000000001';

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{config: Record<string, any>, estudo: Map<string, string>, gravacoes: string[], eventos: Map<string, (carga: any) => void>, http: any[], logs: string[], promptar: (args: any) => any, modelar: (args: any) => any}} */
let cena;

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') return cena.config;
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_gravar_estado') { cena.estadoTexto = String(args?.estadoJson ?? '{}'); return null; }
    if (comando === 'casca_conversa_ler') return cena.conversas.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      cena.conversas.set(String(args.nome || ''), String(args.texto || ''));
      return `/tmp/casca-teste-conversa-meta/conversations/${String(args.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_remover') { cena.conversas.delete(`${String(args.nome || '')}.turn`); return true; }
    if (comando === 'casca_lateral_listar') return [];
    if (comando === 'casca_lateral_ler') return null;
    if (comando === 'casca_lateral_antiga_ler') return null;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-tutor-pasta/${args.id}`;
    if (comando === 'casca_estudo_ler') return cena.estudo.get(args.nome) ?? null;
    if (comando === 'casca_cartao_gravar') return gravarCartaoFake(cena.estudo, args);
    if (comando === 'casca_estudo_gravar') { cena.gravacoes.push(String(args.nome)); cena.estudo.set(args.nome, args.texto); return null; }
    if (comando === 'registrar_log') { cena.logs.push(String(args?.mensagem ?? '')); return null; }
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_meta'}}};
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
      if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {providerID: 'opencode', id: 'deepseek-v4.1-flash-free'}}};
      if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
      if (metodo === 'PUT' && rota.startsWith('/api/experimental/')) return {status: 204, payload: null};
      if (metodo === 'POST' && rota.endsWith('/model')) return cena.modelar(args);
      if (metodo === 'POST' && rota.endsWith('/prompt')) return cena.promptar(args);
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      return {status: 404, payload: null};
    }
    return undefined;
  },
};

function aceitarPrompt(/** @type {any} */ args) {
  const corpo = args?.corpo ? JSON.parse(args.corpo) : {};
  return {status: 200, payload: {data: {type: 'user', id: corpo.id || 'msg_u'}}};
}

/** @param {string} sufixo @param {Record<string, any>} [extras] */
async function carregarApp(sufixo, extras = {}) {
  cena = {
    config: {dir: '/tmp/casca-teste-conversa-meta', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode', ...extras},
    estudo: new Map(), gravacoes: [], eventos: new Map(), http: [], logs: [], conversas: new Map(), estadoTexto: null,
    promptar: aceitarPrompt, modelar: () => ({status: 204, payload: null}),
  };
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?conversa-meta-${sufixo}`);
  const desk = globalThis.window.desk;
  const inicio = await desk.init();
  return {desk, inicio};
}

/** @param {number} [voltas] */
async function microtarefas(voltas = 1) {
  for (let i = 0; i < voltas; i += 1) await new Promise((resolver) => setImmediate(resolver));
}

/** @param {() => boolean} condicao @param {string} descricao */
async function esperarPor(condicao, descricao) {
  for (let volta = 0; volta < 500; volta += 1) {
    if (condicao()) return;
    await microtarefas(1);
  }
  throw Error(`esperava ${descricao}; não aconteceu em 500 voltas de microtarefa.`);
}

function diferida() {
  let resolver = (/** @type {any} */ _valor) => {};
  const promessa = new Promise((resolve) => { resolver = resolve; });
  return {promessa, resolver};
}

/** Semeia um cartão de nota válido para a sessão no store do porte (`cards.json`). */
function semearCartao(/** @type {string} */ sessao, /** @type {string} */ id = CARD_ID) {
  const card = {
    schemaVersion: 1, id, kind: 'note', session: sessao, createdAt: 1700000000000,
    state: {$: 'NoteStatus.Pending'}, title: 'Limites', content: '# Limites\n\nRever.',
  };
  const chave = sha256HexTexto(sessao).slice(0, 40);
  const atual = cena.estudo.get('cards.json');
  const bruto = atual ? JSON.parse(atual) : {sessions: {}};
  bruto.sessions = bruto.sessions && typeof bruto.sessions === 'object' ? bruto.sessions : {};
  bruto.sessions[chave] = {session: sessao, cards: [card]};
  cena.estudo.set('cards.json', JSON.stringify(bruto));
}

/** Campos de `conversationData({messages:false})` que a fatia cobre. */
function metadados(/** @type {Record<string, any>} */ payload) {
  return {
    engine: payload.engine,
    caps: payload.caps,
    capabilities: payload.capabilities,
    conversationStatus: payload.conversationStatus,
    detectedOpenCode: payload.detectedOpenCode,
    detectedOpenCodeOldVersion: payload.detectedOpenCodeOldVersion,
    visibleEngines: payload.visibleEngines,
    cards: payload.cards,
  };
}

/** Confere o formato comum dos metadados nos payloads de conversa. */
function conferirForma(/** @type {Record<string, any>} */ payload, /** @type {string} */ onde, /** @type {string} */ sessao) {
  assert.equal(payload.engine, 'opencode', `${onde}: engine`);
  assert.ok(payload.caps && typeof payload.caps === 'object', `${onde}: caps presente`);
  assert.deepEqual(payload.caps, payload.capabilities, `${onde}: caps é o alias de capabilities (como agentMetadata)`);
  assert.equal(payload.capabilities.retryLastTurn, true, `${onde}: retryLastTurn do OpenCode`);
  assert.deepEqual(payload.visibleEngines, ['opencode'], `${onde}: visibleEngines da fiel`);
  assert.equal(payload.detectedOpenCode, '/fake/opencode', `${onde}: detectedOpenCode`);
  assert.equal(typeof payload.detectedOpenCodeOldVersion, 'string', `${onde}: detectedOpenCodeOldVersion`);
  assert.deepEqual(payload.conversationStatus, {uncertain: false, invalid: false}, `${onde}: conversationStatus ocioso/válido`);
  assert.ok(Array.isArray(payload.cards), `${onde}: cards é array resolvido (não Promise)`);
  if (sessao) assert.equal(payload.cards[0]?.id, CARD_ID, `${onde}: cards da sessão corrente (${sessao})`);
}

test('metadados: caps, visibleEngines, detectedOpenCodeOldVersion e cards em todo payload de conversa', async () => {
  const {desk, inicio} = await carregarApp('metadados');
  const primeiro = await desk.connect('id-meta');
  const sessao = primeiro.session;
  assert.match(sessao, /\/conversations\/opencode-[0-9a-f-]{36}\.json$/, 'connect devolve o caminho do descritor UUID');
  semearCartao(sessao);

  const conectado = await desk.connect('id-meta');
  assert.equal(conectado.session, sessao);
  conferirForma(metadados(conectado), 'connect', sessao);
  conferirForma(metadados(await desk.getConfig()), 'getConfig', sessao);
  conferirForma(metadados(await desk.health()), 'health', sessao);
  conferirForma(metadados(await desk.settings({})), 'settings(refresh)', sessao);

  const nova = await desk.newSession();
  assert.match(nova.session, /\/conversations\/opencode-[0-9a-f-]{36}\.json$/, 'sessão nova tem o caminho do descritor UUID');
  conferirForma(metadados(nova), 'newSession', '');
  assert.equal(nova.cards.length, 0, 'sessão nova não herda os cartões da anterior');
  conferirForma(metadados(await desk.health()), 'health(nova)', '');

  const reaberta = await desk.openSession(sessao);
  conferirForma(metadados(reaberta), 'openSession', sessao);
  conferirForma(metadados(await desk.health()), 'health(reaberta)', sessao);

  assert.equal(inicio.engine, 'opencode');
  assert.ok(Array.isArray(inicio.cards), 'init: cards array');
  assert.deepEqual(inicio.caps, inicio.capabilities, 'init: caps alias');
  assert.deepEqual(inicio.visibleEngines, ['opencode'], 'init: visibleEngines');
  assert.equal(typeof inicio.detectedOpenCodeOldVersion, 'string', 'init: detectedOpenCodeOldVersion');
});

test('metadados: OpenCode antigo zera detectedOpenCode e preserva detectedOpenCodeOldVersion como a fiel', async () => {
  const {desk, inicio} = await carregarApp('antigo', {tutorVersaoAntiga: '1.19.5'});
  assert.equal(inicio.detectedOpenCode, '', 'init: oldOpenCode tira o binário de detectedOpenCode');
  assert.equal(inicio.detectedOpenCodeOldVersion, '1.19.5');
  const conectado = await desk.connect('id-antigo');
  assert.equal(conectado.detectedOpenCode, '', 'connect: oldOpenCode tira o binário de detectedOpenCode');
  assert.equal(conectado.detectedOpenCodeOldVersion, '1.19.5');
  const h = await desk.health();
  assert.equal(h.detectedOpenCode, '');
  assert.equal(h.detectedOpenCodeOldVersion, '1.19.5');
  const g = await desk.getConfig();
  assert.equal(g.detectedOpenCode, '');
  assert.equal(g.detectedOpenCodeOldVersion, '1.19.5');
  const s = await desk.settings({});
  assert.equal(s.detectedOpenCode, '');
  assert.equal(s.detectedOpenCodeOldVersion, '1.19.5');
});

test('conversationStatus: invalid acompanha o descritor da loja e volta ao normal quando ele volta', async () => {
  const {desk} = await carregarApp('status-invalid');
  const sessao = (await desk.connect('id-status')).session;
  const nome = sessao.split('/').at(-1);
  const bom = cena.conversas.get(nome);
  assert.ok(bom, 'connect grava o descritor nativo');

  cena.conversas.set(nome, '{corrompido');
  assert.deepEqual((await desk.health()).conversationStatus, {uncertain: false, invalid: true}, 'descritor corrompido: invalid');
  assert.deepEqual((await desk.getConfig()).conversationStatus, {uncertain: false, invalid: true}, 'getConfig também lê o descritor');
  assert.deepEqual((await desk.settings({})).conversationStatus, {uncertain: false, invalid: true}, 'settings também lê o descritor');

  cena.conversas.set(nome, bom);
  assert.deepEqual((await desk.health()).conversationStatus, {uncertain: false, invalid: false}, 'descritor válido: volta a false');
});

test('conversationStatus: incerteza não grava tutor-sessoes.json (fiel persiste no descritor conversations/) e recusa reenvio na mesma abertura', async () => {
  const {desk} = await carregarApp('status-uncertain-sem-escrita');
  const legado = JSON.stringify({counter: 1, current: 'ses_legado', sessions: [{id: 'ses_legado', instruida: true}]});
  cena.estudo.set('tutor-sessoes.json', legado);
  await desk.connect('id-incerta-sem-escrita');
  const gravacoesEstudoAntes = cena.gravacoes.filter((nome) => nome === 'tutor-sessoes.json').length;
  cena.promptar = () => ({status: 503, payload: null});
  const incerta = await desk.prompt({text: 'Pergunta incerta.', attemptId: 't-incerta-sem-escrita'});
  assert.equal(incerta.sent, false);
  assert.equal(incerta.retryable, false);
  assert.equal(incerta.uncertain, true);
  /* Fiel 1.5.3: `native-persistence.cjs:49-50` grava o `delivery` do turno
     via `conversation-turn.cjs:166-190` no descritor
     `conversations/opencode-<uuid>.json` (sidecar `.turn`), lido de volta em
     `opencode-tutor-host.cjs:159` e `tutor-engine-host.cjs:209`. A regra do
     Duet proíbe escrita nova em `tutor-sessoes.json`. */
  assert.equal(cena.estudo.get('tutor-sessoes.json'), legado, 'não grava tutor-sessoes.json ao marcar entrega incerta');
  assert.equal(
    cena.gravacoes.filter((nome) => nome === 'tutor-sessoes.json').length,
    gravacoesEstudoAntes,
    'nenhum casca_estudo_gravar de tutor-sessoes.json na entrega incerta',
  );
  assert.deepEqual((await desk.health()).conversationStatus, {uncertain: true, invalid: false}, 'marca no descritor/sidecar vale nesta abertura');
  const recusa = await desk.prompt({text: 'Outra.', attemptId: 't-outra-sem-escrita'});
  assert.equal(recusa.sent, false);
  assert.equal(recusa.retryable, false, 'marca recusa reenvio como a fiel');
  assert.equal(recusa.uncertain, true);
});

test('conversationStatus: incerteza de transporte marca uncertain, reabre incerta e não vaza para a nova', async () => {
  const {desk} = await carregarApp('status-uncertain');
  const sessao = (await desk.connect('id-incerta')).session;
  cena.promptar = () => { throw {code: 'timeout', timeout: true}; };
  const incerta = await desk.prompt({text: 'Pergunta incerta.', attemptId: 't-incerta'});
  /* Fiel `tutor-prompt-host.cjs:182` + `opencode-http.cjs:60-69`: falha de
     transporte resolve com a marca do catálogo e incerteza, não rejeita. */
  assert.equal(incerta.sent, false);
  assert.equal(incerta.retryable, false);
  assert.equal(incerta.uncertain, true);
  assert.deepEqual(parseMessage(incerta.error), {key: 'err.opencode.unreachable', args: {}});
  assert.deepEqual((await desk.health()).conversationStatus, {uncertain: true, invalid: false}, 'health: uncertain da entrega');
  assert.deepEqual((await desk.getConfig()).conversationStatus, {uncertain: true, invalid: false}, 'getConfig: uncertain');
  const recarga = await desk.connect('id-incerta-2');
  assert.deepEqual(recarga.conversationStatus, {uncertain: true, invalid: false}, 'connect reabre a conversa incerta');
  const recusa = await desk.prompt({text: 'Outra.', attemptId: 't-outra'});
  assert.equal(recusa.sent, false);
  assert.equal(recusa.uncertain, true);
  assert.equal(recusa.retryable, false, 'incerta não reenvia sozinha como a fiel');

  const nova = await desk.newSession();
  assert.deepEqual(nova.conversationStatus, {uncertain: false, invalid: false}, 'sessão nova nasce sem incerteza');
  const reaberta = await desk.openSession(sessao);
  assert.deepEqual(reaberta.conversationStatus, {uncertain: true, invalid: false}, 'reabrir a conversa incerta mantém a incerteza');
});

test('configurando: set_controls marca isRunning até o POST /model e bloqueia envio e controles como a fiel', async () => {
  const {desk} = await carregarApp('configurando');
  await desk.connect('id-config');
  const respostaModelo = diferida();
  cena.modelar = () => respostaModelo.promessa;
  let configurando = true;
  try {
    const troca = desk.settings({model: {provider: 'opencode', id: 'gpt-5.5'}});
    await esperarPor(() => cena.http.some((a) => a.metodo === 'POST' && String(a.rota).endsWith('/model')), 'o POST /model do set_controls');
    const h = await desk.health();
    assert.equal(h.isRunning, true, 'isRunning inclui _configuring');
    assert.equal(h.isStreaming, false, '_configuring não é turno aberto');
    assert.equal(h.isCompacting, false, '_configuring não é compactação');
    conferirForma(metadados(h), 'health(configurando)', '');

    const promptsAntes = cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/prompt')).length;
    const envio = await desk.prompt({text: 'Durante a troca.', attemptId: 't-config'});
    assert.equal(envio.sent, false, 'envio recusado durante _configuring');
    assert.equal(envio.retryable, true);
    assert.deepEqual(parseMessage(envio.error), {key: 'opencode.svc.busy', args: {}});
    const steer = await desk.prompt({text: 'Steer durante a troca.', attemptId: 't-config-steer', steer: true});
    assert.equal(steer.sent, false, 'steer também recusado durante _configuring');
    assert.deepEqual(parseMessage(steer.error), {key: 'opencode.svc.busy', args: {}});
    assert.equal(
      cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/prompt')).length,
      promptsAntes,
      'nenhum POST /prompt saiu durante _configuring',
    );

    const concorrente = desk.settings({model: {provider: 'opencode', id: 'deepseek-v4.1-flash-free'}})
      .then((/** @type {any} */ valor) => ({ok: true, valor}), (/** @type {any} */ erro) => ({ok: false, erro}));
    const resultadoConcorrente = await Promise.race([
      concorrente,
      new Promise((resolve) => setTimeout(() => resolve({pendente: true}), 30)),
    ]);
    assert.equal(/** @type {any} */ (resultadoConcorrente).ok, false, 'settings concorrente recusado durante _configuring');
    assert.equal(parseMessage(/** @type {any} */ (resultadoConcorrente).erro?.message)?.key, 'err.model.busy');

    respostaModelo.resolver({status: 204, payload: null});
    configurando = false;
    const aplicado = await troca;
    assert.equal(aplicado.state.model.id, 'gpt-5.5');
    const depois = await desk.health();
    assert.equal(depois.isRunning, false, 'fim do set_controls solta _configuring');
    assert.equal(depois.isStreaming, false);
    assert.equal(depois.isCompacting, false);
  } finally {
    if (configurando) respostaModelo.resolver({status: 204, payload: null});
  }
  assert.equal(
    cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/model')).length,
    1,
    'só a troca vencedora escreveu no servidor',
  );
});

test('configurando: falha no POST /model fecha a janela de configuração', async () => {
  const {desk} = await carregarApp('configurando-falha');
  await desk.connect('id-config-falha');
  const respostaModelo = diferida();
  cena.modelar = () => respostaModelo.promessa;
  const troca = desk.settings({model: {provider: 'opencode', id: 'gpt-5.5'}}).then(
    () => ({ok: true}),
    (/** @type {any} */ erro) => ({ok: false, erro}),
  );
  await esperarPor(() => cena.http.some((a) => a.metodo === 'POST' && String(a.rota).endsWith('/model')), 'o POST /model com falha');
  assert.equal((await desk.health()).isRunning, true);
  respostaModelo.resolver({status: 500, payload: null});
  const resultado = await troca;
  assert.equal(resultado.ok, false);
  assert.equal(parseMessage(resultado.erro?.message)?.key, 'err.opencode.modelRefused');
  assert.equal((await desk.health()).isRunning, false, 'finally solta _configuring na falha');
});

