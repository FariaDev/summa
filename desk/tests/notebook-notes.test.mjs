import assert from 'node:assert/strict';
import test from 'node:test';
import {filterNotebookNotes} from '../src/notebook-notes.mjs';

test('Notebook Notes search ignores accents and Unicode normalization form', () => {
 const nfc = 'Funções';
 const nfd = nfc.normalize('NFD');
 const entries = [{title:nfc}, {title:nfd}, {title:'Limites'}];
 for (const search of ['  FUNCOES  ', nfc, nfd]) {
  assert.deepEqual(filterNotebookNotes(entries, search), entries.slice(0, 2), JSON.stringify(search));
 }
});
