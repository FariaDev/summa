// @ts-check
/* "Voltar para a p. X" (`pdf/back-point.mjs`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {backPageSeen, backPanelLoads, dismissBack, offerBack, placeOf, restorePlace, takeBack, READ_ON} from '../casca-real/src/pdf/back-point.mjs';

function panel(path, page, scrollY) {
  const node = () => ({textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }});
  const parts = {'.back-full': node(), '.back-short': node(), '.back': node()};
  const slot = {hidden: true, querySelector: (s) => parts[s]};
  const box = {scrollTop: scrollY, scrollLeft: 0};
  const pageEls = Array.from({length: 30}, (_, i) => ({offsetTop: 46 + i * 800, offsetHeight: 800}));
  return {path, page, scrollY, scrollX: 0, zoom: 1, rotation: 0, loading: false, doc: {numPages: 30}, pageEls, slot, parts, box,
    el: {querySelector: () => slot}, q: () => box,
    goto(n) { this.page = n; }, updatePageUI() {}, renderVisible() {}};
}

test('a volta guarda arquivo, página e rolagem, e sai ao ser usada', () => {
  const reader = panel('/m/Lista.pdf', 3, 1700);
  offerBack(reader, placeOf(reader), {path: '/m/Apostila.pdf', page: 15});
  assert.equal(reader.slot.hidden, false);
  assert.match(reader.parts['.back-full'].textContent, /p\. 3$/);
  const place = takeBack(reader);
  assert.deepEqual([place?.path, place?.page, place?.scrollY], ['/m/Lista.pdf', 3, 1700]);
  assert.equal(reader.slot.hidden, true);
  assert.equal(takeBack(reader), null);
});

test('um só por vez, e a mesma citação de novo não troca a volta', () => {
  const left = panel('/m/A.pdf', 2, 846), right = panel('/m/B.pdf', 5, 3246);
  offerBack(left, placeOf(left), {path: '/m/C.pdf', page: 4});
  offerBack(right, placeOf(right), {path: '/m/C.pdf', page: 9});
  assert.equal(left.slot.hidden, true);
  assert.equal(right.slot.hidden, false);
  offerBack(right, {path: '/m/C.pdf', page: 10, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, within: 0}, {path: '/m/C.pdf', page: 9});
  assert.equal(takeBack(right)?.path, '/m/B.pdf');
  offerBack(left, placeOf(left), {path: '/m/A.pdf', page: 2});
  assert.equal(left.slot.hidden, true, 'a citação da própria página não oferece volta');
});

test('some ao ser dispensada, ao ler adiante e quando o leitor troca de arquivo', () => {
  const reader = panel('/m/A.pdf', 2, 846);
  const follow = () => { offerBack(reader, {path: '/m/Z.pdf', page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, within: 0}, {path: '/m/A.pdf', page: 15}); reader.path = '/m/A.pdf'; reader.page = 15; };
  follow();
  dismissBack();
  assert.equal(reader.slot.hidden, true);
  follow();
  reader.page = 15 + READ_ON - 1; backPageSeen(reader);
  assert.equal(reader.slot.hidden, false);
  reader.page = 15 + READ_ON; backPageSeen(reader);
  assert.equal(reader.slot.hidden, true);
  follow();
  backPanelLoads(reader, '/m/A.pdf');
  assert.equal(reader.slot.hidden, false);
  backPanelLoads(reader, '/m/outro.pdf');
  assert.equal(reader.slot.hidden, true);
});

test('repor a rolagem acompanha a folha que mudou de tamanho', async () => {
  const reader = panel('/m/A.pdf', 3, 2046);
  const place = placeOf(reader);
  reader.pageEls = reader.pageEls.map((_, i) => ({offsetTop: 46 + i * 400, offsetHeight: 400}));
  await restorePlace(reader, /** @type {any} */ (place), async () => {});
  assert.equal(reader.box.scrollTop, 846 + 0.5 * 400);
  assert.equal(reader.page, 3);
});
