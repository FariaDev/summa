// @ts-check
/* A dica depois do clique e o resumo da prévia do backup. */
import test from 'node:test';
import assert from 'node:assert/strict';

class No {
  constructor(attrs = {}) { this.attrs = {...attrs}; this.style = {setProperty() {}}; this.parentElement = null; this.isConnected = true; this.textContent = ''; this.offsetWidth = 40; this.classList = {contains: () => false}; }
  get attributes() { return Object.keys(this.attrs).map((name) => ({name})); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  hasAttribute(k) { return k in this.attrs; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  closest() { return null; }
  matches() { return false; }
  contains(o) { return o === this; }
  append(o) { o.parentElement = this; }
  addEventListener() {}
  getBoundingClientRect() { return {left: 10, top: 200, right: 50, bottom: 220, width: 40, height: 20}; }
}
/** @type {Record<string, ((e: any) => void)[]>} */ const ouvintes = {};
const ouvir = (/** @type {string} */ tipo, /** @type {any} */ fn) => { (ouvintes[tipo] ||= []).push(fn); };
/** @type {No[]} */ const criados = [];
const criar = () => { const no = new No(); criados.push(no); return no; };
Object.assign(globalThis, {
  Node: No, Element: No, HTMLElement: No, MutationObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame: (/** @type {() => void} */ fn) => setTimeout(fn, 0),
  document: {readyState: 'complete', addEventListener: ouvir, querySelectorAll: () => [], body: new No(), createElement: criar, createElementNS: criar, createTextNode: (/** @type {string} */ texto) => Object.assign(new No(), {textContent: texto}), documentElement: Object.assign(new No(), {lang: 'pt-BR', dataset: {}})},
  window: {addEventListener: ouvir, innerHeight: 800, innerWidth: 1200, setTimeout, dispatchEvent() {}},
});
await import('../casca-real/src/tooltip.mjs');

const solta = (/** @type {string} */ type, /** @type {No} */ target, extra = {}) => { for (const fn of ouvintes[type] || []) fn({type, target, clientX: 20, clientY: 210, ...extra}); };
const espera = () => new Promise((ok) => setTimeout(ok, 180));
const aberta = () => criados.some((no) => no.hasAttribute('class') && String(no.getAttribute('class')).includes('tip') && !no.hasAttribute('hidden'));

test('a dica some no clique e só volta com hover novo ou foco do teclado', async () => {
  const atalho = new No({title: 'GeoGebra'}), aba = new No({title: 'GeoGebra'}), repintado = new No({title: 'GeoGebra'});
  solta('pointerover', atalho); await espera();
  assert.equal(aberta(), true, 'o hover abre');
  solta('pointerdown', atalho, {button: 0}); solta('pointerup', atalho); solta('click', atalho, {detail: 1});
  assert.equal(aberta(), false);
  solta('focusin', aba); await espera();
  assert.equal(aberta(), false, 'a aba que abriu recebe o foco por código');
  solta('pointerover', repintado); await espera();
  assert.equal(aberta(), false, 'a lateral repintada debaixo do ponteiro parado não é hover novo');
  solta('pointerover', repintado, {clientX: 60}); await espera();
  assert.equal(aberta(), true);
  solta('pointerout', repintado, {relatedTarget: null});
  assert.equal(aberta(), false);
  solta('keydown', aba, {key: 'Tab'}); solta('focusin', aba); await espera();
  assert.equal(aberta(), true, 'o Tab abre');
  solta('keydown', aba, {key: 'Enter'}); solta('click', aba, {detail: 0}); solta('focusin', atalho); await espera();
  assert.equal(aberta(), false, 'o Enter que abre a aba também não prende a dica');
});

test('a prévia do backup diz só o que muda, no plural certo', async () => {
  const {previewCounts} = await import('../casca-real/src/backup-panel.mjs');
  const n = (/** @type {number} */ q) => Array(q).fill('x');
  assert.equal(previewCounts({replaced: n(1), created: n(2), external: n(1)}, '3 arquivos'), '3 arquivos · 1 arquivo trocado · 2 arquivos novos · 1 arquivo de fora da pasta da Summa');
  assert.equal(previewCounts({replaced: n(4), created: []}, '4 arquivos'), '4 arquivos · 4 arquivos trocados');
});
