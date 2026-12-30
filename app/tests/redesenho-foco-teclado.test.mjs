// @ts-check
/* Trocar de seção com o mouse não deixa contorno; com o teclado, deixa. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {focusWithRing, fromKeyboard} from '../casca-real/src/focus-ring.mjs';

/** Como o WebKit: `focus` em quem já tem foco não refaz o contorno. */
function botao() {
  const el = {ativo: false, anel: false, blur() { el.ativo = el.anel = false; }, focus(/** @type {any} */ o) { if (!el.ativo) { el.ativo = true; el.anel = o.focusVisible; } }};
  return el;
}

test('o clique no botão que já tinha contorno o tira, e o teclado o traz', () => {
  const el = botao();
  focusWithRing(/** @type {any} */ (el), fromKeyboard({detail: 0}));
  assert.equal(el.anel, true);
  focusWithRing(/** @type {any} */ (el), fromKeyboard({detail: 1}));
  assert.deepEqual([el.ativo, el.anel], [true, false]);
});
