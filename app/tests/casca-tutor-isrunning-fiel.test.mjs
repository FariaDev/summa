// @ts-check
/* `health` do tutor como a fiel (`tutor-session-ipc.cjs:130-131`,
   `service.cjs:280-292`, `opencode-adapter.cjs:456-458`): tabela estado ×
   campo. `isRunning` inclui `snapshot().compacting` (compactação manual) e o
   envio em curso (`_sending`/`_retrying`); `isStreaming` é só o turno aberto
   (`snapshot().busy`); `isCompacting` é só a espera manual; a compactação
   automática não marca nenhum dos dois sozinha; `contextUsage` é lido em
   qualquer estado (`statsUsage` fiel). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';

const MODELOS = [{id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}}];
const MENSAGENS = [{type: 'assistant', model: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}, tokens: {input: 900, output: 100, reasoning: 50, cache: {read: 25, write: 25}}}];
const USO = {tokens: 1100, contextWindow: 200000, percent: 1};
const ACEITA_COMPACTACAO = {status: 200, payload: {data: {type: 'compaction', id: 'msg_c', sessionID: 'ses_health'}}};

/** Tabela estado × campo derivada da fiel (`health` de `tutor-session-ipc.cjs:130-131`). */
const CAMPOS = /** @type {const} */ (['ok', 'isRunning', 'isStreaming', 'isCompacting', 'pendingMessageCount', 'contextUsage']);
const ESPERADO = {
  ocioso: {ok: true, isRunning: false, isStreaming: false, isCompacting: false, pendingMessageCount: 0, contextUsage: USO},
  envio: {ok: true, isRunning: true, isStreaming: false, isCompacting: false, pendingMessageCount: 0, contextUsage: USO},
  turno: {ok: true, isRunning: true, isStreaming: true, isCompacting: false, pendingMessageCount: 0, contextUsage: USO},
  manual: {ok: true, isRunning: true, isStreaming: false, isCompacting: true, pendingMessageCount: 0, contextUsage: USO},
  automaticaOciosa: {ok: true, isRunning: false, isStreaming: false, isCompacting: false, pendingMessageCount: 0, contextUsage: USO},
  automaticaEmTurno: {ok: true, isRunning: true, isStreaming: true, isCompacting: false, pendingMessageCount: 0, contextUsage: USO},
};

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{estudo: Map<string, string>, eventos: Map<string, (carga: any) => void>, http: any[], logs: string[], mensagens: any[], compactar: () => any, promptar: (args: any) => any}} */
let cena;

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-isrunning-fiel', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
    }
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-tutor-pasta/${args.id}`;
    if (comando === 'casca_estudo_ler') return cena.estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { cena.estudo.set(args.nome, args.texto); return null; }
    if (comando === 'registrar_log') { cena.logs.push(String(args?.mensagem ?? '')); return null; }
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_health'}}};
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
      if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: cena.mensagens}};
      if (metodo === 'POST' && rota.endsWith('/compact')) return cena.compactar();
      if (metodo === 'POST' && rota.endsWith('/prompt')) return cena.promptar(args);
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      return {status: 404, payload: null};
    }
    return undefined;
  },
};

/** Resposta imediata do prompt aceito (id do fio estável). */
function aceitarPrompt(/** @type {any} */ args) {
  const corpo = args?.corpo ? JSON.parse(args.corpo) : {};
  return {status: 200, payload: {data: {type: 'user', id: corpo.id || 'msg_u'}}};
}

/** @param {string} sufixo */
async function carregarApp(sufixo) {
  cena = {
    estudo: new Map(), eventos: new Map(), http: [], logs: [], mensagens: MENSAGENS,
    compactar: () => ACEITA_COMPACTACAO, promptar: aceitarPrompt,
  };
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?isrunning-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  await desk.connect();
  /* A folga das ferramentas (250 ms) é cobrada no primeiro envio: aqui ela já passou. */
  await new Promise((resolver) => setTimeout(resolver, 260));
  return {desk};
}

function emitirSse(/** @type {string} */ tipo, /** @type {Record<string, unknown>} */ dados) {
  cena.eventos.get('casca-tutor-sse')?.({payload: {type: tipo, data: dados}});
}

/** @param {number} [voltas] */
async function microtarefas(voltas = 1) {
  for (let i = 0; i < voltas; i += 1) await new Promise((resolver) => setImmediate(resolver));
}

/** @param {() => boolean} condicao @param {string} descricao */
async function esperarPor(condicao, descricao) {
  for (let volta = 0; volta < 1000; volta += 1) {
    if (condicao()) return;
    await new Promise((resolver) => setTimeout(resolver, 2));
  }
  throw Error(`esperava ${descricao}; não aconteceu em 1000 voltas de 2 ms.`);
}

function diferida() {
  let resolver = (/** @type {any} */ _valor) => {};
  const promessa = new Promise((resolve) => { resolver = resolve; });
  return {promessa, resolver};
}

/** Só a parte da resposta que a tabela cobre (fiel: `tutor-session-ipc.cjs:130-131`). */
function camposHealth(/** @type {Record<string, any>} */ health) {
  /** @type {Record<string, unknown>} */
  const campos = {};
  for (const campo of CAMPOS) campos[campo] = health[campo];
  return campos;
}

/** Um compact manual completo só para subir a ponte e registrar os ouvintes de SSE. */
async function aquecer(/** @type {any} */ desk) {
  const promessa = desk.compact('');
  await esperarPor(() => cena.http.some((a) => a.metodo === 'POST' && String(a.rota).endsWith('/compact')), 'o POST /compact do aquecimento');
  emitirSse('session.compaction.ended', {sessionID: 'ses_health', reason: 'manual', text: 'Aquecimento.'});
  assert.deepEqual(await promessa, {summary: 'Aquecimento.', tokensBefore: 0});
}

test('health: ocioso devolve isRunning/isStreaming/isCompacting falsos e o uso lido como a fiel', async () => {
  const {desk} = await carregarApp('ocioso');
  await aquecer(desk);
  assert.deepEqual(camposHealth(await desk.health()), ESPERADO.ocioso);
});

test('health: envio em curso e turno aberto como a fiel', async () => {
  const {desk} = await carregarApp('turno');
  await aquecer(desk);
  const respostaPrompt = diferida();
  cena.promptar = () => respostaPrompt.promessa;
  const envio = desk.prompt({text: 'Perguntei.', attemptId: 't-entrada'});
  await esperarPor(() => cena.http.some((a) => a.metodo === 'POST' && String(a.rota).endsWith('/prompt')), 'o POST /prompt do envio');
  assert.deepEqual(camposHealth(await desk.health()), ESPERADO.envio, 'antes do aceite: _sending conta em isRunning, não em isStreaming');

  respostaPrompt.resolver(aceitarPrompt({corpo: JSON.stringify({id: 'msg_t'})}));
  assert.deepEqual(await envio, {streaming: true});
  assert.deepEqual(camposHealth(await desk.health()), ESPERADO.turno, 'turno aberto: snapshot().busy conta em isStreaming e isRunning');

  emitirSse('session.execution.succeeded', {sessionID: 'ses_health'});
  assert.deepEqual(camposHealth(await desk.health()), ESPERADO.ocioso, 'fim do turno solta isStreaming e isRunning');
});

test('health: compactação manual armada marca isCompacting e isRunning, sem isStreaming', async () => {
  const {desk} = await carregarApp('manual');
  const respostaCompact = diferida();
  cena.compactar = () => respostaCompact.promessa;
  const compactacao = desk.compact('');
  await esperarPor(() => cena.http.some((a) => a.metodo === 'POST' && String(a.rota).endsWith('/compact')), 'o POST /compact manual');
  assert.deepEqual(camposHealth(await desk.health()), ESPERADO.manual, 'compactions.current armado: isRunning inclui compacting, isStreaming fica falso');

  respostaCompact.resolver(ACEITA_COMPACTACAO);
  await microtarefas(2);
  emitirSse('session.compaction.ended', {sessionID: 'ses_health', reason: 'manual', text: 'Resumo manual.'});
  assert.deepEqual(await compactacao, {summary: 'Resumo manual.', tokensBefore: 0});
  assert.deepEqual(camposHealth(await desk.health()), ESPERADO.ocioso, 'o fim do manual desarma a espera');
});

test('health: compactação automática na ponte ociosa não marca nenhum campo', async () => {
  const {desk} = await carregarApp('automatica-ociosa');
  await aquecer(desk);
  emitirSse('session.compaction.started', {sessionID: 'ses_health', reason: 'threshold'});
  emitirSse('session.compaction.delta', {sessionID: 'ses_health', text: 'Resumo automático.'});
  assert.deepEqual(camposHealth(await desk.health()), ESPERADO.automaticaOciosa, 'a automática não arma compactions.current nem abre turno');
  emitirSse('session.compaction.ended', {sessionID: 'ses_health', reason: 'threshold', text: 'Resumo automático.'});
  assert.deepEqual(camposHealth(await desk.health()), ESPERADO.automaticaOciosa, 'o fim da automática também não mexe no health');
});

test('health: compactação automática com turno aberto mantém isStreaming e não marca isCompacting', async () => {
  const {desk} = await carregarApp('automatica-turno');
  await aquecer(desk);
  assert.deepEqual(await desk.prompt({text: 'Perguntei.', attemptId: 't-auto'}), {streaming: true});
  emitirSse('session.compaction.started', {sessionID: 'ses_health', reason: 'threshold'});
  emitirSse('session.compaction.delta', {sessionID: 'ses_health', text: 'Resumo automático.'});
  assert.deepEqual(camposHealth(await desk.health()), ESPERADO.automaticaEmTurno, 'o turno aberto continua mandando em isStreaming; a automática não vira isCompacting');
  emitirSse('session.execution.succeeded', {sessionID: 'ses_health'});
  assert.deepEqual(camposHealth(await desk.health()), ESPERADO.ocioso);
});
