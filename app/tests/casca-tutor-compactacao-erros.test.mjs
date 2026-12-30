// @ts-check
/* Compactação manual do tutor (`desk.compact` em apoio-shim.mjs) sobre o
   `shim-boot`: recusa HTTP comprovada vira `err.opencode.refused`, resposta
   sem aceite e fora da recusa vira `err.opencode.unconfirmed`, a perda do SSE
   durante a espera vira `opencode.compact.lost` e o timeout de 240000 ms
   resolve em silêncio (`opencode-compaction.cjs:20,115,140,143-144`). O
   timeout usa o relógio fake do `node:test`, sem esperar 4 minutos. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {createI18n, message, parseMessage} from '../casca-real/src/i18n.mjs';
import {criarTradutorTutor} from '../casca-real/tutor-fake.mjs';
import {MSG_COMPACTACAO_FALHOU} from '../casca-real/tutor-falhas.mjs';

const catalogo = (/** @type {string} */ idioma) => JSON.parse(
  fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'),
);
const i18n = createI18n({catalogs: {'pt-BR': catalogo('pt-BR'), en: catalogo('en')}});
const texto = (/** @type {'pt-BR' | 'en'} */ idioma, /** @type {string} */ mensagem) => {
  i18n.setLanguage(idioma);
  return i18n.text(mensagem);
};

const RECUSADA = message('err.opencode.refused', {action: 'opencode.action.compact'});
const INCONFIRMADA = message('err.opencode.unconfirmed', {action: 'opencode.action.compact'});
const PERDIDA = message('opencode.compact.lost');
const ACEITA = {status: 200, payload: {data: {type: 'compaction', id: 'msg_c', sessionID: 'ses_compact'}}};

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{estudo: Map<string, string>, eventos: Map<string, (carga: any) => void>, http: any[], logs: string[], compactar: () => any}} */
let cena;

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-compactacao-erros', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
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
  cena = {estudo: new Map(), eventos: new Map(), http: [], logs: [], compactar: () => ACEITA};
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?compactacao-erros-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  await desk.connect();
  /* O Proxy do `window.desk` devolve stub para `then`; ele não pode ser o
     valor resolvido de uma função async (viraria thenable e penduraria). */
  return {desk};
}

function emitirSse(/** @type {string} */ tipo, /** @type {Record<string, unknown>} */ dados) {
  cena.eventos.get('casca-tutor-sse')?.({payload: {type: tipo, data: dados}});
}

function emitirFimSse() {
  cena.eventos.get('casca-tutor-sse-fim')?.({payload: null});
}

/** @param {number} [voltas] */
async function microtarefas(voltas = 1) {
  for (let i = 0; i < voltas; i += 1) await new Promise((resolver) => setImmediate(resolver));
}

const postsCompact = () => cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/compact'));

/** Relógio fake só para `setTimeout`: o timer de 240 s (e o antigo de 120 s)
 *  nunca segura o processo do teste; `reset` roda mesmo quando o caso falha. */
function relogioFake(/** @type {any} */ t) {
  t.mock.timers.enable({apis: ['setTimeout']});
  t.after(() => t.mock.timers.reset());
}

test('compact: recusa HTTP comprovada rejeita com err.opencode.refused, flags e libera a próxima', async (t) => {
  const {desk} = await carregarApp('recusa');
  relogioFake(t);
  /** @type {any[]} */
  const avisos = [];
  desk.onEvent((/** @type {any} */ e) => { if (e?.code !== 'OPENCODE_MCP_FAILED') avisos.push(e); });
  for (const status of [400, 401, 404, 409]) {
    cena.compactar = () => ({status, payload: null});
    await assert.rejects(() => desk.compact(''), (/** @type {any} */ erro) => {
      assert.equal(erro.message, RECUSADA);
      assert.deepEqual(parseMessage(erro.message), {key: 'err.opencode.refused', args: {action: 'opencode.action.compact'}});
      assert.equal(erro.notSent, true);
      assert.equal(erro.status, status);
      assert.equal(erro.uncertain, undefined);
      return true;
    });
  }
  assert.equal(avisos.length, 0, 'recusa HTTP não emite aviso no histórico');
  assert.equal(texto('pt-BR', RECUSADA), 'O tutor recusou a compactação. Nada foi enviado; tente de novo.');
  cena.compactar = () => ACEITA;
  const proxima = desk.compact('');
  await microtarefas();
  await microtarefas();
  assert.equal(postsCompact().length, 5, 'a recusa não deixa espera presa: o pedido seguinte chega ao POST');
  emitirSse('session.compaction.ended', {sessionID: 'ses_compact', reason: 'manual', text: 'Resumo depois da recusa.'});
  assert.deepEqual(await proxima, {summary: 'Resumo depois da recusa.', tokensBefore: 0});
});

test('compact: resposta sem aceite e status fora da recusa rejeita com err.opencode.unconfirmed, sem reenviar', async (t) => {
  const {desk} = await carregarApp('incerta');
  relogioFake(t);
  for (const resposta of [
    {status: 500, payload: null},
    {status: 503, payload: {data: {type: 'compaction'}}},
    {status: 202, payload: {data: {type: 'compaction'}}},
    {status: 200, payload: {data: {type: 'other'}}},
  ]) {
    const antes = postsCompact().length;
    cena.compactar = () => resposta;
    await assert.rejects(() => desk.compact(''), (/** @type {any} */ erro) => {
      assert.equal(erro.message, INCONFIRMADA);
      assert.deepEqual(parseMessage(erro.message), {key: 'err.opencode.unconfirmed', args: {action: 'opencode.action.compact'}});
      assert.equal(erro.uncertain, true);
      assert.equal(erro.notSent, false);
      assert.equal(erro.status, resposta.status);
      return true;
    });
    assert.equal(postsCompact().length, antes + 1, `HTTP ${resposta.status}: um único POST, sem reenvio automático`);
  }
  assert.equal(texto('pt-BR', INCONFIRMADA), 'Não deu para confirmar a compactação. Pode ter chegado ao tutor; nada será reenviado sozinho.');
});

test('compact: perda do SSE durante a espera rejeita com opencode.compact.lost e flags de incerteza', async (t) => {
  const {desk} = await carregarApp('perda');
  relogioFake(t);
  const promessa = desk.compact('');
  await microtarefas(2);
  assert.equal(postsCompact().length, 1, 'POST aceito antes da queda');
  assert.ok(cena.eventos.has('casca-tutor-sse-fim'), 'transporte escuta o fim do SSE');
  emitirFimSse();
  await assert.rejects(promessa, (/** @type {any} */ erro) => {
    assert.equal(erro.message, PERDIDA);
    assert.deepEqual(parseMessage(erro.message), {key: 'opencode.compact.lost', args: {}});
    assert.equal(erro.uncertain, true);
    assert.equal(erro.notSent, false);
    assert.equal(erro.status, undefined);
    return true;
  });
  assert.equal(texto('pt-BR', PERDIDA), 'A conexão com o OpenCode caiu durante a compactação.');
});

test('compact: timeout de 240000 ms resolve como a fiel (relógio fake) e libera a espera', async (t) => {
  const {desk} = await carregarApp('timeout');
  /** @type {any[]} */
  const avisos = [];
  desk.onEvent((/** @type {any} */ e) => { if (e?.code !== 'OPENCODE_MCP_FAILED') avisos.push(e); });
  relogioFake(t);
  let resultado = /** @type {any} */ (null);
  let erro = /** @type {any} */ (null);
  const promessa = desk.compact('').then(
    (/** @type {any} */ valor) => { resultado = valor; },
    (/** @type {any} */ falha) => { erro = falha; },
  );
  await microtarefas(2);
  assert.equal(postsCompact().length, 1, 'POST aceito e espera armada');
  t.mock.timers.tick(120000);
  await microtarefas();
  assert.equal(resultado, null, 'não estoura em 120 s');
  assert.equal(erro, null, 'não estoura em 120 s');
  t.mock.timers.tick(119999);
  await microtarefas();
  assert.equal(resultado, null, 'ainda pendente em 239999 ms');
  assert.equal(erro, null, 'ainda pendente em 239999 ms');
  t.mock.timers.tick(1);
  await microtarefas(2);
  await promessa;
  assert.equal(erro, null);
  assert.deepEqual(resultado, {summary: '', tokensBefore: 0});
  assert.equal(avisos.length, 0, 'timeout não emite aviso nem erro de compactação');
  cena.compactar = () => ACEITA;
  const proxima = desk.compact('');
  await microtarefas(2);
  emitirSse('session.compaction.ended', {sessionID: 'ses_compact', reason: 'manual', text: 'Resumo depois do timeout.'});
  assert.deepEqual(await proxima, {summary: 'Resumo depois do timeout.', tokensBefore: 0});
});

test('tradutor: compactação que falha rejeita a espera com a frase fiel e notSent false', async () => {
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'c'});
  const espera = tradutor.aguardarCompactacao();
  tradutor.receberSse('session.compaction.failed', {sessionID: 'ses_1', reason: 'manual', error: {message: 'falhou zzz'}});
  await assert.rejects(espera, (/** @type {any} */ erro) => {
    assert.equal(erro.message, MSG_COMPACTACAO_FALHOU);
    assert.equal(erro.notSent, false);
    assert.equal(String(erro.message).includes('falhou zzz'), false);
    return true;
  });
  assert.equal(eventos.some((e) => e.type === 'desk_error'), false, 'falha de pedido manual não vira aviso automático');
});
