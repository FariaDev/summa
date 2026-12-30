// @ts-check
/* O seletor de modelo do redesenho: a busca, e o favorito marcado na conversa à
   parte que precisa chegar à lista da janela principal sem apagar o que há lá. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {groupModels, modelListChange, applyModelListChange, toggleFavorite, pushRecent} from '../casca-real/src/model-picker.mjs';

/** @type {any[]} */
const catalogo = [
  {id: 'pago', provider: 'openrouter', name: 'Pago', cost: {input: 1, output: 5}},
  {id: 'livre', provider: 'opencode', name: 'Livre', free: {is: true, tail: []}},
];
const achados = (/** @type {string} */ query) => groupModels(catalogo, {query}).flatMap((grupo) => grupo.items.map((item) => item.id));

test('a busca acha por "grátis", com ou sem acento, e pelo nome do provedor', () => {
  for (const query of ['grátis', 'gratis', 'free']) assert.deepEqual(achados(query), ['livre'], query);
  assert.deepEqual(achados('openrouter'), ['pago']);
  assert.deepEqual(achados('grátis openrouter'), []);
});

test('Favoritos, Recentes e depois um grupo por provedor', () => {
  const grupos = groupModels(catalogo, {favorites: [['openrouter', 'pago']], recents: [['openrouter', 'pago'], ['opencode', 'livre']]});
  assert.deepEqual(grupos.map((grupo) => grupo.kind), ['favorite', 'recent', 'provider', 'provider']);
  assert.deepEqual(grupos[1].items.map((item) => item.id), ['livre'], 'o recente que já é favorito não se repete');
});

test('estrela na conversa à parte: vai só a mudança, e a lista da principal fica', () => {
  const copia = toggleFavorite({}, 'opencode', 'a', '1');
  const depois = toggleFavorite(copia, 'opencode', 'b', '2');
  const mudanca = modelListChange('favorites', 'opencode', copia, depois);
  assert.deepEqual(mudanca, {list: 'favorites', engine: 'opencode', provider: 'b', id: '2', on: true});
  /* Enquanto a janela estava solta, a principal ganhou outro favorito. */
  const principal = toggleFavorite(copia, 'opencode', 'c', '3');
  const juntas = applyModelListChange(principal, /** @type {any} */ (mudanca));
  assert.deepEqual(juntas.opencode, [['a', '1'], ['c', '3'], ['b', '2']]);
  assert.equal(applyModelListChange(juntas, /** @type {any} */ (mudanca)), juntas, 'repetida, não desliga');
  const tirou = /** @type {any} */ (modelListChange('favorites', 'opencode', depois, copia));
  assert.deepEqual(applyModelListChange(juntas, tirou).opencode, [['a', '1'], ['c', '3']]);
});

test('recente: o usado de novo volta ao começo, e sem mudança nada vai', () => {
  const antes = pushRecent(pushRecent({}, 'opencode', 'a', '1'), 'opencode', 'b', '2');
  const depois = pushRecent(antes, 'opencode', 'a', '1');
  const mudanca = /** @type {any} */ (modelListChange('recents', 'opencode', antes, depois));
  assert.deepEqual([mudanca.id, applyModelListChange(antes, mudanca).opencode[0]], ['1', ['a', '1']]);
  assert.equal(modelListChange('recents', 'opencode', depois, depois), null);
});
