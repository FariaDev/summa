// Registros de estudo da matéria ativa (#43 fase 2: saíram do main.cjs).
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {ptMatches} from './pt-text.mjs';
import {parseMessage} from '../src/i18n.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {EventEmitter} from 'node:events';
import {fakeIpcMain} from './fake-electron-shell.mjs';
import * as fx from './claude-fixtures.mjs';

const require = createRequire(import.meta.url);
const {registerStudyRecordsHost} = require('../study-records-host.cjs');
const resume = require('../resume.cjs');
const bookmarks = require('../bookmarks.cjs');
const review = require('../review.cjs');

const dirs = [];
after(() => { for (const dir of dirs) fs.rmSync(dir, {recursive: true, force: true}); });

function studyRecordsHost({engine = 'pi', sdk = null, openCodeDraft = null} = {}) {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-records-'));
  dirs.push(runtime);
  const ipcMain = fakeIpcMain();
  const allowed = new Set(['/p/Limites.pdf']);
  const guards = [];
  const live = {courseId: 'calc', session: path.join(runtime, 's.jsonl'), bridge: null, languageHost: {tutorLanguage: () => 'pt-BR'}, opencodeHost: {keyEnv: () => ({})}};
  const host = registerStudyRecordsHost({ipcMain, live, runtime, allowed, allowedXopp: new Set(['/x/q.xopp']), appendLog: () => {},
    engine: () => engine, piBinary: () => '', claudeBinary: () => null, claudeDetector: () => null, testClaudeSdkLoader: () => (sdk ? async () => sdk : null), openCodeDraft, bookmarksPayload: () => bookmarks.readBookmarks(runtime, live.courseId).filter(item => allowed.has(item.path)),
    reviewPayload: () => [], assertNoFreeMutation: () => guards.push('free'), assertNoNav: () => guards.push('nav')});
  return {host, ipcMain, runtime, guards};
}

test('pending-save e tray-save recusam forma inválida', async () => {
  const {ipcMain} = studyRecordsHost();
  await assert.rejects(async () => ipcMain.invoke('pending-save', {items: 'x'}), ptMatches(/Pedido inválido em pending-save: items recebeu "x"/));
  await assert.rejects(async () => ipcMain.invoke('tray-save', {images: Array(17).fill({})}), ptMatches(/images recebeu array\(17\); esperado array\(0\.\.16\)/));
});

test('end-day-save só guarda páginas da biblioteca e o .xopp autorizado', async () => {
  const {ipcMain, runtime} = studyRecordsHost();
  await ipcMain.invoke('end-day-save', {record: {stopped: 'parei', next: 'seguir', xopp: '/x/outro.xopp', pages: [{path: '/p/Limites.pdf', page: 2}, {path: '/p/fora.pdf', page: 1}]}});
  const saved = resume.readResume(runtime, 'calc');
  assert.deepEqual(saved.pages.map(ref => ref.path), ['/p/Limites.pdf']);
  assert.equal(saved.xopp, '');
  await ipcMain.invoke('resume-clear');
  assert.equal(resume.readResume(runtime, 'calc'), null);
});

test('bookmarks-save adiciona, remove e devolve a lista filtrada', async () => {
  const {ipcMain} = studyRecordsHost();
  const added = await ipcMain.invoke('bookmarks-save', {item: {name: 'Limites', path: '/p/Limites.pdf', page: 3}});
  assert.equal(added.length, 1);
  assert.deepEqual(await ipcMain.invoke('bookmarks-save', {mode: 'remove', item: added[0]}), []);
});

test('review-draft no Claude roda numa consulta temporária, sem ferramenta, e apaga a pasta (#58)', async () => {
  const sdk = fx.fakeSdk();
  const {ipcMain, runtime} = studyRecordsHost({engine: 'claude', sdk});
  const draft = ipcMain.invoke('review-draft', {id: 'r1', question: 'Quanto é 2 + 2?', attempt: '', answer: 'É 4.'});
  await fx.waitFor(() => sdk.state.queries.length === 1, 2000, 'consulta temporária');
  const query = sdk.state.queries[0];
  assert.deepEqual(query.options.tools, []);
  assert.equal(query.options.persistSession, false);
  assert.match(path.basename(query.options.cwd), /^\.review-draft-/);
  const item = await fx.takeInput(query);
  query.emit(fx.replayMessage(item));
  query.emit(fx.assistantMessage({text: '{"question":"Quanto é 2 + 2?","attempt":"","difficulty":"Conta simples"}'}));
  query.emit(fx.resultMessage({userMessageUuid: item.uuid}));
  assert.equal((await draft).difficulty, 'Conta simples');
  assert.deepEqual(fs.readdirSync(runtime).filter((name) => name.startsWith('.review-draft-')), [], 'a pasta temporária sai');
});

test('review-draft no OpenCode usa a ponte descartável, sem ferramentas (#93)', async () => {
 let captured = null;
 class DraftBridge extends EventEmitter {
  request() { return Promise.resolve({}); }
  stop() { return undefined; }
 }
 const bridge = new DraftBridge();
 const {ipcMain} = studyRecordsHost({engine: 'opencode', openCodeDraft: (options) => { captured = options; return bridge; }});
 const draft = ipcMain.invoke('review-draft', {id: 'r-oc', question: 'Quanto é 2 + 2?', attempt: '', answer: 'É 4.'});
 await new Promise((resolve) => setImmediate(resolve));
 assert.match(path.basename(captured.cwd), /^\.review-draft-/);
 assert.equal(captured.systemPrompt.includes('português'), true);
 assert.deepEqual(captured.selection, {model: null, effort: null});
 bridge.emit('event', {type: 'message_end', message: {role: 'assistant', content: [{type: 'text', text: '{"question":"Quanto é 2 + 2?","attempt":"","difficulty":"Conta simples"}'}]}});
 bridge.emit('event', {type: 'agent_settled'});
 assert.equal((await draft).difficulty, 'Conta simples');
});

test('review-draft sem resposta selecionada recusa; review-save passa pelas guardas', async () => {
  const {ipcMain, guards, host} = studyRecordsHost({engine: 'claude'});
  await assert.rejects(async () => ipcMain.invoke('review-draft', {id: 'r1'}));
  await assert.rejects(async () => ipcMain.invoke('review-save', {mode: 'add', item: {}}));
  assert.deepEqual(guards, ['free', 'nav']);
  host.cancelReviewDraft();
});

test('#582: review-save aceita add no caderno do livro quando a referência é o livro', async () => {
  const {ipcMain, runtime, guards} = studyRecordsHost();
  const id = 'b'.repeat(64);
  const folder = path.join(runtime, 'livros', id);
  fs.mkdirSync(folder, {recursive: true});
  fs.writeFileSync(path.join(folder, 'livro.pdf'), '%PDF-1.4\n');
  fs.writeFileSync(path.join(folder, 'indice.json'), '{}\n');
  const key = `livro:${id}`;
  const ref = {name: 'Apostila de Limites', page: 2, path: key, exercise: '2:5'};
  await ipcMain.invoke('review-save', {mode: 'add', courseId: key, item: {question: 'Calcule o limite.', ref}});
  const stored = require('../review.cjs').readItems(runtime, key);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].ref.path, key);
  assert.equal(stored[0].ref.exercise, '2:5');
  assert.deepEqual(guards, ['nav'], 'o caderno do livro não passa pela guarda da aba Livre');
  assert.equal(require('../review.cjs').readItems(runtime, 'calc').length, 0);
});

test('#582: add com livro inexistente recusa claro e não cai no caderno da matéria', async () => {
  const {ipcMain, runtime} = studyRecordsHost();
  const key = `livro:${'c'.repeat(64)}`;
  assert.throws(
    () => ipcMain.invoke('review-save', {mode: 'add', courseId: key, item: {question: 'Calcule o limite.', ref: {name: 'Livro sumido', page: 2, path: key}}}),
    (error) => String(error?.message || '').includes('review.error.bookMissing'),
  );
  assert.equal(review.readItems(runtime, key).length, 0);
  assert.equal(review.readItems(runtime, 'calc').length, 0);
});

test('#582: edit e remove miram a chave livro mesmo sem a pasta', async () => {
  const {ipcMain, runtime} = studyRecordsHost();
  const key = `livro:${'d'.repeat(64)}`;
  const ref = {name: 'Livro sumido', page: 2, path: key, exercise: '2:5'};
  review.reviewSave(runtime, {courseId: key, mode: 'add', item: {question: 'Calcule o limite.', ref}});
  await ipcMain.invoke('review-save', {mode: 'edit', courseId: key, key: {question: 'Calcule o limite.', ref}, item: {question: 'Calcule o limite.', attempt: 'tentei', ref}});
  const edited = review.readItems(runtime, key);
  assert.equal(edited[0].question, 'Calcule o limite.');
  assert.equal(edited[0].attempt, 'tentei');
  assert.equal(edited[0].ref.path, key, 'a referência do exercício não muda na edição');
  await ipcMain.invoke('review-save', {mode: 'remove', item: {question: 'Calcule o limite.', ref}});
  assert.equal(review.readItems(runtime, key).length, 0);
});

test('cancelReviewDraft espera a sessão temporária sumir antes de o servidor parar (#93)', async () => {
 const order = [];
 class PendingBridge extends EventEmitter {
  request() { return new Promise(() => {}); }
  async stop() {
   if (this.stopped) return;
   this.stopped = true;
   await new Promise((resolve) => setTimeout(resolve, 20));
   order.push('sessão temporária apagada');
  }
 }
 const {ipcMain, host} = studyRecordsHost({engine: 'opencode', openCodeDraft: () => new PendingBridge()});
 const draft = ipcMain.invoke('review-draft', {id: 'r-quit', question: 'Quanto é 2 + 2?', attempt: '', answer: 'É 4.'});
 await new Promise((resolve) => setImmediate(resolve));
 const waited = host.cancelReviewDraft();
 assert.ok(waited && typeof waited.then === 'function', 'o cancelamento devolve a promessa do rascunho');
 await waited;
 order.push('servidor parado');
 assert.deepEqual(order, ['sessão temporária apagada', 'servidor parado'], 'a sessão some antes de o servidor parar');
 await assert.rejects(draft, (error) => parseMessage(error.message)?.key === 'review.error.cancelled');
 assert.equal(host.cancelReviewDraft(), null, 'sem rascunho em curso não há o que esperar');
});
