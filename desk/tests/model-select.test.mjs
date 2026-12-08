// O `<select>` compartilhado do chat lateral e do tutor do livro (#521): as
// opções por provedor, a chave do descritor e os níveis de esforço do modelo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

installDom();
const {modelOptionGroups, chosenModelKey, effortLevelsFor, modelPair, modelKeyOf} = await import('../src/model-select.mjs');

const catalog = [
  {provider: 'opencode', id: 'big-pickle', name: 'Big Pickle', free: {is: true}, variants: ['low', 'high']},
  {provider: 'opencode', id: 'gpt-5.5', name: 'GPT 5.5', free: {is: false}, variants: []},
  {provider: 'openai', id: 'gpt-5.5-pro', name: 'GPT 5.5 Pro'},
];

test('as opções ficam num grupo por provedor, com o grátis marcado (#521)', () => {
  const groups = modelOptionGroups(document, catalog, {label: (raw) => raw, freeLabel: 'grátis'});
  assert.deepEqual(groups.map((group) => group.label), ['OpenAI', 'OpenCode Zen']);
  const opencode = groups[1];
  assert.deepEqual(opencode.children.map((option) => option.value), ['["opencode","big-pickle"]', '["opencode","gpt-5.5"]']);
  assert.equal(opencode.children[0].textContent, 'Big Pickle · grátis');
  assert.equal(opencode.children[1].textContent, 'GPT 5.5');
});

test('a chave do descritor volta para o valor do select (#521)', () => {
  assert.equal(chosenModelKey('opencode/gpt-5.5'), '["opencode","gpt-5.5"]');
  assert.equal(chosenModelKey('openrouter/deepseek/deepseek-chat'), '["openrouter","deepseek/deepseek-chat"]');
  assert.equal(chosenModelKey(''), '');
});

test('os níveis de esforço vêm do modelo escolhido no catálogo (#521)', () => {
  assert.deepEqual(effortLevelsFor(catalog, 'opencode/big-pickle'), ['low', 'high']);
  assert.deepEqual(effortLevelsFor(catalog, 'opencode/gpt-5.5'), []);
  assert.deepEqual(effortLevelsFor(catalog, ''), []);
});

test('modelPair lê provedor/id do descritor; sem barra ou vazio, null (#548)', () => {
  assert.deepEqual(modelPair('opencode/gpt-5.5'), ['opencode', 'gpt-5.5']);
  assert.deepEqual(modelPair('opencode/deepseek-v4.1-flash-free'), ['opencode', 'deepseek-v4.1-flash-free']);
  assert.equal(modelPair('gpt-5.5'), null, 'sem provedor não há par');
  assert.equal(modelPair(''), null);
  assert.equal(modelPair(null), null);
  assert.equal(modelPair(undefined), null);
});

test('modelKeyOf leva o descritor à chave do seletor; descritor inválido vira vazio (#548)', () => {
  assert.equal(modelKeyOf('opencode/gpt-5.5'), JSON.stringify(['opencode', 'gpt-5.5']));
  assert.equal(modelKeyOf('gpt-5.5'), '');
  assert.equal(modelKeyOf(''), '');
});
