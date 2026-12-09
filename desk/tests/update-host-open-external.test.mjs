/* Fronteira IPC do `open-external` (#635): o IPC é chamado direto, como um
   renderer comprometido chamaria `window.desk.openExternal(url)`. Sem o
   conserto, qualquer `https:` abria no navegador; com ele, destino conhecido
   abre direto e o resto pede confirmação nativa no main (domínio visível).
   Fakes nomeados: `fakeIpcMain`/`fakeShell`/`fakeDialog`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fakeIpcMain, fakeShell, fakeDialog} from './fake-electron-shell.mjs';

const require = createRequire(import.meta.url);
const {registerUpdateHost, isKnownExternalUrl} = require('../update-host.cjs');

const toolHostStub = {state: () => ({}), persist: () => {}, isBusy: () => false, hasBridge: () => false, relink: () => {}};

function harness({messageResponse = 0, openCourseNote = null, allowSender} = {}) {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-open-external-'));
  const ipcMain = fakeIpcMain();
  const shell = fakeShell();
  const dialog = fakeDialog();
  dialog.messageResponse = messageResponse;
  const fakeT = (key) => ({'link.confirm.title': 'Abrir este link?', 'link.confirm.open': 'Abrir', 'common.cancel': 'Cancelar'})[key] || key;
  registerUpdateHost({
    registrar: ipcMain, shell, dialog, allowSender: allowSender === undefined ? () => true : allowSender, t: fakeT, runtime, deskDir: runtime,
    logFile: path.join(runtime, 'desk.log'), testMode: false,
    app: {hasSingleInstanceLock: () => true, getVersion: () => '0.5.0'},
    config: () => ({}), win: () => null, appendLog: () => {}, toolHost: toolHostStub,
    openCourseNote,
  });
  return {registrar: ipcMain, shell, dialog, runtime};
}

test('#635: destino conhecido da Mesa abre direto, sem confirmação', async () => {
  const {registrar: ipcMain, shell, dialog, runtime} = harness();
  try {
    const url = 'https://github.com/FariaDev/summa/releases/tag/v1.2.3';
    await ipcMain.invoke('open-external', url);
    assert.deepEqual(shell.opened, [url]);
    assert.deepEqual(dialog.messageCalls, [], 'destino conhecido não pergunta');
    await ipcMain.invoke('open-external', 'https://opencode.ai/console');
    assert.deepEqual(shell.opened, [url, 'https://opencode.ai/console']);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

test('#635: URL https fora da lista sem o "Abrir" nativo não abre', async () => {
  const {registrar: ipcMain, shell, dialog, runtime} = harness({messageResponse: 0});
  try {
    const result = await ipcMain.invoke('open-external', 'https://exemplo.com/phishing?x=1');
    assert.equal(result, false);
    assert.deepEqual(shell.opened, [], 'cancelar no diálogo nativo não abre nada');
    assert.equal(dialog.messageCalls.length, 1, 'a confirmação mora no main');
    assert.match(dialog.messageCalls[0].detail, /exemplo\.com/, 'o domínio aparece no diálogo');
    assert.equal(dialog.messageCalls[0].defaultId, 0, 'Cancelar é o botão inicial');
    assert.equal(dialog.messageCalls[0].message, 'Abrir este link?', 'o texto do nativo vem resolvido, não a chave marcada');
    assert.deepEqual(dialog.messageCalls[0].buttons, ['Cancelar', 'Abrir']);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

test('#635: payload do tutor/atividade traz o texto do link no detalhe nativo', async () => {
  const {registrar: ipcMain, shell, dialog, runtime} = harness({messageResponse: 0});
  try {
    const result = await ipcMain.invoke('open-external', {kind: 'external-link', url: 'https://exemplo.com/guia', label: 'guia da matéria'});
    assert.equal(result, false, 'cancelar no nativo não abre, mesmo com label');
    assert.deepEqual(shell.opened, []);
    assert.match(dialog.messageCalls[0].detail, /exemplo\.com/, 'domínio da URL conferida');
    assert.match(dialog.messageCalls[0].detail, /guia da matéria/, 'texto do link como contexto');
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

test('#635: destino conhecido via payload external-link abre direto', async () => {
  const {registrar: ipcMain, shell, dialog, runtime} = harness({messageResponse: 0});
  try {
    const url = 'https://github.com/FariaDev/summa/releases/tag/v9';
    await ipcMain.invoke('open-external', {kind: 'external-link', url, label: 'notas'});
    assert.deepEqual(shell.opened, [url]);
    assert.deepEqual(dialog.messageCalls, [], 'conhecido não pergunta, com ou sem label');
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

test('#635: URL https fora da lista com o "Abrir" nativo abre', async () => {
  const {registrar: ipcMain, shell, runtime} = harness({messageResponse: 1});
  try {
    const url = 'https://exemplo.com/guia';
    await ipcMain.invoke('open-external', url);
    assert.deepEqual(shell.opened, [url]);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

test('#635: http:, file: e não-string seguem recusados, sem diálogo', async () => {
  const {registrar: ipcMain, shell, dialog, runtime} = harness({messageResponse: 1});
  try {
    for (const bad of ['http://exemplo.com/', 'file:///etc/passwd', 'javascript:alert(1)', 42, null]) {
      await assert.rejects(() => ipcMain.invoke('open-external', bad), /err\.update\.badLink/);
    }
    assert.deepEqual(shell.opened, []);
    assert.deepEqual(dialog.messageCalls, []);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

test('#635: remetente não conferido é recusado antes de abrir', async () => {
  const {registrar: ipcMain, shell, runtime} = harness({allowSender: () => false});
  try {
    await assert.rejects(
      () => ipcMain.invoke('open-external', 'https://github.com/FariaDev/summa/releases/tag/v1'),
      /err\.ipc\.senderDenied/,
    );
    assert.deepEqual(shell.opened, []);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

test('#635: ramo course-note continua delegado ao host das notas', async () => {
  const seen = [];
  const openCourseNote = async (event, request) => { seen.push(request); };
  const {registrar: ipcMain, shell, runtime} = harness({openCourseNote});
  try {
    const request = {kind: 'course-note', courseId: 'Calculo', rel: 'nota.md'};
    await ipcMain.invoke('open-external', request);
    assert.deepEqual(seen, [request]);
    assert.deepEqual(shell.opened, [], 'quem abre a nota é o course-notes-host, não o shell daqui');
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

/* Ressalva da revisão: sem `allowSender` entregue, o handler recusa fechado —
   nem destino conhecido passa. */
test('#635: sem allowSender, open-external recusa mesmo destino conhecido', async () => {
  const {registrar: ipcMain, shell, runtime} = harness({allowSender: null});
  try {
    await assert.rejects(
      () => ipcMain.invoke('open-external', 'https://github.com/FariaDev/summa/releases/tag/v1'),
      /err\.ipc\.senderDenied/,
    );
    assert.deepEqual(shell.opened, []);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

/* Ressalva da revisão: separador/ponto codificado não ganha o atalho. */
test('#635: caminho codificado (%2f/%5c/%2e) não conta como conhecido e confirma', async () => {
  assert.equal(isKnownExternalUrl('https://github.com/FariaDev/summa/releases/..%2f..%2fevil'), false);
  assert.equal(isKnownExternalUrl('https://github.com/FariaDev/summa/releases/..%5c..%5cevil'), false);
  assert.equal(isKnownExternalUrl('https://github.com/FariaDev/summa/releases/%2e%2e/evil'), false);
  assert.equal(isKnownExternalUrl('https://github.com/FariaDev/summa/releases/tag/v1%2f2'), false);
  const {registrar: ipcMain, shell, dialog, runtime} = harness({messageResponse: 0});
  try {
    const result = await ipcMain.invoke('open-external', 'https://github.com/FariaDev/summa/releases/..%2f..%2fevil');
    assert.equal(result, false, 'sem o atalho, o nativo pergunta — e o Cancelar não abre');
    assert.equal(dialog.messageCalls.length, 1);
    assert.deepEqual(shell.opened, []);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

/* Ressalva da revisão: rótulo com controle/bidi não chega ao `detail`. */
test('#635: label com caracteres de controle e bidi é limpo antes do nativo', async () => {
  const {registrar: ipcMain, shell, dialog, runtime} = harness({messageResponse: 0});
  try {
    const label = 'guia\u202E\u0007com\u2066moc\u0085';
    await ipcMain.invoke('open-external', {kind: 'external-link', url: 'https://exemplo.com/guia', label});
    const detail = dialog.messageCalls[0].detail;
    assert.equal(detail.includes('\u202E'), false, 'sem override de direção');
    assert.equal(detail.includes('\u0007'), false, 'sem controle C0');
    assert.equal(detail.includes('\u2066'), false, 'sem isolate bidi');
    assert.equal(detail.includes('\u0085'), false, 'sem controle C1');
    assert.match(detail, /guiacommoc/, 'o texto visível continua legível');
    assert.deepEqual(shell.opened, []);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

test('#635: a lista conhecida é a dos links que a Mesa abre', () => {
  assert.equal(isKnownExternalUrl('https://github.com/FariaDev/summa/releases/latest'), true);
  assert.equal(isKnownExternalUrl('https://github.com/xournalpp/xournalpp/releases/latest'), true);
  assert.equal(isKnownExternalUrl('https://opencode.ai/console'), true);
  assert.equal(isKnownExternalUrl('https://opencode.ai/v2/docs/'), true);
  assert.equal(isKnownExternalUrl('https://github.com/FariaDev/summa'), false, 'só as releases, não o repo inteiro');
  assert.equal(isKnownExternalUrl('https://github.com/Atacante/summa/releases/tag/v1'), false);
  assert.equal(isKnownExternalUrl('https://opencode.ai.evil.com/console'), false);
  assert.equal(isKnownExternalUrl('http://opencode.ai/console'), false);
});
