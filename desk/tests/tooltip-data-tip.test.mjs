/* Tooltip (#688): alvo com `title` E `data-tip` preexistente — o balão usa o
   title durante o hover, mas o `data-tip` original volta na saída em vez de
   sumir no restore. Rodar: node --test --test-force-exit tests/tooltip-data-tip.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

const {document} = installDom();
const {arm, restoreTitle} = await import('../src/tooltip.mjs');

function alvoComAmbos() {
  const el = document.createElement('button');
  el.isConnected = true;
  el.setAttribute('data-tip', 'texto de outro módulo');
  el.setAttribute('title', 'texto do title');
  return el;
}

test('#688: hover usa o title no data-tip e a saída recoloca o data-tip original', () => {
  const el = alvoComAmbos();
  arm(el, false);
  assert.equal(el.getAttribute('data-tip'), 'texto do title');
  assert.equal(el.hasAttribute('title'), false);
  restoreTitle(el);
  assert.equal(el.getAttribute('title'), 'texto do title');
  assert.equal(el.getAttribute('data-tip'), 'texto de outro módulo');
});

test('#688: sem data-tip preexistente o restore limpa o data-tip como antes', () => {
  const el = document.createElement('button');
  el.isConnected = true;
  el.setAttribute('title', 'só title');
  arm(el, false);
  restoreTitle(el);
  assert.equal(el.getAttribute('title'), 'só title');
  assert.equal(el.hasAttribute('data-tip'), false);
});
