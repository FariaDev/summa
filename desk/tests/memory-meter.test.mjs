/* O medidor do portão de memória (#253): lê a saída de cada plataforma e
   recusa com a saída recebida quando o formato muda. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFootprintKb,linuxPssKb,memoryProbe,formatMemory} from './memory-meter.mjs';

test('footprint do macOS em MB, KB e GB vira KiB', () => {
  assert.equal(parseFootprintKb('Electron Helper (Renderer) [812]: 64-bit    Footprint: 84 MB (16384 bytes per page)'), 86016);
  assert.equal(parseFootprintKb('x [1]: 64-bit    Footprint: 512 KB (16384 bytes per page)'), 512);
  assert.equal(parseFootprintKb('x [1]: 64-bit    Footprint: 1.5 GB (16384 bytes per page)'), 1572864);
});

test('saída do footprint sem a linha esperada falha com o que veio', () => {
  assert.throws(() => parseFootprintKb('footprint: no process', 42), /pid 42 sem "Footprint: N MB": "footprint: no process"/);
});

test('PSS do Linux: o próprio processo tem memória; pid que saiu vale 0', {skip: process.platform !== 'linux' && 'só Linux tem smaps_rollup'}, () => {
  assert.ok(linuxPssKb(process.pid) > 0);
  assert.equal(linuxPssKb(2 ** 22 + 1), 0);
});

test('a medida da plataforma: Linux e macOS medem, o resto diz por quê', () => {
  const probe = memoryProbe();
  if (process.platform === 'linux' || process.platform === 'darwin') assert.equal(probe.ok, true);
  else assert.match(probe.reason, /sem medida de memória por processo em/);
});

test('a linha do relatório põe o total e os tipos do maior para o menor', () => {
  assert.equal(formatMemory({totalMb: 690, byType: {Utility: 30, Tab: 400, Browser: 200}}), '690 MB (Tab 400, Browser 200, Utility 30)');
});
