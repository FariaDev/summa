/* #582: fatos do turno do cartão. Só o `_refs` congelado no envio vale;
   histórico/troca de sessão sem ele fica vazio, nunca o leitor de agora. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {turnSource, turnRefsOf, citedRefFrom, lastAssistant, nameOfPath} from '../src/review-turn.mjs';

function user(raw, extra = {}) {
  return {
    _raw: raw,
    compareDocumentPosition: () => 4,
    querySelector: () => ({innerText: raw}),
    ...extra,
  };
}

function root(users, assistants = []) {
  return {
    querySelectorAll: (selector) => (selector === '.message.user' ? users : assistants),
  };
}

test('#582: a fala é a última mensagem do aluno antes da resposta', () => {
  const answer = {name: 'resposta'};
  const users = [user('primeira tentativa'), user('tentei dividir por x²')];
  const source = turnSource(root(users), answer);
  assert.equal(source.text, 'tentei dividir por x²');
});

test('#582: `_refs` congelado no envio é a referência do turno', () => {
  const users = [user('tentei dividir por x²', {_refs: [{path: '/p/Limites.pdf', page: 1}]})];
  const source = turnSource(root(users), {name: 'resposta'});
  assert.deepEqual(source.refs, [{path: '/p/Limites.pdf', page: 1}]);
});

test('#582: histórico sem `_refs` devolve referência vazia (nunca o leitor de agora)', () => {
  const users = [user('tentei dividir por x²')];
  const source = turnSource(root(users), {name: 'resposta'});
  assert.equal(source.refs, null);
  assert.deepEqual(turnRefsOf(source, [{name: 'Limites.pdf', path: '/p/Limites.pdf'}]), []);
});

test('#582: a troca de sessão sem `_refs` também fica vazia', () => {
  const before = turnSource(root([user('conversa antiga', {_refs: [{path: '/p/A.pdf', page: 2}]})]), {name: 'r'});
  const afterSwitch = turnSource(root([user('sessão nova')]), {name: 'r'});
  assert.deepEqual(turnRefsOf(before, []), [{name: 'A', page: 2, path: '/p/A.pdf'}]);
  assert.deepEqual(turnRefsOf(afterSwitch, [{name: 'B.pdf', path: '/p/B.pdf'}]), []);
});

test('#582: o nome do caminho sai da biblioteca, sem .pdf', () => {
  assert.equal(nameOfPath('/p/Limites.pdf', [{name: 'Limites.pdf', path: '/p/Limites.pdf'}]), 'Limites');
  assert.equal(nameOfPath('/p/fora.pdf', []), 'fora');
});

test('#582: a citação da resposta vira referência só com caminho', () => {
  const node = {querySelector: () => ({dataset: {name: 'Limites', page: '7', path: '/p/Limites.pdf'}})};
  assert.deepEqual(citedRefFrom(node), {name: 'Limites', page: 7, path: '/p/Limites.pdf'});
  assert.equal(citedRefFrom({querySelector: () => ({dataset: {name: 'sem caminho', page: '2'}})}), null);
});

test('#582: a última resposta é a que recebe a proposta', () => {
  const first = {name: 'primeira'};
  const last = {name: 'última'};
  assert.equal(lastAssistant(root([], [first, last])), last);
  assert.equal(lastAssistant(null), null);
});
