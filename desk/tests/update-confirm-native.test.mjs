/* Confirmação nativa das ações de atualização (#634): aplicar e trocar de
   instalação só executam depois do "sim" no diálogo do main; a recusa volta
   como resultado ({ok:false,cancelled:true}), nunca como erro cru — e sem
   diálogo entregue, nada executa (fail-closed). O restart tem o mesmo teste
   em linux-appimage-update.test.mjs, com o pacote preparado de verdade. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fakeDialog, fakeIpcMain, fakeShell} from './fake-electron-shell.mjs';
import {fakeInstallerSwitchHost} from './fake-installer-switch-host.mjs';
import {ptT} from './pt-text.mjs';

const require = createRequire(import.meta.url);
const {registerUpdateHost} = require('../update-host.cjs');
const updater = require('../updater.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-update-confirm-'));

function applyHost({runtime, dialog}) {
  const ipcMain = fakeIpcMain();
  registerUpdateHost({
    registrar: ipcMain, shell: fakeShell(), runtime, deskDir: runtime, logFile: path.join(runtime, 'desk.log'), testMode: false,
    dialog, t: ptT,
    app: {isPackaged: true, hasSingleInstanceLock: () => true, getVersion: () => '1.0.0'}, config: () => ({}), win: () => null,
    appendLog: () => {}, toolHost: {state: () => ({}), persist: () => {}, isBusy: () => false, hasBridge: () => false, relink: () => {}},
  });
  return ipcMain;
}

test('#634: update-apply sem confirmar não baixa nem trava nada; confirmando, segue até o lock', async () => {
  const runtime = tmp();
  updater.writeCache(path.join(runtime, 'update.json'), {release: {at: Date.now(), version: '1.3.4', notes: '', url: ''}});
  const dialog = fakeDialog();
  const ipcMain = applyHost({runtime, dialog});

  dialog.messageResponse = 0;
  assert.deepEqual(await ipcMain.invoke('update-apply'), {ok: false, cancelled: true});
  assert.equal(fs.existsSync(path.join(runtime, 'update.lock')), false, 'a recusa nem pega o lock');
  assert.equal(dialog.messageCalls.length, 1);
  assert.match(dialog.messageCalls[0].message, /Aplicar a atualização/);
  assert.match(dialog.messageCalls[0].detail, /1\.0\.0.*1\.3\.4/, 'o detalhe mostra instalada → anunciada');

  /* Confirmando, o fluxo segue: com o lock preso por outra instância, a recusa
     vem do lock — prova de que a confirmação deixou passar. */
  const held = updater.acquireLock(runtime);
  assert.equal(held.ok, true);
  try {
    dialog.messageResponse = 1;
    await assert.rejects(ipcMain.invoke('update-apply'), /err\.update\.locked/);
  } finally {
    held.release();
  }
});

test('#634: sem diálogo entregue, update-apply recusa (fail-closed)', async () => {
  const runtime = tmp();
  updater.writeCache(path.join(runtime, 'update.json'), {release: {at: Date.now(), version: '1.3.4', notes: '', url: ''}});
  const ipcMain = applyHost({runtime, dialog: null});
  assert.deepEqual(await ipcMain.invoke('update-apply'), {ok: false, cancelled: true});
});

test('#634: update-switch sem confirmar não troca; confirmando, troca', async () => {
  const {ipcMain, calls, dialog} = fakeInstallerSwitchHost();
  dialog.messageResponse = 0;
  assert.deepEqual(await ipcMain.invoke('update-switch'), {ok: false, cancelled: true});
  assert.deepEqual(calls, [], 'a troca nativa nem rodou');
  assert.match(dialog.messageCalls[0].message, /Trocar para a instalação oficial/, 'o diálogo é o da troca');
  assert.match(dialog.messageCalls[0].detail, /Seus estudos ficam onde estão/, 'o detalhe guarda os dados na pasta antiga');

  dialog.messageResponse = 1;
  const switched = await ipcMain.invoke('update-switch');
  assert.equal(switched.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(typeof calls[0].appendLog, 'function');
});

/* Revisão da #735: dois cliques seguidos não abrem dois diálogos — o segundo
   volta como recusa enquanto o primeiro está aberto. */
test('#735: dois update-apply seguidos abrem um só diálogo', async () => {
  const runtime = tmp();
  updater.writeCache(path.join(runtime, 'update.json'), {release: {at: Date.now(), version: '1.3.4', notes: '', url: ''}});
  const dialog = fakeDialog();
  const ipcMain = applyHost({runtime, dialog});
  let liberar;
  dialog.showMessageBox = (...args) => {
    dialog.messageCalls.push(args[args.length - 1]);
    return new Promise((resolve) => { liberar = resolve; });
  };
  const primeiro = ipcMain.invoke('update-apply');
  const segundo = ipcMain.invoke('update-apply');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(dialog.messageCalls.length, 1, 'o segundo clique não abriu outro diálogo');
  liberar({response: 0});
  assert.deepEqual(await primeiro, {ok: false, cancelled: true});
  assert.deepEqual(await segundo, {ok: false, cancelled: true});
});
