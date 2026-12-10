import test from 'node:test';
import assert from 'node:assert/strict';
import {anchoredScrollTop, nearestPageIndex, pageOffsets, scrollAnchorAt} from '../src/pdf/pdf-scroll.mjs';

/* A varredura antiga, como referência de comportamento. */
function reference(pages, center) {
  let nearest = 0;
  let distance = Infinity;
  for (let index = 0; index < pages.length; index++) {
    const page = pages[index];
    const current = Math.abs(page.offsetTop + page.offsetHeight / 2 - center);
    if (current < distance) {
      distance = current;
      nearest = index;
    }
  }
  return nearest;
}

test('busca binária escolhe a mesma página que a varredura em todos os centros', () => {
  const pages = [];
  let top = 0;
  for (let index = 0; index < 60; index++) {
    const height = 300 + (index % 5) * 37;
    pages.push({offsetTop: top, offsetHeight: height});
    top += height + 8;
  }
  const centers = [-500, 0, 1, 299, 300, 301, 10000, top - 1, top, top + 500];
  for (let center = -600; center <= top + 600; center += 7) centers.push(center);
  for (const page of pages) centers.push(page.offsetTop + page.offsetHeight / 2);
  for (const center of centers) {
    assert.equal(nearestPageIndex(pages, center), reference(pages, center), `centro ${center}`);
  }
});

test('empate fica com a página de cima, como antes', () => {
  const pages = [
    {offsetTop: 0, offsetHeight: 100},
    {offsetTop: 100, offsetHeight: 100},
  ];
  assert.equal(nearestPageIndex(pages, 100), reference(pages, 100));
  assert.equal(nearestPageIndex(pages, 100), 0);
});

test('sem páginas devolve 0', () => {
  assert.equal(nearestPageIndex([], 42), 0);
});

test('pageOffsets soma alturas e vão', () => {
  assert.deepEqual(pageOffsets([100, 50, 200], 8), [0, 108, 166]);
  assert.deepEqual(pageOffsets([], 8), []);
  assert.deepEqual(pageOffsets([792], 8), [0]);
});

test('scrollAnchorAt acha a página sob o topo e o deslocamento nela', () => {
  const offsets = pageOffsets([100, 100, 100], 8); // [0, 108, 216]
  assert.deepEqual(scrollAnchorAt(offsets, 0), {index: 0, delta: 0});
  assert.deepEqual(scrollAnchorAt(offsets, 107), {index: 0, delta: 107});
  assert.deepEqual(scrollAnchorAt(offsets, 108), {index: 1, delta: 0});
  assert.deepEqual(scrollAnchorAt(offsets, 130), {index: 1, delta: 22});
  assert.deepEqual(scrollAnchorAt(offsets, 9999), {index: 2, delta: 9999 - 216});
  assert.deepEqual(scrollAnchorAt([], 42), {index: 0, delta: 42});
});

test('anchoredScrollTop repõe a âncora depois da correção de alturas', () => {
  const before = pageOffsets([100, 100, 100], 8);
  const anchor = scrollAnchorAt(before, 130); // página 2, 22px dentro
  const grewAbove = pageOffsets([300, 100, 100], 8);
  assert.equal(anchoredScrollTop(grewAbove, anchor), 130 + 200, 'página acima cresceu: o topo acompanha');
  const grewBelow = pageOffsets([100, 100, 500], 8);
  assert.equal(anchoredScrollTop(grewBelow, anchor), 130, 'página abaixo cresceu: nada muda');
  assert.equal(anchoredScrollTop([], anchor), 22, 'sem páginas: só o deslocamento');
});
