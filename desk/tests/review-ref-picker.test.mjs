/* #582: escolhas puras do seletor de referência. O DOM fica na janela; aqui a
   lista de materiais e a página que cada livro sugere. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {bookHint, materialEntries} from '../src/review-ref-picker.mjs';

test('#582: a lista junta biblioteca e livros, sem repetir e sem .pdf', () => {
  const entries = materialEntries(
    [{name: 'Limites.pdf', path: '/p/Limites.pdf'}, {name: 'Attention.pdf', path: '/p/attention.pdf'}],
    [{id: 'a'.repeat(64), titulo: 'Apostila de Limites'}],
    null,
  );
  assert.deepEqual(entries, [
    {name: 'Limites', path: '/p/Limites.pdf'},
    {name: 'Attention', path: '/p/attention.pdf'},
    {name: 'Apostila de Limites', path: `livro:${'a'.repeat(64)}`},
  ]);
});

test('#582: a referência atual que não está na lista continua aparecendo', () => {
  const entries = materialEntries([], [], {name: 'Notas.pdf', path: '/p/Notas.pdf'});
  assert.deepEqual(entries, [{name: 'Notas', path: '/p/Notas.pdf'}]);
});

test('#582: o livro aberto sugere a página e o exercício; outro livro, página 1', () => {
  const open = {id: 'a'.repeat(64), pagina: 4, exercicio: {id: '2:5', pagina: 2}};
  assert.deepEqual(bookHint(`livro:${open.id}`, open, []), {page: 2, exercise: '2:5'});
  assert.deepEqual(bookHint(`livro:${'b'.repeat(64)}`, open, [{id: 'b'.repeat(64), titulo: 'Outro'}]), {page: 1, exercise: ''});
  assert.equal(bookHint('/p/Limites.pdf', open, []), null);
});
