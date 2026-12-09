/* Arnés de encerramento dos testes de janela (`tests/proc-tree.mjs`): a
   faxina pós-quit do Windows (#772) e a soltura dos pipes quando o app
   precisa morrer à força. Filho e app são fakes com nome; nenhum processo
   de verdade entra, e a tabela do CIM é texto montado no teste. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {closeApp, parseWindowsProcessTable, treeSurvivors} from './proc-tree.mjs';

test('treeSurvivors acha o neto órfão pelo pid do main já morto (#772)', () => {
  const comMain = parseWindowsProcessTable([
    '100 1 111',
    '101 100 112',
    '102 101 113',
    '200 1 114',
  ].join('\n'));
  assert.deepEqual(treeSurvivors(100, comMain).map((row) => row.pid), [101, 102]);

  const semMain = comMain.filter((row) => row.pid !== 100);
  assert.deepEqual(treeSurvivors(100, semMain).map((row) => row.pid), [101, 102],
    'o CIM guarda o pai de criação: o órfão continua sob o pid do main');
  assert.deepEqual(treeSurvivors(200, semMain), [], 'processo alheio não entra na faxina');
});

/** Processo fake do Electron: `exit` só quando o teste mandar, pipes falsos. */
function fakeElectron({pid = 424242, exitCode = null} = {}) {
  const proc = new EventEmitter();
  proc.pid = pid;
  proc.exitCode = exitCode;
  proc.signalCode = null;
  proc.stdio = Array.from({length: 5}, () => ({
    destroyed: false,
    destroy() { this.destroyed = true; },
  }));
  return proc;
}

function fakeApp(proc) {
  return {evaluate: async () => {}, process: () => proc};
}

test('closeApp solta os pipes quando o app sai no prazo', async () => {
  const proc = fakeElectron({exitCode: 0});
  await closeApp(fakeApp(proc), {ledgerDir: '', requestQuit: async () => {}});
  assert.ok(proc.stdio.every((stream) => stream.destroyed), 'os cinco pipes são soltos');
});

test('closeApp solta os pipes também quando mata o app à força (#772)', async () => {
  const proc = fakeElectron();
  await assert.rejects(
    closeApp(fakeApp(proc), {timeout: 60, ledgerDir: '', requestQuit: async () => {}}),
    /não fechou em 0 s/,
  );
  assert.ok(proc.stdio.every((stream) => stream.destroyed),
    'app morto à força não deixa pipe aberto segurando o processo de teste');
});
