// @ts-check
/* A conversa nova (principal e lateral) nasce com o modelo e o esforço da
   conversa aberta, lidos do descritor dela mesmo antes de a tela os pedir; e o
   esforço do modelo padrão não passa para outro modelo. Tudo pelo shim real. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';

const modelo = (/** @type {string} */ id, /** @type {string[]} */ variantes) => ({
  id, providerID: 'opencode', name: id, capabilities: {input: ['text', 'image']},
  variants: variantes.map((v) => ({id: v})), cost: [{input: 0, output: 0}], limit: {context: 200000},
});
const CATALOGO = [modelo('modelo-um', ['low', 'high']), modelo('modelo-dois', ['low', 'high']), modelo('modelo-tres', [])];
const ponte = /** @type {any} */ (globalThis).__TAURI_INTERNALS__;
const original = ponte.invoke;
ponte.invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => (
  comando === 'casca_tutor_http' && args.metodo === 'GET' && args.rota.startsWith('/api/model')
    ? {status: 200, payload: {data: CATALOGO}}
    : original(comando, args));

/* Duas conversas já no disco, cada uma com o seu modelo. */
const ID = {comEsforco: '11111111-1111-4111-8111-111111111111', semEsforco: '22222222-2222-4222-8222-222222222222'};
const caminho = (/** @type {string} */ id) => `/iso/conversations/opencode-${id}.json`;
for (const [id, escolha] of /** @type {Array<[string, object]>} */ ([
  [ID.comEsforco, {model: 'opencode/modelo-dois', effort: 'high'}],
  [ID.semEsforco, {model: 'opencode/modelo-tres'}],
])) {
  P.conversas.set(`opencode-${id}.json`, JSON.stringify({schemaVersion: 1, engine: 'opencode', id, nativeSessionId: null,
    nativeEstablished: false, courseId: 'calculo', started: 1700000000000, preview: 'antiga', ...escolha}));
}
/* O padrão do aluno é o modelo um, com esforço. */
P.estado.salvo = JSON.stringify({courseId: 'calculo', activeCourseId: 'calculo',
  modelDefault: {provider: 'opencode', id: 'modelo-um', name: 'modelo-um', effort: 'low'},
  courseStates: {calculo: {sessions: Object.values(ID).map((id) => ({path: caminho(id), started: 1700000000000, preview: 'antiga'}))}}});

const {desk} = await P.abrirApp();
test.after(P.encerrar);

const descritor = (/** @type {string} */ path) => JSON.parse(P.conversas.get(path.split('/').pop() || '') || 'null');
const escolhaDe = (/** @type {string} */ path) => { const d = descritor(path); return [d.model, d.effort ?? null]; };
/** Cria a conversa nova sem a tela ter pedido o modelo antes. */
async function abrirECriar(/** @type {string} */ id) {
  await desk.openSession(caminho(id));
  const feito = await desk.newSession({});
  return String(feito.session?.path || feito.session);
}

test('conversa nova logo depois de abrir outra: modelo e esforço são os da aberta', async () => {
  assert.deepEqual(escolhaDe(await abrirECriar(ID.comEsforco)), ['opencode/modelo-dois', 'high']);
});

test('modelo sem esforço: a conversa nova não herda o esforço do modelo padrão', async () => {
  assert.deepEqual(escolhaDe(await abrirECriar(ID.semEsforco)), ['opencode/modelo-tres', null]);
});

test('chat lateral aberto logo depois de trocar de conversa usa o modelo dela', async () => {
  await desk.openSession(caminho(ID.semEsforco));
  await desk.openSession(caminho(ID.comEsforco));
  assert.equal((await desk.sidechatOpen({})).model, 'opencode/modelo-dois');
});

test('voltando de outra matéria, sem a tela pedir o modelo: lateral e conversa nova usam o da conversa', async () => {
  const voltar = async () => { await desk.openSession(caminho(ID.comEsforco)); await desk.switchCourse('fisica'); await desk.switchCourse('calculo'); };
  await voltar();
  assert.equal((await desk.sidechatOpen({})).model, 'opencode/modelo-dois');
  await voltar();
  const feito = await desk.newSession({});
  assert.deepEqual(escolhaDe(String(feito.session?.path || feito.session)), ['opencode/modelo-dois', 'high']);
});
