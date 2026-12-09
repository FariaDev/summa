import assert from 'node:assert/strict';
import test from 'node:test';
import {filterNotebookNotes,noteOpenLabelKey} from '../src/notebook-notes.mjs';

test('Notebook Notes search ignores accents and Unicode normalization form', () => {
 const nfc = 'Funções';
 const nfd = nfc.normalize('NFD');
 const entries = [{title:nfc}, {title:nfd}, {title:'Limites'}];
 for (const search of ['  FUNCOES  ', nfc, nfd]) {
  assert.deepEqual(filterNotebookNotes(entries, search), entries.slice(0, 2), JSON.stringify(search));
 }
});

test('Notebook Notes search preserves Turkish dotted and dotless I', (t) => {
 const lower = String.prototype.toLocaleLowerCase;
 t.mock.method(String.prototype, 'toLocaleLowerCase', function (locale = 'tr') {
  return lower.call(this, locale);
 });
 const entries = [{title:'Işık'}, {title:'İşık'}, {title:'İşık'.normalize('NFD')}];
 assert.deepEqual(filterNotebookNotes(entries, 'ışık'), entries.slice(0, 1));
 assert.deepEqual(filterNotebookNotes(entries, 'işık'), entries.slice(1));
});

test('Notebook Notes search preserves Devanagari vowel signs', () => {
 const entries = [{title:'दिन'}, {title:'दीन'}];
 assert.deepEqual(filterNotebookNotes(entries, 'दिन'), entries.slice(0, 1));
 assert.deepEqual(filterNotebookNotes(entries, 'दीन'), entries.slice(1));
});

test('#584: abrir a nota só cita o Obsidian quando ele está instalado', () => {
 assert.equal(noteOpenLabelKey(true), 'notebook.obsidian');
 assert.equal(noteOpenLabelKey(false), 'notebook.open');
});
