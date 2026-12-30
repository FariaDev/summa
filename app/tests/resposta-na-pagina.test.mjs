// @ts-check
/* A resposta entre as linhas do PDF, o lugar dos menus em janela pequena e o
   reabrir das abas: só as contas, sem DOM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {blankRow, foldShift, lineRects} from '../casca-real/src/pdf/page-fold.mjs';
import {inlinePrompt} from '../casca-real/src/pdf/pdf-quote.mjs';
import {popPlace} from '../casca-real/src/tutor/pop-space.mjs';
import {overflowTabs} from '../casca-real/src/tabs-model.mjs';

/** Uma faixa de pixels em que cada letra é uma linha: `x` com tinta, `.` em branco. */
const faixa = (/** @type {string} */ linhas) => new Uint8ClampedArray([...linhas].flatMap((linha) => Array.from({length: 4}, (_, i) => (linha === 'x' && i === 2 ? [0, 0, 0, 255] : [255, 255, 255, 255])).flat()));

test('a página é cortada numa linha em branco, nunca no meio de uma letra', () => {
  assert.equal(blankRow(faixa('xxx...xx'), 4), 4, 'no meio do vão');
  assert.equal(blankRow(faixa('.'.repeat(40)), 4), 6, 'vão grande: perto do trecho');
  assert.equal(blankRow(faixa('xxxx'), 4), 0, 'sem vão, onde o trecho acaba');
  const escura = new Uint8ClampedArray(4 * 4 * 3).fill(10);
  assert.equal(blankRow(escura, 4), 0, 'um bloco de tinta por igual não é papel');
});

test('o texto de baixo desce junto em qualquer rotação da página', () => {
  assert.deepEqual([0, 90, 180, 270].map((giro) => foldShift(giro, '9px')), ['0 9px', '9px 0', '0 calc(-1 * 9px)', 'calc(-1 * 9px) 0']);
});

test('um retângulo por linha do trecho, sem juntar as duas colunas da página', () => {
  const r = (/** @type {number} */ left, /** @type {number} */ top, /** @type {number} */ right, /** @type {number} */ bottom) => ({left, top, right, bottom});
  assert.deepEqual(lineRects([r(10, 0, 50, 12), r(52, 1, 90, 11), r(10, 20, 40, 32)]), [r(10, 0, 90, 12), r(10, 20, 40, 32)]);
  assert.equal(lineRects([r(10, 0, 50, 12), r(300, 0, 360, 12)]).length, 2);
  assert.equal(lineRects([r(10, 0, 10, 12)]).length, 0, 'pedaço vazio do PDF.js');
});

test('a pergunta vai com o trecho citado; a resposta na faixa vai sozinha', () => {
  assert.equal(inlinePrompt('2. Derive g(x).\n\n(Lista.pdf, p. 1)', 'E agora?'), '> 2. Derive g(x).\n>\n> (Lista.pdf, p. 1)\n\nE agora?');
  assert.equal(inlinePrompt('', 'E agora?'), 'E agora?');
});

test('em janela pequena o menu cabe inteiro na janela', () => {
  assert.deepEqual(popPlace({left: 74, bottom: 350, width: 262}, {width: 480, height: 433}), {left: 74, bottom: 83, width: 262, maxHeight: 342});
  assert.equal(popPlace({left: 300, bottom: 350, width: 330}, {width: 480, height: 433}).left, 142);
  assert.equal(popPlace({left: 0, bottom: 350, width: 600}, {width: 480, height: 433}).width, 464);
});

test('a ferramenta aberta guarda o nome inteiro ao encolher as abas', () => {
  assert.deepEqual(overflowTabs([{width: 240, keep: false}, {width: 190, keep: true, min: 190}], 340, 40, 2), [0]);
});
