// @ts-check
/* Diálogo do tutor principal e falha de transporte no prompt como a fiel:
   - `desk.respond` sem diálogo pendente recusa com `err.dialog.noPending`
     marcado pelo catálogo e o id recebido (`tutor-session-ipc.cjs:177-179`;
     `src/error-detail.mjs:30-50`; `pt-BR.json:755` / `en.json:755`; OpenCode
     auto-recusa permissão em `opencode-adapter.cjs:292,301-310` e nunca emite
     `extension_ui_request` para encher `pendingDialogs`
     (`tutor-bridge-host.cjs:80-81`); renderer `chat-dialogs.mjs:14` só loga);
   - falha de transporte no `prompt` principal RESOLVE `{sent:false,
     retryable:false, uncertain:true, error}` com `err.opencode.unreachable`
     marcado e marca a entrega como incerta (`tutor-prompt-host.cjs:167-183`,
     em especial :182; `opencode-http.cjs:60-69`; `opencode-delivery.cjs:99-106`). */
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

const MODELOS = [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
];

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{estudo: Map<string, string>, eventos: Map<string, (carga: any) => void>, http: any[], logs: string[], responder: (args: any) => any, promptar: (args: any) => any}} */
let cena;

function aceitarPrompt(/** @type {any} */ args) {
  const corpo = args?.corpo ? JSON.parse(args.corpo) : {};
  return {status: 200, payload: {data: {type: 'user', id: corpo.id || 'msg_u'}}};
}

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-dialogo-transporte-fiel', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
    }
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_gravar_estado') { cena.estadoJson = String(args?.estadoJson ?? '{}'); return null; }
    if (comando === 'casca_conversa_ler') return cena.conversas.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args.nome || '');
      cena.conversas.set(nome, String(args.texto || ''));
      return `/tmp/casca-teste-dialogo-transporte-fiel/conversations/${nome}`;
    }
    if (comando === 'casca_conversa_turno_remover') return cena.conversas.delete(`${String(args.nome || '')}.turn`);
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-dialogo-transporte-fiel/runtime/opencode-workspaces/${args.id}`;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_estudo_ler') return cena.estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { cena.gravacoes.push(String(args.nome)); cena.estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_lateral_listar' || comando === 'casca_lateral_antiga_ler') return [];
    if (comando === 'casca_lateral_ler') return null;
    if (comando === 'registrar_log') { cena.logs.push(String(args?.mensagem ?? '')); return null; }
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: 'ses_dialogo'}}};
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
      if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {providerID: 'opencode', id: 'deepseek-v4.1-flash-free'}}};
      if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
      if (metodo === 'PUT' && rota.startsWith('/api/experimental/')) return {status: 204, payload: null};
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      if (metodo === 'POST' && rota.includes('/permission/') && rota.endsWith('/reply')) return cena.responder(args);
      if (metodo === 'POST' && rota.endsWith('/prompt')) return cena.promptar(args);
      return {status: 404, payload: null};
    }
    return undefined;
  },
};

/** @param {string} sufixo */
async function carregarApp(sufixo) {
  cena = {
    estudo: new Map(), gravacoes: [], conversas: new Map(), estadoJson: null, eventos: new Map(), http: [], logs: [],
    responder: () => ({status: 204, payload: null}),
    promptar: aceitarPrompt,
  };
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?dialogo-transporte-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {desk};
}

const postsPermissao = (/** @type {string} */ id) => cena.http.filter(
  (a) => a.metodo === 'POST' && String(a.rota).includes(`/permission/${id}/reply`),
);

test('respond: sem diálogo pendente no OpenCode recusa com err.dialog.noPending do catálogo e não grava a loja', async () => {
  const {desk} = await carregarApp('respond');
  await desk.connect('id-respond');
  const lojaAntes = cena.estudo.get('tutor-sessoes.json');
  /* OpenCode nunca emite `extension_ui_request` (`tutor-bridge-host.cjs:80-81`;
     `opencode-adapter.cjs:292,301-310`): `pendingDialogs` fica vazio e
     `pi-response` recusa em `tutor-session-ipc.cjs:177-179` com
     `err.dialog.noPending` e `describeReceived(data?.id)`
     (`src/error-detail.mjs:30-50`; `pt-BR.json:755` / `en.json:755`). */
  cena.responder = () => ({status: 500, payload: {}});
  await assert.rejects(
    () => desk.respond({id: 'pedido-1', confirmed: true}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.dialog.noPending', args: {received: '"pedido-1"'}});
      assert.equal(texto('pt-BR', erro.message), 'Não há diálogo pendente para esta resposta: recebido o id "pedido-1".');
      assert.equal(texto('en', erro.message), 'There is no pending dialog for this answer: received id "pedido-1".');
      return true;
    },
  );
  assert.equal(postsPermissao('pedido-1').length, 0, 'sem pendente não tenta decision nem reply no servidor');

  cena.responder = () => ({status: 204, payload: null});
  await assert.rejects(
    () => desk.respond({id: 'pedido-1', confirmed: true}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.dialog.noPending', args: {received: '"pedido-1"'}});
      return true;
    },
  );
  await assert.rejects(
    () => desk.respond({id: 'pedido-2', cancelled: true}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.dialog.noPending', args: {received: '"pedido-2"'}});
      return true;
    },
  );
  assert.equal(postsPermissao('pedido-2').length, 0, 'cancelamento também recusa antes do servidor');
  assert.equal(cena.estudo.get('tutor-sessoes.json'), lojaAntes, 'respond não grava nada novo em tutor-sessoes.json');
});

test('prompt: falha de transporte resolve com err.opencode.unreachable marcado, incerta, persiste delivery no sidecar e não grava tutor-sessoes.json', async () => {
  const {desk} = await carregarApp('prompt');
  const legado = JSON.stringify({counter: 1, current: 'ses_legado', sessions: [{id: 'ses_legado', instruida: true}]});
  cena.estudo.set('tutor-sessoes.json', legado);
  await desk.connect('id-transporte');
  const gravacoesLojaAntes = cena.gravacoes.filter((nome) => nome === 'tutor-sessoes.json').length;
  cena.promptar = () => { throw {code: 'timeout', timeout: true}; };
  const envio = await desk.prompt({text: 'Pergunta incerta.', attemptId: 't-transporte'});
  /* Fiel `tutor-prompt-host.cjs:182` + `opencode-http.cjs:60-69` +
     `opencode-delivery.cjs:99-106`: resolve, não rejeita. */
  assert.deepEqual(envio, {
    sent: false,
    retryable: false,
    uncertain: true,
    error: message('err.opencode.unreachable'),
  });
  assert.deepEqual(parseMessage(envio.error), {key: 'err.opencode.unreachable', args: {}});
  assert.equal(texto('pt-BR', envio.error), 'Não deu para falar com o programa do tutor agora. Pode ter chegado; nada será reenviado sozinho.');
  assert.equal(texto('en', envio.error), 'Could not reach the tutor program right now. It may have arrived; nothing will be resent automatically.');
  assert.equal(cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/prompt')).length, 1, 'falha de transporte não reenvia sozinha');
  assert.equal((await desk.health()).isRunning, false, 'tradutor é liberado depois da falha');
  assert.deepEqual((await desk.health()).conversationStatus, {uncertain: true, invalid: false}, 'entrega incerta na conversa');
  const nome = String(JSON.parse(String(cena.estadoJson || '{}')).session || '').split('/').pop();
  const lado = JSON.parse(String(cena.conversas.get(`${nome}.turn`) || '{}'));
  assert.equal(lado.delivery?.status, 'uncertain', 'fase uncertain persistida no sidecar do turno');
  assert.equal(cena.estudo.get('tutor-sessoes.json'), legado, 'falha de transporte incerta não grava tutor-sessoes.json');
  assert.equal(
    cena.gravacoes.filter((nome) => nome === 'tutor-sessoes.json').length,
    gravacoesLojaAntes,
    'nenhum casca_estudo_gravar de tutor-sessoes.json na entrega incerta',
  );
  const proximo = await desk.prompt({text: 'Outra.', attemptId: 't-outra'});
  assert.equal(proximo.sent, false);
  assert.equal(proximo.retryable, false);
  assert.equal(proximo.uncertain, true);
  assert.equal(cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/prompt')).length, 1, 'conversa incerta não manda novo POST');
});
