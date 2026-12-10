/* Fronteira IPC da primeira abertura (#636): o IPC é chamado direto, como um
   renderer comprometido chamaria, com payload hostil. Sem o conserto, o
   caminho arbitrário era criado/classificado; com ele, só vale o que o main
   entregou nesta sessão (sugestão, diálogo nativo) e o arrasto `{paths}` do
   preload. Fakes nomeados: `fakeIpcMain`/`fakeDialog` de fake-electron-shell. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fakeIpcMain, fakeDialog} from './fake-electron-shell.mjs';
import {ptMatches} from './pt-text.mjs';

const require = createRequire(import.meta.url);
const {createFirstRunHost} = require('../first-run.cjs');
const {message} = require('../src/i18n.mjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-first-run-host-'));
test.after(() => fs.rmSync(root, {recursive: true, force: true}));

function makePdf(...parts) {
  const file = path.join(root, ...parts);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, '%PDF-1.4\n');
  return file;
}

function harness({suggested = '', obsidianVault = '', allowSender} = {}) {
  const ipcMain = fakeIpcMain();
  const dialog = fakeDialog();
  const host = createFirstRunHost({
    registrar: ipcMain, dialog, win: () => null, message,
    allowSender: allowSender === undefined ? () => true : allowSender,
    defaults: () => ({dataFolder: suggested, obsidianVault}),
  });
  host.register();
  return {ipcMain, dialog};
}

test('#636: first-run-prepare com caminho arbitrário recusa e não cria nada', async () => {
  const {ipcMain} = harness({suggested: path.join(root, 'sugerida')});
  await ipcMain.invoke('first-run-defaults');
  const hostile = path.join(root, 'criada-pelo-renderer');
  await assert.rejects(async () => { await ipcMain.invoke('first-run-prepare', hostile); }, ptMatches(/pasta de dados válida/));
  assert.equal(fs.existsSync(hostile), false, 'caminho fora do conjunto entregue não vira pasta');
});

test('#636: first-run-prepare aceita a pasta sugerida e a do diálogo nativo', async () => {
  const suggested = path.join(root, 'dados-sugeridos');
  const {ipcMain, dialog} = harness({suggested});
  await ipcMain.invoke('first-run-defaults');
  assert.deepEqual(await ipcMain.invoke('first-run-prepare', suggested), {path: suggested});
  assert.equal(fs.statSync(suggested).isDirectory(), true);

  const picked = path.join(root, 'dados-escolhidos');
  dialog.answer = {canceled: false, filePaths: [picked]};
  assert.equal(await ipcMain.invoke('first-run-pick-data-folder'), picked);
  assert.deepEqual(await ipcMain.invoke('first-run-prepare', picked), {path: picked});
  assert.equal(fs.statSync(picked).isDirectory(), true);
});

test('#636: first-run-resolve-drop com string crua (array) recusa sem classificar', async () => {
  const folder = path.join(root, 'materia');
  makePdf('materia', 'a.pdf');
  const {ipcMain} = harness();
  await assert.rejects(
    async () => { await ipcMain.invoke('first-run-resolve-drop', [folder]); },
    ptMatches(/Solte PDFs ou uma pasta/),
    'array cru do renderer não enumera a pasta',
  );
  const resolved = await ipcMain.invoke('first-run-resolve-drop', {paths: [folder]});
  assert.equal(resolved.folder, folder);
  assert.equal(resolved.kind, 'folder');
  assert.equal(resolved.pdfCount, 1);
});

test('#636: first-run-resolve-picked-folder classifica só o que o diálogo do main escolheu', async () => {
  const folder = path.join(root, 'escolhida');
  makePdf('escolhida', 'Prova.pdf');
  const {ipcMain, dialog} = harness();
  dialog.answer = {canceled: true, filePaths: []};
  assert.equal(await ipcMain.invoke('first-run-resolve-picked-folder', folder), null, 'argumento do renderer é ignorado');
  dialog.answer = {canceled: false, filePaths: [folder]};
  const resolved = await ipcMain.invoke('first-run-resolve-picked-folder', '/caminho/hostil-do-renderer');
  assert.equal(resolved.folder, folder);
  assert.deepEqual(resolved.pdfNames, ['Prova.pdf']);
});

/* Ressalva da revisão: remetente conferido nos handlers, fail-closed — sem
   `allowSender` ou com ele negando, nenhum canal responde. */
test('sem allowSender ou negando, os handlers de first-run recusam', async () => {
  const folder = path.join(root, 'materia-sender');
  makePdf('materia-sender', 'a.pdf');
  for (const allowSender of [null, () => false]) {
    const {ipcMain, dialog} = harness({suggested: path.join(root, 'dado-sender'), allowSender});
    dialog.answer = {canceled: false, filePaths: [folder]};
    for (const channel of ['first-run-defaults', 'first-run-pick-data-folder', 'first-run-prepare', 'first-run-resolve-picked-folder']) {
      await assert.rejects(async () => { await ipcMain.invoke(channel, folder); }, /err\.ipc\.senderDenied/, channel);
    }
    await assert.rejects(async () => { await ipcMain.invoke('first-run-resolve-drop', {paths: [folder]}); }, /err\.ipc\.senderDenied/);
    assert.deepEqual(dialog.calls, [], 'sem remetente, nem o diálogo abre');
  }
});

/* Mutantes (#546): o diálogo abre só para escolher pasta, e resposta sem
   caminho vale como cancelado. */
test('#546: o diálogo nativo abre só para pasta e resposta sem caminho é cancelada', async () => {
  const {ipcMain, dialog} = harness();
  dialog.answer = {canceled: false};
  assert.equal(await ipcMain.invoke('first-run-pick-data-folder'), null, 'sem filePaths ninguém escolhe nada');
  assert.deepEqual(dialog.calls[0].options, {properties: ['openDirectory']});
  dialog.answer = {canceled: false, filePaths: []};
  assert.equal(await ipcMain.invoke('first-run-pick-data-folder'), null, 'lista vazia também é cancelado');
});

test('#546: padrões nulos do main não derrubam first-run-defaults', async () => {
  const ipcMain = fakeIpcMain();
  const host = createFirstRunHost({registrar: ipcMain, dialog: fakeDialog(), win: () => null, message, allowSender: () => true, defaults: () => null});
  host.register();
  assert.equal(await ipcMain.invoke('first-run-defaults'), null);
});

test('#546: a recusa do remetente nomeia o canal na mensagem', async () => {
  const ipcMain = fakeIpcMain();
  const host = createFirstRunHost({
    registrar: ipcMain, dialog: fakeDialog(), win: () => null,
    message: (key, args) => `${key}|${args?.channel ?? ''}`, allowSender: () => false,
    defaults: () => ({}),
  });
  host.register();
  await assert.rejects(async () => { await ipcMain.invoke('first-run-defaults'); }, /err\.ipc\.senderDenied\|first-run/);
});

test('#546: pasta lembrada só vale absoluta entregue pelo main', async () => {
  const ipcMain = fakeIpcMain();
  const host = createFirstRunHost({registrar: ipcMain, dialog: fakeDialog(), win: () => null, message, allowSender: () => true, defaults: () => ({})});
  host.register();
  host.rememberDataFolder(42);
  host.rememberDataFolder(null);
  const target = path.join(root, 'lembrada', 'Summa');
  host.rememberDataFolder(path.relative(process.cwd(), target));
  await assert.rejects(async () => { await ipcMain.invoke('first-run-prepare', target); }, ptMatches(/pasta de dados válida/));
  assert.equal(fs.existsSync(target), false, 'relativa lembrada não vira concessão');
  host.rememberDataFolder(target);
  assert.deepEqual(await ipcMain.invoke('first-run-prepare', target), {path: target});
});

test('#546: payload do arrasto fora da forma recusa com a frase da soltura', async () => {
  const {ipcMain} = harness();
  for (const payload of [null, 'texto', 42, {paths: 'não-lista'}, {semPaths: []}]) {
    await assert.rejects(async () => { await ipcMain.invoke('first-run-resolve-drop', payload); }, ptMatches(/Solte PDFs ou uma pasta/), JSON.stringify(payload));
  }
});
