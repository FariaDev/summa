import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import {installDom} from './dom-shim.mjs';
import {initPdfNotes, openPdfNotes, closePdfNotes} from '../src/pdf/pdf-notes.mjs';

function find(node, selector) {
  if (selector.startsWith('#') && node.getAttribute('id') === selector.slice(1)) return node;
  for (const child of node.children) {
    if (typeof child === 'object') {
      const match = find(child, selector);
      if (match) return match;
    }
  }
  return null;
}

function fakeNotesUi(items) {
  const {document, window} = installDom();
  const create = document.createElement;
  document.createElement = () => {
    const node = create();
    node.querySelector = selector => find(node, selector);
    node.showModal = () => { node.open = true; };
    node.close = () => { node.open = false; };
    return node;
  };
  document.querySelector = selector => find(document.body, selector);
  const host = {studyNotesRead: async () => ({items})};
  initPdfNotes({document, window, host});
  return document;
}

test('propriedade: reabrir uma edição retém a referência da nota, não a do leitor (#192)', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const items = [1, 3, 15].map((page, i) => ({
    id: `nota-${i}`, kind: 'nota', quote: `Trecho ${i}`, note: 'Observação',
    ref: {path: `/matéria/cap-${i}/Aula.pdf`, rel: `cap-${i}/Aula.pdf`, name: 'Aula.pdf', page},
  }));
  const document = fakeNotesUi(items);
  openPdfNotes();
  await setImmediate();
  for (const [i, item] of items.entries()) {
    const list = document.querySelector('#study-notes-list');
    const actions = list.children[i].children.at(-1);
    actions.children[0].click();
    closePdfNotes();
    openPdfNotes({path: '/outra/Lista.pdf', page: 2, name: 'Lista.pdf', quote: 'Outro trecho'});
    const quote = document.querySelector('#study-note-quote');
    const page = document.querySelector('#study-note-page');
    assert.deepEqual({...quote.dataset, page: Number(page.value)}, item.ref, item.id);
    assert.equal(quote.value, item.quote);
    await setImmediate();
  }
});
