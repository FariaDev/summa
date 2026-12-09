// Abrir no quadro a partir da matéria (#228), num runtime temporário com o store real.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {roteiros, specRoteiro} from './fixtures/quadro-roteiros.mjs';

const require = createRequire(import.meta.url);
const {createQuadroOpenHost, pendingStateOf, openCallId, latestItem, pieceIdOf, linkConversation, sanitizeLinked, linkedConversationBlock} = require('../quadro-open-host.cjs');
const {createFreeSessionHost} = require('../free-session-host.cjs');
const {createActivityStore} = require('../activity-store.cjs');
const free = require('../free-workspaces.cjs');
const conversations = require('../src/agents/conversations.cjs');

const FREE_ID = free.freeCourseId();
const COURSE = 'Algoritmos';
const runtimes = [];
after(() => { for (const dir of runtimes) fs.rmSync(dir, {recursive: true, force: true}); });

/* A janela escondida da prévia não existe aqui: a gravação devolve um total fixo. */
async function fakeCheckPiece() { return 29; }
function fakeIpcMain() {
  const handlers = {};
  return {handlers, handle(channel, fn) { handlers[channel] = fn; }};
}

function setup() {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-quadro-open-'));
  runtimes.push(runtime);
  const courseSession = conversations.createNativeConversation({runtime, courseId: COURSE, engine: 'opencode'});
  const live = {courseId: COURSE, course: '/c', session: courseSession, freeSessionId: '', activityGeneration: 1, lastContextKey: 'antigo',
    state: {theme: 'dark', free: {activeId: '', sessions: {}}, quadro: {}}, languageHost: {t: () => 'Nova conversa'}};
  const store = createActivityStore({runtime});
  const freeHost = createFreeSessionHost({live, runtime, FREE_ID, ggb: {resetRestored() {}}, engine: () => 'opencode',
    defaultEngine: () => 'opencode', visibleEngines: () => ['opencode'], previewFile: () => '',
    listActivities: conversationId => store.list({conversationId})});
  const ipcMain = fakeIpcMain();
  const host = createQuadroOpenHost({registrar: ipcMain, live, runtime, FREE_ID, store, checkPiece: fakeCheckPiece,
    withHostNav: fn => fn(), assertIdle: async () => {},
    persist: () => { if (live.courseId === FREE_ID) freeHost.persistFreeSession(); },
    stopBridge: () => { live.activityGeneration += 1; },
    createFreeSession: engine => freeHost.createFreeSession(engine), hydrateFreeRecord: record => freeHost.hydrateFreeRecord(record),
    initialData: () => ({courseId: live.courseId, session: live.session})});
  host.register();
  const backToCourse = () => { live.courseId = COURSE; live.course = '/c'; live.session = courseSession; };
  return {runtime, live, store, host, ipcMain, courseSession, backToCourse};
}

async function publishCoursePiece(store, conversationId, spec, passo, updatedAt) {
  const item = await store.publish({conversationId, spec, toolCallId: 'piece-call-1', recordPiece: fakeCheckPiece});
  await store.stateSave({conversationId, id: item.id, version: item.version, hash: item.hash, state: {values: {passo, entradas: {}}}, updatedAt});
  return item;
}
const stepOf = (store, conversationId, item) => store.stateGet({conversationId, id: item.id, version: item.version, hash: item.hash}).state?.values?.passo;
const courseSnapshot = (store, conversationId) => JSON.stringify(store.list({conversationId}).map(item => [item, store.stateGet({conversationId, id: item.id, version: item.version, hash: item.hash}).state]));

test('openCallId, pieceIdOf e latestItem identificam a peça e a versão mais nova', () => {
  assert.equal(openCallId('act-1a2b'), 'quadro-open:act-1a2b');
  assert.equal(pieceIdOf({id: 'act-1a2b'}), 'act-1a2b');
  assert.throws(() => pieceIdOf({id: '../x'}), /err\.quadro\.openInvalid.*"\.\.\/x"/);
  assert.throws(() => pieceIdOf(null), /err\.quadro\.openInvalid.*undefined/);
  assert.deepEqual(latestItem([{id: 'a', version: 1}, {id: 'a', version: 3}, {id: 'b', version: 9}], item => item.id === 'a'), {id: 'a', version: 3});
  assert.equal(latestItem([], () => true), null);
});

test('linkConversation não repete e sanitizeLinked descarta entradas inválidas', () => {
  const link = {courseId: COURSE, session: '/r/c.json'};
  assert.deepEqual(linkConversation([link], link), [link]);
  assert.deepEqual(linkConversation(undefined, link), [link]);
  assert.deepEqual(sanitizeLinked([link, 'lixo', {courseId: '', session: '/x'}, {courseId: 'X', session: 3}]), [link]);
  assert.equal(sanitizeLinked(Array.from({length: 30}, (_, i) => ({courseId: `c${i}`, session: '/s'}))).length, 20);
});

test('linkedConversationBlock nomeia a matéria sem o caminho da conversa', () => {
  const block = linkedConversationBlock([{courseId: 'calc', session: '/home/aluno/conversa.json'}], () => 'Cálculo I');
  assert.match(block, /^\n\n\[Conversa ligada: Cálculo I\. .*nada muda na conversa da matéria\.\]$/);
  assert.doesNotMatch(block, /aluno/);
  assert.equal(linkedConversationBlock([], id => id), '');
});

test('abre a peça da matéria numa sessão Livre nova, ligada, na aba e no passo dela', async () => {
  const {live, store, ipcMain, courseSession} = setup();
  const spec = specRoteiro(roteiros[0]);
  const piece = await publishCoursePiece(store, courseSession, spec, 7, 1000);
  const before = courseSnapshot(store, courseSession);
  const data = await ipcMain.handlers['quadro-open-from-course']({}, {id: piece.id});
  assert.equal(data.courseId, FREE_ID);
  assert.equal(live.lastContextKey, '');
  const [copy, ...rest] = store.list({conversationId: live.session});
  assert.equal(rest.length, 0);
  assert.equal(copy.toolCallId, openCallId(piece.id));
  assert.ok(copy.pieceCallId, 'a cópia é peça do Quadro');
  assert.equal(stepOf(store, live.session, copy), 7);
  assert.deepEqual(live.state.free.sessions[live.freeSessionId].linked, [{courseId: COURSE, session: courseSession}]);
  assert.equal(live.state.quadro[`free:${live.freeSessionId}`].open, copy.id);
  assert.equal(courseSnapshot(store, courseSession), before, 'a conversa da matéria não muda');
});

test('reabrir usa a mesma sessão e a mesma aba, no passo mexido por último', async () => {
  const {live, store, host, courseSession, backToCourse} = setup();
  const piece = await publishCoursePiece(store, courseSession, specRoteiro(roteiros[0]), 7, 1000);
  await host.openFromCourse({id: piece.id});
  const session = live.freeSessionId, conversation = live.session;
  const [copy] = store.list({conversationId: conversation});
  await store.stateSave({conversationId: conversation, id: copy.id, version: copy.version, hash: copy.hash, state: {values: {passo: 12, entradas: {}}}, updatedAt: 2000});
  backToCourse();
  await host.openFromCourse({id: piece.id});
  assert.equal(live.freeSessionId, session);
  assert.equal(store.list({conversationId: conversation}).length, 1);
  assert.equal(stepOf(store, conversation, copy), 12, 'o passo da Livre é o mais recente');
  backToCourse();
  await store.stateSave({conversationId: courseSession, id: piece.id, version: piece.version, hash: piece.hash, state: {values: {passo: 20, entradas: {}}}, updatedAt: 3000});
  await host.openFromCourse({id: piece.id});
  assert.equal(stepOf(store, conversation, copy), 20, 'a peça foi mexida na matéria depois');
  assert.equal(live.state.quadro[`free:${session}`].open, copy.id);
});

test('estado que o card não gravou a tempo vale sobre o do disco, e só ele', async () => {
  const {live, store, host, courseSession, backToCourse} = setup();
  const piece = await publishCoursePiece(store, courseSession, specRoteiro(roteiros[0]), 8, 1000);
  await host.openFromCourse({id: piece.id, state: {values: {passo: 9, entradas: {}}, attempt: null}});
  const conversation = live.session;
  const [copy] = store.list({conversationId: conversation});
  assert.equal(stepOf(store, conversation, copy), 9, 'abre no passo do card, não no 8 do disco');
  assert.equal(stepOf(store, courseSession, piece), 8, 'a matéria só muda pela gravação do próprio card');
  backToCourse();
  await host.openFromCourse({id: piece.id});
  assert.equal(stepOf(store, conversation, copy), 9, 'sem estado pendente, o disco da matéria (mais velho) não volta a cópia');
});

test('pendingStateOf só aceita objeto simples', () => {
  assert.deepEqual(pendingStateOf({id: 'act-1a2b', state: {values: {passo: 2}}}), {values: {passo: 2}});
  for (const payload of [{id: 'act-1a2b'}, {state: null}, {state: [1]}, {state: 'x'}, null]) assert.equal(pendingStateOf(payload), null, JSON.stringify(payload));
});

test('propriedade: o passo pendente, inclusive ao voltar, abre só na cópia (#342)', async () => {
  const spec = specRoteiro(roteiros[0]);
  for (const saved of [1, 8, 29]) {
    for (const pending of [1, 2, 14, 29]) {
      if (saved === pending) continue;
      const {live, store, host, courseSession, backToCourse} = setup();
      const piece = await publishCoursePiece(store, courseSession, spec, saved, 1000);
      await host.openFromCourse({id: piece.id, state: {values: {passo: pending, entradas: {}}, attempt: null}});
      const conversation = live.session;
      const [copy] = store.list({conversationId: conversation});
      const example = `salvo=${saved}, pendente=${pending}`;
      assert.equal(stepOf(store, conversation, copy), pending, example);
      assert.equal(stepOf(store, courseSession, piece), saved, example);
      backToCourse();
      await host.openFromCourse({id: piece.id});
      assert.equal(stepOf(store, conversation, copy), pending, example);
    }
  }
});

test('peça revisada na matéria revisa a mesma cópia na Livre', async () => {
  const {live, store, host, courseSession, backToCourse} = setup();
  const spec = specRoteiro(roteiros[0]);
  const piece = await publishCoursePiece(store, courseSession, spec, 3, 1000);
  await host.openFromCourse({id: piece.id});
  const conversation = live.session;
  const [copy] = store.list({conversationId: conversation});
  backToCourse();
  const revised = await store.publish({conversationId: courseSession, spec: {...spec, title: 'Busca revisada', peca: {...spec.peca, titulo: 'Busca revisada'}},
    activityId: piece.id, toolCallId: 'piece-call-2', recordPiece: fakeCheckPiece});
  assert.equal(revised.version, 2);
  await host.openFromCourse({id: piece.id});
  const latest = latestItem(store.list({conversationId: conversation}), item => item.id === copy.id);
  assert.equal(latest.version, 2);
  assert.equal(latest.title, 'Busca revisada');
  assert.equal(new Set(store.list({conversationId: conversation}).map(item => item.id)).size, 1);
});

test('matéria que volta ao conteúdo anterior volta também na Livre', async () => {
  const {live, store, host, courseSession, backToCourse} = setup();
  const spec = specRoteiro(roteiros[0]);
  const piece = await publishCoursePiece(store, courseSession, spec, 3, 1000);
  await host.openFromCourse({id: piece.id});
  const conversation = live.session;
  backToCourse();
  await store.publish({conversationId: courseSession, spec: {...spec, title: 'Outra', peca: {...spec.peca, titulo: 'Outra'}}, activityId: piece.id, toolCallId: 'piece-call-2', recordPiece: fakeCheckPiece});
  await host.openFromCourse({id: piece.id});
  backToCourse();
  const restored = await store.publish({conversationId: courseSession, spec, activityId: piece.id, toolCallId: 'piece-call-3', recordPiece: fakeCheckPiece});
  await host.openFromCourse({id: piece.id});
  const latest = latestItem(store.list({conversationId: conversation}), () => true);
  assert.equal(latest.version, 3);
  assert.equal(latest.hash, restored.hash);
  assert.equal(live.state.quadro[`free:${live.freeSessionId}`].open, latest.id);
});

test('revisão do tutor na Livre fica, com o progresso dela', async () => {
  const {live, store, host, courseSession, backToCourse} = setup();
  const spec = specRoteiro(roteiros[0]);
  const piece = await publishCoursePiece(store, courseSession, spec, 3, 1000);
  await host.openFromCourse({id: piece.id});
  const conversation = live.session;
  const [copy] = store.list({conversationId: conversation});
  const tutor = await store.publish({conversationId: conversation, spec: {...spec, title: 'Do tutor', peca: {...spec.peca, titulo: 'Do tutor'}}, activityId: copy.id, toolCallId: 'tutor-call', recordPiece: fakeCheckPiece});
  backToCourse();
  await store.stateSave({conversationId: courseSession, id: piece.id, version: piece.version, hash: piece.hash, state: {values: {passo: 7, entradas: {}}}, updatedAt: 5000});
  await host.openFromCourse({id: piece.id});
  assert.equal(store.list({conversationId: conversation}).length, 2, 'a matéria não mudou: nada a revisar');
  assert.notEqual(stepOf(store, conversation, tutor), 7, 'o passo da matéria não vale para outro conteúdo');
  assert.equal(live.state.quadro[`free:${live.freeSessionId}`].open, tutor.id);
});

test('recusa abrir de dentro da Livre e peça que não está na conversa', async () => {
  const {live, host} = setup();
  await assert.rejects(host.openFromCourse({id: 'act-ausente'}), /act-ausente/);
  live.courseId = FREE_ID;
  await assert.rejects(host.openFromCourse({id: 'act-ausente'}), /err\.quadro\.openNotCourse/);
});
