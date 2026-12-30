// @ts-check
/* A calculadora da janela e a do tutor são duas cópias da mesma conta. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate} from '../casca-real/calculator.mjs';
import {calcularExpressao} from '../src-tauri/src/mesa-guias.mjs';

test('as duas dão o mesmo resultado', () => {
  for (const [conta, esperado] of [
    ['1000000000000 + 1', '1000000000001'], ['9007199254740991', '9007199254740991'], ['0.1+0.2', '0.3'], ['log(1000)', '3'], ['1.1*5e15', '5500000000000000'],
    /* Passou do inteiro exato: volta ao arredondamento de antes. */
    ['9007199254740992 + 1', '9007199254740000'],
    ['--5', '5'], ['-+5', '-5'], ['-2^2', '-4'], ['1E-3', '0.001'], ['2 × 3 − 1', '5'], ['6 ÷ 4', '1.5'], ['sen(pi/2)', '1'], ['tg(pi/4)', '1'],
  ]) assert.deepEqual([conta, calculate(conta), calcularExpressao(conta)], [conta, esperado, esperado]);
  for (const calcular of [calculate, calcularExpressao]) {
    assert.throws(() => calcular('tg(90)', true));
    assert.throws(() => calcular('5e'));
  }
});
