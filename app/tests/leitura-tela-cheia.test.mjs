// @ts-check
/* Tutor em tela cheia: a linha tem o mesmo número de letras em qualquer tamanho, e os
   quatro tamanhos continuam em ordem ("grande" maior que o padrão). Meio em por letra
   é a média medida da Wix Madefor em português (0,4666). */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../casca-real/style.css', import.meta.url), 'utf8');
const CHEIA = ':has(>body.chat-full:not(.mini-mode))';
/** @param {string} atributo @param {string} nome */
function valor(atributo, nome) {
  const inicio = css.indexOf(`:root${atributo}${CHEIA}{`);
  return inicio < 0 ? '' : new RegExp(`${nome}:([^;}]+(?:\\([^)]*\\)[^;}]*)?)`).exec(css.slice(inicio, css.indexOf('}', inicio) + 1))?.[1] ?? '';
}

test('os quatro tamanhos ficam em ordem na tela cheia', () => {
  const [pequeno, padrao, grande, maior] = ['[data-reading-size=small]', '', '[data-reading-size=large]', '[data-reading-size=larger]'].map((a) => parseFloat(valor(a, '--reading-size')));
  assert.equal(padrao, 16);
  assert.ok(pequeno < padrao && padrao < grande && grande < maior, [pequeno, padrao, grande, maior].join(' '));
});

test('cada largura fica na faixa confortável de letras por linha', () => {
  for (const [atributo, min, max] of /** @type {[string, number, number][]} */ ([['[data-reading-width=narrow]', 60, 72], ['', 76, 88], ['[data-reading-width=wide]', 95, 108]])) {
    const conta = valor(atributo, '--reading-column');
    const vezes = Number(/var\(--reading-size\) \* (\d+)/.exec(conta)?.[1]);
    const letras = vezes / 0.4666;
    assert.ok(letras >= min && letras <= max, `${atributo || 'padrão'}: ${letras.toFixed(0)} letras`);
  }
});
