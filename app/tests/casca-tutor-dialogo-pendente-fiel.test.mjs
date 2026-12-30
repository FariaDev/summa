// @ts-check
/* Diálogo pendente do tutor principal, reenvio com reply e falha antes do POST
   do prompt como a fiel 1.5.3:
   - `pendingDialogs` só enche com `extension_ui_request` de
     select/confirm/input/editor/question (`tutor-bridge-host.cjs:80-86`), sai em
     `agent_request_cancelled` (`:70`) e limpa em `stopBridge`/`parkBridge`
     (`:121,152`); o OpenCode auto-recusa permissão (`opencode-adapter.cjs:292`,
     `:301-310`) e nunca emite diálogo, então `pi-response` recusa com
     `err.dialog.noPending {received}` (`tutor-session-ipc.cjs:177-179`;
     `src/error-detail.mjs:30-50`; `pt-BR.json:755` / `en.json:755`);
   - `refusePermission` reenvia `{reply:'reject'}` só em HTTP 400
     (`opencode-adapter.cjs:306-308`);
   - `prompt` com falha de `connect()` antes do POST resolve com
     `{sent:false,retryable:true,error:error.message}` e passividade, sem
     incerteza (`tutor-prompt-host.cjs:167-177`, `:120,125,129`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';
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

const MODELOS = [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
];

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{estudo: Map<string, string>, eventos: Map<string, (carga: any) => void>, http: any[], logs: string[], erroSubir: unknown, statusPermissao: number | ((rota: string) => number), promptar: (args: any) => any}} */
let cena;

function aceitarPrompt(/** @type {any} */ args) {
  const corpo = args?.corpo ? JSON.parse(args.corpo) : {};
  return {status: 200, payload: {data: {type: 'user', id: corpo.id || 'msg_u'}}};
}

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-dialogo-pendente-fiel', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
    }
    if (comando === 'casca_tutor_subir') {
      if (cena.erroSubir) throw cena.erroSubir;
      return 'http://127.0.0.1:54321';
    }
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_gravar_estado') { cena.estadoJson = String(args?.estadoJson ?? '{}'); return null; }
    if (comando === 'casca_conversa_ler') return cena.conversas.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args.nome || '');
      cena.conversas.set(nome, String(args.texto || ''));
      return `/tmp/casca-teste-dialogo-pendente-fiel/conversations/${nome}`;
    }
    if (comando === 'casca_conversa_turno_remover') return cena.conversas.delete(`${String(args.nome || '')}.turn`);
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-dialogo-pendente-fiel/runtime/opencode-workspaces/${args.id}`;
    if (comando === 'casca_lateral_listar' || comando === 'casca_lateral_antiga_ler') return [];
    if (comando === 'casca_lateral_ler') return null;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_estudo_ler') return cena.estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { cena.estudo.set(args.nome, args.texto); return null; }
    if (comando === 'registrar_log') { cena.logs.push(String(args?.mensagem ?? '')); return null; }
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: 'ses_dialogo_pendente'}}};
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
      if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {providerID: 'opencode', id: 'deepseek-v4.1-flash-free'}}};
      if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
      if (metodo === 'PUT' && rota.startsWith('/api/experimental/')) return {status: 204, payload: null};
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      if (metodo === 'POST' && rota.includes('/permission/') && rota.endsWith('/reply')) {
        const status = typeof cena.statusPermissao === 'function' ? cena.statusPermissao(rota) : cena.statusPermissao;
        return {status, payload: status < 400 ? null : {}};
      }
      if (metodo === 'POST' && rota.endsWith('/prompt')) return cena.promptar(args);
      return {status: 404, payload: null};
    }
    return undefined;
  },
};

/** @param {string} sufixo */
async function carregarApp(sufixo) {
  cena = {
    estudo: new Map(), conversas: new Map(), estadoJson: null, eventos: new Map(), http: [], logs: [],
    erroSubir: null, statusPermissao: 204,
    promptar: aceitarPrompt,
  };
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?dialogo-pendente-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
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
  for (let volta = 0; volta < 500; volta += 1) {
    if (condicao()) return;
    await microtarefas(1);
  }
  throw Error(`esperava ${descricao}; não aconteceu em 500 voltas de microtarefa.`);
}

const postsPermissao = () => cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).includes('/permission/'));
const postsPrompt = () => cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/prompt'));
const postsPermissaoDo = (/** @type {string} */ id) => cena.http.filter(
  (a) => a.metodo === 'POST' && String(a.rota).includes(`/permission/${id}/reply`),
);

test('respond: sem diálogo pendente recusa com err.dialog.noPending do catálogo (received) e não chama o servidor nem grava a loja', async () => {
  const {desk} = await carregarApp('no-pendente');
  /** @type {any[]} */
  const eventos = [];
  desk.onEvent((/** @type {any} */ evento) => eventos.push(evento));
  await desk.connect('id-sem-pendente');
  const lojaAntes = cena.estudo.get('tutor-sessoes.json');
  /** @type {Array<[any, string]>} */
  const casos = [
    [{id: 'pedido-1', confirmed: true}, '"pedido-1"'],
    [undefined, 'undefined'],
    [{id: 42}, '42'],
    [{id: {a: 1, b: 2}}, '{a, b}'],
  ];
  for (const [pedido, recebido] of casos) {
    await assert.rejects(
      () => desk.respond(pedido),
      (/** @type {any} */ erro) => {
        /* Fiel `tutor-session-ipc.cjs:177-179` + `src/error-detail.mjs:30-50`
           + `pt-BR.json:755` / `en.json:755`. */
        assert.deepEqual(parseMessage(erro.message), {key: 'err.dialog.noPending', args: {received: recebido}});
        assert.equal(texto('pt-BR', erro.message), `Não há diálogo pendente para esta resposta: recebido o id ${recebido}.`);
        assert.equal(texto('en', erro.message), `There is no pending dialog for this answer: received id ${recebido}.`);
        return true;
      },
    );
  }
  assert.equal(postsPermissao().length, 0, 'respond sem pendente não faz POST /permission');
  assert.equal(cena.estudo.get('tutor-sessoes.json'), lojaAntes, 'respond não grava nada em tutor-sessoes.json');

  /* OpenCode: `permission.asked` vira auto-recusa (`opencode-adapter.cjs:292,301-310`),
     nunca `extension_ui_request` (`tutor-bridge-host.cjs:80-81`). */
  cena.statusPermissao = 204;
  emitirSse('permission.asked', {sessionID: 'ses_dialogo_pendente', id: 'perm_auto', action: 'read', resources: ['/fora/x.pdf']});
  await esperarPor(() => postsPermissao().length === 1, 'POST de auto-recusa da permissão');
  assert.deepEqual(JSON.parse(postsPermissao()[0].corpo), {decision: 'reject'});
  assert.equal(eventos.some((e) => e.type === 'extension_ui_request'), false, 'OpenCode auto-recusa: nunca emite diálogo');
  assert.ok(eventos.some((e) => e.type === 'desk_warn' && e.code === 'OPENCODE_PERMISSION_REFUSED'));
  const antes = postsPermissao().length;
  await assert.rejects(
    () => desk.respond({id: 'perm_auto', confirmed: true}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.dialog.noPending', args: {received: '"perm_auto"'}});
      return true;
    },
  );
  assert.equal(postsPermissao().length, antes, 'o id auto-recusado também não vira diálogo pendente');
  assert.equal(cena.estudo.get('tutor-sessoes.json'), lojaAntes, 'a auto-recusa e a recusa do respond não gravam a loja');
});

test('permission auto-recusada: decision reject e reply reject só em HTTP 400, como refusePermission', async () => {
  const {desk} = await carregarApp('auto-recusa-400');
  /** @type {any[]} */
  const eventos = [];
  desk.onEvent((/** @type {any} */ evento) => eventos.push(evento));
  await desk.connect('id-auto-recusa');

  let respostas = [500];
  cena.statusPermissao = () => respostas.shift() ?? 204;
  emitirSse('permission.asked', {sessionID: 'ses_dialogo_pendente', id: 'perm_500', action: 'bash'});
  await esperarPor(() => postsPermissaoDo('perm_500').length === 1, 'POST decision do 500');
  await microtarefas(6);
  assert.equal(postsPermissaoDo('perm_500').length, 1, '500 não reenvia com reply');
  assert.deepEqual(JSON.parse(postsPermissaoDo('perm_500')[0].corpo), {decision: 'reject'});

  respostas = [400, 204];
  emitirSse('permission.asked', {sessionID: 'ses_dialogo_pendente', id: 'perm_400', action: 'bash'});
  await esperarPor(() => postsPermissaoDo('perm_400').length === 2, 'POST decision e reply do 400');
  /* Fiel `opencode-adapter.cjs:306-308`: `decision: 'reject'` e, só no 400,
     `{reply: 'reject'}`. */
  assert.deepEqual(JSON.parse(postsPermissaoDo('perm_400')[0].corpo), {decision: 'reject'});
  assert.deepEqual(JSON.parse(postsPermissaoDo('perm_400')[1].corpo), {reply: 'reject'});
  await microtarefas(6);
  assert.equal(postsPermissaoDo('perm_400').length, 2, '400 reenvia uma vez só');

  respostas = [204];
  emitirSse('permission.asked', {sessionID: 'ses_dialogo_pendente', id: 'perm_204', action: 'bash'});
  await esperarPor(() => postsPermissaoDo('perm_204').length === 1, 'POST decision do 204');
  await microtarefas(6);
  assert.equal(postsPermissaoDo('perm_204').length, 1, '204 não reenvia com reply');
  assert.equal(eventos.filter((e) => e.type === 'desk_warn' && e.code === 'OPENCODE_PERMISSION_REFUSED').length, 3);
});

test('respond do tutor principal: HTTP 500 não manda segunda resposta; HTTP 400 manda exatamente uma {reply: reject}', async () => {
  /** @type {Array<{rota: string, corpo: any}>} */
  const posts = [];
  /** @type {number[]} */
  let respostas = [500];
  const pendentes = new Set(['perm_respond']);
  const metodos = criarMetodosTutor({
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => async () => ({}),
    garantirTutor: async () => {},
    tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
      if (metodo === 'POST' && rota.includes('/permission/') && rota.endsWith('/reply')) {
        posts.push({rota, corpo});
        const status = respostas.shift() ?? 204;
        return {status, payload: status < 400 ? null : {}};
      }
      return {status: 200, payload: {}};
    },
    lerCatalogoTutor: async () => [],
    selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {},
    niveisTutor: () => [],
    estadoTutor: () => ({}),
    usoTutor: async () => null,
    metaTutor: () => ({}),
    tradutorTutor: {},
    emitirParaRenderer: () => {},
    invoke: async () => null,
    tutorBinario: () => '',
    dirCasca: () => '/tmp/casca',
    sessaoAtualTutor: async () => ({id: 'ses_local_1', nativeSessionId: 'ses_respond'}),
    trocarSessaoAtual: () => {},
    capasDeSessao: () => [],
    dialogosPendentes: pendentes,
  });

  await assert.rejects(
    () => metodos.respond({id: 'perm_respond', cancelled: true}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.dialog.notAccepted', args: {}});
      return true;
    },
  );
  assert.equal(posts.length, 1, '500 não manda segunda resposta');
  assert.deepEqual(posts[0].corpo, {decision: 'reject'});
  assert.equal(pendentes.has('perm_respond'), true, 'recusa não apaga o pendente');

  respostas = [400, 204];
  assert.deepEqual(await metodos.respond({id: 'perm_respond', cancelled: true}), {ok: true});
  assert.equal(posts.length, 3, '400 manda a decision e exatamente uma resposta de reserva');
  assert.deepEqual(posts[1].corpo, {decision: 'reject'});
  assert.deepEqual(posts[2].corpo, {reply: 'reject'});
  assert.equal(pendentes.has('perm_respond'), false, 'aceite apaga o pendente');
});

test('prompt: falha de garantirTutor antes do POST resolve retryable true com error.message, sem incerteza e sem gravar a loja', async () => {
  const {desk} = await carregarApp('prompt-conexao');
  cena.erroSubir = new Error('casca_tutor_subir: binário do OpenCode ausente');
  const semSessao = await desk.prompt({text: 'Primeira tentativa.', attemptId: 't-conexao-1'});
  /* Fiel `tutor-prompt-host.cjs:176-177`: falha do `connect` devolve
     `{sent:false,retryable:true,error:error.message}`, sem incerteza. */
  assert.deepEqual(semSessao, {sent: false, retryable: true, error: 'casca_tutor_subir: binário do OpenCode ausente'});
  assert.equal(Object.hasOwn(semSessao, 'uncertain'), false, 'falha antes do POST não marca incerteza');
  assert.equal(cena.estudo.get('tutor-sessoes.json'), undefined, 'falha de conexão antes do POST não grava sessão nova');
  assert.equal(postsPrompt().length, 0, 'não chega ao POST /prompt');

  cena.erroSubir = null;
  await desk.connect('id-conexao');
  const lojaAntes = cena.estudo.get('tutor-sessoes.json');
  const falhaMarcada = Object.assign(Error(message('err.opencode.recordMissing')), {code: 'ENOENT'});
  cena.erroSubir = falhaMarcada;
  const comSessao = await desk.prompt({text: 'Outra tentativa.', attemptId: 't-conexao-2'});
  assert.deepEqual(comSessao, {sent: false, retryable: true, error: falhaMarcada.message});
  assert.equal(Object.hasOwn(comSessao, 'uncertain'), false);
  assert.equal(postsPrompt().length, 0, 'continua sem POST /prompt');
  assert.equal(cena.estudo.get('tutor-sessoes.json'), lojaAntes, 'a loja fica idêntica');
  assert.equal((await desk.health()).isRunning, false, 'o envio não fica preso no tradutor');
});
