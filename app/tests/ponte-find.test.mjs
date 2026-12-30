// @ts-check
/* Comportamento da ponte com o `find.core.js` (core/find.bend): o contador
   "1 de 3" e o "próximo" da busca de `quaterniao` no PDF sintético, cujas
   ocorrências estão nas páginas físicas 13, 360 e 710 (impressas 3, 350
   e 700). Esperados derivados da regra escrita em BEND.md, não da saída
   do código sob teste. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ocorrenciaFind, proximoAlvoFind, textoContadorFind} from '../src/ponte-find.js';

const PAGINAS = [
  {page: 13, count: 1},
  {page: 360, count: 1},
  {page: 710, count: 1},
];

test('contador mostra "1 de 3" na página da primeira ocorrência', () => {
  assert.equal(textoContadorFind(PAGINAS, 13, 1), '1 de 3');
  assert.equal(textoContadorFind(PAGINAS, 360, 2), '2 de 3');
  assert.equal(textoContadorFind(PAGINAS, 710, 3), '3 de 3');
});

test('contador mostra só o total fora das páginas com ocorrência', () => {
  assert.equal(textoContadorFind(PAGINAS, 1, 0), '3');
  assert.equal(textoContadorFind(PAGINAS, 400, 0), '3');
});

test('contador some sem páginas e dobra ocorrências da mesma página', () => {
  assert.equal(textoContadorFind([], 1, 0), '');
  const dobrada = [{page: 5, count: 2}, {page: 9, count: 1}];
  assert.equal(textoContadorFind(dobrada, 5, 2), '2 de 3');
  assert.equal(textoContadorFind(dobrada, 9, 3), '3 de 3');
});

test('termo novo entra pela primeira ocorrência; recuar entra pela última', () => {
  assert.equal(proximoAlvoFind({ciclar: false, paraFrente: true, paginas: PAGINAS, paginaAtual: 400, ativa: 0}), 1);
  assert.equal(proximoAlvoFind({ciclar: false, paraFrente: false, paginas: PAGINAS, paginaAtual: 400, ativa: 0}), 3);
});

test('ciclar anda uma ocorrência e volta ao início depois da última', () => {
  assert.equal(proximoAlvoFind({ciclar: true, paraFrente: true, paginas: PAGINAS, paginaAtual: 13, ativa: 1}), 2);
  assert.equal(proximoAlvoFind({ciclar: true, paraFrente: true, paginas: PAGINAS, paginaAtual: 710, ativa: 3}), 1);
  assert.equal(proximoAlvoFind({ciclar: true, paraFrente: false, paginas: PAGINAS, paginaAtual: 13, ativa: 1}), 3);
  assert.equal(proximoAlvoFind({ciclar: true, paraFrente: false, paginas: PAGINAS, paginaAtual: 360, ativa: 2}), 1);
});

test('de outra página, o próximo cai na primeira ocorrência dela ou da seguinte', () => {
  assert.equal(proximoAlvoFind({ciclar: true, paraFrente: true, paginas: PAGINAS, paginaAtual: 400, ativa: 1}), 3);
  assert.equal(proximoAlvoFind({ciclar: true, paraFrente: true, paginas: PAGINAS, paginaAtual: 360, ativa: 1}), 2);
});

test('ocorrenciaFind traduz índice 1-based em página e posição', () => {
  assert.deepEqual(ocorrenciaFind(PAGINAS, 1), {page: 13, nth: 0});
  assert.deepEqual(ocorrenciaFind(PAGINAS, 3), {page: 710, nth: 0});
  assert.deepEqual(ocorrenciaFind([{page: 5, count: 2}, {page: 9, count: 1}], 2), {page: 5, nth: 1});
  assert.equal(ocorrenciaFind(PAGINAS, 0), null);
  assert.equal(ocorrenciaFind(PAGINAS, 4), null);
});
