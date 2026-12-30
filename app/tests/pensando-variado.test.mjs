/* O "Pensando…" troca de desenho e de frase durante a espera (`thinking-mark.mjs`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DRAWING_MS, FIRST_MS, PHRASE_MS, THINKING_KINDS, thinkingMarkMarkup, thinkingScene} from '../casca-real/src/thinking-mark.mjs';

const ler = (nome) => fs.readFileSync(new URL(`../casca-real/src/${nome}`, import.meta.url), 'utf8');
const INICIO = Date.UTC(2026, 11, 25, 20);
const cenas = (inicio, quantas, cada) => Array.from({length: quantas}, (_, i) => thinkingScene(inicio, inicio + (i ? FIRST_MS + (i - 1) * cada : 0)));

test('começa em "Pensando…" e passa pelos seis desenhos antes de repetir', () => {
  for (let i = 0; i < 40; i++) {
    const vistas = cenas(INICIO + i * 1237, 12, DRAWING_MS);
    assert.equal(vistas[0].key, 'work.live.thinking');
    assert.notEqual(vistas[1].key, 'work.live.thinking');
    assert.equal(new Set(vistas.slice(0, 6).map((c) => c.kind)).size, THINKING_KINDS.length);
    for (let k = 1; k < vistas.length; k++) assert.notEqual(vistas[k].kind, vistas[k - 1].kind);
  }
});

test('nenhuma frase se repete antes de passarem todas', () => {
  const frases = cenas(INICIO, 26, PHRASE_MS).map((c) => c.key).filter((k) => k !== 'work.live.thinking');
  assert.equal(frases.length, 19);
  assert.equal(new Set(frases).size, 19);
});

test('esperas diferentes começam por desenhos diferentes, e repintar não troca a cena', () => {
  const primeiros = new Set(Array.from({length: 60}, (_, i) => thinkingScene(INICIO + i * 1237).kind));
  assert.equal(primeiros.size, THINKING_KINDS.length);
  assert.deepEqual(thinkingScene(INICIO, INICIO + 100), thinkingScene(INICIO, INICIO + 5000));
});

test('toda frase que pode aparecer existe nas duas línguas, e nenhuma sobra', () => {
  const usadas = new Set();
  for (let i = 0; i < 400; i++) for (const {key} of cenas(INICIO + i * 1237, 26, PHRASE_MS)) usadas.add(key);
  usadas.delete('work.live.thinking');
  for (const idioma of ['pt-BR', 'en']) {
    const catalogo = JSON.parse(ler(`locales/${idioma}.json`));
    assert.deepEqual([...usadas].sort(), Object.keys(catalogo).filter((k) => k.startsWith('thinking.')).sort());
    for (const key of usadas) assert.match(catalogo[key], /^[^!]{4,27}…$/u, key);
  }
});

test('nenhum desenho é cortado no meio: todo ciclo cabe um número inteiro de vezes até a troca', () => {
  const regras = [...ler('thinking-mark.css').matchAll(/^\[data-lamp="thinking"\].*animation:(?:think-[\w-]+ )?([\d.]+)s([^}]*)\}/gm)];
  assert.ok(regras.length >= 9);
  for (const [regra, segundos, resto] of regras) {
    const ciclo = +segundos * 1000 * (/alternate/.test(resto) ? 2 : 1);
    assert.equal(FIRST_MS % ciclo, 0, regra);
    assert.equal(DRAWING_MS % ciclo, 0, regra);
  }
});

test('todo desenho que se mexe tem quadros no CSS, e o movimento reduzido para todos', () => {
  const css = ler('thinking-mark.css');
  const nomes = [...css.matchAll(/animation(?:-name)?:([\w-]*think-[\w-]+)/g)].map((m) => m[1]);
  for (const nome of nomes) assert.ok(css.includes(`@keyframes ${nome}{`), nome);
  for (const kind of THINKING_KINDS) assert.match(thinkingMarkMarkup(kind), /class="[^"]*tm-/);
  assert.match(css, /:root\[data-motion=reduce\] \.thinking-mark \*\{animation:none!important\}/);
});
