// @ts-check
import assert from 'node:assert/strict';
import test from 'node:test';
import {readableMath} from '../casca-real/src/readable-math.mjs';

const CASOS = /** @type {[string, string][]} */ ([
  ['Como integro $x^2$?', 'Como integro x²?'],
  ['Derivar $\\frac{x^2}{2}$ e $\\sqrt{x+1}$', 'Derivar x²/2 e √(x+1)'],
  ['$\\int_0^1 e^{-x}\\,dx$', '∫₀¹ e⁻ˣ dx'],
  ['Prove $$a_n \\to \\infty$$ agora', 'Prove aₙ →∞ agora'],
  ['Limite \\(\\lim_{x\\to 0} f(x)\\)', 'Limite lim_(x→0) f(x)'],
  ['$x^{Q}$', 'x^Q'],
  ['Cortado $\\frac{a}{b}+x^…', 'Cortado a/b+x^…'],
  ['Custa R$ 5 ou R$ 10?', 'Custa R$ 5 ou R$ 10?'],
  ['De $5 a $10', 'De $5 a $10'],
  ['Sem conta', 'Sem conta'],
]);
for (const [guardado, visto] of CASOS) test(guardado, () => assert.equal(readableMath(guardado), visto));
