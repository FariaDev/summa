/* Catálogo e escolha de modelo do OpenCode (#528): o catálogo só preenche o
   seletor; uma lista vazia/parcial não decide que o modelo salvo sumiu. A
   escolha é aplicada como está e só cai no padrão quando o motor a recusa.
   Sem rede e sem binário: o pedido é um fake nomeado com snapshots. */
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

/** Controles rápidos para o teste não esperar o prazo de produção. */
function controlsWith(fake, selection) {
  return new OpenCodeControls({request: () => fake.request, selection, catalogTimeoutMs: 50});
}

test('load relê a cada chamada: uma lista parcial não fica presa no cache (#528)', async () => {
  const partial = MODELS.filter((model) => model.id !== 'haiku');
  const fake = fakeCatalogRequest({snapshots: [partial, MODELS]});
  const controls = controlsWith(fake, {model: 'claude-agent/haiku', effort: null});
  assert.equal((await controls.load()).length, partial.length);
  assert.equal((await controls.load()).length, MODELS.length);
  assert.ok(controls.catalog.some((model) => model.id === 'haiku'));
});

test('a escolha salva é aplicada como está mesmo sem catálogo (#528)', async () => {
  const fake = fakeCatalogRequest({snapshots: [[]]});
  const controls = controlsWith(fake, {model: 'claude-agent/haiku', effort: 'high'});
  await controls.load();
  assert.equal(controls.catalog.length, 0);
  assert.deepEqual(controls.ref(), {id: 'haiku', providerID: 'claude-agent', variant: 'high'});
  assert.deepEqual(controls.view().model, {provider: 'claude-agent', id: 'haiku', name: 'haiku'});
});

test('sem recusa do motor a escolha salva continua; a recusa cai no padrão (#528)', async () => {
  const fake = fakeCatalogRequest({snapshots: [MODELS]});
  const controls = controlsWith(fake, {model: 'opencode/sumiu', effort: 'max'});
  await controls.load();
  assert.deepEqual(controls.resolve(), {model: 'opencode/sumiu', effort: 'max'});
  const fallback = await controls.defaultSelection();
  assert.deepEqual(fallback, {model: 'opencode/deepseek-v4.1-flash-free', effort: null});
  assert.equal(controls.notice(true), true);
  assert.deepEqual(controls.resolve({refused: true, fallback, applied: true}), {model: 'opencode/deepseek-v4.1-flash-free', effort: null}, 'padrão aplicado na sessão vence');
  assert.deepEqual(controls.resolve({refused: true, fallback: null, applied: true}), {model: null, effort: null}, 'padrão aplicado vazio é sem escolha');
  assert.deepEqual(controls.resolve({refused: true, fallback, applied: false}), {model: 'opencode/sumiu', effort: 'max'}, 'sem padrão aplicado, a salva continua (#652)');
});

test('a recusa avisa mesmo depois de a escolha ficar vazia, e sem escolha não avisa (#528)', () => {
  const controls = new OpenCodeControls({request: () => async () => ({ok: true, status: 200, payload: {data: []}, text: ''}), selection: {model: 'opencode/sumiu', effort: null}});
  assert.equal(controls.notice(true, true), true, 'shouldNotice(True, True) vale no adaptador');
  controls.selection = {model: null, effort: null};
  assert.equal(controls.notice(true, true), true, 'o hasSaved vem de antes da troca');
  assert.equal(controls.notice(true), false, 'a seleção vazia sozinha não inventa aviso');
});

test('compile usa o catálogo que o aluno viu, não a releitura parcial (#528)', () => {
  const controls = new OpenCodeControls({request: () => async () => ({ok: true, status: 200, payload: {data: []}, text: ''}), selection: {model: null, effort: null}});
  const seen = MODELS.map(({providerID, ...model}) => ({...model, provider: providerID}));
  controls.catalog = seen.filter((model) => model.id !== 'big-pickle');
  const compiled = controls.compile({model: 'opencode/big-pickle', effort: null}, seen);
  assert.equal(compiled.ok, true);
  assert.equal(compiled.ref?.id, 'big-pickle');
});

test('o padrão do servidor aparece mesmo fora de um catálogo vazio/parcial (#528)', async () => {
  const fake = fakeCatalogRequest({snapshots: [[]], defaultModel: {id: 'fora', providerID: 'opencode'}});
  const controls = controlsWith(fake, {model: 'opencode/sumiu', effort: null});
  await controls.load();
  assert.deepEqual(await controls.defaultSelection(), {model: 'opencode/fora', effort: null});
  assert.deepEqual(controls.resolve({refused: true, fallback: await controls.defaultSelection(), applied: true}), {model: 'opencode/fora', effort: null});
});

test('padrão ausente ou nulo não vira modelo inventado (#528)', async () => {
  const fake = fakeCatalogRequest({snapshots: [[]], defaultModel: null});
  const controls = controlsWith(fake, {model: 'opencode/sumiu', effort: null});
  await controls.load();
  assert.equal(await controls.defaultSelection(), null);
  assert.deepEqual(controls.resolve({refused: true, fallback: null, applied: true}), {model: null, effort: null});
  assert.deepEqual(controls.resolve({refused: true, fallback: null, applied: false}), {model: 'opencode/sumiu', effort: null}, 'sem padrão aplicado, a salva continua (#652)');
});

test('leitura de catálogo respeita o prazo que o chamador passou (#528)', async () => {
  let seenTimeout = 0;
  const controls = new OpenCodeControls({
    request: () => async (_method, _route, options) => {
      seenTimeout = options.timeoutMs;
      return {ok: true, status: 200, payload: {data: []}, text: ''};
    },
    selection: {model: 'opencode/big-pickle', effort: null},
    catalogTimeoutMs: 15000,
  });
  await controls.load({deadline: Date.now() + 40});
  assert.ok(seenTimeout > 0 && seenTimeout <= 40, `timeout recebido: ${seenTimeout}`);
});
