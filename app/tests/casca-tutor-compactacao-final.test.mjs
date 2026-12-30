// @ts-check
/* Fatia final tutor-compactacao: (A4) timeout de 240000 ms contado desde o
   `begin()` antes do POST e frases de compactação do catálogo com o
   `action` literal da fiel; (A5) mensagens antigas de falha e o aviso de
   permissão recusada como mensagens marcadas traduzidas em pt-BR e en; (A34)
   `session.error` de recusa de modelo percorre o mesmo caminho do
   `execution.failed` fiel, com o flush das partes antes da marca. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {createI18n, message, parseMessage} from '../casca-real/src/i18n.mjs';
import {criarTradutorTutor} from '../casca-real/tutor-fake.mjs';
import {
  MSG_COMPACTACAO_FALHOU, MSG_COMPACTACAO_INCONFIRMADA, MSG_COMPACTACAO_OCUPADA,
  MSG_COMPACTACAO_PERDIDA, MSG_COMPACTACAO_RECUSADA, MSG_COMPACTADA,
  MSG_MODELO_ESCOLHA, MSG_MODELO_INDISPONIVEL, MSG_MODELO_TROCADO,
  MSG_PERMISSAO_RECUSADA, MSG_PROVEDOR_FALHOU, MSG_TURNO_FALHOU, mensagemRecusaConta,
} from '../casca-real/tutor-falhas.mjs';
import {INVALID_GRANT_400, MODEL_NOT_FOUND_400} from '../testes-fakes/fake-opencode.mjs';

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
const ACEITA = {status: 200, payload: {data: {type: 'compaction', id: 'msg_c', sessionID: 'ses_final'}}};

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{estudo: Map<string, string>, eventos: Map<string, (carga: any) => void>, http: any[], compactar: () => any}} */
let cena;

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-compactacao-final', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
    }
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-tutor-pasta/${args.id}`;
    if (comando === 'casca_estudo_ler') return cena.estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { cena.estudo.set(args.nome, args.texto); return null; }
    if (comando === 'registrar_log') return null;
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_final'}}};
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
  cena = {estudo: new Map(), eventos: new Map(), http: [], compactar: () => ACEITA};
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?compactacao-final-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  await desk.connect();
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

/** Relógio fake só para `setTimeout`: o timer de 240 s nunca segura o teste. */
function relogioFake(/** @type {any} */ t) {
  t.mock.timers.enable({apis: ['setTimeout']});
  t.after(() => t.mock.timers.reset());
}

test('compact: timeout de 240000 ms conta desde o begin antes do POST e resolve pendente como a fiel', async (t) => {
  const {desk} = await carregarApp('timeout-begin');
  relogioFake(t);
  /** @type {any[]} */
  const avisos = [];
  desk.onEvent((/** @type {any} */ e) => { if (e?.code !== 'OPENCODE_MCP_FAILED') avisos.push(e); });
  let resolver = (/** @type {any} */ _resposta) => {};
  const respostaPendente = new Promise((resolverPromessa) => { resolver = resolverPromessa; });
  cena.compactar = () => respostaPendente;
  let resultado = /** @type {any} */ (null);
  let erro = /** @type {any} */ (null);
  const promessa = desk.compact('').then(
    (/** @type {any} */ valor) => { resultado = valor; },
    (/** @type {any} */ falha) => { erro = falha; },
  );
  await microtarefas(2);
  assert.equal(postsCompact().length, 1, 'POST /compact pendente');
  assert.equal(resultado, null);
  /* Deltas que chegam enquanto o POST ainda não voltou entram na espera
     manual, como o `begin()` antes do POST em `opencode-compaction.cjs:132-135`. */
  emitirSse('session.compaction.delta', {sessionID: 'ses_final', reason: 'manual', text: 'Resumo '});
  emitirSse('session.compaction.delta', {sessionID: 'ses_final', reason: 'manual', text: 'parcial.'});
  t.mock.timers.tick(239999);
  await microtarefas();
  assert.equal(resultado, null, 'ainda pendente em 239999 ms desde o begin');
  assert.equal(erro, null);
  t.mock.timers.tick(1);
  await microtarefas();
  assert.equal(resultado, null, 'POST ainda pendente: o timeout só solta o waiter');
  resolver(ACEITA);
  await microtarefas(3);
  assert.equal(erro, null);
  assert.deepEqual(resultado, {summary: 'Resumo parcial.', tokensBefore: 0});
  await promessa;
  /* O timeout encerrou o waiter (current nulo), então o `ended` tardio é da
     compactação automática e emite o aviso discreto, como `onAuto` fiel. */
  assert.equal(avisos.length, 0, 'timeout não emite aviso na hora');
  emitirSse('session.compaction.ended', {sessionID: 'ses_final', reason: 'manual', text: 'Resumo tardio.'});
  const aviso = avisos.find((e) => e.type === 'desk_warn' && e.code === 'OPENCODE_COMPACTED');
  assert.ok(aviso, 'fim tardio depois do timeout vira aviso da automática');
  assert.equal(aviso.message, MSG_COMPACTADA);
});

test('compact: mensagens de perda, recusa, incerteza, ocupada e falha traduzem em pt-BR e en, com a ação por extenso', async (t) => {
  assert.equal(texto('pt-BR', RECUSADA), 'O tutor recusou a compactação. Nada foi enviado; tente de novo.');
  assert.equal(texto('en', RECUSADA), 'The tutor refused the compaction. Nothing was sent; try again.');
  assert.equal(texto('pt-BR', INCONFIRMADA), 'Não deu para confirmar a compactação. Pode ter chegado ao tutor; nada será reenviado sozinho.');
  assert.equal(texto('en', INCONFIRMADA), 'Could not confirm the compaction. It may have reached the tutor; nothing will be resent automatically.');
  assert.equal(texto('pt-BR', PERDIDA), 'A conexão com o OpenCode caiu durante a compactação.');
  assert.equal(texto('en', PERDIDA), 'The connection to OpenCode dropped during compaction.');
  assert.equal(texto('pt-BR', MSG_COMPACTACAO_OCUPADA), 'O OpenCode já está compactando esta sessão.');
  assert.equal(texto('en', MSG_COMPACTACAO_OCUPADA), 'OpenCode is already compacting this session.');
  assert.equal(texto('pt-BR', MSG_COMPACTACAO_FALHOU), 'O OpenCode não conseguiu compactar o contexto. Abra uma nova sessão para continuar.');
  assert.equal(texto('en', MSG_COMPACTACAO_FALHOU), 'OpenCode could not compact the context. Start a new session to continue.');
  assert.equal(texto('pt-BR', MSG_COMPACTADA), 'A sessão foi resumida para caber no contexto.');
  assert.equal(texto('en', MSG_COMPACTADA), 'The session was summarized to fit the context.');
  assert.deepEqual(parseMessage(RECUSADA), {key: 'err.opencode.refused', args: {action: 'opencode.action.compact'}});
  assert.deepEqual(parseMessage(INCONFIRMADA), {key: 'err.opencode.unconfirmed', args: {action: 'opencode.action.compact'}});

  const {desk} = await carregarApp('mensagens');
  relogioFake(t);
  cena.compactar = () => ({status: 409, payload: null});
  await assert.rejects(() => desk.compact(''), (/** @type {any} */ erro) => {
    assert.equal(erro.message, MSG_COMPACTACAO_RECUSADA);
    assert.equal(texto('pt-BR', erro.message), texto('pt-BR', RECUSADA));
    assert.equal(texto('en', erro.message), texto('en', RECUSADA));
    assert.equal(erro.notSent, true);
    assert.equal(erro.status, 409);
    return true;
  });
  cena.compactar = () => ({status: 503, payload: null});
  await assert.rejects(() => desk.compact(''), (/** @type {any} */ erro) => {
    assert.equal(erro.message, MSG_COMPACTACAO_INCONFIRMADA);
    assert.equal(texto('en', erro.message), texto('en', INCONFIRMADA));
    assert.equal(erro.uncertain, true);
    assert.equal(erro.notSent, false);
    assert.equal(erro.status, 503);
    return true;
  });
  cena.compactar = () => ACEITA;
  const promessa = desk.compact('');
  await microtarefas(2);
  emitirFimSse();
  await assert.rejects(promessa, (/** @type {any} */ erro) => {
    assert.equal(erro.message, MSG_COMPACTACAO_PERDIDA);
    assert.equal(texto('pt-BR', erro.message), texto('pt-BR', PERDIDA));
    assert.equal(texto('en', erro.message), texto('en', PERDIDA));
    assert.equal(erro.uncertain, true);
    assert.equal(erro.notSent, false);
    return true;
  });
});

test('falhas: mensagens antigas e aviso de permissão recusada saem marcadas e traduzem em pt-BR e en', () => {
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'c'});
  tradutor.abrirTurno('run-falhas-antigas', 'xai/grok-4.7');
  tradutor.receberSse('session.execution.failed', {sessionID: 'ses_1', error: {message: 'quota exceeded'}});
  const generico = eventos.find((e) => e.type === 'desk_error');
  assert.equal(generico?.message, MSG_PROVEDOR_FALHOU);
  assert.equal(texto('pt-BR', generico.message), 'O tutor não respondeu. Envie de novo ou escolha outro modelo.');
  assert.equal(texto('en', generico.message), 'The tutor did not answer. Send again or pick another model.');

  const eventosSemDetalhe = [];
  const tradutorSemDetalhe = criarTradutorTutor({emitir: (e) => eventosSemDetalhe.push(e), conversationId: 'c'});
  tradutorSemDetalhe.abrirTurno('run-sem-detalhe', '');
  tradutorSemDetalhe.receberSse('session.execution.failed', {sessionID: 'ses_1', error: {}});
  const turno = eventosSemDetalhe.find((e) => e.type === 'desk_error');
  assert.equal(turno?.message, MSG_TURNO_FALHOU);
  assert.equal(texto('pt-BR', turno.message), 'O tutor não terminou a resposta. Envie de novo.');
  assert.equal(texto('en', turno.message), 'The tutor did not finish the answer. Send again.');

  const eventosConta = [];
  const tradutorConta = criarTradutorTutor({emitir: (e) => eventosConta.push(e), conversationId: 'c'});
  tradutorConta.abrirTurno('run-conta-final', 'xai/grok-4.7');
  tradutorConta.receberSse('session.execution.failed', {sessionID: 'ses_1', error: INVALID_GRANT_400});
  const marcaConta = eventosConta.find((e) => e.type === 'turn_mark');
  assert.equal(marcaConta?.message, mensagemRecusaConta('xai/grok-4.7'));
  assert.equal(texto('pt-BR', marcaConta.message), 'Reconecte o Grok em Configurações → Tutor e envie de novo.');
  assert.equal(texto('en', marcaConta.message), 'Reconnect Grok in Settings → Tutor, then send again.');

  const modelos = [
    [MSG_MODELO_INDISPONIVEL, 'Modelo indisponível.', 'Model unavailable.'],
    [MSG_MODELO_TROCADO, 'Modelo indisponível; voltou para o padrão. Envie de novo.', 'Model unavailable; switched to the default. Send again.'],
    [MSG_MODELO_ESCOLHA, 'Modelo indisponível; escolha outro.', 'Model unavailable; choose another.'],
  ];
  for (const [mensagem, pt, en] of modelos) {
    assert.equal(texto('pt-BR', mensagem), pt);
    assert.equal(texto('en', mensagem), en);
  }

  assert.equal(MSG_PERMISSAO_RECUSADA, '\uE000opencode.permission.refused');
  assert.equal(texto('pt-BR', MSG_PERMISSAO_RECUSADA), 'O OpenCode pediu uma permissão inesperada; a chamada foi recusada.');
  assert.equal(texto('en', MSG_PERMISSAO_RECUSADA), 'OpenCode asked for an unexpected permission; the call was refused.');

  const eventosPermissao = [];
  const tradutorPermissao = criarTradutorTutor({emitir: (e) => eventosPermissao.push(e), conversationId: 'c'});
  tradutorPermissao.abrirTurno('run-permissao-final', '');
  tradutorPermissao.receberSse('permission.asked', {sessionID: 'ses_1', id: 'perm_final', action: 'read', resources: ['/fora/x.pdf']});
  tradutorPermissao.receberSse('session.error', {sessionID: 'ses_1', error: {message: 'algo interno'}});
  const avisoPermissao = eventosPermissao.find((e) => e.type === 'desk_warn' && e.code === 'OPENCODE_PERMISSION_REFUSED');
  assert.equal(avisoPermissao?.message, MSG_PERMISSAO_RECUSADA);
  const erroPermissao = eventosPermissao.find((e) => e.type === 'desk_error');
  assert.equal(erroPermissao?.message, MSG_PERMISSAO_RECUSADA);
  assert.equal(texto('en', erroPermissao.message), 'OpenCode asked for an unexpected permission; the call was refused.');
});

test('tradutor: session.error de recusa de modelo segue execution.failed com flush antes da marca (pt-BR e en)', () => {
  for (const evento of ['session.error', 'session.execution.failed']) {
    /** @type {Array<Record<string, any>>} */
    const eventos = [];
    /** @type {Array<{turnKey: string, model: string}>} */
    const recusas = [];
    /** @type {string[]} */
    const logs = [];
    const tradutor = criarTradutorTutor({
      emitir: (e) => eventos.push(e), conversationId: 'c',
      aoRecusarModelo: (info) => recusas.push(info),
      aoRegistrarLog: (linha) => logs.push(linha),
    });
    tradutor.abrirTurno('run-ses-final', 'openai/gpt-6.2-astra');
    tradutor.receberSse('session.step.started', {sessionID: 'ses_1', assistantMessageID: 'msg_a1'});
    tradutor.receberSse('session.text.delta', {sessionID: 'ses_1', assistantMessageID: 'msg_a1', delta: 'Parcial '});
    tradutor.receberSse(evento, {sessionID: 'ses_1', error: MODEL_NOT_FOUND_400});

    const fimMensagem = eventos.findIndex((e) => e.type === 'message_end');
    const marca = eventos.findIndex((e) => e.type === 'turn_mark');
    const liquidado = eventos.findIndex((e) => e.type === 'agent_settled');
    assert.ok(fimMensagem >= 0, `${evento}: flush emite message_end`);
    assert.ok(marca > fimMensagem, `${evento}: o flush vem antes da marca como o execution() fiel`);
    assert.ok(liquidado > marca, `${evento}: agent_settled fecha depois da marca`);
    assert.equal(eventos.some((e) => e.type === 'desk_error'), false, `${evento}: recusa de modelo não vira erro cru`);
    const mensagemFim = eventos[fimMensagem].message;
    assert.equal(mensagemFim.content.find((/** @type {any} */ p) => p.type === 'text')?.text, 'Parcial ', 'o texto parcial fecha no flush');
    const marcaEvento = eventos.find((e) => e.type === 'turn_mark');
    assert.equal(marcaEvento?.message, MSG_MODELO_INDISPONIVEL);
    assert.equal(texto('pt-BR', marcaEvento.message), 'Modelo indisponível.');
    assert.equal(texto('en', marcaEvento.message), 'Model unavailable.');
    assert.deepEqual(recusas, [{turnKey: 'run-ses-final', model: 'openai/gpt-6.2-astra'}]);
    assert.ok(logs.some((linha) => linha.startsWith('erro do provedor:') && linha.includes('model_not_found')));
    assert.equal(eventos.at(-1)?.type, 'agent_settled');
    assert.equal(eventos.at(-1)?.isError, true);
  }
});
