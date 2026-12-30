// @ts-check
/* Acertos de alinhamento que têm lógica: a aba que não cabe vai para o menu, e os
   sinais do Sobre viram ícones do app. O resto se confere nas capturas. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {overflowTabs, splitTabName, TAB_MIN} from '../casca-real/src/tabs-model.mjs';

/** @param {string} nomes @param {number} [aberta] */
const abas = (nomes, aberta = 0) => nomes.split(' ').map((largura, i) => ({width: Number(largura), keep: i === aberta}));

test('com espaço, nenhuma aba vai para o menu', () => {
  assert.deepEqual(overflowTabs(abas('200 200 100'), 504, 40, 2), []);
});
test('as abas encolhem antes de alguma sair da tira', () => {
  assert.deepEqual(overflowTabs(abas('240 240 240'), 3 * TAB_MIN + 4, 40, 2), []);
});
test('as que não cabem saem do fim, e sobra lugar para o botão do menu', () => {
  assert.deepEqual(overflowTabs(abas('240 240 240 240'), 3 * TAB_MIN + 4, 40, 2), [2, 3]);
});
test('a aba aberta nunca sai, nem no fim da tira nem larga demais', () => {
  assert.deepEqual(overflowTabs(abas('240 240 240 240', 3), 3 * TAB_MIN + 4, 40, 2), [1, 2]);
  assert.deepEqual(overflowTabs(abas('240 90', 0), 60, 40, 2), [1]);
});
test('depois da primeira que sai, nenhuma mais estreita fura a ordem', () => {
  assert.deepEqual(overflowTabs(abas('140 140 60'), 240, 40, 2), [1, 2]);
});
test('o nome encolhe pelo meio e guarda o fim, que diferencia as provas', () => {
  assert.deepEqual(splitTabName('1a avaliação de M003-A 2018-2'), ['1a avaliação de', ' M003-A 2018-2']);
  assert.deepEqual(splitTabName('Lista 3'), ['Lista 3', '']);
  for (const nome of ['Apostilacompletadecálculo', 'Resolução da lista 12 de exercícios 😀😀']) assert.equal(splitTabName(nome).join(''), nome);
});
