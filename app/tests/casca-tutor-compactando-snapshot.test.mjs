// @ts-check
/* Snapshot de compactação como a fiel: `snapshot().compacting` é
   `Boolean(compactions.current)` (`opencode-adapter.cjs:457`), armado só por
   `begin()` no pedido manual (`opencode-compaction.cjs:50-61,128-132`);
   `health.isCompacting` (`tutor-session-ipc.cjs:131`) e a religação
   (`tutor-relink.cjs:15-24` via `service.cjs:282-286`) seguem o mesmo sinal,
   então a compactação automática não marca nem ocupa a ponte. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';

const ACEITA = {status: 200, payload: {data: {type: 'compaction', id: 'msg_c', sessionID: 'ses_compact'}}};

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{estudo: Map<string, string>, eventos: Map<string, (carga: any) => void>, http: any[], logs: string[], comandos: string[], compactar: () => any}} */
let cena;

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    cena.comandos.push(comando);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-compactando-snapshot', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
    }
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_gravar_estado') return null;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-tutor-pasta/${args.id}`;
    if (comando === 'casca_estudo_ler') return cena.estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { cena.estudo.set(args.nome, args.texto); return null; }
    if (comando === 'registrar_log') { cena.logs.push(String(args?.mensagem ?? '')); return null; }
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_compact'}}};
      if (metodo === 'GET' && rota === '/api/model') {
        return {status: 200, payload: {data: [{id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}}]}};
      }
      if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
      if (metodo === 'POST' && rota.endsWith('/compact')) return cena.compactar();
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      return {status: 404, payload: null};
    }
    return undefined;
  },
};

/** @param {string} sufixo */
async function carregarApp(sufixo) {
  cena = {estudo: new Map(), eventos: new Map(), http: [], logs: [], comandos: [], compactar: () => ACEITA};
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?compactando-snapshot-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  await desk.connect();
  return {desk};
}

function emitirSse(/** @type {string} */ tipo, /** @type {Record<string, unknown>} */ dados) {
  cena.eventos.get('casca-tutor-sse')?.({payload: {type: tipo, data: dados}});
}

/** @param {number} [voltas] */
async function microtarefas(voltas = 1) {
  for (let i = 0; i < voltas; i += 1) await new Promise((resolver) => setImmediate(resolver));
}

/** Relógio fake só para `setTimeout`: o timer de 240 s nunca segura o teste. */
function relogioFake(/** @type {any} */ t) {
  t.mock.timers.enable({apis: ['setTimeout']});
  t.after(() => t.mock.timers.reset());
}

/** Um compact manual completo só para subir a ponte e registrar os ouvintes de SSE. */
async function aquecer(/** @type {any} */ desk) {
  const promessa = desk.compact('');
  await microtarefas(2);
  emitirSse('session.compaction.ended', {sessionID: 'ses_compact', reason: 'manual', text: 'Aquecimento.'});
  assert.deepEqual(await promessa, {summary: 'Aquecimento.', tokensBefore: 0});
}

const comandosIguais = (/** @type {string} */ comando) => cena.comandos.filter((nome) => nome === comando).length;

test('compactando: a compactação automática não marca isCompacting como na fiel', async (t) => {
  const {desk} = await carregarApp('automatica-health');
  relogioFake(t);
  await aquecer(desk);

  emitirSse('session.compaction.started', {sessionID: 'ses_compact', reason: 'threshold'});
  emitirSse('session.compaction.delta', {sessionID: 'ses_compact', text: 'Resumo automático.'});
  assert.equal(
    (await desk.health()).isCompacting,
    false,
    'snapshot().compacting fiel é Boolean(compactions.current): a automática não arma espera manual',
  );
});

test('compactando: a compactação automática não ocupa a religação como na fiel', async (t) => {
  const {desk} = await carregarApp('automatica-relink');
  relogioFake(t);
  await aquecer(desk);
  const paradasAntes = comandosIguais('casca_tutor_parar');

  emitirSse('session.compaction.started', {sessionID: 'ses_compact', reason: 'threshold'});
  emitirSse('session.compaction.delta', {sessionID: 'ses_compact', text: 'Resumo automático.'});
  assert.deepEqual(
    await desk.languageRelink(),
    {relinked: true},
    'durante a automática a ponte ociosa religa como na fiel (isTurnActive não vê compactação automática)',
  );
  assert.equal(comandosIguais('casca_tutor_parar'), paradasAntes + 1, 'a ponte ociosa foi derrubada');
  const indiceGravar = cena.comandos.lastIndexOf('casca_gravar_estado');
  const indiceParar = cena.comandos.lastIndexOf('casca_tutor_parar');
  assert.ok(indiceGravar >= 0 && indiceGravar < indiceParar, 'grava o estado antes de derrubar a ponte');
});

test('compactando: o pedido manual armado marca isCompacting e ocupa a religação como na fiel', async (t) => {
  const {desk} = await carregarApp('manual');
  relogioFake(t);
  const promessa = desk.compact('');
  await microtarefas(2);
  const paradasAntes = comandosIguais('casca_tutor_parar');

  assert.equal(
    (await desk.health()).isCompacting,
    true,
    'compactions.current armado pelo begin() manual aparece no snapshot e no health',
  );
  assert.deepEqual(
    await desk.languageRelink(),
    {relinked: false, busy: true},
    'a compactação manual ocupa a religação (isTurnActive inclui snapshot().compacting)',
  );
  assert.equal(comandosIguais('casca_tutor_parar'), paradasAntes, 'ocupada não derruba a ponte');

  emitirSse('session.compaction.ended', {sessionID: 'ses_compact', reason: 'manual', text: 'Resumo manual.'});
  assert.deepEqual(await promessa, {summary: 'Resumo manual.', tokensBefore: 0});
  assert.equal((await desk.health()).isCompacting, false, 'o fim do manual desarma a espera');
  assert.deepEqual(await desk.languageRelink(), {relinked: true}, 'sem compactação armada a ponte ociosa religa');
});
