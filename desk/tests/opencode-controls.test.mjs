/* Catálogo e escolha de modelo do OpenCode na abertura da sessão (#528): o
   `/api/model` pode vir vazio ou parcial antes de os plugins de provedor
   assentarem; vazio não prova que o modelo salvo sumiu. Sem rede e sem
   binário: o pedido é um fake nomeado com a sequência de snapshots. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {OpenCodeControls} = require('../src/agents/opencode-controls.cjs');

const MODELS = [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', variants: []},
  {id: 'big-pickle', providerID: 'opencode', name: 'Big Pickle', variants: []},
  {id: 'haiku', providerID: 'claude-agent', name: 'Haiku 4.5', variants: []},
];

/** O pedido do host com uma sequência de snapshots e um padrão do servidor. */
function fakeCatalogRequest({snapshots = [], defaultModel = MODELS[0]} = {}) {
  let index = 0;
  const request = async (_method, route) => {
    if (route === '/api/model/default') {
      return {ok: true, status: 200, payload: {location: {}, data: defaultModel}, text: ''};
    }
    const data = snapshots[Math.min(index, snapshots.length - 1)] || [];
    index += 1;
    return {ok: true, status: 200, payload: {location: {}, data}, text: ''};
  };
  return {request, calls: () => index};
}

/** Controles rápidos para o teste não esperar os 2 s de produção. */
function controlsWith(fake, selection) {
  return new OpenCodeControls({request: () => fake.request, selection, catalogWaitMs: 100, catalogPollMs: 1, catalogStableMs: 5});
}

test('loadSettled atravessa vazio e parcial até o modelo salvo aparecer (#528)', async () => {
  const partial = MODELS.filter((model) => model.id !== 'haiku');
  const fake = fakeCatalogRequest({snapshots: [[], partial, MODELS]});
  const controls = controlsWith(fake, {model: 'claude-agent/haiku', effort: null});
  const models = await controls.loadSettled({model: 'claude-agent/haiku'});
  assert.ok(models.some((model) => model.provider === 'claude-agent' && model.id === 'haiku'));
  assert.equal(controls.notice(), false, 'o modelo apareceu: não há aviso');
  assert.deepEqual(controls.resolve(), {model: 'claude-agent/haiku', effort: null});
});

test('catálogo vazio é "ainda não sei": mantém a escolha salva e não avisa (#528)', async () => {
  const fake = fakeCatalogRequest({snapshots: [[]]});
  const controls = controlsWith(fake, {model: 'claude-agent/haiku', effort: 'high'});
  await controls.loadSettled({model: 'claude-agent/haiku'});
  assert.equal(controls.catalog.length, 0);
  assert.equal(controls.selectionAvailable(), true, 'sem catálogo, ausência não é provada');
  assert.equal(controls.notice(), false);
  assert.deepEqual(controls.resolve(), {model: 'claude-agent/haiku', effort: 'high'});
});

test('catálogo assentado sem o modelo salvo casa com o padrão do servidor (#528)', async () => {
  const fake = fakeCatalogRequest({snapshots: [MODELS]});
  const controls = controlsWith(fake, {model: 'opencode/sumiu', effort: 'max'});
  await controls.loadSettled({model: 'opencode/sumiu'});
  assert.equal(controls.notice(), true);
  assert.deepEqual(await controls.defaultSelection(), {model: 'opencode/deepseek-v4.1-flash-free', effort: null});
  controls.selection = controls.resolve(await controls.defaultSelection());
  assert.deepEqual(controls.selection, {model: 'opencode/deepseek-v4.1-flash-free', effort: null});
  assert.deepEqual(controls.view().model, {provider: 'opencode', id: 'deepseek-v4.1-flash-free', name: 'DeepSeek V4.1 Flash Free'});
});

test('padrão fora do catálogo não é inventado; a escolha some em vez de mostrar outro modelo (#528)', async () => {
  const fake = fakeCatalogRequest({snapshots: [MODELS], defaultModel: {id: 'fora', providerID: 'opencode'}});
  const controls = controlsWith(fake, {model: 'opencode/sumiu', effort: null});
  await controls.loadSettled({model: 'opencode/sumiu'});
  assert.equal(await controls.defaultSelection(), null);
  assert.deepEqual(controls.resolve(null), {model: null, effort: null});
  assert.equal(controls.view().model, null);
});

test('modelo encontrado com esforço que ele não tem reinicia o esforço (#528)', async () => {
  const fake = fakeCatalogRequest({snapshots: [MODELS]});
  const controls = controlsWith(fake, {model: 'opencode/big-pickle', effort: 'max'});
  await controls.load();
  assert.deepEqual(controls.resolve(), {model: 'opencode/big-pickle', effort: null});
});
