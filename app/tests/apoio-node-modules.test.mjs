// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {redirecionarNodeModulesDaCasca} from './apoio-node-modules.mjs';

const casca = new URL('../casca-real/', import.meta.url).href;

test('redireciona só o ../node_modules pedido de dentro da casca', () => {
  assert.equal(redirecionarNodeModulesDaCasca('../node_modules/katex/dist/katex.mjs', `${casca}src/tex.mjs`),
    new URL('../node_modules/katex/dist/katex.mjs', import.meta.url).href);
  assert.equal(redirecionarNodeModulesDaCasca('./nota.mjs', `${casca}src/tex.mjs`), null);
  assert.equal(redirecionarNodeModulesDaCasca('katex', `${casca}src/tex.mjs`), null);
  assert.equal(redirecionarNodeModulesDaCasca('../node_modules/katex/dist/katex.mjs', import.meta.url), null);
});

test('nenhum teste cria o link casca-real/node_modules, que os paralelos enxergam', () => {
  const pasta = new URL('.', import.meta.url);
  const culpados = readdirSync(pasta)
    .filter((nome) => nome.endsWith('.test.mjs') && nome !== 'apoio-node-modules.test.mjs')
    .filter((nome) => /['"]casca-real['"],\s*['"]node_modules['"]/.test(readFileSync(new URL(nome, pasta), 'utf8')));
  assert.deepEqual(culpados, []);
});
