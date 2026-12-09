import test from 'node:test';
import assert from 'node:assert/strict';
import {createProviderIconsLoader} from '../src/provider-icons-loader.mjs';

/* Fachada dos logos (#640): sem o catálogo, o monograma pinta na hora; com
   ele, o logo cheio. O fake tem nome e forma de módulo de verdade. */
const fakeProviderIcons = {
  providerIcon: (provider) => `<svg data-fake-provider="${provider}">`,
  vendorIcon: (modelId) => `<svg data-fake-vendor="${modelId}">`,
  choiceIcon: (provider, modelId) => `<svg data-fake-choice="${provider}/${modelId}">`,
};

test('antes da carga, providerIcon devolve o monograma com as letras do nome', () => {
  const icons = createProviderIconsLoader(async () => fakeProviderIcons);
  const html = icons.providerIcon('anthropic', 'Anthropic');
  assert.match(html, /^<span class="provider-mono" data-slot="\d" aria-hidden="true">A<\/span>$/);
});

test('depois da carga, as fachadas delegam ao módulo carregado', async () => {
  const icons = createProviderIconsLoader(async () => fakeProviderIcons);
  await icons.load();
  assert.equal(icons.ready(), true);
  assert.equal(icons.providerIcon('anthropic'), '<svg data-fake-provider="anthropic">');
  assert.equal(icons.vendorIcon('x-ai/grok-5', 'xAI'), '<svg data-fake-vendor="x-ai/grok-5">');
  assert.equal(icons.choiceIcon('openrouter', 'deepseek/deepseek-v4'), '<svg data-fake-choice="openrouter/deepseek/deepseek-v4">');
});

test('choiceIcon sem provedor devolve vazio antes e depois da carga', async () => {
  const icons = createProviderIconsLoader(async () => fakeProviderIcons);
  assert.equal(icons.choiceIcon('', 'gpt-5'), '');
  await icons.load();
  assert.equal(icons.choiceIcon('', 'gpt-5'), '');
});

test('load chamado duas vezes importa uma vez só', async () => {
  let calls = 0;
  const icons = createProviderIconsLoader(async () => { calls += 1; return fakeProviderIcons; });
  await icons.load();
  await icons.load();
  assert.equal(calls, 1);
});
