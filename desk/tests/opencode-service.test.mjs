/* Serviço nativo com o motor OpenCode (#57): o mesmo serviço do Claude, com
   steer pela lei `canSteer`, `/comando` do catálogo, compactação e medidor.
   Adaptador real contra o `opencode serve` falso. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createFakeOpencodeServe} from './fake-opencode.mjs';
import {parseMessage} from '../src/i18n.mjs';

const require = createRequire(import.meta.url);
const {NativeService, ClaudeService} = require('../src/agents/service.cjs');
const {OpenCodeAdapter} = require('../src/agents/opencode-adapter.cjs');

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

test('recusa do modelo grava a marca do turno no descritor, uma vez só (#551)', async (t) => {
  const SERVER_ID = 'ses551MarcaDoTurnoRecusado000000000000';
  const saves = [];
  const {serve, adapter, service, events} = await createHarness(t,
    {refuseModelTurn: 'opencode/modelo-que-sumiu'},
    {messages: [], turnMarks: true, onMessages: (list) => saves.push(list)},
    {sessionId: SERVER_ID, resume: true, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  serve.sessions.set(SERVER_ID, {id: SERVER_ID, model: {id: 'modelo-que-sumiu', providerID: 'opencode'}, location: null, permissions: null, messages: [], instructions: new Map(), revert: null});
  await service.request('prompt', {message: 'Explique o limite.'});
  await waitFor(events, (item) => item.type === 'desk_warn' && item.code === 'OPENCODE_MODEL_UNAVAILABLE', 'aviso da recusa');
  const warning = events.find((item) => item.type === 'desk_warn' && item.code === 'OPENCODE_MODEL_UNAVAILABLE');
  assert.match(warning.turnId, /^[0-9a-f-]{36}$/, 'a tela recebe o turno que o serviço entregou ao motor');
  const saved = saves.at(-1) || [];
  const mark = saved.find((message) => Array.isArray(message.content) && message.content.some((part) => part.type === 'turnMark'));
  assert.ok(mark, 'o descritor ganhou a marca depois do aviso');
  assert.equal(parseMessage(mark.content[0].text)?.key, 'opencode.controls.savedUnavailableRetry', 'a marca guarda a chave do catálogo, não uma frase congelada');
  assert.equal(mark.content[0].state, 'fallback');
  assert.equal(mark.content[0].turnId, warning.turnId, 'a marca e a tela apontam para o mesmo turno');

  /* Aviso repetido do mesmo turno não vira segunda marca. */
  const before = service.messages.filter((message) => message.content?.some((part) => part.type === 'turnMark')).length;
  adapter.emit('event', {type: 'warning', code: 'OPENCODE_MODEL_UNAVAILABLE', message: warning.message, turnId: warning.turnId});
  const after = service.messages.filter((message) => message.content?.some((part) => part.type === 'turnMark')).length;
  assert.equal(after, before, 'uma marca por turno');
  assert.equal(before, 1);
});

test('motor desconhecido continua sem steer, comandos e medidor; o Claude agora pergunta ao adaptador (#58)', async () => {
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
  await assert.rejects(unknown.request('prompt', {message: 'x', streamingBehavior: 'steer'}), (error) => keyOf(error) === 'claude.svc.noSteer');
  class AskedClaudeAdapter extends SilentAdapter {
    async commands() { return [{name: 'review', description: 'Revisa'}]; }
    async sessionUsage() { return {tokens: 10, contextWindow: 1000, percent: 1}; }
  }
  const claude = new ClaudeService({adapter: new AskedClaudeAdapter()});
  assert.deepEqual(await claude.request('get_commands'), {commands: [{name: 'review', description: 'Revisa'}]});
  assert.deepEqual(await claude.request('get_session_stats'), {contextUsage: {tokens: 10, contextWindow: 1000, percent: 1}});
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
