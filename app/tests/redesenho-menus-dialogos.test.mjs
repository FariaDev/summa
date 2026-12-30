// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {clickOutsideMenu} from '../casca-real/src/tabs-model.mjs';

test('"Ver todos…" não fecha a lista que acabou de abrir', () => {
  const menu = {}, item = {}, page = {};
  assert.equal(clickOutsideMenu({composedPath: () => [item, menu, page]}, menu), false);
  assert.equal(clickOutsideMenu({composedPath: () => [page]}, menu), true);
});

test('nos diálogos, o principal vem primeiro e Cancelar depois (nº 35)', () => {
  const html = fs.readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
  const wrong = [];
  let seen = 0;
  for (const [, body] of html.matchAll(/<div class="dialog-actions">([\s\S]*?)<\/div>/g)) {
    const buttons = [...body.matchAll(/<button\b[^>]*>/g)].map(([tag]) => tag);
    const main = buttons.findIndex((tag) => /class="[^"]*\bprimary\b/.test(tag));
    const cancel = buttons.findIndex((tag) => /value="cancel"/.test(tag));
    if (main < 0 || cancel < 0) continue;
    seen += 1;
    if (main !== 0 || cancel < main) wrong.push(buttons[main]);
  }
  assert.ok(seen >= 5);
  assert.deepEqual(wrong, []);
});
