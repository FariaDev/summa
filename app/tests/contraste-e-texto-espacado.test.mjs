// @ts-check
/* O "aumentar contraste" do sistema e a chave Texto espaçado. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import {applyAccessibility, normalizeAccessibility} from '../casca-real/src/settings/accessibility-preferences.mjs';

const style = fs.readFileSync(new URL('../casca-real/style.css', import.meta.url), 'utf8');

/** Documento mínimo, com um sistema que pode ligar e desligar o pedido. */
function documento(pede = false) {
  /** @type {Array<(e: {matches: boolean}) => void>} */
  const ouvintes = [];
  const query = {matches: pede, addEventListener: (/** @type {string} */ _tipo, /** @type {any} */ fn) => ouvintes.push(fn)};
  /** @type {Record<string, {checked: boolean}>} */
  const campos = {'a11y-spacing': {checked: false}, 'a11y-contrast': {checked: false}};
  const doc = /** @type {any} */ ({
    documentElement: {dataset: {}},
    defaultView: {matchMedia: (/** @type {string} */ q) => (q === '(prefers-contrast: more)' ? query : {matches: false})},
    getElementById: (/** @type {string} */ id) => campos[id] ?? null,
  });
  const sistema = (/** @type {boolean} */ liga) => { query.matches = liga; for (const fn of ouvintes) fn({matches: liga}); };
  return {doc, dados: doc.documentElement.dataset, campos, sistema, ouvintes};
}

test('contraste: o pedido do sistema vale com a chave desligada, sem mexer na chave', () => {
  const {doc, dados, campos} = documento(true);
  const valor = applyAccessibility({}, doc);
  assert.equal(dados.contrast, 'more');
  assert.equal(valor.moreContrast, false, 'a escolha guardada não muda');
  assert.equal(campos['a11y-contrast'].checked, false);
});

test('contraste: acompanha o sistema com o app aberto e respeita a chave', () => {
  const {doc, dados, sistema, ouvintes} = documento();
  applyAccessibility({}, doc);
  assert.equal(dados.contrast, undefined);
  sistema(true);
  assert.equal(dados.contrast, 'more');
  sistema(false);
  assert.equal(dados.contrast, undefined);
  applyAccessibility({moreContrast: true}, doc);
  sistema(true);
  sistema(false);
  assert.equal(dados.contrast, 'more', 'ligada na Summa, continua');
  assert.equal(ouvintes.length, 1, 'um ouvinte só');
});

test('texto espaçado: desligado por padrão, liga e desliga na hora', () => {
  const {doc, dados, campos} = documento();
  assert.equal(normalizeAccessibility({}).textSpacing, false);
  assert.equal(normalizeAccessibility({textSpacing: 'sim'}).textSpacing, false);
  applyAccessibility({}, doc);
  assert.equal(dados.textSpacing, undefined);
  applyAccessibility({textSpacing: true}, doc);
  assert.equal(dados.textSpacing, 'wide');
  assert.equal(campos['a11y-spacing'].checked, true);
  applyAccessibility({textSpacing: false}, doc);
  assert.equal(dados.textSpacing, undefined);
});

/** @param {string} hex */
const luz = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((soma, v, i) => soma + v * [0.2126, 0.7152, 0.0722][i], 0);
/** @param {string} a @param {string} b */
const razao = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** Os dois tons de um token. @param {string} css @param {string} nome @returns {string[]} */
const par = (css, nome) => css.match(new RegExp(`--${nome}:light-dark\\((#\\w{6}),(#\\w{6})\\)`))?.slice(1) ?? assert.fail(nome);

test('com mais contraste, texto apagado passa 7:1 e borda passa 3:1 nos dois temas', () => {
  const mais = style.match(/:root\[data-contrast=more\]\{([^}]+)\}/)?.[1] ?? '';
  for (const tema of [0, 1]) {
    for (const fundo of ['bg', 'nav', 'surface', 'raised']) {
      const cor = par(style, fundo)[tema];
      for (const texto of ['muted', 'faint']) assert.ok(razao(par(mais, texto)[tema], cor) >= 7, `--${texto} em --${fundo}, tema ${tema}`);
      assert.ok(razao(par(mais, 'border-strong')[tema], cor) >= 3, `--border-strong em --${fundo}, tema ${tema}`);
    }
    for (const fundo of ['bg', 'surface']) assert.ok(razao(par(mais, 'border')[tema], par(style, fundo)[tema]) >= 3, `--border em --${fundo}, tema ${tema}`);
    assert.ok(razao(par(style, 'fg')[tema], par(mais, 'selected')[tema]) >= 7, `texto na linha escolhida, tema ${tema}`);
  }
});
