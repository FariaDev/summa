/* Catálogo e escolha de modelo do OpenCode (#528): o catálogo só preenche o
   seletor; uma lista vazia/parcial não decide que o modelo salvo sumiu. A
   escolha é aplicada como está e só cai no padrão quando o motor a recusa.
   Sem rede e sem binário: o pedido é um fake nomeado com snapshots. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {OpenCodeControls, selectionFromChange} = require('../src/agents/opencode-controls.cjs');
const {message, parseMessage} = require('../src/i18n.mjs');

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

/** O pedido que anota método, rota e prazo, para o teste conferir o que saiu. */
function fakeRecordingRequest(respond) {
  const calls = [];
  const timeouts = [];
  const request = async (method, route, options) => {
    calls.push([method, route]);
    timeouts.push(options?.timeoutMs);
    return respond(method, route);
  };
  return {request, calls, timeouts};
}

test('catálogo: prazo vencido não pede nada, lista vazia não apaga a anterior e a rota é a do catálogo', async () => {
  const seen = MODELS.map(({providerID: provider, ...model}) => ({...model, provider}));
  let step = 0;
  const fake = fakeRecordingRequest(async () => {
    step += 1;
    if (step === 2) return {ok: false, status: 503, payload: {data: [{id: 'lixo', providerID: 'opencode'}]}, text: ''};
    if (step === 3) return {ok: true, status: 200, payload: {data: []}, text: ''};
    return {ok: true, status: 200, payload: {data: MODELS}, text: ''};
  });
  const controls = controlsWith(fake, {model: 'opencode/big-pickle', effort: null});
  assert.deepEqual(await controls.load({deadline: Date.now() - 1000}), [], 'prazo vencido devolve vazio');
  assert.equal(fake.calls.length, 0, 'prazo vencido não faz pedido');
  assert.equal((await controls.readCatalog()).length, MODELS.length, 'leitura direta usa o prazo padrão');
  assert.deepEqual(fake.calls, [['GET', '/api/model']]);
  assert.deepEqual(await controls.load(), [], 'resposta não-ok não preenche o seletor');
  assert.deepEqual(controls.catalog.map((model) => model.id), seen.map((model) => model.id), 'o catálogo anterior continua');
  assert.deepEqual(await controls.load(), [], 'lista vazia também não preenche');
  assert.deepEqual(controls.catalog.map((model) => model.id), seen.map((model) => model.id), 'a lista vazia não apaga a anterior');
});

test('catálogo: pedido quebrado resolve vazio, sem derrubar quem chamou', async () => {
  const fake = fakeRecordingRequest(async () => { throw Error('servidor caiu'); });
  const controls = controlsWith(fake, {model: 'opencode/big-pickle', effort: null});
  assert.deepEqual(await controls.load(), []);
  assert.deepEqual(controls.catalog, []);
});

test('padrão do servidor: rota conferida, resposta não-ok e pedido quebrado viram null', async () => {
  const failing = fakeRecordingRequest(async () => ({ok: false, status: 500, payload: {data: {providerID: 'opencode', id: 'padrao'}}, text: ''}));
  const controls = controlsWith(failing, {model: 'opencode/sumiu', effort: null});
  assert.equal(await controls.defaultSelection(), null, 'não-ok não vira padrão');
  assert.deepEqual(failing.calls, [['GET', '/api/model/default']]);
  assert.deepEqual(failing.timeouts, [15000], 'o pedido do padrão leva o teto de 15 s');
  const broken = fakeRecordingRequest(async () => { throw Error('caiu'); });
  assert.equal(await controlsWith(broken, {model: null, effort: null}).defaultSelection(), null);
});

test('resolve: sem recusa a salva continua mesmo com padrão aplicado; sem applied a salva continua', () => {
  const controls = new OpenCodeControls({request: () => async () => ({ok: true, status: 200, payload: {data: []}, text: ''}), selection: {model: 'opencode/sumiu', effort: 'max'}});
  const fallback = {model: 'opencode/padrao', effort: null};
  assert.deepEqual(controls.resolve({fallback, applied: true}), {model: 'opencode/sumiu', effort: 'max'}, 'o refused omitido é falso por padrão');
  assert.deepEqual(controls.resolve({refused: true, fallback}), {model: 'opencode/sumiu', effort: 'max'}, 'o applied omitido é falso por padrão');
  assert.deepEqual(
    controls.resolve({saved: {model: 'opencode/outra', effort: 'low'}}),
    {model: 'opencode/outra', effort: 'low'},
    'a escolha de antes vale quando passada',
  );
  const empty = new OpenCodeControls({request: () => async () => ({ok: true, status: 200, payload: {data: []}, text: ''}), selection: {model: null, effort: null}});
  assert.deepEqual(empty.resolve(), {model: null, effort: null});
  assert.deepEqual(empty.resolve({refused: true, fallback: null, applied: true}), {model: null, effort: null}, 'sem salva e sem padrão é sem escolha');
});

test('ref: sem modelo é null; variante fora do catálogo não entra; sem esforço não ganha variante', () => {
  const request = () => async () => ({ok: true, status: 200, payload: {data: []}, text: ''});
  const semModelo = new OpenCodeControls({request, selection: {model: null, effort: 'high'}});
  assert.equal(semModelo.ref(), null);
  const comCatalogo = new OpenCodeControls({request, selection: {model: 'opencode/gpt-5.5', effort: 'high'}});
  comCatalogo.catalog = [{provider: 'opencode', id: 'gpt-5.5', name: 'GPT 5.5', variants: []}];
  assert.deepEqual(comCatalogo.ref(), {id: 'gpt-5.5', providerID: 'opencode'}, 'o catálogo não confirma high: a variante sai');
  const semEsforco = new OpenCodeControls({request, selection: {model: 'opencode/fora', effort: null}});
  assert.deepEqual(semEsforco.ref(), {id: 'fora', providerID: 'opencode'});
});

test('view: modelo no catálogo aparece com o nome do catálogo e o esforço salvo', () => {
  const controls = new OpenCodeControls({request: () => async () => ({ok: true, status: 200, payload: {data: []}, text: ''}), selection: {model: 'opencode/gpt-5.5', effort: 'high'}});
  controls.catalog = [{provider: 'opencode', id: 'gpt-5.5', name: 'GPT 5.5', variants: ['high']}];
  assert.deepEqual(controls.view(), {model: {provider: 'opencode', id: 'gpt-5.5', name: 'GPT 5.5'}, thinkingLevel: 'high'});
});

test('snapshot: vazio, sem variantes e com variantes, sempre como cópia', () => {
  const request = () => async () => ({ok: true, status: 200, payload: {data: []}, text: ''});
  const controls = new OpenCodeControls({request, selection: {model: 'opencode/gpt-5.5', effort: 'high'}});
  assert.deepEqual(controls.snapshot(), {
    models: [], levels: [], selection: {model: 'opencode/gpt-5.5', effort: 'high'},
    modelSelection: false, effort: false, autoCompaction: false,
  });
  controls.catalog = [{provider: 'opencode', id: 'gpt-5.5', name: 'GPT 5.5', variants: []}];
  assert.deepEqual(controls.snapshot(), {
    models: [{provider: 'opencode', id: 'gpt-5.5', name: 'GPT 5.5', variants: []}],
    levels: [], selection: {model: 'opencode/gpt-5.5', effort: 'high'},
    modelSelection: true, effort: false, autoCompaction: false,
  }, 'com modelo mas sem variantes, esforço continua falso');
  controls.catalog = [{provider: 'opencode', id: 'gpt-5.5', name: 'GPT 5.5', variants: ['low', 'high']}];
  const snap = controls.snapshot();
  assert.deepEqual(snap.levels, ['low', 'high']);
  assert.equal(snap.effort, true);
  assert.deepEqual(snap.models, [{provider: 'opencode', id: 'gpt-5.5', name: 'GPT 5.5', variants: ['low', 'high']}]);
  snap.models[0].variants.push('max');
  snap.selection.model = 'opencode/adulterado';
  assert.deepEqual(controls.catalog[0].variants, ['low', 'high'], 'o snapshot não altera o catálogo vivo');
  assert.equal(controls.selection.model, 'opencode/gpt-5.5', 'o snapshot não altera a escolha viva');
});

test('compile: modelo inválido ou desconhecido recusa antes de escrever, nomeando o pedido', () => {
  const controls = new OpenCodeControls({request: () => async () => ({ok: true, status: 200, payload: {data: []}, text: ''}), selection: {model: 'opencode/big-pickle', effort: null}});
  controls.catalog = [
    {provider: 'opencode', id: 'big-pickle', name: 'Big Pickle', variants: []},
    {provider: 'opencode', id: 'gpt-5.5', name: 'GPT 5.5', variants: ['low']},
  ];
  assert.throws(() => controls.compile({model: 'opencode/inexistente', effort: null}), (error) => {
    assert.equal(error.reason, 'model_unknown');
    assert.equal(error.notSent, true);
    assert.equal(error.message, message('opencode.controls.modelUnavailable', {model: 'opencode/inexistente', effort: ''}));
    return true;
  });
  assert.throws(() => controls.compile({model: 'sem-barra', effort: null}), (error) => {
    assert.equal(error.reason, 'model_invalid');
    assert.equal(error.message, message('opencode.controls.modelUnavailable', {model: 'sem-barra', effort: ''}));
    return true;
  });
  assert.throws(() => controls.compile({model: null, effort: 'high'}), (error) => {
    assert.equal(error.reason, 'effort_requires_model');
    assert.equal(error.message, message('opencode.controls.effortUnsupported', {model: '', effort: 'high'}));
    return true;
  });
});

test('compile: esforço desconhecido reinicia ao trocar de modelo e recusa no mesmo modelo', () => {
  const controls = new OpenCodeControls({request: () => async () => ({ok: true, status: 200, payload: {data: []}, text: ''}), selection: {model: 'opencode/big-pickle', effort: null}});
  controls.catalog = [
    {provider: 'opencode', id: 'big-pickle', name: 'Big Pickle', variants: []},
    {provider: 'opencode', id: 'gpt-5.5', name: 'GPT 5.5', variants: ['low']},
  ];
  const trocou = controls.compile({model: 'opencode/gpt-5.5', effort: 'max'});
  assert.equal(trocou.ok, true);
  assert.equal(trocou.model, 'opencode/gpt-5.5');
  assert.equal(trocou.effort, null, 'trocar de modelo zera o esforço que ele não tem');
  controls.selection = {model: 'opencode/gpt-5.5', effort: 'low'};
  assert.throws(() => controls.compile({model: 'opencode/gpt-5.5', effort: 'max'}), (error) => {
    assert.equal(error.reason, 'effort_unknown');
    assert.equal(error.notSent, true);
    assert.equal(error.message, message('opencode.controls.effortUnsupported', {model: 'opencode/gpt-5.5', effort: 'max'}));
    return true;
  });
});

test('selectionFromChange: sem troca mantém, modelo+nível aplicam os dois, inválidos recusam sem enviar', () => {
  assert.deepEqual(selectionFromChange({model: null, effort: null}, {}), {model: null, effort: null});
  assert.deepEqual(
    selectionFromChange({model: 'opencode/antigo', effort: 'high'}, {model: {provider: 'anthropic', id: 'sonnet'}, level: 'low'}),
    {model: 'anthropic/sonnet', effort: 'low'},
    'o nível novo vale sobre o esforço zerado pela troca',
  );
  assert.deepEqual(
    selectionFromChange({model: 'opencode/antigo', effort: 'high'}, {level: 'low'}),
    {model: 'opencode/antigo', effort: 'low'},
    'só o nível troca, o modelo fica',
  );
  assert.deepEqual(
    selectionFromChange({model: 'opencode/antigo', effort: 'high'}, {level: 'default'}),
    {model: 'opencode/antigo', effort: null},
    'default é sem esforço',
  );
  for (const model of [{provider: 'p', id: ''}, {id: 'x'}, {provider: 1, id: 'x'}, {provider: 'p', id: 2}, 'texto', null]) {
    assert.throws(() => selectionFromChange({model: 'opencode/antigo', effort: null}, {model}), (error) => {
      assert.equal(parseMessage(error.message)?.key, 'err.model.notInTutor');
      assert.equal(error.notSent, true);
      return true;
    });
  }
  for (const level of ['', 7]) assert.throws(() => selectionFromChange({model: 'opencode/antigo', effort: null}, {level}), (error) => {
    assert.equal(parseMessage(error.message)?.key, 'err.model.effort');
    assert.equal(error.notSent, true);
    return true;
  });
});
