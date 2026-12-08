/* #582: a referência do cartão de revisão sai da conversa, não do leitor que
   estiver aberto. Só o título inteiro do livro na fala do aluno nomeia o
   livro; depois vale a citação da resposta, depois o que foi junto no turno;
   sem nada, fica vazia. */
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

test('#582: o título do livro na fala do aluno vence a citação e o turno', () => {
  const ref = resolveCardReference({
    studentText: 'Na Apostila de Limites, exercício 1.1, calculei e deu 0. Onde eu errei?',
    citedRef: CARD,
    book: BOOK,
    turnRefs: [PAPER],
  });
  assert.equal(ref.path, `livro:${BOOK.id}`);
  assert.equal(ref.name, 'Apostila de Limites');
  assert.equal(ref.page, 2);
  assert.equal(ref.exercise, '2:5');
});

test('#582: número de exercício sozinho nunca nomeia o livro', () => {
  assert.equal(bookNamed('no exercício 1.1 eu cheguei em 0', BOOK), false);
  const ref = resolveCardReference({studentText: 'No exercício 1.1 eu cheguei em 0', book: BOOK, turnRefs: [PAPER]});
  assert.deepEqual(ref, PAPER);
});

test('#582: "exercício 1.1 do PDF anexo" vale o PDF do turno, não o livro aberto', () => {
  const ref = resolveCardReference({studentText: 'No exercício 1.1 do PDF anexo, cheguei em 0.', book: BOOK, turnRefs: [PAPER]});
  assert.deepEqual(ref, PAPER);
});

test('#582: o título inteiro, com fronteira de palavra, é o que nomeia', () => {
  assert.equal(bookNamed('Cálculo', {titulo: 'Cálculo de Limites'}), false);
  assert.equal(bookNamed('Notas', {titulo: 'Notas de Aula'}), false);
  assert.equal(bookNamed('AI', {titulo: 'AI na prática'}), false);
  assert.equal(bookNamed('Limites', {titulo: 'Apostila de Limites'}), false);
  assert.equal(bookNamed('no Cálculo de Limites, exercício 1.1', {titulo: 'Cálculo de Limites'}), true);
  assert.equal(bookNamed('na Apostila de Limites eu parei', {titulo: 'Apostila de Limites'}), true);
});

test('#582: frases comuns não completam títulos parciais', () => {
  assert.equal(bookNamed('calculei o limite e deu 0', {titulo: 'Apostila de Limites'}), false);
  assert.equal(bookNamed('o cálculo da derivada', {titulo: 'Cálculo de Limites'}), false);
  assert.equal(bookNamed('anotações da aula', {titulo: 'Notas de Aula'}), false);
  assert.equal(bookNamed('AI', {titulo: 'AI na prática'}), false);
});

test('#582: a pergunta ativa/proposta não conta: só a fala do aluno', () => {
  const ref = resolveCardReference({
    studentText: 'Explique de novo.',
    question: 'Apostila de Limites, exercício 1.1',
    book: BOOK,
    turnRefs: [PAPER],
  });
  assert.deepEqual(ref, PAPER, 'o texto da pergunta não nomeia o livro');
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

test('#582: histórico sem `_refs` fica vazio, sem pegar o leitor de agora', () => {
  const ref = resolveCardReference({studentText: 'Explique o teorema.', turnRefs: null});
  assert.equal(ref.name, '');
  assert.equal(ref.path, '');
  assert.equal(ref.page, 1);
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
