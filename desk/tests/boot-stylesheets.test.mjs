import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DEFERRED_STYLESHEETS, deferredInsertion} from '../src/stylesheet-loader.mjs';
import {measureBoot} from '../scripts/measure-boot.mjs';

/* Teto da partida (#640): a tela inicial só carrega as folhas que pinta de
   cara. Folha nova no `index.html` ou no `@import` do `desk-areas.css` que
   estoure o teto reprova aqui — quem precisa dela sob demanda entra no
   registro `DEFERRED_STYLESHEETS` (stylesheet-loader.mjs) e espera no
   carregador da sua superfície. */
const DESK = path.resolve(import.meta.dirname, '..');
const MAX_EAGER_SHEETS = 27;
const MAX_EAGER_BYTES = 300000;

/** @param {string} rel caminho relativo ao desk/ @returns {string} */
function read(rel) {
  return fs.readFileSync(path.join(DESK, rel), 'utf8');
}

/** As folhas que a abertura liga de cara: `link` do index + `@import` do desk-areas.
 * @returns {Array<{href: string, bytes: number}>} hrefs relativos ao desk/ */
function eagerSheets() {
  const html = read('index.html');
  const links = [...html.matchAll(/<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["']([^"']+)["']/gi)].map((m) => m[1]);
  const sheets = [];
  for (const href of links) {
    sheets.push({href, bytes: fs.statSync(path.join(DESK, href)).size});
    if (!href.endsWith('desk-areas.css')) continue;
    for (const match of read(href).matchAll(/@import\s+url\(['"]([^'"]+)['"]\)/g)) {
      const inner = path.posix.join('src', match[1]);
      sheets.push({href: inner, bytes: fs.statSync(path.join(DESK, inner)).size});
    }
  }
  return sheets;
}

test('a abertura carrega no máximo 27 folhas e 300 KB de CSS', () => {
  const sheets = eagerSheets();
  const bytes = sheets.reduce((sum, sheet) => sum + sheet.bytes, 0);
  assert.ok(sheets.length <= MAX_EAGER_SHEETS,
    `abertura com ${sheets.length} folhas (teto ${MAX_EAGER_SHEETS}):\n${sheets.map((s) => s.href).join('\n')}\nFolha de superfície entra no DEFERRED_STYLESHEETS, não no index/desk-areas.`);
  assert.ok(bytes <= MAX_EAGER_BYTES, `abertura com ${bytes} bytes de CSS (teto ${MAX_EAGER_BYTES})`);
});

test('nenhuma folha adiada está na abertura, e todas existem em disco', () => {
  const eager = new Set(eagerSheets().map((sheet) => sheet.href));
  for (const {href} of DEFERRED_STYLESHEETS) {
    assert.ok(!eager.has(href), `${href} está no registro de adiadas e também na abertura`);
    assert.ok(fs.existsSync(path.join(DESK, href)), `${href} registrada como adiada não existe em disco`);
  }
});

test('as folhas nomeadas da #640 moram fora da abertura', () => {
  const deferred = new Set(DEFERRED_STYLESHEETS.map((entry) => entry.href));
  for (const href of ['src/setup/first-run.css', 'src/mascote/trio.css', 'src/settings/settings.css',
    'src/help-about.css', 'src/study/free-study.css', 'src/livros/leitor.css', 'src/livros-estante.css',
    'src/opencode-providers.css', 'src/release-notes.css', 'src/mini-mode.css',
    'src/materials/pdf-template.css', 'src/materials/pdf-model-lista.css']) {
    assert.ok(deferred.has(href), `${href} deveria estar em DEFERRED_STYLESHEETS`);
  }
});

test('o build copia cada folha adiada no mesmo caminho relativo', () => {
  const config = read('electron.vite.config.mjs');
  for (const {href} of DEFERRED_STYLESHEETS) {
    const dir = path.posix.dirname(href);
    const base = path.basename(href);
    assert.ok(config.includes(base) || config.includes(`'${dir}'`),
      `${href}: electron.vite.config.mjs não copia esta folha (procure ${base} ou o diretório ${dir})`);
  }
});

test('os logos de provedor e a janela de novidades não entram no grafo estático da partida', () => {
  const {moduleFiles} = measureBoot();
  assert.ok(!moduleFiles.includes('src/provider-icons.mjs'), 'provider-icons.mjs voltou à partida (import estático)');
  assert.ok(!moduleFiles.includes('src/release-notes-ui.mjs'), 'release-notes-ui.mjs voltou à partida (import estático)');
});

test('deferredInsertion mantém a ordem original da cascata em cada grupo', () => {
  const rank = (href) => DEFERRED_STYLESHEETS.findIndex((entry) => entry.href === href);
  const entry = (href) => ({href, anchor: DEFERRED_STYLESHEETS[rank(href)].anchor, rank: rank(href)});
  // Grupo areas: settings (rank menor) chegando depois de help-about entra antes dele.
  assert.deepEqual(
    deferredInsertion('src/settings/settings.css', [entry('src/help-about.css')]),
    {before: 'src/help-about.css', after: null, anchor: 'areas'});
  // Grupo areas: help-about depois de settings vai para depois dele.
  assert.deepEqual(
    deferredInsertion('src/help-about.css', [entry('src/settings/settings.css')]),
    {before: null, after: 'src/settings/settings.css', anchor: 'areas'});
  // Grupo end: release-notes depois de mini-mode entra antes dele (ordem do index).
  assert.deepEqual(
    deferredInsertion('src/release-notes.css', [entry('src/mini-mode.css')]),
    {before: 'src/mini-mode.css', after: null, anchor: 'end'});
});
