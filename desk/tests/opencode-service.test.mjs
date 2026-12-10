/* Serviço nativo com o motor OpenCode (#57): o mesmo serviço do Claude, com
   steer pela lei `canSteer`, `/comando` do catálogo, compactação e medidor.
   Adaptador real contra o `opencode serve` falso. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createFakeOpencodeServe} from './fake-opencode.mjs';
import {parseMessage} from '../src/i18n.mjs';

const require = createRequire(import.meta.url);
const {NativeService} = require('../src/agents/service.cjs');
const {OpenCodeAdapter} = require('../src/agents/opencode-adapter.cjs');
const {nativePersistence} = require('../src/agents/native-persistence.cjs');
const conversations = require('../src/agents/conversations.cjs');

const PASSWORD = 'senha-de-teste';
const fakeReadVersion = async () => 'opencode v2.2.4';

async function createHarness(t, serveOptions = {}, serviceOptions = {}, adapterOptions = {}) {
  const serve = await createFakeOpencodeServe({password: PASSWORD, ...serveOptions});
  const adapter = new OpenCodeAdapter({conversationId: 'conv-1', sessionId: '', directory: '/tmp/mesa-ws/conv-1',
    acquire: async () => ({baseUrl: serve.url, password: PASSWORD, binary: '/fake/opencode'}), readVersion: fakeReadVersion, ...adapterOptions});
  const service = new NativeService({adapter, engine: 'opencode', ...serviceOptions});
  const events = [];
  service.on('event', (event) => events.push(event));
  t.after(() => { service.stop(); return serve.close(); });
  return {serve, adapter, service, events};
}

async function waitFor(events, predicate, label) {
  for (let i = 0; i < 200; i++) {
    if (events.some(predicate)) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw Error(`evento não chegou: ${label}`);
}

const keyOf = (error) => parseMessage(error.message)?.key;

test('steer com o turno em voo entra com delivery steer; sem turno vira envio normal', async (t) => {
  const {serve, service} = await createHarness(t, {ask: true});
  await service.request('prompt', {message: 'sem turno', streamingBehavior: 'steer'});
  assert.equal(serve.requests.filter((item) => item.url.endsWith('/prompt'))[0].body.delivery, undefined);
  await service.request('prompt', {message: 'mude de assunto', streamingBehavior: 'steer'});
  assert.equal(serve.requests.filter((item) => item.url.endsWith('/prompt'))[1].body.delivery, 'steer');
});

test('envio normal com turno em voo é recusado como ocupado', async (t) => {
  const {service} = await createHarness(t, {ask: true});
  await service.request('prompt', {message: 'primeira'});
  await assert.rejects(service.request('prompt', {message: 'segunda'}), (error) => keyOf(error) === 'opencode.svc.busy' && error.notSent === true);
});

test('entrega incerta fecha até o steer', async (t) => {
  const {service} = await createHarness(t, {ask: true}, {uncertain: true});
  await assert.rejects(service.request('prompt', {message: 'oi', streamingBehavior: 'steer'}), (error) => keyOf(error) === 'opencode.svc.uncertain');
});

test('/review do catálogo vira comando nativo; /outra coisa vai como texto', async (t) => {
  const {serve, service, events} = await createHarness(t);
  assert.deepEqual((await service.request('get_commands')).commands.map((item) => item.name), ['init', 'review']);
  await service.request('prompt', {message: '/review a lista 3'});
  assert.deepEqual(serve.requests.find((item) => item.url.endsWith('/command')).body, {name: 'review', text: 'a lista 3'});
  await waitFor(events, (item) => item.type === 'agent_settled', 'fim do comando');
  await service.request('prompt', {message: '/derivada de x²'});
  assert.equal(serve.requests.find((item) => item.url.endsWith('/prompt')).body.text, '/derivada de x²');
});

test('compactação, medidor e estado passam pelo serviço', async (t) => {
  const {service, events} = await createHarness(t);
  assert.equal((await service.request('compact', {})).summary, 'Resumo falso da conversa.');
  await service.request('prompt', {message: 'oi'});
  await waitFor(events, (item) => item.type === 'agent_settled', 'turno');
  assert.deepEqual((await service.request('get_session_stats')).contextUsage, {tokens: 1000, contextWindow: 200000, percent: 1});
  assert.equal((await service.request('get_state')).isCompacting, false);
  assert.ok(events.some((item) => item.type === 'message_update' && item.assistantMessageEvent.contentIndex === 0));
});

test('recusa grava a marca no topo na hora, atualiza no aviso e não duplica (#551)', async (t) => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-551-service-'));
  t.after(() => fs.rmSync(runtime, {recursive: true, force: true}));
  const file = conversations.createNativeConversation({runtime, engine: 'opencode', courseId: 'calc'});
  conversations.updateNativeConversation(file, {nativeSessionId: 'ses551MarcaDoTurnoRecusado000000000000', nativeEstablished: true}, {runtime});
  const persistence = nativePersistence({descriptor: file, runtime});
  const written = [];
  const SERVER_ID = 'ses551MarcaDoTurnoRecusado000000000000';
  const {serve, adapter, service, events} = await createHarness(t,
    {refuseModelTurn: 'opencode/modelo-que-sumiu'},
    {messages: [], onMessages: persistence.onMessages, persistTurnMark: (mark) => { written.push({...mark}); persistence.persistTurnMark(mark); }, readTurnMarks: persistence.readTurnMarks},
    {sessionId: SERVER_ID, resume: true, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  serve.sessions.set(SERVER_ID, {id: SERVER_ID, model: {id: 'modelo-que-sumiu', providerID: 'opencode'}, location: null, permissions: null, messages: [], instructions: new Map(), revert: null});
  await service.request('prompt', {message: 'Explique o limite.'});
  await waitFor(events, (item) => item.type === 'turn_mark', 'marca antes do padrão');
  const refusal = events.find((item) => item.type === 'turn_mark');
  const question = service.messages.find((message) => message.role === 'user');
  assert.match(question?.serverId || '', /^msg/, 'o id do servidor chegou antes da recusa');
  assert.equal(written.length >= 1, true, 'a recusa grava uma marca independente do fallback');
  assert.equal(parseMessage(written[0].text)?.key, 'opencode.controls.turnUnavailable', 'a marca nasce com a frase curta');
  assert.equal(written[0].state, 'pending');
  assert.equal(written[0].turnKey, refusal.turnKey, 'a marca usa a chave da pergunta');
  assert.equal(refusal.turnKey, question.serverId, 'a chave principal é o id do servidor');

  await waitFor(events, (item) => item.type === 'desk_warn' && item.code === 'OPENCODE_MODEL_UNAVAILABLE', 'aviso da recusa');
  const warning = events.find((item) => item.type === 'desk_warn' && item.code === 'OPENCODE_MODEL_UNAVAILABLE');
  assert.match(warning.turnId, /^[0-9a-f-]{36}$/, 'a tela recebe o turno que o serviço entregou ao motor');
  const after = persistence.readTurnMarks();
  assert.equal(after.length, 1, 'o aviso atualiza a mesma marca');
  assert.equal(after[0].turnKey, question.serverId, 'a marca atualizada continua na chave do servidor');
  assert.equal(parseMessage(after[0].text)?.key, 'opencode.controls.savedUnavailableRetry', 'o aviso troca a chave do catálogo');
  assert.equal(after[0].state, 'fallback');
  assert.equal(after[0].at, written[0].at, 'o instante da recusa não anda com o aviso atrasado');

  /* Aviso repetido do mesmo turno não vira segunda marca. */
  adapter.emit('event', {type: 'warning', code: 'OPENCODE_MODEL_UNAVAILABLE', message: warning.message, turnId: warning.turnId, turnKey: question.serverId});
  assert.equal(persistence.readTurnMarks().length, 1);

  /* A leitura injeta a marca depois da pergunta dona, para o diário reabrir nela. */
  const got = await service.request('get_messages');
  const userAt = got.messages.findIndex((message) => message.role === 'user' && (message.uuid === refusal.turnKey || message.serverId === refusal.turnKey));
  assert.ok(userAt >= 0);
  assert.equal(got.messages[userAt + 1]?.turnMark?.turnKey, refusal.turnKey);
});

/* #651: a seleção trocada pela recuperação é a escolha ativa — o serviço a
   grava no descritor na mesma fronteira do `set_controls`, senão reabrir a
   conversa ressuscita o modelo recusado no chip e na sessão. */
test('recusa com padrão grava a seleção recuperada no descritor e reabrir não recusa de novo (#651)', async (t) => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-651-service-'));
  t.after(() => fs.rmSync(runtime, {recursive: true, force: true}));
  const file = conversations.createNativeConversation({runtime, engine: 'opencode', courseId: 'calc'});
  const SERVER_ID = 'ses651SelecaoRecuperadaNoDescritor00';
  conversations.updateNativeConversation(file, {nativeSessionId: SERVER_ID, nativeEstablished: true}, {runtime});
  const persistence = nativePersistence({descriptor: file, runtime});
  const selections = [];
  const {serve, adapter, service, events} = await createHarness(t,
    {refuseModelTurn: 'opencode/modelo-que-sumiu'},
    {messages: [], onMessages: persistence.onMessages, onSelection: (patch) => { selections.push({...patch}); persistence.onSelection(patch); }, persistTurnMark: persistence.persistTurnMark, readTurnMarks: persistence.readTurnMarks},
    {sessionId: SERVER_ID, resume: true, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  serve.sessions.set(SERVER_ID, {id: SERVER_ID, model: {id: 'modelo-que-sumiu', providerID: 'opencode'}, location: null, permissions: null, messages: [], instructions: new Map(), revert: null});
  await service.request('prompt', {message: 'Explique o limite.'});
  await waitFor(events, (item) => item.type === 'desk_warn' && item.code === 'OPENCODE_MODEL_UNAVAILABLE', 'aviso da recusa');
  const record = conversations.readNativeConversation(file, {runtime});
  assert.equal(record.model, 'opencode/deepseek-v4.1-flash-free', 'o descritor guarda o padrão aplicado, não o recusado');
  assert.deepEqual(selections.at(-1), {model: 'opencode/deepseek-v4.1-flash-free', effort: null}, 'a fronteira é a mesma do set_controls');

  /* Reabrir do descritor: o adaptador novo nasce do padrão e o envio responde. */
  const reopened = new OpenCodeAdapter({conversationId: 'conv-1', sessionId: SERVER_ID, resume: true, directory: '/tmp/mesa-ws/conv-1',
    acquire: async () => ({baseUrl: serve.url, password: PASSWORD, binary: '/fake/opencode'}), readVersion: fakeReadVersion,
    selection: {model: record.model || null, effort: record.effort || null}});
  t.after(() => reopened.stop());
  const reopenedEvents = [];
  reopened.on('event', (event) => reopenedEvents.push(event));
  await reopened.connect();
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}, 'a sessão reaberta recebe o padrão do descritor');
  await reopened.send({id: 'u2', text: 'de novo'});
  await waitFor(reopenedEvents, (item) => item.type === 'turn_end' && !item.isError, 'turno reaberto sem recusa');
  assert.equal(reopenedEvents.some((item) => item.type === 'model_refusal'), false, 'reabrir depois da recusa não recusa de novo');
  assert.equal(adapter.modelApplied, true);
});

/* #651/#652 sem padrão aplicado: o descritor guarda a seleção que continua
   ativa (o recusado, que é o modelo da sessão) e cada envio novo avisa. */
test('sem padrão aplicado o descritor mantém o recusado e cada envio avisa de novo (#651/#652)', async (t) => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-651-652-service-'));
  t.after(() => fs.rmSync(runtime, {recursive: true, force: true}));
  const file = conversations.createNativeConversation({runtime, engine: 'opencode', courseId: 'calc'});
  const SERVER_ID = 'ses651652SemPadraoDescritor000000';
  conversations.updateNativeConversation(file, {nativeSessionId: SERVER_ID, nativeEstablished: true, model: 'opencode/modelo-que-sumiu', effort: null}, {runtime});
  const persistence = nativePersistence({descriptor: file, runtime});
  const {serve, service, events} = await createHarness(t,
    {refuseModelTurn: 'opencode/modelo-que-sumiu', defaultModelStatus: 503},
    {messages: [], onMessages: persistence.onMessages, onSelection: persistence.onSelection, persistTurnMark: persistence.persistTurnMark, readTurnMarks: persistence.readTurnMarks},
    {sessionId: SERVER_ID, resume: true, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  serve.sessions.set(SERVER_ID, {id: SERVER_ID, model: {id: 'modelo-que-sumiu', providerID: 'opencode'}, location: null, permissions: null, messages: [], instructions: new Map(), revert: null});
  await service.request('prompt', {message: 'Q1'});
  const avisos = () => events.filter((item) => item.type === 'desk_warn' && item.code === 'OPENCODE_MODEL_UNAVAILABLE');
  await waitFor(events, () => avisos().length >= 1, 'primeiro aviso');
  assert.equal(conversations.readNativeConversation(file, {runtime}).model, 'opencode/modelo-que-sumiu', 'o descritor guarda o modelo que a sessão realmente usa');
  await service.request('prompt', {message: 'Q2'});
  await waitFor(events, () => avisos().length >= 2, 'segundo aviso');
  assert.equal(conversations.readNativeConversation(file, {runtime}).model, 'opencode/modelo-que-sumiu', 'o reenvio continua honesto no descritor');
});

/* Corrida aviso × troca manual (§657): o `/default` demora, o aluno troca o
   modelo nesse intervalo e o aviso velho não pode aparecer nem pisar no
   descritor — a escolha manual é a última palavra nos dois desfechos. */
async function corridaAvisoTrocaManual(t, serveOptions) {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-657-corrida-'));
  t.after(() => fs.rmSync(runtime, {recursive: true, force: true}));
  const file = conversations.createNativeConversation({runtime, engine: 'opencode', courseId: 'calc'});
  const SERVER_ID = 'ses657CorridaAvisoTrocaManual0000';
  conversations.updateNativeConversation(file, {nativeSessionId: SERVER_ID, nativeEstablished: true, model: 'opencode/modelo-que-sumiu', effort: null}, {runtime});
  const persistence = nativePersistence({descriptor: file, runtime});
  const selections = [];
  const harness = await createHarness(t, serveOptions,
    {messages: [], onMessages: persistence.onMessages, onSelection: (patch) => { selections.push({...patch}); persistence.onSelection(patch); }, persistTurnMark: persistence.persistTurnMark, readTurnMarks: persistence.readTurnMarks},
    {sessionId: SERVER_ID, resume: true, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  harness.serve.sessions.set(SERVER_ID, {id: SERVER_ID, model: {id: 'modelo-que-sumiu', providerID: 'opencode'}, location: null, permissions: null, messages: [], instructions: new Map(), revert: null});
  return {...harness, file, runtime, selections, SERVER_ID};
}

async function trocaManualDurantePadrao(t, serveOptions) {
  const corrida = await corridaAvisoTrocaManual(t, serveOptions);
  const {serve, service, events} = corrida;
  await service.request('prompt', {message: 'Q1'});
  await waitFor(events, (item) => item.type === 'agent_settled' && item.isError, 'fim da Q1 recusada');
  await waitFor(serve.requests, (item) => item.method === 'GET' && item.url === '/api/model/default', 'pedido do padrão em voo');
  await service.request('set_controls', {selection: {model: 'opencode/big-pickle', effort: null}});
  await new Promise((resolve) => setTimeout(resolve, 500)); // espera fixa: deixa o /default atrasado vencer e ser descartado
  return corrida;
}

test('troca manual durante o /default vence: descritor manual e nenhum aviso velho (com padrão, §657)', async (t) => {
  const {serve, adapter, events, file, runtime, selections, SERVER_ID} = await trocaManualDurantePadrao(t, {refuseModelTurn: 'opencode/modelo-que-sumiu', defaultModelDelayMs: 300});
  assert.equal(events.filter((item) => item.type === 'desk_warn' && item.code === 'OPENCODE_MODEL_UNAVAILABLE').length, 0, 'nenhum aviso velho depois da troca manual');
  assert.equal(conversations.readNativeConversation(file, {runtime}).model, 'opencode/big-pickle', 'o descritor fica com a escolha manual');
  assert.deepEqual(selections.at(-1), {model: 'opencode/big-pickle', effort: null});
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/big-pickle', effort: null});
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'big-pickle', providerID: 'opencode'});
});

test('troca manual durante o /default vence: descritor manual e nenhum aviso velho (503 sem padrão, §657)', async (t) => {
  const {serve, adapter, events, file, runtime, selections, SERVER_ID} = await trocaManualDurantePadrao(t, {refuseModelTurn: 'opencode/modelo-que-sumiu', defaultModelStatus: 503, defaultModelDelayMs: 300});
  assert.equal(events.filter((item) => item.type === 'desk_warn' && item.code === 'OPENCODE_MODEL_UNAVAILABLE').length, 0, 'nenhum aviso velho depois da troca manual');
  assert.equal(conversations.readNativeConversation(file, {runtime}).model, 'opencode/big-pickle', 'o descritor fica com a escolha manual');
  assert.deepEqual(selections.at(-1), {model: 'opencode/big-pickle', effort: null});
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/big-pickle', effort: null});
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'big-pickle', providerID: 'opencode'});
});

test('/default atrasado: Q2 antes da resposta mantém a marca da Q1 pendente (#551)', async (t) => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-551-q2-'));
  t.after(() => fs.rmSync(runtime, {recursive: true, force: true}));
  const file = conversations.createNativeConversation({runtime, engine: 'opencode', courseId: 'calc'});
  const SERVER_ID = 'ses551Q2AntesDoPadrao000000000000000';
  conversations.updateNativeConversation(file, {nativeSessionId: SERVER_ID, nativeEstablished: true}, {runtime});
  const persistence = nativePersistence({descriptor: file, runtime});
  const {serve, service, events} = await createHarness(t,
    {refuseModelTurn: 'opencode/modelo-que-sumiu', defaultModelDelayMs: 800},
    {messages: [], onMessages: persistence.onMessages, persistTurnMark: persistence.persistTurnMark, readTurnMarks: persistence.readTurnMarks},
    {sessionId: SERVER_ID, resume: true, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  serve.sessions.set(SERVER_ID, {id: SERVER_ID, model: {id: 'modelo-que-sumiu', providerID: 'opencode'}, location: null, permissions: null, messages: [], instructions: new Map(), revert: null});
  await service.request('prompt', {message: 'Q1'});
  await waitFor(events, (item) => item.type === 'agent_settled', 'fim da Q1');
  const q1User = service.messages.find((message) => message.role === 'user');
  const q1 = q1User?.serverId || q1User?.uuid;
  await service.request('prompt', {message: 'Q2'});
  await waitFor(events, (item) => item.type === 'agent_settled' && events.filter((event) => event.type === 'agent_settled').length >= 2, 'fim da Q2');
  await new Promise((resolve) => setTimeout(resolve, 1700)); // espera fixa: deixa os /default atrasados resolverem
  const marks = persistence.readTurnMarks();
  const first = marks.find((mark) => mark.turnKey === q1);
  assert.ok(first, 'a Q1 continua marcada depois da Q2');
  assert.equal(parseMessage(first.text)?.key, 'opencode.controls.turnUnavailable', 'o aviso da Q1 foi invalidado e a marca fica sem a segunda parte');
  assert.equal(first.state, 'pending');
  const reopened = await service.request('get_messages');
  const q1At = reopened.messages.findIndex((message) => message.role === 'user' && (message.uuid === q1 || message.serverId === q1));
  const q2At = reopened.messages.findLastIndex((message) => message.role === 'user');
  const q2Key = reopened.messages[q2At].serverId || reopened.messages[q2At].uuid;
  assert.equal(reopened.messages[q1At + 1]?.turnMark?.turnKey, q1, 'reabrir prende a marca na Q1');
  assert.equal(reopened.messages[q2At + 1]?.turnMark?.turnKey, q2Key, 'e a Q2 tem a própria marca');
});

test('histórico do servidor vence e a marca entra pelo id do servidor (#551)', async () => {
  const local = [
    {role: 'user', uuid: 'msg_q1', serverId: 'msg_q1', content: [{type: 'text', text: 'Q1'}], timestamp: 1},
    {role: 'user', uuid: 'msg_q2', serverId: 'msg_q2', content: [{type: 'text', text: 'Q2'}], timestamp: 3},
  ];
  const server = [
    {role: 'user', uuid: 'msg_q1', content: [{type: 'text', text: 'Q1'}], timestamp: 1},
    {role: 'assistant', uuid: 'msg_a1', content: [{type: 'text', text: 'A1'}], timestamp: 2},
    {role: 'user', uuid: 'msg_q2', content: [{type: 'text', text: 'Q2'}], timestamp: 3},
    {role: 'assistant', uuid: 'msg_a2', content: [{type: 'text', text: 'A2'}], timestamp: 4},
  ];
  class HistoryAdapter extends EventEmitter {
    cacheHistory() {}
    async history() { return server; }
  }
  const service = new NativeService({
    adapter: new HistoryAdapter(), engine: 'opencode', messages: local,
    readTurnMarks: () => [{turnKey: 'msg_q1', text: 'Modelo indisponível.', state: 'pending', at: 1}],
  });
  const got = await service.request('get_messages');
  const texts = got.messages.map((message) => {
    if (message.turnMark) return 'MARK';
    return String(message.content?.[0]?.text || '');
  });
  assert.deepEqual(texts, ['Q1', 'MARK', 'A1', 'Q2', 'A2'], 'o servidor completa o turno e a marca entra na Q1');
});

test('serviço parado não reescreve a marca da recusa (#551)', async () => {
  const {EventEmitter} = await import('node:events');
  const adapter = new EventEmitter();
  adapter.stop = () => {};
  const marks = [];
  const service = new NativeService({adapter, engine: 'opencode', persistTurnMark: (mark) => marks.push(mark)});
  service.stop();
  adapter.emit('event', {type: 'model_refusal', turnKey: 'u1', message: '\uE000opencode.controls.turnUnavailable', at: 1});
  adapter.emit('event', {type: 'warning', code: 'OPENCODE_MODEL_UNAVAILABLE', message: '\uE000opencode.controls.savedUnavailableRetry', turnId: 'u1', model: {id: 'x'}});
  assert.deepEqual(marks, [], 'ponte parada não toca no descritor');
});

test('serviço parado não grava a seleção recuperada (#651)', async () => {
  const {EventEmitter} = await import('node:events');
  const adapter = new EventEmitter();
  adapter.stop = () => {};
  const selections = [];
  const service = new NativeService({adapter, engine: 'opencode', onSelection: (patch) => selections.push(patch)});
  service.stop();
  adapter.emit('event', {type: 'warning', code: 'OPENCODE_MODEL_UNAVAILABLE', message: '\uE000opencode.controls.savedUnavailableRetry', turnId: 'u1', turnKey: 'u1', selection: {model: 'opencode/deepseek-v4.1-flash-free', effort: null}});
  assert.deepEqual(selections, [], 'ponte parada não toca no descritor');
});

test('falha de conta grava marca do turno e chega à tela como turn_mark (#577)', async () => {
  const adapter = new EventEmitter();
  adapter.stop = () => {};
  const marks = [];
  const service = new NativeService({adapter, engine: 'opencode', persistTurnMark: (mark) => marks.push(mark)});
  const events = [];
  service.on('event', (event) => events.push(event));
  adapter.emit('event', {type: 'provider_auth', turnKey: 'msg_u1', message: '\uE000opencode.event.providerAuth', at: 5});
  assert.deepEqual(marks, [{turnKey: 'msg_u1', text: '\uE000opencode.event.providerAuth', state: 'pick', at: 5}], 'a marca persiste com a chave da pergunta');
  assert.equal(events.find((event) => event.type === 'turn_mark')?.turnKey, 'msg_u1', 'a tela recebe a marca, não um erro cru');
  assert.equal(events.some((event) => event.type === 'desk_error'), false);
});

test('motor desconhecido continua sem steer, comandos e medidor; com caps, o serviço pergunta ao adaptador (#58, #721 etapa 2)', async () => {
  /* Adaptador nomeado mínimo: com os caps fechados, o serviço nem pergunta. */
  const {EventEmitter} = await import('node:events');
  class SilentAdapter extends EventEmitter {
    snapshot() { return {busy: false}; }
    async connect() {}
    async commands() { throw Error('não devia ser chamado'); }
    async sessionUsage() { throw Error('não devia ser chamado'); }
  }
  const unknown = new NativeService({adapter: new SilentAdapter(), engine: 'outro'});
  assert.deepEqual(await unknown.request('get_commands'), {commands: []});
  assert.deepEqual(await unknown.request('get_session_stats'), {});
  await assert.rejects(unknown.request('prompt', {message: 'x', streamingBehavior: 'steer'}), (error) => keyOf(error) === 'opencode.svc.noSteer');
  class AskedAdapter extends SilentAdapter {
    async commands() { return [{name: 'review', description: 'Revisa'}]; }
    async sessionUsage() { return {tokens: 10, contextWindow: 1000, percent: 1}; }
  }
  const known = new NativeService({adapter: new AskedAdapter(), engine: 'opencode'});
  assert.deepEqual(await known.request('get_commands'), {commands: [{name: 'review', description: 'Revisa'}]});
  assert.deepEqual(await known.request('get_session_stats'), {contextUsage: {tokens: 10, contextWindow: 1000, percent: 1}});
});

/* Bloco 9 do hunt antigo (`state-fail`): a leitura de estado logo depois de
   um envio aceito falha, e nem por isso a entrega vira erro ou é reenviada.
   No OpenCode a leitura é `connect()` mais snapshot local (service.cjs). */
test('falha do connect depois do aceite não vira erro nem reenvia', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const deliveries = [];
  const adapter = new OpenCodeAdapter({conversationId: 'conv-1', sessionId: '', directory: '/tmp/mesa-ws/conv-1',
    acquire: async () => ({baseUrl: serve.url, password: PASSWORD, binary: '/fake/opencode'}),
    persistDelivery: (patch) => deliveries.push(patch), readVersion: fakeReadVersion});
  let sends = 0;
  const sent = adapter.send.bind(adapter);
  adapter.send = async (input) => { sends += 1; return sent(input); };
  const service = new NativeService({adapter, engine: 'opencode'});
  const events = [];
  service.on('event', (event) => events.push(event));
  t.after(() => service.stop());
  await service.request('prompt', {message: 'fila com estado falho'});
  await waitFor(events, (item) => item.type === 'agent_settled', 'turno aceito e fechado');
  assert.equal(sends, 1);
  /* A leitura de estado que o main faz logo depois do aceite falha. */
  adapter.connect = async () => { throw Error('estado da sessão não pôde ser lido'); };
  await assert.rejects(service.request('get_state'), /estado da sessão não pôde ser lido/);
  assert.equal(sends, 1, 'a mensagem aceita não é reenviada');
  assert.deepEqual(deliveries, [{id: deliveries[0].id, status: 'accepted'}, {id: deliveries[0].id, status: 'settled'}],
    'a entrega continua liquidada, sem incerteza nova');
});
