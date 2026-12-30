// @ts-check
/* Quem pergunta no instante em que a conversa abre: a abertura não espera a
   folga das ferramentas, mas a primeira pergunta só sai quando a lista delas
   já apareceu (250 ms depois de conectar, o `waitMesaMcp` da 1.5.3). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';

const MODELOS = [{id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}}];
const MENSAGENS = [{type: 'assistant', model: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}, tokens: {input: 900, output: 100, reasoning: 50, cache: {read: 25, write: 25}}}];
const ACEITA_COMPACTACAO = {status: 200, payload: {data: {type: 'compaction', id: 'msg_c', sessionID: 'ses_logo'}}};

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{estudo: Map<string, string>, eventos: Map<string, (carga: any) => void>, http: any[], logs: string[], mensagens: any[], compactar: () => any, promptar: (args: any) => any}} */
let cena;
/** Quando o servidor disse pela primeira vez que as ferramentas conectaram. */
let conectadoEm = 0;

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-pergunta-logo', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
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
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_logo'}}};
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
      if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: cena.mensagens}};
      if (metodo === 'POST' && rota.endsWith('/compact')) return cena.compactar();
      if (metodo === 'POST' && rota.endsWith('/prompt')) return cena.promptar(args);
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) { conectadoEm ||= performance.now(); return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}}; }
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

test('a pergunta feita logo ao abrir chega com as ferramentas prontas', async () => {
  const LISTA_APARECE_MS = 240;
  cena = {
    estudo: new Map(), eventos: new Map(), http: [], logs: [], mensagens: MENSAGENS,
    compactar: () => ACEITA_COMPACTACAO,
    promptar: (args) => { pergunta = {em: performance.now(), prontas: performance.now() - conectadoEm >= LISTA_APARECE_MS}; return aceitarPrompt(args); },
  };
  /** @type {{em: number, prontas: boolean} | null} */
  let pergunta = null;
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import('../casca-real/shim-boot.mjs?pergunta-logo');
  const desk = globalThis.window.desk;
  await desk.init();
  await desk.connect();
  assert.ok(conectadoEm > 0, 'a abertura conferiu as ferramentas');
  assert.ok(performance.now() - conectadoEm < 200, 'a conversa abriu sem esperar a folga');
  assert.deepEqual(await desk.prompt({text: 'Perguntei na hora.', attemptId: 't-logo'}), {streaming: true});
  assert.equal(pergunta?.prontas, true, 'a pergunta saiu antes de a lista de ferramentas aparecer');
  assert.equal(cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/prompt')).length, 1);
});
