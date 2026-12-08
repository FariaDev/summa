/* #582: a referência do cartão de revisão sai da conversa, não do leitor que
   estiver aberto. O livro/exercício nomeado vence o paper que foi junto no
   turno; sem material nomeado, vale o turno; sem nada, fica vazia. */
import test from 'node:test';
import './keep-loop-alive.mjs';
import assert from 'node:assert/strict';
import {bookNamed, bookReference, resolveCardReference} from '../src/review-reference.mjs';

const BOOK = {
  id: 'a'.repeat(64),
  titulo: 'Apostila de Limites',
  pagina: 2,
  exercicio: {id: '2:5', numero: '1.1', pagina: 2, pergunta: 'Calcule o limite de (x²−1)/(x−1) quando x tende a 1.'},
};
const PAPER = {name: 'Attention Is All You Need', page: 1, path: '/p/attention.pdf'};
const CARD = {name: 'Fundamental Theorem of Calculus', page: 4, path: '/p/calculo.pdf'};

test('#582: o livro nomeado na conversa vence o paper aberto no leitor', () => {
  const ref = resolveCardReference({
    studentText: 'No exercício 1.1 da Apostila de Limites, calculei o limite e deu 0. Onde eu errei?',
    question: 'Exercício 1.1: limite de (x²−1)/(x−1) quando x tende a 1',
    book: BOOK,
    turnRefs: [PAPER],
  });
  assert.equal(ref.path, `livro:${BOOK.id}`);
  assert.equal(ref.name, 'Apostila de Limites');
  assert.equal(ref.page, 2);
  assert.equal(ref.exercise, '2:5');
});

test('#582: o número do exercício sozinho já nomeia o livro aberto', () => {
  assert.equal(bookNamed('no exercício 1.1 eu cheguei em 0', BOOK), true);
  assert.equal(bookNamed('no exercício 10.2 eu cheguei em 0', BOOK), false);
  const ref = resolveCardReference({studentText: 'No exercício 1.1 eu cheguei em 0', book: BOOK, turnRefs: [PAPER]});
  assert.equal(ref.path, `livro:${BOOK.id}`);
});

test('#582: a pergunta do exercício também identifica o livro', () => {
  assert.equal(bookNamed('Calcule o limite de (x²−1)/(x−1) quando x tende a 1.', BOOK), true);
});

test('#582: livro não nomeado não rouba a referência do turno', () => {
  const ref = resolveCardReference({studentText: 'Explique a atenção por produto escalar.', book: BOOK, turnRefs: [PAPER]});
  assert.deepEqual(ref, PAPER);
});

test('#582: o PDF citado na resposta vence o turno quando não há livro', () => {
  const ref = resolveCardReference({studentText: 'Explique o teorema.', citedRef: CARD, book: null, turnRefs: [PAPER]});
  assert.deepEqual(ref, CARD);
});

test('#582: sem material nomeado, vale a primeira referência que foi junto', () => {
  const ref = resolveCardReference({studentText: 'Explique o teorema.', turnRefs: [PAPER, CARD]});
  assert.deepEqual(ref, PAPER);
});

test('#582: sem livro, sem citação e sem turno, a referência fica vazia', () => {
  const ref = resolveCardReference({studentText: 'Explique o teorema.'});
  assert.equal(ref.name, '');
  assert.equal(ref.path, '');
  assert.equal(ref.page, 1);
});

test('#582: a referência do livro usa a página do exercício, não a página atual', () => {
  const ref = bookReference({...BOOK, pagina: 7});
  assert.equal(ref.page, 2);
  assert.equal(ref.exercise, '2:5');
});
