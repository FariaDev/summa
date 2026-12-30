// @ts-check
/* "Abrir numa aba" numa matéria: a peça ganha aba na sessão em que foi feita,
   sem trocar de matéria nem criar outra sessão. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const Evento = CustomEvent;
const doc = instalarDomRenderer();
globalThis.CustomEvent = Evento;
const janela = new EventTarget();
const g = /** @type {any} */ (globalThis);
for (const nome of ['addEventListener', 'removeEventListener', 'dispatchEvent']) g.window[nome] = /** @type {any} */ (janela)[nome].bind(janela);

const peca = (/** @type {string} */ id, versao = 1, conversationId = 'conversa-a') => ({id, version: versao, title: `Peça ${id}`, pieceCallId: `call-${id}`, conversationId});
/** @type {string[]} */ const chamadas = [];
/** @type {any[]} */ let guardadas = [];
/** @type {(evento: any) => void} */ let publicar = () => {};
instalarDeskFake({
  activityList: async () => ({items: guardadas}),
  onActivity: (/** @type {any} */ fn) => { publicar = fn; },
  save: async () => { chamadas.push('save'); },
  quadroOpenFromCourse: async () => { chamadas.push('quadroOpenFromCourse'); },
  switchCourse: async () => { chamadas.push('switchCourse'); },
  newSession: async () => { chamadas.push('newSession'); },
});

const {S} = await import('../casca-real/src/state.mjs');
const Q = await import('../casca-real/src/study/quadro/quadro-pieces.mjs');
const {mountFreeStudyBoot} = await import('../casca-real/src/study/free-study-loader.mjs');

const painel = doc.createElement('div');
/** @type {string[]} */ const mostradas = [];
Q.connectQuadroPieces(() => {}, (id) => mostradas.push(id));
const pintar = () => {
  Q.loadQuadroPieces(S.currentSession || '', () => {}, '', {list: false});
  return Q.paintQuadroPieces(painel, '/m/Lista.pdf', {auto: false});
};
const pedir = (/** @type {any} */ item) => janela.dispatchEvent(new CustomEvent('quadro-open-piece', {detail: item}));
const focar = (/** @type {any} */ item) => !janela.dispatchEvent(new CustomEvent('quadro-focus-piece', {detail: item, cancelable: true}));
const assentar = () => new Promise((r) => setTimeout(r, 5));

test('a matéria começa sem aba de peça, mesmo com peças guardadas', async () => {
  Object.assign(S, {currentCourseId: 'calculo', currentSession: 'conversa-a'});
  guardadas = [peca('act-1')];
  pintar();
  await assentar();
  assert.deepEqual(pintar().tabs, []);
  assert.equal(painel.hidden, true);
  assert.equal(focar(peca('act-1')), false, 'sem aba, o Abrir do cartão segue no chat');
});

test('Abrir numa aba mostra a peça na mesma matéria e na mesma sessão', async () => {
  pedir(peca('act-1'));
  assert.deepEqual(mostradas, ['act-1']);
  assert.deepEqual(pintar(), {open: 'act-1', tabs: [{id: 'act-1', name: 'Peça act-1'}]});
  assert.equal(painel.hidden, false);
  await assentar();
  assert.deepEqual(chamadas, [], 'nada troca de matéria, cria sessão nem regrava a Livre');
  assert.deepEqual([S.currentCourseId, S.currentSession], ['calculo', 'conversa-a']);
});

test('o cartão antigo abre a última versão, e a revisão do tutor atualiza a aba', async () => {
  guardadas = [peca('act-1', 1), peca('act-1', 3)];
  pedir(peca('act-1', 1));
  await assentar();
  pintar();
  assert.equal(painel.dataset.pieceKey, 'act-1@3');
  publicar({status: 'published', activity: peca('act-1', 4)});
  pintar();
  assert.equal(painel.dataset.pieceKey, 'act-1@4');
  publicar({status: 'published', activity: peca('act-2')});
  assert.equal(pintar().tabs.length, 1, 'peça nova do tutor não abre aba sozinha');
});

test('fechada, a peça volta para o chat; peça de outra sessão não entra', () => {
  assert.equal(focar(peca('act-1', 1)), true, 'com aba, o Abrir do cartão leva a ela');
  Q.closeQuadroPiece('act-1');
  assert.deepEqual(pintar().tabs, []);
  assert.equal(focar(peca('act-1')), false);
  pedir(peca('act-9', 1, 'conversa-b'));
  assert.deepEqual(pintar().tabs, []);
});

test('trocar de sessão tira a aba', () => {
  pedir(peca('act-1'));
  assert.equal(pintar().tabs.length, 1);
  S.currentSession = 'conversa-b';
  assert.deepEqual(pintar().tabs, []);
});

test('o primeiro pedido carrega o módulo das abas com o estado da matéria', async () => {
  /** @type {any[]} */ const passos = [];
  let pronto = false;
  const loader = /** @type {any} */ ({
    current: () => (pronto ? {} : null),
    init: async () => { await null; pronto = true; },
    receiveWorkspace: async (/** @type {any} */ dados) => { passos.push(['dados', dados.courseId]); },
    receiveTutorMaterial: async () => {},
  });
  const win = Object.assign(new EventTarget(), {desk: {}});
  const soltar = mountFreeStudyBoot({loader, window: /** @type {any} */ (win), state: {}});
  win.addEventListener('quadro-open-piece', (/** @type {any} */ e) => { if (pronto) passos.push(['peca', e.detail.id]); });
  win.dispatchEvent(new CustomEvent('desk-workspace', {detail: {courseId: 'calculo'}}));
  win.dispatchEvent(new CustomEvent('quadro-open-piece', {detail: {id: 'act-1'}}));
  await assentar();
  assert.deepEqual(passos, [['dados', 'calculo'], ['peca', 'act-1']]);
  soltar();
});
