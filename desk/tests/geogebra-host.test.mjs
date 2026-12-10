/* GeoGebra sob demanda no host (#53): com a aba fechada, o serviço pede ao
   renderer para abrir, espera o applet e a restauração da matéria e só então
   roda o comando; cada resposta nova começa com o quadro vazio e o botão
   "Voltar" restaura. O Electron é o falso com nome (`fake-ggb-electron.cjs`) e o
   applet, o `FakeGgbApplet`; o código do host roda de verdade. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createI18n} from '../src/i18n.mjs';
import {guideFor} from '../src/extensions/mesa-geogebra/guide.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};
const require = createRequire(import.meta.url);
const {createGeogebraHost} = require('../geogebra-host.cjs');
const {FakeGgbApplet} = require('./fixtures/fake-ggb-applet.cjs');
const {createFakeViewClass, createFakeWindow, createFakeIpcMain, fakeSnapshotTarget, fakeSwitchableSnapshotTarget, gateNextBase64, gateBase64Queue} = require('./fixtures/fake-ggb-electron.cjs');

const ptTutor = (key, args) => createI18n({catalogs: {'pt-BR': ptBR, en}, language: 'pt-BR'}).t(key, args);
const ptText = (value) => createI18n({catalogs: {'pt-BR': ptBR, en}, language: 'pt-BR'}).text(value);
const enTutor = (key, args) => createI18n({catalogs: {'pt-BR': ptBR, en}, language: 'en'}).t(key, args);

const RECT = {x: 10, y: 40, width: 600, height: 400};

/** O renderer de mentira: ao ouvir `ggb-open` abre a aba (manda o retângulo), como `selectTab('geogebra')`. */
function setup({answerOpen = true, ready = true, saved = '', ggbPackDir = '', tutorLanguage = 'pt-BR', confirmExternal = async () => true, saveRefused = false, switchableTarget = false} = {}) {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'ggb-host-'));
  const applet = new FakeGgbApplet();
  const readyFlag = {value: ready};
  const ipcMain = createFakeIpcMain();
  const state = {ggbBase64: saved};
  const opened = [];
  const confirmed = [];
  const logs = [];
  const window = createFakeWindow((channel) => {
    if (channel === 'ggb-open' && answerOpen) setTimeout(() => ipcMain.invoke('ggb-view', {visible: true, rect: RECT}), 5);
  });
  const ViewClass = createFakeViewClass(applet, readyFlag);
  const targetControl = switchableTarget ? fakeSwitchableSnapshotTarget('A') : null;
  const host = createGeogebraHost({
    WebContentsView: ViewClass, win: () => window, deskState: () => state, courseKey: () => 'Calc',
    snapshotTarget: targetControl ? targetControl.target : saveRefused ? () => ({key: 'Calc', save: () => false}) : fakeSnapshotTarget(state), runtime, deskDir: runtime, appendLog: (area, line, extra) => logs.push({area, line, extra}), tutorT: tutorLanguage === 'en' ? enTutor : ptTutor, ggbPage: '/ggb-falso.html', openDeadlineMs: 400, ggbPackDir,
    openExternal: (url) => opened.push(url),
    confirmExternal: (url) => { confirmed.push(url); return confirmExternal(url); },
  });
  host.register(ipcMain);
  const cleanup = () => { host.close(); fs.rmSync(runtime, {recursive: true, force: true}); };
  return {applet, readyFlag, ipcMain, state, window, host, runtime, cleanup, ViewClass, opened, confirmed, logs, targetControl};
}

test('a view do GeoGebra não ganha permissão de página e não sai da própria página', async (t) => {
  /* Revisão de segurança: antes, a sessão `persist:geogebra` concedia tudo e a view
     seguia qualquer link; agora só a cópia passa, a navegação fica no documento
     do applet e link externo vai só ao navegador do sistema (https). */
  const {ipcMain, ViewClass, opened, confirmed, cleanup} = setup();
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const contents = ViewClass.instances[0].webContents;
  assert.equal(await contents.askPermission('media'), false);
  assert.equal(await contents.askPermission('notifications'), false);
  assert.equal(contents.checkPermission('geolocation'), false);
  assert.equal(await contents.askPermission('clipboard-sanitized-write'), true);
  assert.equal(contents.navigate('https://evil.example/').defaultPrevented, true);
  assert.equal(contents.navigate(contents.getURL()).defaultPrevented, false);
  assert.deepEqual(contents.openWindow('https://exemplo.org/ajuda'), {action: 'deny'});
  assert.deepEqual(contents.openWindow('file:///etc/passwd'), {action: 'deny'});
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(confirmed, ['https://exemplo.org/ajuda'], 'o link passa pelo diálogo da Mesa (#81)');
  assert.deepEqual(opened, ['https://exemplo.org/ajuda']);
});

test('link externo do applet recusado no diálogo não abre no navegador (#81)', async (t) => {
  const {ipcMain, ViewClass, opened, confirmed, cleanup} = setup({confirmExternal: async () => false});
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const contents = ViewClass.instances[0].webContents;
  assert.deepEqual(contents.openWindow('https://evil.example/phishing'), {action: 'deny'});
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(confirmed, ['https://evil.example/phishing']);
  assert.deepEqual(opened, [], 'o "Cancelar" do diálogo mantém o navegador fechado');
});

test('com a aba fechada, o pedido do tutor abre o applet e roda o comando', async (t) => {
  const {applet, window, host, cleanup} = setup();
  t.after(cleanup);
  const result = await host.service.run({command: 'f(x)=x^2'});
  assert.equal(result.ok, true);
  assert.deepEqual(window.sent.filter((item) => item.channel === 'ggb-open').length, 1);
  assert.deepEqual(applet.commands, ['f(x)=x^2']);
  assert.match(result.state.objects, /f: x\^2/);
  assert.deepEqual(result.board, {cleared: false});
});

test('com a aba já aberta não pede para abrir de novo', async (t) => {
  const {window, host, ipcMain, cleanup} = setup();
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  await host.service.run({command: 'a=1'});
  assert.equal(window.sent.filter((item) => item.channel === 'ggb-open').length, 0);
});

test('captura antiga não sobrescreve uma captura mais nova da mesma matéria', async (t) => {
  const {applet, ipcMain, state, ViewClass, cleanup} = setup();
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const contents = ViewClass.instances[0].webContents;
  const execute = contents.executeJavaScript.bind(contents);
  const old = Promise.withResolvers();
  const started = Promise.withResolvers();
  contents.executeJavaScript = async (code) => {
    if (!code.includes('typeof window.ggbApplet.getBase64')) return execute(code);
    contents.executeJavaScript = execute;
    const data = await execute(code);
    started.resolve();
    await old.promise;
    return data;
  };
  applet.evalCommand('a=1');
  const first = ipcMain.invoke('ggb-snapshot');
  await started.promise;
  applet.evalCommand('b=2');
  assert.equal((await ipcMain.invoke('ggb-snapshot')).saved, true);
  old.resolve();
  assert.deepEqual(await first, {saved: false, reason: 'stale'});
  assert.equal(state.ggbBase64, applet.getBase64());
});

/** Espera um sinal observável (objeto no applet, log, envio ao renderer). */
async function waitFor(check, what, timeout = 5000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error(`sem sinal: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** Simula o documento novo do resize: applet vazio, janela nova (sem a época
 *  carimbada, #689 R3) e `did-finish-load` de novo. */
function reloadDocument(ViewClass, applet) {
  applet.objects.clear();
  const contents = ViewClass.instances[0].webContents;
  if (contents.window) contents.window.__ggbEpoch = undefined;
  contents.listeners.get('did-finish-load')();
}

test('construção acima do teto: o resize não volta ao snapshot velho; loga e avisa a barra (#689)', async (t) => {
  const seed = new FakeGgbApplet();
  seed.evalCommand('velho=1');
  const {applet, ipcMain, state, ViewClass, window, host, logs, cleanup} = setup({saved: seed.getBase64()});
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  await waitFor(() => applet.objects.has('velho'), 'snapshot inicial restaurado');
  applet.objects.clear();
  applet.evalCommand(`grande=${'x'.repeat(400000)}`);
  assert.ok(applet.getBase64().length > 400000, 'a construção viva passa do teto');
  host.captureConstruction();
  await waitFor(() => logs.some((log) => log.extra?.reason === 'tooBig'), 'log do motivo tooBig');
  const failure = logs.find((log) => log.extra?.reason === 'tooBig');
  assert.equal(failure.area, 'ggb');
  assert.equal(failure.extra.limit, 400000);
  assert.equal(failure.extra.size, applet.getBase64().length);
  const note = window.sent.filter((item) => item.channel === 'ggb-board').at(-1)?.payload;
  assert.equal(ptText(note?.note), ptBR['ggb.bar.saveFailed'], 'a barra recebe o aviso pelo canal do quadro');
  assert.equal(state.ggbBase64, seed.getBase64(), 'o snapshot velho continua sendo o salvo em disco');
  reloadDocument(ViewClass, applet);
  await waitFor(() => applet.objects.has('grande'), 'construção viva de volta depois do resize');
  assert.equal(applet.objects.has('velho'), false, 'o snapshot velho não cobriu a construção viva');
});

test('save() recusado: o resize não volta ao snapshot velho; loga e avisa a barra (#689)', async (t) => {
  const seed = new FakeGgbApplet();
  seed.evalCommand('velho=1');
  const {applet, ipcMain, state, ViewClass, window, host, logs, cleanup} = setup({saved: seed.getBase64(), saveRefused: true});
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  await waitFor(() => applet.objects.has('velho'), 'snapshot inicial restaurado');
  applet.objects.clear();
  applet.evalCommand('viva=9');
  host.captureConstruction();
  await waitFor(() => logs.some((log) => log.extra?.reason === 'saveRefused'), 'log do motivo saveRefused');
  const note = window.sent.filter((item) => item.channel === 'ggb-board').at(-1)?.payload;
  assert.equal(ptText(note?.note), ptBR['ggb.bar.saveFailed'], 'a barra recebe o aviso pelo canal do quadro');
  assert.equal(state.ggbBase64, seed.getBase64(), 'o snapshot velho continua sendo o salvo em disco');
  reloadDocument(ViewClass, applet);
  await waitFor(() => applet.objects.has('viva'), 'construção viva de volta depois do resize');
  assert.equal(applet.objects.has('velho'), false, 'o snapshot velho não cobriu a construção viva');
});

test('exatamente o teto de 400 mil continua salvando; um caractere a mais devolve o motivo (#689)', async (t) => {
  const {applet, ipcMain, state, logs, cleanup} = setup();
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  applet.getBase64 = () => 'a'.repeat(400000);
  assert.deepEqual(await ipcMain.invoke('ggb-snapshot'), {saved: true, size: 400000});
  assert.equal(state.ggbBase64.length, 400000);
  applet.getBase64 = () => 'a'.repeat(400001);
  assert.deepEqual(await ipcMain.invoke('ggb-snapshot'), {saved: false, reason: 'tooBig', size: 400001});
  assert.ok(logs.some((log) => log.extra?.reason === 'tooBig'), 'o que passa do teto deixa log');
});

test('a frase do aviso de snapshot não salvo é curta em pt e en (#689)', () => {
  assert.ok(ptBR['ggb.bar.saveFailed'].length <= 80, `pt: ${ptBR['ggb.bar.saveFailed']}`);
  assert.ok(en['ggb.bar.saveFailed'].length <= 80, `en: ${en['ggb.bar.saveFailed']}`);
});

test('falha velha resolve depois da nova: não sobrescreve a cópia viva (#689 F1)', async (t) => {
  const seed = new FakeGgbApplet();
  seed.evalCommand('velho=1');
  const {applet, ipcMain, ViewClass, cleanup} = setup({saved: seed.getBase64()});
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  await waitFor(() => applet.objects.has('velho'), 'snapshot inicial restaurado');
  const contents = ViewClass.instances[0].webContents;
  applet.objects.clear();
  applet.evalCommand(`deltaUm=${'x'.repeat(400000)}`);
  const gate = gateNextBase64(contents);
  const first = ipcMain.invoke('ggb-snapshot');
  await gate.started;
  applet.objects.clear();
  applet.evalCommand(`deltaDois=${'y'.repeat(400000)}`);
  assert.equal((await ipcMain.invoke('ggb-snapshot')).reason, 'tooBig', 'a captura nova falha e guarda a cópia');
  gate.release();
  assert.deepEqual(await first, {saved: false, reason: 'stale'}, 'a velha que resolve depois não assenta');
  reloadDocument(ViewClass, applet);
  await waitFor(() => applet.objects.has('deltaDois'), 'cópia viva nova restaurada');
  assert.equal(applet.objects.has('deltaUm'), false, 'a falha velha não cobriu a cópia nova');
});

test('sucesso velho resolve depois de falha nova: não grava nem apaga a cópia (#689 F2)', async (t) => {
  const seed = new FakeGgbApplet();
  seed.evalCommand('velho=1');
  const {applet, ipcMain, state, ViewClass, cleanup} = setup({saved: seed.getBase64()});
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  await waitFor(() => applet.objects.has('velho'), 'snapshot inicial restaurado');
  const contents = ViewClass.instances[0].webContents;
  applet.objects.clear();
  applet.evalCommand('pequena=1');
  const gate = gateNextBase64(contents);
  const first = ipcMain.invoke('ggb-snapshot');
  await gate.started;
  applet.objects.clear();
  applet.evalCommand(`grande=${'y'.repeat(400000)}`);
  assert.equal((await ipcMain.invoke('ggb-snapshot')).reason, 'tooBig', 'a falha nova guarda a cópia viva');
  gate.release();
  assert.deepEqual(await first, {saved: false, reason: 'stale'}, 'o sucesso velho vira stale');
  assert.equal(state.ggbBase64, seed.getBase64(), 'o sucesso velho não grava a construção pequena em disco');
  reloadDocument(ViewClass, applet);
  await waitFor(() => applet.objects.has('grande'), 'construção viva restaurada');
  assert.equal(applet.objects.has('pequena'), false, 'a cópia viva não foi apagada pelo sucesso velho');
});

test('troca de matéria durante a captura (A→B→A): stale, sem salvar nem guardar cópia (#689 F3)', async (t) => {
  const seedA = new FakeGgbApplet();
  seedA.evalCommand('original=1');
  const seedB = new FakeGgbApplet();
  seedB.evalCommand('deB=2');
  const {applet, ipcMain, state, ViewClass, host, targetControl, cleanup} = setup({switchableTarget: true});
  t.after(cleanup);
  targetControl.seed('A', seedA.getBase64());
  targetControl.seed('B', seedB.getBase64());
  state.ggbBase64 = seedA.getBase64();
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  await waitFor(() => applet.objects.has('original'), 'matéria A restaurada');
  const contents = ViewClass.instances[0].webContents;
  const gate = gateNextBase64(contents, {readAtRelease: true});
  const pending = ipcMain.invoke('ggb-snapshot');
  await gate.started;
  targetControl.setKey('B');
  host.resetRestored();
  applet.objects.clear();
  applet.evalCommand('deB=2');
  targetControl.setKey('A');
  host.resetRestored();
  gate.release();
  assert.deepEqual(await pending, {saved: false, reason: 'stale'}, 'a captura atravessou trocas de matéria');
  assert.equal(targetControl.saved('A'), seedA.getBase64(), 'o documento de B não foi gravado em A');
  assert.equal(targetControl.saved('B'), seedB.getBase64(), 'nada foi gravado em B pela captura velha');
  assert.equal(state.ggbBase64, seedA.getBase64(), 'o estado continua o snapshot de A');
});

test('applet que lança na captura: retorno unavailable com log de debug (#689 F4)', async (t) => {
  const {ipcMain, ViewClass, logs, cleanup} = setup();
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const contents = ViewClass.instances[0].webContents;
  const execute = contents.executeJavaScript.bind(contents);
  contents.executeJavaScript = async (code, ...args) => {
    if (String(code).includes('typeof window.ggbApplet.getBase64')) throw new Error('documento recarregando');
    return execute(code, ...args);
  };
  assert.deepEqual(await ipcMain.invoke('ggb-snapshot'), {saved: false, reason: 'unavailable'});
  const failure = logs.find((log) => log.extra?.reason === 'unavailable');
  assert.ok(failure, 'a falha deixa linha no log');
  assert.equal(failure.extra.level, 'debug', 'corrida rotina de reload não suja o log como warn');
});

test('restore em espera não carimba a época velha por cima da nova (#689 R1)', async (t) => {
  const seed = new FakeGgbApplet();
  seed.evalCommand('velho=1');
  const {applet, ipcMain, ViewClass, host, readyFlag, cleanup} = setup({saved: seed.getBase64(), ready: false});
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  await new Promise((resolve) => setTimeout(resolve, 150));
  host.resetRestored();
  readyFlag.value = true;
  const contents = ViewClass.instances[0].webContents;
  await waitFor(() => applet.objects.has('velho'), 'restore aplicado quando o applet acordou');
  await waitFor(() => contents.window && contents.window.__ggbEpoch === 2, 'janela recarimbada com a época corrente');
  assert.equal((await ipcMain.invoke('ggb-snapshot')).saved, true, 'a captura seguinte não cai em stale pela época morta');
});

test('a mais nova não assenta (época), a velha válida assenta e o stale loga em debug (#689 R2)', async (t) => {
  const seed = new FakeGgbApplet();
  seed.evalCommand('velho=1');
  const {applet, ipcMain, state, ViewClass, host, logs, cleanup} = setup({saved: seed.getBase64()});
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  await waitFor(() => applet.objects.has('velho'), 'snapshot inicial restaurado');
  const contents = ViewClass.instances[0].webContents;
  applet.objects.clear();
  applet.evalCommand('valida=1');
  const gates = gateBase64Queue(contents);
  const firstGate = gates.enqueue();
  const first = ipcMain.invoke('ggb-snapshot');
  await firstGate.started;
  const secondGate = gates.enqueue(true);
  const second = ipcMain.invoke('ggb-snapshot');
  await secondGate.started;
  host.resetRestored();
  secondGate.release();
  assert.deepEqual(await second, {saved: false, reason: 'stale'}, 'a mais nova lê a época errada e não assenta nada');
  firstGate.release();
  assert.equal((await first).saved, true, 'a velha que leu o documento certo assenta quando a nova não assentou');
  assert.equal(state.ggbBase64, applet.getBase64(), 'a construção válida foi para o disco');
  const staleLog = logs.find((log) => log.extra?.reason === 'stale');
  assert.ok(staleLog, 'o descarte deixa linha no log');
  assert.equal(staleLog.extra.level, 'debug', 'o stale loga em debug');
});

test('aba que não abre no prazo: erro em uma frase, sem pendurar', async (t) => {
  const {host, cleanup} = setup({answerOpen: false});
  t.after(cleanup);
  await assert.rejects(host.service.run({command: 'a=1'}), /a aba GeoGebra não abriu a tempo/);
});

test('o erro que o tutor lê segue o idioma do tutor', async (t) => {
  const {host, cleanup} = setup({answerOpen: false, tutorLanguage: 'en'});
  t.after(cleanup);
  await assert.rejects(host.service.run({command: 'a=1'}), /the GeoGebra tab did not open in time/);
});

test('applet que não fica pronto no prazo: erro em uma frase que lembra a internet', async (t) => {
  const {host, cleanup} = setup({ready: false});
  t.after(cleanup);
  await assert.rejects(host.service.run({command: 'a=1'}), /o applet GeoGebra não ficou pronto a tempo \(ele precisa de internet\)/);
});

test('a construção salva da matéria é restaurada ANTES do primeiro comando e fica guardada como do aluno', async (t) => {
  const seed = new FakeGgbApplet();
  seed.evalCommand('aluno=(1,2)');
  const {applet, host, state, ipcMain, runtime, cleanup} = setup({saved: seed.getBase64()});
  t.after(cleanup);
  const result = await host.service.run({command: 'f(x)=x^2'});
  assert.deepEqual(result.board, {cleared: true, origin: 'student'});
  assert.deepEqual([...applet.objects.keys()], ['f']);
  const kept = JSON.parse(fs.readFileSync(path.join(runtime, 'ggb', 'Calc.kept.json'), 'utf8'));
  assert.equal(kept.length, 1);
  assert.equal(kept[0].origin, 'student');
  /* "Voltar" devolve a do aluno e a salva como a da matéria. */
  const back = await ipcMain.invoke('ggb-restore');
  assert.equal(back.restored, true);
  assert.deepEqual([...applet.objects.keys()], ['aluno']);
  assert.equal(state.ggbBase64, applet.getBase64());
});

test('segunda resposta começa vazia, a mesma resposta continua, e o renderer ouve cada mudança do quadro', async (t) => {
  const {applet, window, host, cleanup} = setup();
  t.after(cleanup);
  host.newRequest();
  await host.service.run({command: 'a=1'});
  host.newRequest();
  const second = await host.service.run({command: 'b=2'});
  assert.deepEqual(second.board, {cleared: true, origin: 'tutor'});
  await host.service.run({command: 'c=3'});
  assert.deepEqual([...applet.objects.keys()], ['b', 'c']);
  const boardEvents = window.sent.filter((item) => item.channel === 'ggb-board');
  assert.equal(boardEvents.length, 1);
  assert.equal(boardEvents[0].payload.canGoBack, true);
});

test('sem snapshot na abertura, o que o aluno desenha depois não é desfeito pelo snapshot do uso anterior (#53)', async (t) => {
  const {applet, state, host, cleanup} = setup();
  t.after(cleanup);
  host.newRequest();
  await host.service.run({command: 'a=1'});
  for (let waited = 0; !state.ggbBase64 && waited < 200; waited += 1) await new Promise((resolve) => setTimeout(resolve, 10)); // o snapshot do uso grava em segundo plano
  assert.ok(state.ggbBase64, 'o uso do tutor deixou um snapshot');
  applet.evalCommand('s=5');
  host.newRequest();
  const second = await host.service.run({command: 'b=2'});
  assert.deepEqual(second.board, {cleared: true, origin: 'student'});
  assert.deepEqual([...applet.objects.keys()], ['b']);
});

test('state e screenshot funcionam com a aba fechada e nunca limpam o quadro', async (t) => {
  const seed = new FakeGgbApplet();
  seed.evalCommand('aluno=(1,2)');
  const {applet, host, cleanup} = setup({saved: seed.getBase64()});
  t.after(cleanup);
  host.newRequest();
  const state = await host.service.state();
  assert.match(state.state.objects, /aluno/);
  const shot = await host.service.screenshot();
  assert.equal(Buffer.from(shot.png, 'base64').toString(), 'png-falso');
  assert.deepEqual([...applet.objects.keys()], ['aluno']);
});

test('M4: o resumo corta em 80 objetos, mas devolve o total para o texto avisar', async (t) => {
  const {applet, host, cleanup} = setup();
  t.after(cleanup);
  for (let i = 1; i <= 85; i += 1) applet.evalCommand(`o${i}=${i}`);
  const result = await host.service.state();
  assert.equal(result.state.count, 85);
  assert.equal(result.state.objects.split('\n').length, 80);
  assert.match(guideFor('pt-BR').stateText(result), /\(mostrando 80 de 85 objetos\)$/);
});

test('pedidos simultâneos do tutor rodam um por vez', async (t) => {
  const {applet, host, cleanup} = setup();
  t.after(cleanup);
  host.newRequest();
  await Promise.all([host.service.run({command: 'a=1'}), host.service.run({command: 'b=2'}), host.service.run({command: 'c=3'})]);
  assert.deepEqual(applet.commands, ['a=1', 'b=2', 'c=3']);
  assert.deepEqual([...applet.objects.keys()], ['a', 'b', 'c']);
});

test('a ponte HTTP do Pi usa o mesmo serviço e aceita "continuar"', async (t) => {
  const {applet, host, cleanup} = setup();
  t.after(cleanup);
  host.start();
  const bridgeFile = host.bridgeFile;
  for (let i = 0; i < 100 && !fs.existsSync(bridgeFile); i++) await new Promise((resolve) => setTimeout(resolve, 20));
  const {port, token} = JSON.parse(fs.readFileSync(bridgeFile, 'utf8'));
  const post = async (action, body, headerToken = token) => {
    const response = await fetch(`http://127.0.0.1:${port}/${action}`, {method: 'POST', headers: {'content-type': 'application/json', 'x-desk-token': headerToken}, body: JSON.stringify(body)});
    return {status: response.status, data: await response.json()};
  };
  assert.equal((await post('run', {command: 'a=1'}, 'errado')).status, 403);
  assert.equal((await post('run', {})).status, 400);
  host.newRequest();
  const first = await post('run', {command: 'a=1'});
  assert.equal(first.status, 200);
  host.newRequest();
  const kept = await post('run', {command: 'b=2', continuar: true});
  assert.deepEqual(kept.data.board, {cleared: false});
  assert.deepEqual([...applet.objects.keys()], ['a', 'b']);
});

test('trocar de matéria zera o quadro da resposta: o primeiro comando da outra guarda o que há nela', async (t) => {
  const {applet, host, cleanup} = setup();
  t.after(cleanup);
  host.newRequest();
  await host.service.run({command: 'a=1'});
  host.resetRestored();
  const used = await host.service.run({command: 'b=2'});
  assert.deepEqual(used.board, {cleared: true, origin: 'student'});
  assert.deepEqual([...applet.objects.keys()], ['b']);
});

/** Pacote instalado de mentira: só o que `readInstalledPack` confere. */
function seedInstalledPack(runtime) {
  const {PACK} = require('../geogebra-pack.cjs');
  const dir = path.join(runtime, 'pacote');
  fs.mkdirSync(path.join(dir, 'GeoGebra'), {recursive: true});
  fs.writeFileSync(path.join(dir, 'GeoGebra', 'deployggb.js'), '//');
  fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify({version: PACK.version, sha256: PACK.sha256}));
  return dir;
}

test('sem pacote offline, a view carrega o ggb.html da web com filtro só para geogebra.org', async (t) => {
  const {host, ipcMain, ViewClass, cleanup} = setup({ggbPackDir: '/nao-existe'});
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const view = ViewClass.instances[0];
  assert.deepEqual(view.webContents.loads, ['/ggb-falso.html']);
  assert.deepEqual(view.webContents.urls, []);
  assert.deepEqual(view.webContents.session.handledSchemes, []);
  assert.equal(typeof view.webContents.session.networkFilter, 'function', 'a sessão online também tem filtro');
  const decide = (url) => new Promise((resolve) => view.webContents.session.networkFilter({url}, resolve));
  assert.deepEqual(await decide('https://www.geogebra.org/apps/deployggb.js'), {cancel: false}, 'o applet carrega');
  assert.deepEqual(await decide('https://cdn.geogebra.org/x.js'), {cancel: false}, 'subdomínio do applet passa');
  assert.deepEqual(await decide('https://sink.exemplo/p.png?d=DADOS'), {cancel: true}, 'sink externo não sai');
  assert.deepEqual(await decide('http://127.0.0.1:9/p.png'), {cancel: true}, 'nem o sink local do teste');
  assert.deepEqual(await decide('file:///etc/passwd'), {cancel: true}, 'file: fora do app não sai');
  assert.equal(host.isOffline(), false);
});

test('com o pacote offline, a view carrega mesa-ggb://, registra o protocolo e fecha a rede (#55)', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ggb-host-pack-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const {host, ipcMain, ViewClass, cleanup} = setup({ggbPackDir: seedInstalledPack(root)});
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const view = ViewClass.instances[0];
  assert.deepEqual(view.webContents.urls, ['mesa-ggb://app/ggb.html']);
  assert.deepEqual(view.webContents.loads, [], 'não carrega o arquivo da web');
  assert.deepEqual(view.webContents.session.handledSchemes, ['mesa-ggb']);
  assert.equal(typeof view.webContents.session.networkFilter, 'function');
  assert.equal(host.isOffline(), true);
});

test('offline que não fica pronto: o erro não manda procurar internet (#55)', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ggb-host-pack-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const {host, cleanup} = setup({ready: false, ggbPackDir: seedInstalledPack(root)});
  t.after(cleanup);
  await assert.rejects(host.service.run({command: 'a=1'}), (error) => /o applet GeoGebra offline não ficou pronto a tempo/.test(error.message) && !/internet/.test(error.message));
});

/* Arrasto do divisor do chat (ajustes do GeoGebra): a view vira captura e some
   durante o arrasto; o retângulo final a devolve, com a mesma construção. */
test('ggb-freeze captura a view, esconde e o próximo ggb-view a devolve no retângulo novo', async (t) => {
  const {ipcMain, ViewClass, cleanup} = setup();
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const view = ViewClass.instances[0];
  const frozen = await ipcMain.invoke('ggb-freeze');
  assert.match(frozen.dataUrl, /^data:image\/png;base64,/);
  assert.equal(view.visible, false, 'durante o arrasto a view nativa não fica por cima do divisor');
  const wider = {x: 10, y: 40, width: 480, height: 400};
  await ipcMain.invoke('ggb-view', {visible: true, rect: wider});
  assert.equal(view.visible, true);
  assert.deepEqual(view.bounds, wider, 'volta no retângulo do fim do arrasto');
  assert.equal(ViewClass.instances.length, 1, 'a mesma view, sem criar outra');
});

test('ggb-freeze sem a aba aberta não cria view nem falha', async (t) => {
  const {ipcMain, ViewClass, cleanup} = setup();
  t.after(cleanup);
  assert.deepEqual(await ipcMain.invoke('ggb-freeze'), {dataUrl: ''});
  assert.equal(ViewClass.instances.length, 0);
});

/* A barra espelha o carregamento (auditoria de UI/UX, rodada 1, A4): o
   renderer mostra "Carregando…" até o `ggb-ready` chegar. */
async function waitGgbReady(sent, timeout, what) {
  const start = Date.now();
  for (;;) {
    const found = sent.filter((s) => s.channel === 'ggb-ready');
    if (found.length) return found;
    if (Date.now() - start > timeout) throw new Error(`sem ggb-ready: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

test('a barra espelha o carregamento: pronto avisa ok, travado avisa falha', async (t) => {
  const live = setup({ready: true});
  t.after(live.cleanup);
  await live.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const ok = await waitGgbReady(live.window.sent, 2000, 'o applet pronto');
  assert.ok(ok.length >= 1 && ok.every((s) => s.payload.ok === true), 'o pronto chega como {ok:true}');
  const stuck = setup({ready: false});
  t.after(stuck.cleanup);
  await stuck.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const failed = await waitGgbReady(stuck.window.sent, 5000, 'o applet travado');
  assert.deepEqual(failed.map((s) => s.payload), [{ok: false}], 'o travado chega como {ok:false}');
});

test('ggb-retry recarrega o documento do applet (rodada 3, achado 1)', async (t) => {
  const live = setup({ready: false});
  t.after(live.cleanup);
  /* Sem view criada, não há o que recarregar: devolve ok:false sem criar. */
  assert.deepEqual(await live.ipcMain.invoke('ggb-retry'), {ok: false});
  assert.equal(live.ViewClass.instances.length, 0, 'retry sem aba aberta não cria a view');
  await live.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const view = live.ViewClass.instances[0];
  assert.deepEqual(view.webContents.loads, ['/ggb-falso.html'], 'a abertura carrega o documento uma vez');
  /* Espera o documento terminar de carregar (o `did-finish-load` do fake é
     assíncrono) antes do retry: o aviso de falha prova que a sonda subiu, e
     o segundo aviso prova o mesmo para o documento recarregado — sem isto o
     cleanup pararia a sonda velha e a nova ficaria viva atrás do teste. */
  await waitGgbReady(live.window.sent, 5000, 'a primeira carga travada');
  assert.deepEqual(await live.ipcMain.invoke('ggb-retry'), {ok: true});
  assert.deepEqual(view.webContents.loads, ['/ggb-falso.html', '/ggb-falso.html'], 'o retry recarrega o mesmo documento');
  const inicio = Date.now();
  for (;;) {
    if (live.window.sent.filter((s) => s.channel === 'ggb-ready').length >= 2) break;
    if (Date.now() - inicio > 5000) throw new Error('sem ggb-ready da recarga');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
});

test('ggb-retry com o pacote offline recarrega o mesa-ggb://, não o arquivo da web', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ggb-host-retry-pack-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const {ipcMain, ViewClass, cleanup} = setup({ggbPackDir: seedInstalledPack(root)});
  t.after(cleanup);
  await ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const view = ViewClass.instances[0];
  assert.deepEqual(await ipcMain.invoke('ggb-retry'), {ok: true});
  assert.deepEqual(view.webContents.urls, ['mesa-ggb://app/ggb.html', 'mesa-ggb://app/ggb.html'], 'o retry usa o mesmo documento da abertura');
  assert.deepEqual(view.webContents.loads, []);
});

test('ggb-retry com a view destruída devolve ok:false e não carrega nada', async (t) => {
  const live = setup({ready: false});
  t.after(live.cleanup);
  await live.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const view = live.ViewClass.instances[0];
  view.webContents.destroyed = true;
  assert.deepEqual(await live.ipcMain.invoke('ggb-retry'), {ok: false});
  assert.deepEqual(view.webContents.loads, ['/ggb-falso.html'], 'nada novo foi carregado na view morta');
});

test('ggb-retry cuja recarga falha registra a falha no log do host', async (t) => {
  const live = setup({ready: false});
  t.after(live.cleanup);
  await live.ipcMain.invoke('ggb-view', {visible: true, rect: RECT});
  const view = live.ViewClass.instances[0];
  const loadFileOriginal = view.webContents.loadFile;
  view.webContents.loadFile = async () => { throw Error('disco sumiu'); };
  assert.deepEqual(await live.ipcMain.invoke('ggb-retry'), {ok: true});
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(
    live.logs.some((entry) => entry.area === 'ggb' && entry.line === 'applet não carregou: disco sumiu'),
    `a falha da recarga vai para o log com área e motivo: ${JSON.stringify(live.logs)}`,
  );
  /* Recarregar de verdade ao fim, senão o ciclo de vida fica pendurado no
     meio (did-finish-load nunca chega) e o processo não sai sem forçar. */
  view.webContents.loadFile = loadFileOriginal;
  assert.deepEqual(await live.ipcMain.invoke('ggb-retry'), {ok: true});
  await new Promise((resolve) => setTimeout(resolve, 50));
});
