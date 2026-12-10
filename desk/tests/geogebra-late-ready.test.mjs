/* GeoGebra lento (#7 no achado): depois do prazo a barra dizia "não carregou"
   mesmo com o applet pronto depois, e fechar e reabrir no meio deixava o
   "Carregando…" para sempre. A sonda continua em baixa frequência depois do
   prazo até a view sumir (o `ok:true` tardio limpa a falha); a reabertura sem
   applet pronto reinicia a sonda; nada fica vivo depois de destruída. O
   Electron é o falso com nome e o prazo é curto. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createI18n} from '../src/i18n.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};

const require = createRequire(import.meta.url);
const {createGeogebraHost} = require('../geogebra-host.cjs');
const {FakeGgbApplet} = require('./fixtures/fake-ggb-applet.cjs');
const {createFakeViewClass, createFakeWindow, createFakeIpcMain, fakeSnapshotTarget} = require('./fixtures/fake-ggb-electron.cjs');

const ptTutor = (key, args) => createI18n({catalogs: {'pt-BR': ptBR, en}, language: 'pt-BR'}).t(key, args);
const RECT = {x: 10, y: 40, width: 600, height: 400};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function setup({ready = false, deadline = 120, gateProbes = false} = {}) {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'ggb-late-'));
  const applet = new FakeGgbApplet();
  const readyFlag = {value: ready};
  const ipcMain = createFakeIpcMain();
  const state = {ggbBase64: ''};
  const window = createFakeWindow(() => {});
  const ViewClass = createFakeViewClass(applet, readyFlag, {gateProbes});
  const host = createGeogebraHost({
    WebContentsView: ViewClass, win: () => window, deskState: () => state, courseKey: () => 'Calc',
    snapshotTarget: fakeSnapshotTarget(state), runtime, deskDir: runtime, appendLog() {}, tutorT: ptTutor, ggbPage: '/ggb-falso.html', openDeadlineMs: deadline,
    openExternal: () => {}, confirmExternal: () => false,
  });
  host.register(ipcMain);
  const readySends = () => window.sent.filter((entry) => entry.channel === 'ggb-ready').map((entry) => entry.payload.ok);
  const cleanup = () => {
    host.close();
    fs.rmSync(runtime, {recursive: true, force: true});
  };
  return {applet, readyFlag, ipcMain, state, window, host, runtime, cleanup, ViewClass, readySends};
}

async function waitForSends(readySends, count, what) {
  const start = Date.now();
  while (readySends().length < count) {
    if (Date.now() - start > 5000) throw Error(`sem aviso: ${what}`);
    await sleep(20);
  }
  return readySends();
}

test('applet pronto depois do prazo ainda manda ok:true e limpa a falha', async () => {
  const ctx = setup({ready: false, deadline: 120});
  try {
    ctx.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
    assert.deepEqual(await waitForSends(ctx.readySends, 1, 'a falha do prazo'), [false]);
    ctx.readyFlag.value = true;
    assert.deepEqual(await waitForSends(ctx.readySends, 2, 'o ok tardio'), [false, true]);
  } finally {
    ctx.cleanup();
  }
});

test('reabertura sem applet pronto reinicia a sonda', async () => {
  const ctx = setup({ready: false, deadline: 120});
  try {
    ctx.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
    assert.deepEqual(await waitForSends(ctx.readySends, 1, 'a falha da primeira abertura'), [false]);
    ctx.ipcMain.invoke('ggb-view', {visible: false});
    ctx.window.sent.length = 0;
    ctx.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
    assert.deepEqual(await waitForSends(ctx.readySends, 1, 'a falha da reabertura'), [false]);
  } finally {
    ctx.cleanup();
  }
});

test('view destruída não deixa intervalo vivo', async () => {
  const ctx = setup({ready: false, deadline: 120});
  try {
    ctx.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
    await waitForSends(ctx.readySends, 1, 'a falha do prazo');
    assert.equal(ctx.host.watchAlive(), true, 'a sonda devia seguir em baixa frequência');
    const view = ctx.ViewClass.instances[ctx.ViewClass.instances.length - 1];
    view.webContents.destroyed = true;
    view.webContents.listeners.get('destroyed')?.();
    await sleep(300);
    assert.equal(ctx.host.watchAlive(), false, 'nada podia ficar vivo depois de destruída');
    const count = ctx.readySends().length;
    await sleep(300);
    assert.equal(ctx.readySends().length, count, 'sem aviso depois de destruída');
  } finally {
    ctx.cleanup();
  }
});

test('documento novo com a aba aberta anuncia ggb-loading antes do pronto', async () => {
  const ctx = setup({ready: false, deadline: 60000});
  try {
    ctx.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
    await waitForSends(() => ctx.window.sent.filter((e) => e.channel === 'ggb-loading'), 1, 'o aviso de carga do documento');
    assert.deepEqual(ctx.readySends(), [], 'carregando: nenhum pronto ainda');
    ctx.readyFlag.value = true;
    assert.deepEqual(await waitForSends(ctx.readySends, 1, 'o pronto depois da carga'), [true]);
    const ordem = ctx.window.sent.map((e) => e.channel);
    assert.ok(ordem.indexOf('ggb-loading') < ordem.indexOf('ggb-ready'), 'a carga é anunciada antes do pronto');
  } finally {
    ctx.cleanup();
  }
});

test('sonda do documento velho não anuncia pronto no documento novo (reload)', async () => {
  const ctx = setup({ready: true, deadline: 60000, gateProbes: true});
  try {
    ctx.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
    await sleep(30); /* did-finish-load do 1º documento: sonda presa no gate */
    await ctx.ipcMain.invoke('ggb-retry');
    await sleep(30); /* did-finish-load do documento novo: carga anunciada, sonda nova presa */
    const contents = ctx.ViewClass.instances[0].webContents;
    contents.releaseProbe(); /* a sonda do ggb-view, com o pronto do documento velho */
    await sleep(30);
    assert.deepEqual(ctx.readySends(), [], 'o pronto do documento velho não descobre o novo');
    for (let i = 0; i < 10 && contents.pendingProbes.length; i++) {
      contents.releaseProbe();
      await sleep(10);
    }
    assert.deepEqual(await waitForSends(ctx.readySends, 1, 'o pronto do documento novo'), [true]);
    const ordem = ctx.window.sent.map((e) => e.channel);
    assert.ok(ordem.lastIndexOf('ggb-loading') < ordem.indexOf('ggb-ready'), 'a carga do documento novo vem antes do pronto dele');
  } finally {
    ctx.cleanup();
  }
});
