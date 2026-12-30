// @ts-check
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CENA_MINIMIZADA,
  CENAS_PADRAO,
  resolverCenas,
  roteiroMinimizarWindows,
} from '../scripts/medicao/versoes.mjs';

test('resolverCenas mantém as cenas padrão inalteradas sem flags extras', () => {
  assert.deepEqual(resolverCenas([], 'win32'), ['sem-pdf', 'com-pdf']);
  assert.deepEqual(resolverCenas([], 'linux'), ['sem-pdf', 'com-pdf']);
  assert.deepEqual(CENAS_PADRAO, ['sem-pdf', 'com-pdf']);
});

test('resolverCenas acrescenta com-pdf-minimizada no Windows e recusa fora dele', () => {
  assert.deepEqual(
    resolverCenas(['--minimizada'], 'win32'),
    ['sem-pdf', 'com-pdf', CENA_MINIMIZADA],
  );
  assert.deepEqual(
    resolverCenas(['--cena', 'com-pdf-minimizada'], 'win32'),
    [CENA_MINIMIZADA],
  );
  assert.deepEqual(
    resolverCenas(['--cena', 'com-pdf', '--minimizada'], 'win32'),
    ['com-pdf', CENA_MINIMIZADA],
  );
  assert.throws(
    () => resolverCenas(['--minimizada'], 'linux'),
    /só vale no Windows/,
  );
  assert.throws(
    () => resolverCenas(['--cena', 'com-pdf-minimizada'], 'linux'),
    /só vale no Windows/,
  );
  assert.throws(
    () => resolverCenas(['--cena', 'invalida'], 'win32'),
    /esperado subconjunto/,
  );
});

test('roteiroMinimizarWindows deduplica PIDs e recusa lista vazia ou inválida', () => {
  const ps = roteiroMinimizarWindows([101, 202, 101, -5, 0, NaN]);
  assert.match(ps, /\[uint32\[\]\]@\(101,202\)/);
  assert.match(ps, /ShowWindow\(h, 6\)/);
  assert.match(ps, /IsIconic\(h\)/);
  assert.throws(() => roteiroMinimizarWindows([]), /nenhum PID válido/);
  assert.throws(() => roteiroMinimizarWindows([0, -1]), /nenhum PID válido/);
});
