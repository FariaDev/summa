// @ts-check
/* Abrir uma ferramenta numa aba agenda o salvamento: sem isso a aba sumia ao
   reabrir o app se nada mais mudasse depois dela. Roda o `keepTab` real, com o
   `save` contado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const fonte = readFileSync(new URL('../casca-real/src/tabs.mjs', import.meta.url), 'utf8');

test('aba de ferramenta nova salva uma vez; a que já existe, nenhuma', () => {
  const corpo = /export function keepTab\(id\) \{([\s\S]*?)\n\}/.exec(fonte)?.[1] ?? '';
  const strip = {order: ['pdf:/a.pdf']};
  let salvos = 0;
  const por = new Function('id', 'strip', 'save', 'paintTabs', corpo);
  for (const id of ['review', 'review']) por(id, strip, () => { salvos += 1; }, () => {});
  assert.deepEqual([strip.order, salvos], [['pdf:/a.pdf', 'review'], 1]);
});
