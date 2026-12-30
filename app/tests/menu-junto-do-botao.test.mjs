// @ts-check
/* O menu encosta no botão que o abriu e alinha por um dos lados dele. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {joinPlace} from '../casca-real/src/menu-join.mjs';

const vao = (/** @type {number} */ left, /** @type {number} */ right) => ({left, right, width: right - left});
const sala = vao(0, 400);

test('perto da borda esquerda do botão, alinha por ela, com a borda por fora', () => {
  assert.deepEqual(joinPlace(vao(20, 60), vao(24, 224), sala), {left: 19, flushLeft: true, flushRight: false});
});

test('perto da borda direita, alinha por ela', () => {
  assert.deepEqual(joinPlace(vao(340, 372), vao(180, 380), sala), {left: 173, flushLeft: false, flushRight: true});
});

test('sem espaço de um lado, vai para o outro', () => {
  const {left, flushRight} = joinPlace(vao(340, 372), vao(338, 538), sala);
  assert.equal(left, 173);
  assert.equal(flushRight, true);
});

test('sem espaço dos dois lados, fica dentro da sala, com curva dos dois lados do botão', () => {
  assert.deepEqual(joinPlace(vao(200, 230), vao(150, 520), sala), {left: 30, flushLeft: false, flushRight: false});
});

test('da largura do botão, os dois lados ficam retos', () => {
  assert.deepEqual(joinPlace(vao(50, 250), vao(49, 251), sala), {left: 49, flushLeft: true, flushRight: true});
});
