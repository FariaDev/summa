// @ts-check
/* As duas folhas têm largura inteira em px: em meio pixel, na tela de escala 1, uma
   delas perde a borda. Calcula a regra do CSS com total par e ímpar. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../casca-real/src/readers.css', import.meta.url), 'utf8');
const regra = /\.pdf-panel\.pinned\{flex-basis:(.+)\}/.exec(css)?.[1] ?? '';

/** @param {number} total @param {number} vao @param {number} parte */
function folha(total, vao, parte) {
  const js = regra
    .replaceAll('var(--sheet-gap)', String(vao)).replaceAll('var(--pdf-drag,var(--pdf-left,50%))', `${parte}%`).replaceAll('var(--pdf-other,250px)', '250')
    .replace(/([\d.]+)%/g, (_t, n) => String((total * Number(n)) / 100)).replaceAll('px', '')
    .replaceAll('round(down,', 'arredondar(').replaceAll('calc(', '(').replace(/\b(min|max)\(/g, 'Math.$1(');
  return new Function('arredondar', 'clamp', `return ${js}`)(
    (/** @type {number} */ v, /** @type {number} */ passo) => Math.floor(v / passo) * passo,
    (/** @type {number} */ a, /** @type {number} */ v, /** @type {number} */ b) => Math.max(a, Math.min(v, b)),
  );
}

test('folha fixada e folha do resto são inteiras, sem mudar mais que 1 px', () => {
  assert.ok(regra, 'a regra com round() saiu do CSS');
  for (const total of [514, 515, 762, 763, 1101]) for (const vao of [1, 10]) for (const parte of [20, 43.7, 50, 61.3, 80]) {
    const largura = folha(total, vao, parte);
    assert.ok(Number.isInteger(largura) && Number.isInteger(total - vao - largura), `${total}/${vao}/${parte}: ${largura}`);
    if (parte === 50) assert.ok(Math.abs(total - vao - 2 * largura) <= 1, `${total}/${vao}: metade é metade`);
  }
});
