// Fatia 9: a tentativa, a resposta certa do livro e o "Como foi?" só existem na
// tela depois que o aluno pede.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {toNat} from '../casca-real/src/bend-nat.mjs';
import reviewCore from '../casca-real/src/generated/review.core.js';

const lista = (itens) => itens.reduceRight((tail, head) => ({$: 'Con', head, tail}), {$: 'Nil'});
const item = (extra = {}) => ({
  $: 'ReviewEntry', id: 'a', question: 'Derive x cos x', attempt: 'TENTATIVA', difficulty: 'TRAVEI', due: true,
  when: 'hoje', saved: '', interval: toNat(1), warn: '', ref: {$: 'ReviewRef', name: 'Lista 3.pdf', page: toNat(1), path: '/p/l3.pdf', exercise: ''}, ...extra,
});
const tela = (itens, {id = '', aberto = false, todos = false} = {}) => JSON.stringify(
  reviewCore.reviewBoard(lista(itens), id, toNat(0), aberto, todos, ''), (_, valor) => (typeof valor === 'bigint' ? String(valor) : valor));

test('o item fechado não leva a tentativa nem as notas para a tela', () => {
  const fechado = tela([item()]);
  assert.match(fechado, /Derive x cos x/);
  assert.doesNotMatch(fechado, /TENTATIVA|TRAVEI|review-grade/);
  const aberto = tela([item()], {id: 'a', aberto: true});
  assert.match(aberto, /TENTATIVA/);
  assert.match(aberto, /TRAVEI/);
  assert.match(aberto, /review-grade/);
  assert.doesNotMatch(aberto, /review-reveal/);
});

test('a resposta certa do cartão de livro também espera, e a lista não a entrega', () => {
  const livro = item({attempt: 'RESPOSTA CERTA', ref: {$: 'ReviewRef', name: 'Limites', page: toNat(2), path: 'livro:id', exercise: '1:1'}});
  assert.doesNotMatch(tela([livro]), /RESPOSTA CERTA/);
  assert.match(tela([livro]), /review\.reveal\.book/);
  assert.doesNotMatch(tela([livro], {todos: true}), /RESPOSTA CERTA/);
});

test('sem nada vencido a tela diz quando volta o próximo, e o escolhido na lista abre', () => {
  const depois = item({due: false, when: 'em 3 dias'});
  assert.match(tela([depois]), /review-done/);
  assert.match(tela([depois], {id: 'a'}), /Derive x cos x/);
});
