// @ts-check
/* O CSS só sabe do Linux (papel escuro do PDF) e do Windows (barra de rolagem
   fina) pela marca que o shim põe na raiz. No Mac a raiz fica sem marca. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
const marcar = /^if \(typeof document !== 'undefined'.*'data-platform'.*$/m.exec(shim)?.[0] ?? '';

test('a raiz diz o sistema no Linux e no Windows, e nada no Mac', () => {
  assert.ok(marcar, 'a marca saiu do shim');
  const raiz = (/** @type {string} */ sistema) => {
    /** @type {Record<string, string>} */
    const atributos = {};
    const document = {documentElement: {setAttribute: (/** @type {string} */ n, /** @type {string} */ v) => { atributos[n] = v; }}};
    new Function('document', 'plataformaAtual', marcar)(document, () => sistema);
    return atributos;
  };
  assert.deepEqual(raiz('linux'), {'data-platform': 'linux'});
  assert.deepEqual(raiz('win32'), {'data-platform': 'win32'});
  assert.deepEqual(raiz('darwin'), {});
});
