// Ponte do tutor que saiu do main.cjs (#43 fase 2), com estado vivo e
// serviços falsos (nada de Pi nem Claude reais: só assertIdle e stopBridge).
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {createTutorBridgeHost} = require('../tutor-bridge-host.cjs');

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-bridge-'));
after(() => fs.rmSync(runtime, {recursive: true, force: true}));

/** Registra o que a ponte pede aos serviços do main. */
function fakeServices() {
  const calls = [];
  const note = (name) => (...args) => { calls.push([name, ...args]); return {token: name}; };
  return {calls, live: {
    config: {desk: {}}, courseId: 'mesa-free', session: path.join(runtime, 's.jsonl'), freeSessionId: 'abc', state: {}, win: null,
    bridge: null, activityGeneration: 1, activityGrant: null, tutorMaterialGrant: null,
    materialPreviewHost: {cancel: note('preview.cancel')}, activityHost: {invalidate: note('activity.invalidate')},
    activityBridge: {grant: note('activity.grant'), revoke: note('activity.revoke')},
    tutorMaterialBridge: {grant: note('material.grant'), revoke: note('material.revoke')},
    sidechatManager: {suspend: note('sidechat.suspend')},
    studyServices: {usage: () => {}},
    opencodeHost: {keyEnv: () => ({}), launchArgs: () => []}, languageHost: {tutor: () => 'pt-BR', tutorLanguage: () => 'pt-BR'},
  }};
}
/* Ponte OpenCode falsa do estacionamento (#641): uma por conversa, com
   parada e ouvintes contados para o teste ver o que o host fez com ela. */
function fakeParkedBridge(session, calls) {
  return {engine: 'opencode', conversationId: session, adapter: {binding: null}, turnActive: false, stops: [], removedAll: 0, handlers: {},
    on(event, fn) { this.handlers[event] = fn; }, isTurnActive() { return this.turnActive === true; },
    removeAllListeners() { this.removedAll += 1; },
    stop(options) { this.stops.push(options); calls.push(['bridge.stop', session, options]); }};
}
/* Tutor OpenCode falso com nome: só registra o que a ponte pede. */
function fakeOpenCodeTutor(calls = [], live = null) {
  const created = [];
  return {calls, created,
    connect: () => { const bridge = fakeParkedBridge(live ? live.session : '', calls); created.push(bridge); calls.push('connect'); return bridge; },
    release: () => calls.push('release'),
    forgetActivityCalls: (service) => { calls.push(['forget', service ? service.conversationId : null]); return {for: service ? service.conversationId : null}; },
    rememberActivityCalls: (remembered) => calls.push(['remember', remembered ? remembered.for : null])};
}
function bridgeHost(live, engineName = 'claude', logs = [], tutor = null, engineFn = null) {
  return createTutorBridgeHost({live, runtime, ggb: {bridgeFile: '/tmp/ggb.json'},
    pendingDialogs: new Set(['x']), appendLog: (area, line) => logs.push(`${area}: ${line}`), captureActivityScope: () => ({generation: live.activityGeneration}),
    prepareTutorMaterial: async () => ({}), engine: engineFn || (() => engineName), prepareClaude: () => { throw Error('sem Claude'); },
    testClaudeSdkLoader: () => undefined, claudeBinary: () => '', claudeDetector: () => undefined,
    isNative: kind => kind === 'claude' || kind === 'opencode', openCodeTutor: tutor || fakeOpenCodeTutor([], live)});
}

test('assertIdle passa sem ponte e recusa com turno do Claude em curso', async () => {
  const {live} = fakeServices();
  const host = bridgeHost(live, 'claude');
  await host.assertIdle('ocupado');
  live.bridge = {isRunning: () => true};
  await assert.rejects(host.assertIdle('ocupado'), /ocupado/);
  live.bridge = {isRunning: () => true, isTurnActive: () => false};
  await host.assertIdle('conectando');
  live.bridge = {isRunning: () => true, isTurnActive: () => true};
  await assert.rejects(host.assertIdle('ocupado'), /ocupado/);
});

test('stopBridge revoga concessões, avança a geração, suspende o lateral e solta a ponte', () => {
  const {live, calls} = fakeServices();
  let stopped = false;
  live.bridge = {removeAllListeners() {}, stop() { stopped = true; }};
  live.activityGrant = {token: 'a'}; live.tutorMaterialGrant = {token: 'm'};
  bridgeHost(live).stopBridge();
  assert.equal(stopped, true);
  assert.equal(live.bridge, null);
  assert.equal(live.activityGeneration, 2);
  assert.deepEqual([live.activityGrant, live.tutorMaterialGrant], [null, null]);
  assert.deepEqual(calls.map(([name]) => name), ['preview.cancel', 'activity.invalidate', 'activity.revoke', 'material.revoke', 'sidechat.suspend']);
});

test('stopBridge leva o motivo e a decisão da subida ao dono do serve (#538)', () => {
  const {live} = fakeServices();
  const logs = [];
  let stopped = null;
  live.bridge = {removeAllListeners() {}, stop(options) { stopped = options; }};
  bridgeHost(live, 'claude', logs).stopBridge('troca de matéria para Cálculo');
  assert.deepEqual(stopped, {reason: 'troca de matéria para Cálculo', keepStarting: true});
  assert.ok(logs.includes('tutor: Ponte do tutor parada: troca de matéria para Cálculo'));
  live.bridge = {removeAllListeners() {}, stop(options) { stopped = options; }};
  bridgeHost(live, 'claude', logs).stopBridge('pessoa cancelou a chamada', {keepStarting: false});
  assert.deepEqual(stopped, {reason: 'pessoa cancelou a chamada', keepStarting: false});
});

test('parkBridge estaciona a ponte OpenCode e o connect restaura sem reconectar (#641)', async () => {
  const {live, calls} = fakeServices();
  const tutor = fakeOpenCodeTutor([], live);
  const logs = [];
  const host = bridgeHost(live, 'opencode', logs, tutor);
  const bridge = await host.connect();
  assert.equal(tutor.created.length, 1);
  live.activityGrant = {token: 'a'}; live.tutorMaterialGrant = {token: 'm'};
  assert.equal(host.parkBridge('troca de matéria para algebra'), true);
  assert.equal(live.bridge, null);
  assert.deepEqual([live.activityGrant, live.tutorMaterialGrant], [null, null]);
  assert.deepEqual(bridge.stops, [], 'estacionar não para a ponte');
  assert.equal(bridge.removedAll, 0, 'estacionar mantém os ouvintes para a volta');
  assert.equal(live.activityGeneration, 1, 'a geração não avança: é a da concessão estacionada');
  assert.equal(calls.some(([name]) => name === 'activity.revoke'), false, 'a concessão estacionada não é revogada');
  assert.ok(logs.some((line) => line.includes('Ponte do tutor estacionada: troca de matéria para algebra')));
  const restored = await host.connect();
  assert.equal(restored, bridge, 'a volta é a mesma ponte');
  assert.equal(tutor.created.length, 1, 'nenhuma ponte nova nasce na volta');
  assert.deepEqual([live.activityGrant, live.tutorMaterialGrant], [{token: 'a'}, {token: 'm'}]);
  assert.ok(tutor.calls.some(([name]) => name === 'remember'), 'o livro de chamadas volta junto');
});

test('troca A→B→A restaura cada ponte na sua conversa, com o turno barrando a troca (#641)', async () => {
  const {live} = fakeServices();
  const tutor = fakeOpenCodeTutor([], live);
  const host = bridgeHost(live, 'opencode', [], tutor);
  live.session = 'sessao-a';
  const bridgeA = await host.connect();
  /* Turno em andamento na A: o mesmo destino de hoje — a troca é recusada
     antes de estacionar, e a ponte continua sendo a da A. */
  bridgeA.turnActive = true;
  await assert.rejects(host.assertIdle('ocupado'), /ocupado/);
  assert.equal(live.bridge, bridgeA);
  bridgeA.turnActive = false;
  assert.equal(host.parkBridge('troca para B'), true);
  live.session = 'sessao-b';
  const bridgeB = await host.connect();
  assert.notEqual(bridgeB, bridgeA);
  assert.equal(bridgeB.conversationId, 'sessao-b');
  assert.deepEqual(bridgeA.stops, [], 'a ponte da A segue viva enquanto a B conversa');
  /* Turno na B também barra a volta: nada estaciona com turno aberto. */
  bridgeB.turnActive = true;
  await assert.rejects(host.assertIdle('ocupado'), /ocupado/);
  assert.equal(live.bridge, bridgeB);
  bridgeB.turnActive = false;
  assert.equal(host.parkBridge('troca para A'), true);
  live.session = 'sessao-a';
  assert.equal(await host.connect(), bridgeA, 'a volta restaura a ponte da A, não a da B');
  assert.equal(tutor.created.length, 2, 'só duas pontes nasceram nas idas e vindas');
  assert.deepEqual(bridgeB.stops, [], 'a ponte da B fica estacionada, sem parada');
});

test('parkBridge recusa Claude, subida em voo e ponte parada (#641)', () => {
  const {live} = fakeServices();
  const host = bridgeHost(live, 'opencode', [], fakeOpenCodeTutor([], live));
  live.bridge = {engine: 'claude', adapter: {}, stop() {}, removeAllListeners() {}};
  assert.equal(host.parkBridge('troca'), false);
  assert.ok(live.bridge, 'a ponte recusada continua no lugar para o stopBridge');
  live.bridge = {engine: 'opencode', adapter: {binding: Promise.resolve()}, stop() {}, removeAllListeners() {}};
  assert.equal(host.parkBridge('troca'), false, 'subida em voo segue o caminho da #538');
  live.bridge = {engine: 'opencode', _stopped: true, adapter: {}, stop() {}, removeAllListeners() {}};
  assert.equal(host.parkBridge('troca'), false);
  live.bridge = {engine: 'opencode', adapter: {}, isTurnActive: () => true, stop() {}, removeAllListeners() {}};
  assert.equal(host.parkBridge('troca'), false, 'turno em voo recusa o estacionamento');
  live.bridge = {engine: 'opencode', adapter: {}, _busy: () => true, stop() {}, removeAllListeners() {}};
  assert.equal(host.parkBridge('troca'), false, 'operação em voo (retry/configurar) também recusa');
  live.bridge = null;
  assert.equal(host.parkBridge('troca'), false);
});

test('parkBridge recusa ponte real com retry em voo mesmo passando pelo assertIdle (#641 revisão)', async () => {
  const {NativeService} = require('../src/agents/service.cjs');
  const {EventEmitter} = require('node:events');
  const {live} = fakeServices();
  const host = bridgeHost(live, 'opencode', [], fakeOpenCodeTutor([], live));
  const adapter = new EventEmitter();
  adapter.snapshot = () => ({busy: false, compacting: false});
  adapter.connect = async () => {};
  const service = new NativeService({adapter, engine: 'opencode', messages: []});
  live.bridge = service;
  service._retrying = true;
  await host.assertIdle('ocupado');
  assert.equal(host.parkBridge('troca'), false, '_retrying não estaciona: quem chama cai no stopBridge');
  service._retrying = false; service._configuring = true;
  assert.equal(host.parkBridge('troca'), false, '_configuring também não estaciona');
  service._configuring = false;
  assert.equal(host.parkBridge('troca'), true, 'sem operação em voo, estaciona');
});

test('connect não restaura estacionada quando o motor já não é OpenCode (#641 revisão)', async () => {
  const {live} = fakeServices();
  const tutor = fakeOpenCodeTutor([], live);
  let engineName = 'opencode';
  const host = bridgeHost(live, 'opencode', [], tutor, () => engineName);
  live.session = 'sessao-a';
  const bridgeA = await host.connect();
  assert.equal(host.parkBridge('troca'), true);
  engineName = 'claude';
  await assert.rejects(host.connect(), /sem Claude/, 'o motor novo manda: nada de restaurar a ponte OpenCode');
  assert.equal(bridgeA.stops.length, 1, 'a estacionada imprópria é parada, não esquecida aberta');
  assert.equal(tutor.created.length, 1);
});

test('stderr de ponte estacionada não entra no log durante outra conversa (#641 revisão)', async () => {
  const {live} = fakeServices();
  const logs = [];
  const host = bridgeHost(live, 'opencode', logs, fakeOpenCodeTutor([], live));
  live.session = 'sessao-a';
  const bridgeA = await host.connect();
  bridgeA.handlers.stderr('linha da A');
  assert.ok(logs.some((line) => line.includes('linha da A')), 'na própria conversa, o stderr vai ao log');
  assert.equal(host.parkBridge('troca'), true);
  live.session = 'sessao-b';
  const before = logs.length;
  bridgeA.handlers.stderr('linha tardia da A');
  assert.equal(logs.length, before, 'com a sessão trocada, o stderr da A é descartado');
});

test('stopParkedBridges para as estacionadas sem tocar a ativa (#641 revisão)', async () => {
  const {live} = fakeServices();
  const tutor = fakeOpenCodeTutor([], live);
  const host = bridgeHost(live, 'opencode', [], tutor);
  live.session = 'sessao-a';
  const bridgeA = await host.connect();
  assert.equal(host.parkBridge('troca para B'), true);
  live.session = 'sessao-b';
  const bridgeB = await host.connect();
  host.stopParkedBridges('encerrando o aplicativo');
  assert.deepEqual(bridgeA.stops, [{reason: 'encerrando o aplicativo', keepStarting: false}]);
  assert.equal(live.bridge, bridgeB, 'a ponte ativa não é tocada');
  assert.deepEqual(bridgeB.stops, []);
  host.stopParkedBridges('encerrando o aplicativo');
  assert.equal(bridgeA.stops.length, 1, 'segunda chamada não para de novo');
});

test('stopBridge derruba as estacionadas e a volta cria ponte nova (#641)', async () => {
  const {live, calls} = fakeServices();
  const tutor = fakeOpenCodeTutor([], live);
  const host = bridgeHost(live, 'opencode', [], tutor);
  live.session = 'sessao-a';
  const bridgeA = await host.connect();
  live.activityGrant = {token: 'a'}; live.tutorMaterialGrant = {token: 'm'};
  assert.equal(host.parkBridge('troca para B'), true);
  host.stopBridge('configuração salva');
  assert.equal(bridgeA.stops.length, 1, 'a estacionada para junto');
  assert.deepEqual(bridgeA.stops[0], {reason: 'configuração salva', keepStarting: true});
  assert.equal(bridgeA.removedAll, 1);
  assert.ok(calls.some(([name, token]) => name === 'activity.revoke' && token === 'a'), 'a concessão estacionada é revogada');
  const fresh = await host.connect();
  assert.notEqual(fresh, bridgeA);
  assert.equal(tutor.created.length, 2, 'sem estacionada, a volta reconecta do zero');
});

test('estacionamento tem teto: a mais antiga é parada (#641)', async () => {
  const {live} = fakeServices();
  const tutor = fakeOpenCodeTutor([], live);
  const host = bridgeHost(live, 'opencode', [], tutor);
  const bridges = [];
  for (const session of ['s1', 's2', 's3', 's4']) {
    live.session = session;
    bridges.push(await host.connect());
    assert.equal(host.parkBridge(`troca após ${session}`), true);
  }
  assert.equal(bridges[0].stops.length, 1, 'a quarta estacionada derruba a primeira');
  assert.deepEqual(bridges.slice(1).map((bridge) => bridge.stops.length), [0, 0, 0]);
});
