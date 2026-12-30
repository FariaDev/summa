// @ts-check
/* Lista em coluna que rola: o item que corta o que sobra (`overflow` diferente
   de `visible`) tem altura mínima zero, então encolhe até sumir em vez de a
   lista rolar. Cada um precisa de `flex: none`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const src = fileURLToPath(new URL('../casca-real/src/', import.meta.url));
/** Lista que rola → os itens diretos dela. */
const LISTAS = {
  '.chat-library-list': ['.chat-library-row'],
  '#conv-list': ['.conv-row'],
  '.slash-list': ['.slash-item'],
  '#window-dialog .check-list': ['#window-dialog .check-row'],
  '.settings-body .check-list': ['.settings-body .check-row'],
  '.material-list': ['.material-row'],
};
/** @type {Map<string, Record<string, string>>} */
const regras = new Map();
for (const nome of fs.readdirSync(src, {recursive: true}).map(String).filter((n) => n.endsWith('.css'))) {
  const css = fs.readFileSync(src + nome, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, seletores, corpo] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const pares = Object.fromEntries(corpo.split(';').map((d) => d.split(/:(.*)/s).map((s) => s.trim())).filter((d) => d[0] && d[1]));
    for (const s of seletores.split(',').map((x) => x.trim())) regras.set(s, {...regras.get(s), ...pares});
  }
}
const encolhe = (/** @type {Record<string, string>} */ r) => !/^(none|0 0 .+)$/.test(r.flex ?? '') && r['flex-shrink'] !== '0' && !(parseFloat(r['min-height']) > 0);

test('os itens de uma lista que rola não são esmagados', () => {
  for (const [lista, itens] of Object.entries(LISTAS)) {
    const fora = regras.get(lista);
    assert.ok(fora && /column/.test(fora['flex-direction']), `${lista}: não achei a lista em coluna`);
    for (const item of itens) {
      const r = regras.get(item);
      assert.ok(r, `${item}: não achei a regra`);
      const corta = /hidden|auto|scroll|clip/.test(`${r.overflow ?? ''} ${r['overflow-y'] ?? ''}`);
      assert.ok(!corta || !encolhe(r), `${item} encolhe dentro de ${lista}`);
    }
  }
});
