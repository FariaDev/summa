// @ts-check
/* Fora do Mac nenhum texto mostra ⌘, ⇧, ⌥ ou ⌃: varre o catálogo inteiro e os
   módulos que montam texto com ele. */
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import test from 'node:test';
import {platformKeyText} from '../casca-real/src/platform-key-text.mjs';

const raiz = new URL('../casca-real/src/', import.meta.url);
const ler = (/** @type {string} */ nome) => readFileSync(new URL(nome, raiz), 'utf8');
const GLIFO = /[⌘⇧⌥⌃⏎]/;
const casca = readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
/** Textos que dizem de propósito a tecla de cada sistema, ou que só o Mac usa. */
const DOS_DOIS = new Set(['releaseNotes.comfort.fullBody', 'keys.status.needModifier']);

for (const idioma of ['pt-BR', 'en']) test(`catálogo ${idioma}: sem tecla de Mac no Windows e no Linux`, () => {
  /** @type {Record<string, string>} */
  const catalogo = JSON.parse(ler(`locales/${idioma}.json`));
  const comGlifo = Object.entries(catalogo).filter(([, texto]) => GLIFO.test(texto));
  assert.ok(comGlifo.length > 10);
  const fontes = readdirSync(raiz, {recursive: true}).map(String).filter((f) => f.endsWith('.mjs') && !f.includes('generated')).map((f) => [f, ler(f)]);
  for (const [chave, texto] of comGlifo) {
    const pronto = platformKeyText(texto, false, 'Windows NT 10.0');
    assert.doesNotMatch(pronto, GLIFO, chave);
    assert.doesNotMatch(pronto, /Ctrl[^+<\s,)]|Ctrl\+?$/, `${chave}: ${pronto}`);
    if (DOS_DOIS.has(chave) || casca.includes(`data-i18n-html="${chave}"`) || casca.includes(`=${chave}`)) continue;
    for (const [arquivo, codigo] of fontes) codigo.split('\n').forEach((linha, i, linhas) => {
      if (linha.includes(`'${chave}'`)) assert.match(linha + (linhas[i + 1] || ''), /platformKeyText\(/, `${arquivo} mostra ${chave} sem adaptar a tecla`);
    });
  }
});

test('o atalho do Conferir sai inteiro na tecla de cada sistema', () => {
  const corpo = /export (function conferirShortcut\(\)\{.*\})/.exec(ler('state.mjs'))?.[1];
  const em = (/** @type {string} */ sistema) => new Function('platformKeyText', `${corpo};return conferirShortcut();`)((/** @type {string} */ v) => platformKeyText(v, false, sistema));
  assert.deepEqual([em('Macintosh'), em('Windows NT'), em('X11; Linux')], ['⌘⇧C', 'Ctrl+Shift+C', 'Ctrl+Shift+C']);
});
