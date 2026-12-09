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

/* #775: o Windows reusou o pid do main morto para o Electron do teste
   vizinho (rodam 2 por vez). Sem guardar o início da raiz antes do quit, a
   faxina confundia os filhos do vizinho com órfãos nossos e os matava —
   `activity-card-ui` e `preview-fallback-reopen-ui` travaram no boot na
   fatia 3 do lote 1 no mesmo minuto em que a dupla anterior fechou. */
test('treeSurvivors não toca nos filhos de um pid reusado pelo vizinho (#775)', () => {
  const table = parseWindowsProcessTable([
    '100 1 2000',   // pid reusado: main do vizinho, nasceu depois do nosso
    '101 100 1100', // órfão nosso: nasceu do main original (início 1000)
    '201 100 2100', // renderer do vizinho
    '202 201 2200', // neto do vizinho
    '300 1 2050',   // terceiro qualquer
  ].join('\n'));
  assert.deepEqual(treeSurvivors(100, table, '1000').map((row) => row.pid), [101],
    'só o órfão nascido do main original entra na faxina');
});

test('treeSurvivors sem reuso continua achando os órfãos do main morto (#775)', () => {
  const table = parseWindowsProcessTable([
    '101 100 1100', // órfão nosso
    '102 101 1200', // neto nosso
    '103 100 0500', // impossível para o nosso main (nasceu antes dele): fora
    '300 1 2050',
  ].join('\n'));
  assert.deepEqual(treeSurvivors(100, table, '1000').map((row) => row.pid), [101, 102]);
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
