// @ts-check
/* Envio do `/compact` como a fiel (`opencode-compaction.cjs:129-144` e
   `tutor-session-ipc.cjs:132-139`): compactação concorrente recusa com
   `opencode.compact.busy` antes do POST; falha de transporte vira
   `err.opencode.unreachable` com incerteza; o corpo leva `{id: msg_…,
   delivery: 'steer'}`; o `pi-compact` devolve `tokensBefore: 0`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {createI18n, message, parseMessage} from '../casca-real/src/i18n.mjs';

const catalogo = (/** @type {string} */ idioma) => JSON.parse(
  fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'),
);
const i18n = createI18n({catalogs: {'pt-BR': catalogo('pt-BR'), en: catalogo('en')}});
const texto = (/** @type {'pt-BR' | 'en'} */ idioma, /** @type {string} */ mensagem) => {
  i18n.setLanguage(idioma);
  return i18n.text(mensagem);
};

const OCUPADA = message('opencode.compact.busy');
const INALCANCAVEL = message('err.opencode.unreachable');
const ACEITA = {status: 200, payload: {data: {type: 'compaction', id: 'msg_c', sessionID: 'ses_compact'}}};

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{estudo: Map<string, string>, eventos: Map<string, (carga: any) => void>, http: any[], logs: string[], compactar: () => any, mensagens: any[], erroTransporteCompact: unknown}} */
let cena;

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-compactacao-envio', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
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
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_compact'}}};
      if (metodo === 'GET' && rota === '/api/model') {
        return {status: 200, payload: {data: [{id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}}]}};
      }
      if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: cena.mensagens}};
      if (metodo === 'POST' && rota.endsWith('/compact')) {
        if (cena.erroTransporteCompact !== null) throw cena.erroTransporteCompact;
        return cena.compactar();
      }
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      return {status: 404, payload: null};
    }
    return undefined;
  },
};

/** @param {string} sufixo */
async function carregarApp(sufixo) {
  cena = {estudo: new Map(), eventos: new Map(), http: [], logs: [], compactar: () => ACEITA, mensagens: [], erroTransporteCompact: null};
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?compactacao-envio-${sufixo}`);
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

const postsCompact = () => cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/compact'));

/** Relógio fake só para `setTimeout`: o timer de 240 s nunca segura o teste. */
function relogioFake(/** @type {any} */ t) {
  t.mock.timers.enable({apis: ['setTimeout']});
  t.after(() => t.mock.timers.reset());
}

test('compact: concorrência recusa com opencode.compact.busy antes do POST e preserva a primeira espera', async (t) => {
  const {desk} = await carregarApp('ocupada');
  relogioFake(t);
  const primeira = desk.compact('');
  await microtarefas(2);
  assert.equal(postsCompact().length, 1, 'o primeiro POST já saiu');
  await assert.rejects(() => desk.compact(''), (/** @type {any} */ erro) => {
    assert.equal(erro.message, OCUPADA);
    assert.deepEqual(parseMessage(erro.message), {key: 'opencode.compact.busy', args: {}});
    assert.equal(erro.notSent, true);
    assert.equal(erro.uncertain, undefined);
    assert.equal(erro.status, undefined);
    return true;
  });
  assert.equal(postsCompact().length, 1, 'a compactação concorrente não faz POST');
  assert.equal(texto('pt-BR', OCUPADA), 'O OpenCode já está compactando esta sessão.');
  assert.equal(texto('en', OCUPADA), 'OpenCode is already compacting this session.');
  emitirSse('session.compaction.ended', {sessionID: 'ses_compact', reason: 'manual', text: 'Resumo da primeira.'});
  assert.deepEqual(await primeira, {summary: 'Resumo da primeira.', tokensBefore: 0});
  const proxima = desk.compact('');
  await microtarefas(2);
  assert.equal(postsCompact().length, 2, 'o fim da primeira libera a próxima compactação');
  emitirSse('session.compaction.ended', {sessionID: 'ses_compact', reason: 'manual', text: 'Resumo da próxima.'});
  assert.deepEqual(await proxima, {summary: 'Resumo da próxima.', tokensBefore: 0});
});

test('compact: falha de transporte no POST vira err.opencode.unreachable com incerteza, sem reenvio', async (t) => {
  const {desk} = await carregarApp('transporte');
  relogioFake(t);
  cena.erroTransporteCompact = 'casca_tutor_http: recebido POST /api/session/ses_local_1/compact (Connection refused (os error 61)); esperado o OpenCode respondendo em http://127.0.0.1:54321.';
  await assert.rejects(() => desk.compact(''), (/** @type {any} */ erro) => {
    assert.equal(erro.message, INALCANCAVEL);
    assert.deepEqual(parseMessage(erro.message), {key: 'err.opencode.unreachable', args: {}});
    assert.equal(erro.uncertain, true);
    assert.equal(erro.notSent, false);
    assert.equal(erro.timeout, false);
    assert.equal(erro.code, '');
    assert.equal(String(erro.message).includes('casca_tutor_http'), false, 'o erro cru do invoke não vaza');
    return true;
  });
  assert.equal(postsCompact().length, 1, 'falha de transporte não reenvia sozinha');
  assert.equal(texto('pt-BR', INALCANCAVEL), 'Não deu para falar com o programa do tutor agora. Pode ter chegado; nada será reenviado sozinho.');
  assert.equal(texto('en', INALCANCAVEL), 'Could not reach the tutor program right now. It may have arrived; nothing will be resent automatically.');
  cena.erroTransporteCompact = null;
  const proxima = desk.compact('');
  await microtarefas(2);
  assert.equal(postsCompact().length, 2, 'a espera foi abandonada e a compactação seguinte tenta de novo');
  emitirSse('session.compaction.ended', {sessionID: 'ses_compact', reason: 'manual', text: 'Resumo depois da queda.'});
  assert.deepEqual(await proxima, {summary: 'Resumo depois da queda.', tokensBefore: 0});
});

test('compact: corpo do POST é {id: msg_…, delivery: steer} como a fiel', async (t) => {
  const {desk} = await carregarApp('corpo');
  relogioFake(t);
  const promessa = desk.compact('instruções não vão no corpo');
  await microtarefas(2);
  const posts = postsCompact();
  assert.equal(posts.length, 1);
  const corpo = JSON.parse(posts[0].corpo);
  assert.deepEqual(Object.keys(corpo).sort(), ['delivery', 'id']);
  assert.equal(corpo.delivery, 'steer');
  assert.match(corpo.id, /^msg_[a-f0-9]{12}[A-Za-z0-9]{14}$/);
  emitirSse('session.compaction.ended', {sessionID: 'ses_compact', reason: 'manual', text: 'Resumo do corpo.'});
  assert.deepEqual(await promessa, {summary: 'Resumo do corpo.', tokensBefore: 0});
});

test('compact: pi-compact devolve tokensBefore 0 como a fiel, mesmo com uso medido e no timeout', async (t) => {
  const {desk} = await carregarApp('tokens');
  relogioFake(t);
  cena.mensagens = [{type: 'assistant', model: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}, tokens: {input: 900, output: 100, reasoning: 50, cache: {read: 25, write: 25}}}];
  const primeira = desk.compact('');
  await microtarefas(2);
  emitirSse('session.compaction.ended', {sessionID: 'ses_compact', reason: 'manual', text: 'Resumo com uso.'});
  assert.deepEqual(await primeira, {summary: 'Resumo com uso.', tokensBefore: 0});
  let resultado = /** @type {any} */ (null);
  const timeout = desk.compact('').then((/** @type {any} */ valor) => { resultado = valor; });
  await microtarefas(2);
  assert.equal(postsCompact().length, 2);
  t.mock.timers.tick(240000);
  await microtarefas(2);
  await timeout;
  assert.deepEqual(resultado, {summary: '', tokensBefore: 0});
});
