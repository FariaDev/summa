import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

const {document} = installDom();
const {PdfPanel} = await import('../src/pdf/pdf.mjs');
const {t: translate} = await import('../src/ui-text.mjs');

function panelForFind(query, items, numPages = 1) {
  const button = document.createElement('button');
  const doc = {numPages, getPage: async () => ({getTextContent: async () => ({items})})};
  return Object.assign(Object.create(PdfPanel.prototype), {
    doc, version: 1, _findRevision: 1, page: 1, findTerm: '', findPages: [],
    q: selector => selector.endsWith('input') ? {value: query} : button,
    refreshFind() {},
    updateFindCount() {},
    findAnchor: () => 1,
    stepFind(active) { this.findOcc = {page: 1}; this.findActive = active; },
  });
}

test('propriedade: a mesma frase é achada independentemente das quebras do PDF (#314)', async () => {
  const querySelector = document.querySelector;
  document.querySelector = selector => selector === '#toast' ? null : querySelector(selector);
  try {
    for (const query of ['rede neural', 'RÉDE  NEURAL', 'rede\tneural']) {
      for (const split of [false, true]) {
        for (const end of [' ', '  ', '\n', '\t']) {
          const phrase = split ? [`Rede${end}`, 'neural'] : [`Rede${end}neural`];
          const items = [...phrase, 'e', ...phrase].map(str => ({str}));
          const panel = panelForFind(query, items);
          await panel.find({preventDefault() {}});
          assert.deepEqual(panel.findPages, [{page: 1, count: 2}], JSON.stringify({query, split, end}));
        }
      }
    }
  } finally {
    document.querySelector = querySelector;
  }
});

test('propriedade: ausência de resultados só vale para as páginas que Find leu (#318)', async () => {
  const box = document.querySelector('#toast');
  const texts = node => node.textContent + node.children.map(texts).join('');
  try {
    for (const total of [1, 399, 400, 401, 402, 1000]) {
      const read = [];
      const panel = panelForFind('ausente', [{str: 'outro texto'}], total);
      const page = panel.doc.getPage;
      panel.doc.getPage = n => { read.push(n); return page(n); };
      await panel.find({preventDefault() {}});
      const limit = Math.min(total, 400);
      assert.deepEqual(read, Array.from({length: limit}, (_, i) => i + 1), `páginas=${total}`);
      const toast = box.lastElementChild;
      assert.ok(toast, `páginas=${total}: aviso ausente`);
      const expected = total > limit ? translate('pdf.find.noneLimited', {max: limit}) : translate('pdf.find.none');
      assert.ok(texts(toast).includes(expected), `páginas=${total}: ${texts(toast)}`);
    }
  } finally {
    box.lastElementChild?.dispatchEvent(new Event('transitionend'));
    box.replaceChildren();
  }
});
