/* Adaptador OpenCode (#57) contra o `opencode serve` falso: sessão com pasta
   e MCP mesa, os três desfechos da entrega, steer, comandos, compactação,
   controles e medidor. Nenhum modelo de verdade. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createFakeOpencodeServe, INVALID_GRANT_400, MODEL_NOT_FOUND_400} from './fake-opencode.mjs';
import {parseMessage} from '../src/i18n.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};

const require = createRequire(import.meta.url);
const {OpenCodeAdapter} = require('../src/agents/opencode-adapter.cjs');
const {NativeService} = require('../src/agents/service.cjs');
/* MCP falso da #63: uma ferramenta curta que prova o religar entre turnos. */
const FAKE_MCP = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-mcp-slow.mjs');
/* Um `ses_` como o servidor cunha (o adaptador nunca cunha o seu). */
const SERVER_ID = 'ses_ea5e2000affeZzYyXxWwVvUuTt';
const fakeReadVersion = async () => 'opencode v2.2.4';

const PASSWORD = 'senha-de-teste';
const SYSTEM = 'Você é o tutor da Mesa.';
/* A linha que o host manda ao tutor vem dos catálogos; o teste usa o texto
   real dos dois idiomas (#55). */
const UNAVAILABLE_PT = ptBR['opencode.mcp.unavailableTutor'];
const UNAVAILABLE_EN = en['opencode.mcp.unavailableTutor'];

/** Adaptador ligado ao fake, com os eventos, as fases da entrega e o log guardados. */
function createHarness(serve, overrides = {}) {
  const events = [];
  const deliveries = [];
  const adopted = [];
  const logs = [];
  const lease = {baseUrl: serve.url, password: PASSWORD, binary: '/fake/opencode', ...(overrides.lease || {})};
  const adapter = new OpenCodeAdapter({conversationId: 'conv-1', sessionId: '', onSessionId: (id) => adopted.push(id), acquire: async () => lease, directory: '/tmp/mesa-ws/conv-1',
    systemPrompt: SYSTEM, persistDelivery: (patch) => deliveries.push(patch), mcpConfig: () => ({type: 'local', command: ['node', 'summa-mcp.mjs']}), readVersion: fakeReadVersion,
    log: (area, line) => logs.push({area, line}), ...overrides});
  adapter.on('event', (event) => events.push(event));
  return {adapter, events, deliveries, lease, adopted, logs};
}

/** Sessão já existente no servidor falso: o caminho de reabrir a conversa. */
function seedSession(serve, model) {
  serve.sessions.set(SERVER_ID, {id: SERVER_ID, model, location: null, permissions: null, messages: [], instructions: new Map(), revert: null});
}

/** Espera um evento que cumpra o predicado (o SSE é assíncrono). */
async function waitFor(events, predicate, label, tries = 200) {
  for (let i = 0; i < tries; i++) {
    const found = events.find(predicate);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw Error(`evento não chegou: ${label}`);
}

const keyOf = (error) => parseMessage(error.message)?.key;

test('connect deixa o servidor cunhar o ses_ e cria a sessão com a pasta e o MCP mesa', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events, adopted} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.connect();
  const created = serve.requests.find((item) => item.method === 'POST' && item.url === '/api/session');
  /* Regressão do 403 do grátis (2026-10-20): o id sai do servidor, nunca da Mesa. */
  assert.equal('id' in created.body, false);
  assert.ok(serve.sessions.has(adapter.sessionId));
  assert.deepEqual(adopted, [adapter.sessionId]);
  assert.deepEqual(created.body.location, {directory: '/tmp/mesa-ws/conv-1'});
  assert.equal(created.body.permissions, undefined, 'sem permissões de ferramenta: o config já desliga as nativas (#91)');
  const mcp = serve.requests.find((item) => item.method === 'PUT');
  assert.equal(mcp.url, '/api/experimental/mcp/mesa?location%5Bdirectory%5D=%2Ftmp%2Fmesa-ws%2Fconv-1');
  assert.equal(serve.requests.some((item) => item.method === 'GET' && item.url === '/api/model'), false, 'o connect não lê o catálogo (#528)');
  await adapter.initializeControls();
  /* #91: o catálogo não leva mais a query `location` que aquecia a pasta só
     para o plugin da jaula carregar (#89); agora ele é lido fora do connect. */
  assert.ok(serve.requests.some((item) => item.method === 'GET' && item.url === '/api/model'), 'o seletor lê o catálogo sem a query da jaula');
  assert.equal(mcp.body.config.type, 'local');
  assert.ok(serve.requests.every((item) => item.authorized));
  assert.equal(events.find((item) => item.type === 'init').sessionId, adapter.sessionId);
});

test('connect espera o MCP ficar conectado antes de criar a sessão e enviar', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, mcpStatus: 'pending'});
  t.after(() => serve.close());
  const {adapter} = createHarness(serve);
  t.after(() => adapter.stop());
  let settled = false;
  const connecting = adapter.connect().then(() => { settled = true; });
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(settled, false, 'o connect não resolve enquanto o MCP está pending');
  assert.equal(serve.requests.some((item) => item.method === 'POST' && item.url === '/api/session'), false, 'a sessão não nasce antes do MCP');
  serve.state.mcpStatus = 'connected';
  await connecting;
  assert.equal(settled, true);
  assert.ok(serve.requests.some((item) => item.method === 'GET' && item.url.startsWith('/api/mcp')), 'consultou o estado do MCP');
  assert.ok(serve.requests.some((item) => item.method === 'POST' && item.url === '/api/session'), 'a sessão nasce depois do MCP');
});

test('connect segue no status conectado, sem gastar o prazo do MCP nem avisar', async (t) => {
  /* O `/api/mcp` real responde só `{name, status: {status}}`: esperar uma lista
     de ferramentas custava 10 s em toda conexão, com aviso falso (596ecc4). */
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  const started = Date.now();
  await adapter.connect();
  assert.ok(Date.now() - started < 5000, `conectou em ${Date.now() - started} ms`);
  assert.equal(JSON.stringify(events).includes('OPENCODE_MCP_FAILED'), false, 'sem aviso falso');
});

test('MCP que responde failed fica no log, avisa e o prompt do tutor leva a linha de indisponibilidade (#55)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, mcpStatus: 'failed'});
  t.after(() => serve.close());
  const {adapter, events, logs} = createHarness(serve, {mcpUnavailableNote: () => UNAVAILABLE_PT});
  t.after(() => adapter.stop());
  await adapter.connect();
  const line = logs.find((item) => item.area === 'opencode' && item.line.includes('MCP mesa'));
  assert.ok(line, `linha do MCP no log: ${JSON.stringify(logs)}`);
  assert.match(line.line, /^MCP mesa não conectou em \d+ ms: status failed$/);
  assert.ok(!line.line.includes('/tmp/mesa-ws'), 'sem caminho pessoal no log');
  assert.ok(!line.line.includes(PASSWORD), 'sem segredo no log');
  const warning = events.find((item) => item.type === 'warning' && item.code === 'OPENCODE_MCP_FAILED');
  assert.ok(warning, 'o aviso OPENCODE_MCP_FAILED chegou');
  assert.deepEqual(parseMessage(warning.message), {key: 'opencode.mcp.failed', args: {reason: 'opencode.mcp.reason.refused'}});
  const put = serve.requests.find((item) => item.method === 'PUT' && item.url.includes('/instructions/entries/mesa'));
  assert.equal(put.body.value, `${SYSTEM}\n\n${UNAVAILABLE_PT}`);
  assert.match(put.body.value, /não estão disponíveis nesta sessão/);
});

test('MCP recusado no PUT registra o HTTP no log e o tutor recebe a linha de indisponibilidade (#55)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  /* Fake nomeado: só o PUT do MCP falha, como um servidor que recusa a config. */
  const refusingMcpPut = (url, init) => (init?.method === 'PUT' && String(url).includes('/api/experimental/mcp/mesa')
    ? Promise.resolve(new Response(JSON.stringify({error: 'recusado'}), {status: 500, headers: {'content-type': 'application/json'}}))
    : fetch(url, init));
  const {adapter, events, logs} = createHarness(serve, {fetch: refusingMcpPut, mcpUnavailableNote: () => UNAVAILABLE_PT});
  t.after(() => adapter.stop());
  await adapter.connect();
  const line = logs.find((item) => item.area === 'opencode' && item.line.includes('MCP mesa'));
  assert.match(line.line, /^MCP mesa não conectou em \d+ ms: HTTP 500$/);
  const warning = events.find((item) => item.type === 'warning' && item.code === 'OPENCODE_MCP_FAILED');
  assert.deepEqual(parseMessage(warning?.message), {key: 'opencode.mcp.failed.http', args: {status: '500'}});
  const put = serve.requests.find((item) => item.method === 'PUT' && item.url.includes('/instructions/entries/mesa'));
  assert.equal(put.body.value, `${SYSTEM}\n\n${UNAVAILABLE_PT}`);
});

test('MCP que nunca conecta estoura o prazo injetado e o tutor recebe a linha de indisponibilidade (#55)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, mcpStatus: 'pending'});
  t.after(() => serve.close());
  const {adapter, events, logs} = createHarness(serve, {mcpUnavailableNote: () => UNAVAILABLE_EN, mcpTimeoutMs: 40, mcpPollMs: 5});
  t.after(() => adapter.stop());
  const started = Date.now();
  await adapter.connect();
  assert.ok(Date.now() - started < 2000, `o prazo injetado não espera os 10 s reais (${Date.now() - started} ms)`);
  const line = logs.find((item) => item.area === 'opencode' && item.line.includes('MCP mesa'));
  assert.ok(line, `linha do MCP no log: ${JSON.stringify(logs)}`);
  assert.match(line.line, /^MCP mesa não conectou em \d+ ms: timeout$/);
  assert.ok(Number(line.line.match(/em (\d+) ms/)?.[1]) < 2000, 'o log mostra o prazo curto, não 10 s');
  const warning = events.find((item) => item.type === 'warning' && item.code === 'OPENCODE_MCP_FAILED');
  assert.deepEqual(parseMessage(warning?.message), {key: 'opencode.mcp.failed', args: {reason: 'opencode.mcp.reason.timeout'}});
  assert.equal(adapter.mcpUnavailable, true);
  const put = serve.requests.find((item) => item.method === 'PUT' && item.url.includes('/instructions/entries/mesa'));
  assert.equal(put.body.value, `${SYSTEM}\n\n${UNAVAILABLE_EN}`);
  assert.match(put.body.value, /unavailable in this session/);
});

test('MCP conectado registra os ms no log, não avisa e o prompt do tutor fica sem a linha de indisponibilidade (#55)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events, logs} = createHarness(serve, {mcpUnavailableNote: () => UNAVAILABLE_PT});
  t.after(() => adapter.stop());
  await adapter.connect();
  const line = logs.find((item) => item.area === 'opencode' && item.line.includes('MCP mesa'));
  assert.ok(line, `linha do MCP no log: ${JSON.stringify(logs)}`);
  assert.match(line.line, /^MCP mesa conectado em \d+ ms$/);
  assert.equal(events.some((item) => item.type === 'warning' && item.code === 'OPENCODE_MCP_FAILED'), false, 'sem aviso falso');
  assert.equal(adapter.mcpUnavailable, false);
  const put = serve.requests.find((item) => item.method === 'PUT' && item.url.includes('/instructions/entries/mesa'));
  assert.equal(put.body.value, SYSTEM);
  assert.ok(!put.body.value.includes(UNAVAILABLE_PT));
});

test('sem canal de instruções o prompt marcado também leva a linha de indisponibilidade (#55)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, instructionsStatus: 404, mcpStatus: 'failed'});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve, {mcpUnavailableNote: () => UNAVAILABLE_PT});
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'primeira'});
  await waitFor(events, (item) => item.type === 'turn_end', 'turno');
  const prompt = serve.requests.find((item) => item.url.endsWith('/prompt')).body.text;
  assert.match(prompt, /\[\[mesa-tutor-prompt\]\]/);
  assert.ok(prompt.includes(UNAVAILABLE_PT), 'a linha de indisponibilidade vai no prefixo marcado');
  assert.match(prompt, /primeira$/);
  const history = await adapter.history();
  assert.equal(history.find((item) => item.role === 'user').content[0].text, 'primeira', 'o prompt não volta como fala');
});

test('MCP que cai entre dois turnos é religado antes do próximo envio (#63)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, mcpReplaceRecovers: true, mcpCall: {name: 'lento', input: {ms: 0}}});
  t.after(() => serve.close());
  const {adapter, events, logs} = createHarness(serve, {
    mcpConfig: () => ({type: 'local', command: [process.execPath, FAKE_MCP], environment: {}, enabled: true, codemode: false}),
  });
  t.after(() => adapter.stop());
  await adapter.connect();
  assert.equal(adapter.mcpUnavailable, false);
  await adapter.send({id: 'u1', text: 'primeiro'});
  await waitFor(events, (item) => item.type === 'turn_end', 'primeiro turno');
  assert.equal(events.find((item) => item.type === 'tool_end')?.isError, false, 'o primeiro turno usou a ferramenta');
  /* O processo filho do MCP morreu entre os turnos. */
  serve.state.mcpStatus = 'failed';
  events.length = 0;
  const from = serve.requests.length;
  await adapter.send({id: 'u2', text: 'segundo'});
  await waitFor(events, (item) => item.type === 'turn_end', 'segundo turno');
  const after = serve.requests.slice(from);
  const getAt = after.findIndex((item) => item.method === 'GET' && item.url.startsWith('/api/mcp'));
  const deleteAt = after.findIndex((item) => item.method === 'DELETE' && item.url.startsWith('/api/experimental/mcp/mesa'));
  const putAt = after.findIndex((item) => item.method === 'PUT' && item.url.startsWith('/api/experimental/mcp/mesa'));
  const promptAt = after.findIndex((item) => item.method === 'POST' && item.url.endsWith('/prompt'));
  assert.ok(getAt >= 0, 'GET /api/mcp antes do envio');
  assert.ok(deleteAt > getAt, 'remove a entrada failed depois de conferir');
  assert.ok(putAt > deleteAt, 're-registra depois de remover');
  assert.ok(promptAt > putAt, 'o prompt só sai depois do MCP religado');
  assert.equal(events.find((item) => item.type === 'tool_end')?.isError, false, 'o segundo turno voltou com a ferramenta');
  assert.equal(serve.state.mcpStatus, 'connected');
  assert.ok(logs.some((item) => item.area === 'opencode' && /MCP mesa failed antes do envio; religando/.test(item.line)), 'linha do religar no log');
  assert.ok(logs.filter((item) => /^MCP mesa conectado em \d+ ms$/.test(item.line)).length >= 2, 'o registro novo aparece no log');
});

test('propriedade: apenas estados indisponíveis do MCP exigem religar antes do envio (#63)', async t => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, mcpReplaceRecovers: true});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve, {
    mcpConfig: () => ({type: 'local', command: [process.execPath, FAKE_MCP], environment: {}, enabled: true, codemode: false}),
  });
  t.after(() => adapter.stop());
  await adapter.connect();
  for (const [i, [status, reconnect]] of [['failed', true], ['ready', false], ['error', true], ['connected', false]].entries()) {
    serve.state.mcpStatus = status;
    events.length = 0;
    const start = serve.requests.length;
    await adapter.send({id: `u${i}`, text: `Turno ${i}`});
    await waitFor(events, item => item.type === 'turn_end', status);
    const requests = serve.requests.slice(start);
    const prompt = requests.findIndex(item => item.method === 'POST' && item.url.endsWith('/prompt'));
    const remove = requests.findIndex(item => item.method === 'DELETE' && item.url.startsWith('/api/experimental/mcp/mesa'));
    assert.ok(prompt >= 0, status);
    assert.equal(remove >= 0, reconnect, status);
    if (reconnect) {
      const register = requests.findIndex(item => item.method === 'PUT' && item.url.startsWith('/api/experimental/mcp/mesa'));
      assert.ok(remove < register && register < prompt, status);
      assert.equal(serve.state.mcpStatus, 'connected', status);
    }
  }
});

test('o título da sessão vem da interface, não do marcador cru (#93)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter} = createHarness(serve, {sessionTitle: 'Summa'});
  t.after(() => adapter.stop());
  await adapter.connect();
  const created = serve.requests.find((item) => item.method === 'POST' && item.url === '/api/session');
  assert.equal(created.body.title, 'Summa');
  assert.notEqual(created.body.title, 'opencode.session.title');
});

test('OpenCode 1.x é recusado antes de qualquer pedido, com a versão na frase', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter} = createHarness(serve, {readVersion: async () => 'opencode v1.19.5'});
  t.after(() => adapter.stop());
  await assert.rejects(adapter.send({id: 'u1', text: 'oi'}), (error) => {
    const parsed = parseMessage(error.message);
    return parsed?.key === 'err.opencode.versionUnsupported' && parsed.args.version === '1.19.5' && error.notSent === true;
  });
  assert.deepEqual(serve.requests, [], 'a versão é lida antes de sessão, MCP ou prompt');
  assert.equal(adapter.sessionId, '', 'nenhum ses_ foi cunhado');
});

test('reconnect relê a versão e só reaproveita com a mesma senha (#641)', async (t) => {
  const serve = await createFakeOpencodeServe({});
  t.after(() => serve.close());
  let reads = 0;
  let currentPassword = PASSWORD;
  const {adapter} = createHarness(serve, {
    readVersion: async () => { reads += 1; return 'opencode v2.2.4'; },
    acquire: async () => ({baseUrl: serve.url, password: currentPassword, binary: '/fake/opencode'})});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.connect();
  assert.equal(reads, 2, 'a versão é relida a cada connect; pular a releitura quebra o portão de versão (opencode-stop-ui)');
  const sessions = () => serve.requests.filter((item) => item.method === 'POST' && item.url === '/api/session').length;
  assert.equal(sessions(), 1, 'mesma senha: a ligação é reaproveitada sem readmitir a sessão');
  currentPassword = 'senha-nova';
  await adapter.connect();
  assert.equal(sessions(), 2, 'senha trocada no mesmo endereço: a ligação é refeita, não reaproveitada');
});

test('id de sessão fora do formato ses_ é recusado antes de qualquer escrita', () => {
  assert.throws(() => new OpenCodeAdapter({sessionId: 'b7d1-uuid', acquire: async () => null, directory: '/tmp'}), (error) => keyOf(error) === 'err.opencode.badSession' && error.notSent === true);
});

test('envio aceito abre o turno, a resposta chega pelo SSE e o turno fecha como settled', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, reply: () => 'Derivada é taxa de variação.'});
  t.after(() => serve.close());
  const {adapter, events, deliveries} = createHarness(serve);
  t.after(() => adapter.stop());
  const result = await adapter.send({id: 'uuid-1', text: 'O que é derivada?'});
  assert.equal(result.id, 'uuid-1');
  assert.equal(result.accepted, true);
  /* #164: o id que o servidor deu à fala do aluno volta para o serviço guardar. */
  assert.match(result.messageId, /^msg[A-Za-z0-9_-]+$/);
  assert.equal(result.messageId, serve.sessions.get(adapter.sessionId).messages[0].id);
  assert.equal(adapter.snapshot().busy, true);
  await waitFor(events, (item) => item.type === 'turn_end', 'turn_end');
  const start = events.find((item) => item.type === 'message_start');
  const end = events.find((item) => item.type === 'message_end');
  assert.equal(start.message.id, end.message.id);
  assert.equal(end.message.content[0].text, 'Derivada é taxa de variação.');
  assert.deepEqual(deliveries.map((item) => item.status), ['accepted', 'settled']);
  assert.equal(adapter.snapshot().busy, false);
});

test('Parar interrompe o turno e fecha a entrega como settled (não incerta)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, turnDelayMs: 60000});
  t.after(() => serve.close());
  const {adapter, events, deliveries} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'pergunta longa'});
  const stopped = await adapter.cancel();
  assert.deepEqual(stopped, {aborted: true});
  await waitFor(events, (item) => item.type === 'turn_end' && item.cancelled === true, 'turn_end cancelado');
  assert.deepEqual(deliveries.map((item) => item.status), ['accepted', 'settled'], 'a mensagem chegou; só a resposta foi cancelada');
  assert.equal(adapter.snapshot().busy, false);
});

test('as instruções da Mesa vão no canal da sessão e saem do histórico', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'primeira'});
  await waitFor(events, (item) => item.type === 'turn_end', 'primeiro turno');
  await adapter.send({id: 'u2', text: 'segunda'});
  const prompts = serve.requests.filter((item) => item.url.endsWith('/prompt'));
  assert.equal(prompts[0].body.text, 'primeira');
  assert.equal(prompts[1].body.text, 'segunda');
  assert.match(prompts[0].body.id, /^msg_/);
  const put = serve.requests.find((item) => item.method === 'PUT' && item.url.includes('/instructions/entries/mesa'));
  assert.equal(put.body.value, SYSTEM);
  const history = await adapter.history();
  assert.equal(history.find((item) => item.role === 'user').content[0].text, 'primeira');
  assert.ok(history.find((item) => item.role === 'user').timestamp > 0, 'o histórico guarda time.created');
});

test('histórico lê todas as páginas da sessão', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, pageSize: 1});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'primeira'});
  await waitFor(events, (item) => item.type === 'turn_end', 'primeiro turno');
  await adapter.send({id: 'u2', text: 'segunda'});
  await waitFor(events, (item) => item.type === 'turn_end' && events.filter((e) => e.type === 'turn_end').length === 2, 'segundo turno');
  const history = await adapter.history();
  assert.deepEqual(history.filter((item) => item.role === 'user').map((item) => item.content[0].text), ['primeira', 'segunda']);
  assert.ok(serve.requests.filter((item) => item.url.includes('/message')).length >= 4, 'seguiu o cursor');
});

test('recusa comprovada não abre turno, pode repetir e a repetição ainda leva as instruções', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, promptStatus: 409});
  t.after(() => serve.close());
  const {adapter, deliveries} = createHarness(serve);
  t.after(() => adapter.stop());
  await assert.rejects(adapter.send({id: 'u1', text: 'oi'}), (error) => error.notSent === true && keyOf(error) === 'err.opencode.refused');
  assert.deepEqual(deliveries, [{id: 'u1', status: 'refused'}]);
  serve.state.promptStatus = 200;
  await adapter.send({id: 'u2', text: 'oi de novo'});
  const prompts = serve.requests.filter((item) => item.url.endsWith('/prompt'));
  assert.equal(prompts[1].body.text, 'oi de novo');
  assert.ok(serve.requests.some((item) => item.method === 'PUT' && item.url.includes('/instructions/entries/mesa')));
});

test('sem canal de instruções o prompt vai marcado e não volta como fala', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, instructionsStatus: 404});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'primeira'});
  await waitFor(events, (item) => item.type === 'turn_end', 'turno');
  const prompt = serve.requests.find((item) => item.url.endsWith('/prompt')).body.text;
  assert.match(prompt, /\[\[mesa-tutor-prompt\]\]/);
  assert.match(prompt, new RegExp(SYSTEM.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(prompt, /primeira$/);
  const history = await adapter.history();
  assert.equal(history.find((item) => item.role === 'user').content[0].text, 'primeira');
  assert.equal(history.filter((item) => item.role === 'user').length, 1);
});

test('status desconhecido é incerteza: nada de reenvio', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, promptStatus: 500});
  t.after(() => serve.close());
  const {adapter, deliveries} = createHarness(serve);
  t.after(() => adapter.stop());
  await assert.rejects(adapter.send({id: 'u1', text: 'oi'}), (error) => error.uncertain === true && error.notSent === false && keyOf(error) === 'err.opencode.unconfirmed');
  assert.deepEqual(deliveries, [{id: 'u1', status: 'uncertain'}]);
});

test('sem resposta HTTP no envio é incerteza', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  /* `fetch` nomeado que corta só o POST do prompt, como uma rede que caiu no meio. */
  const droppingFetch = (url, init) => (String(url).endsWith('/prompt') ? Promise.reject(Object.assign(Error('socket hang up'), {code: 'ECONNRESET'})) : fetch(url, init));
  const {adapter, deliveries} = createHarness(serve, {fetch: droppingFetch});
  t.after(() => adapter.stop());
  await assert.rejects(adapter.send({id: 'u1', text: 'oi'}), (error) => error.uncertain === true && keyOf(error) === 'err.opencode.unreachable');
  assert.deepEqual(deliveries, [{id: 'u1', status: 'uncertain'}]);
});

test('SSE que cai depois do aceite fecha o turno como incerto', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, dropAfterAccept: true});
  t.after(() => serve.close());
  const {adapter, events, deliveries} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'oi'});
  const end = await waitFor(events, (item) => item.type === 'turn_end', 'turn_end incerto');
  assert.equal(end.uncertain, true);
  assert.deepEqual(deliveries.map((item) => item.status), ['accepted', 'uncertain']);
});

test('steer leva delivery steer no corpo', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'mude de assunto', delivery: 'steer'});
  assert.equal(serve.requests.find((item) => item.url.endsWith('/prompt')).body.delivery, 'steer');
});

test('comando do catálogo é aceito com 204; comando que o servidor não tem é recusa', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  assert.deepEqual((await adapter.commands()).map((item) => item.name), ['init', 'review']);
  assert.ok(serve.requests.some((item) => item.url.startsWith('/api/command?location')));
  assert.deepEqual(await adapter.command({id: 'c1', name: '/review', text: 'a prova'}), {id: 'c1', accepted: true});
  assert.deepEqual(serve.requests.find((item) => item.url.endsWith('/command')).body, {name: 'review', text: 'a prova'});
  await waitFor(events, (item) => item.type === 'turn_end', 'fim do comando');
  await assert.rejects(adapter.command({id: 'c2', name: 'nada'}), (error) => error.notSent === true);
});

test('compactação manual espera o fim pelo SSE e devolve o resumo', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter} = createHarness(serve);
  t.after(() => adapter.stop());
  const result = await adapter.compact({id: 'k1'});
  assert.equal(result.accepted, true);
  assert.equal(result.summary, 'Resumo falso da conversa.');
  assert.equal(serve.requests.find((item) => item.url.endsWith('/compact')).body.delivery, 'steer');
  assert.equal(adapter.snapshot().compacting, false);
});

test('compactação automática vira aviso não fatal com a frase fixa; o cru só vai ao log (#77, #577)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events, logs} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.connect();

  serve.emit('session.compaction.started', {sessionID: adapter.sessionId, reason: 'threshold'});
  serve.emit('session.compaction.ended', {sessionID: adapter.sessionId, reason: 'threshold', text: 'Resumo automático.'});
  const done = await waitFor(events, (item) => item.type === 'warning' && item.code === 'OPENCODE_COMPACTED', 'aviso da compactação automática');
  assert.equal(parseMessage(done.message)?.key, 'opencode.compacted');

  serve.emit('session.compaction.failed', {sessionID: adapter.sessionId, reason: 'threshold', error: {message: 'insufficient credits'}});
  const failed = await waitFor(events, (item) => item.type === 'error' && item.code === 'OPENCODE_COMPACT_FAILED', 'aviso da falha automática');
  assert.equal(failed.fatal, false);
  assert.equal(parseMessage(failed.message)?.key, 'opencode.compact.failed', 'a frase do aviso é a fixa do catálogo, não a do provedor');
  assert.equal(String(failed.message).includes('insufficient credits'), false, 'o texto cru não está no aviso');
  assert.ok(logs.some(({line}) => line.includes('insufficient credits')), 'o texto cru fica no desk.log');

  serve.emit('session.compaction.failed', {sessionID: adapter.sessionId, reason: 'threshold'});
  await waitFor(events, (item) => item.type === 'error' && item.code === 'OPENCODE_COMPACT_FAILED' && item !== failed, 'aviso da falha automática sem frase');
  assert.equal(parseMessage(events.filter((item) => item.code === 'OPENCODE_COMPACT_FAILED').at(-1).message)?.key, 'opencode.compact.failed');
});

test('compactação manual não gera o aviso da automática (#77)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  const result = await adapter.compact({id: 'k1'});
  assert.equal(result.accepted, true);
  assert.equal(events.some((item) => item.code === 'OPENCODE_COMPACTED'), false);
});

test('pedido de permissão inesperado é recusado na hora, sem diálogo', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, permission: {action: 'bash', resources: ['ls *']}});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'liste'});
  const warning = await waitFor(events, (item) => item.type === 'warning' && item.code === 'OPENCODE_PERMISSION_REFUSED', 'aviso de recusa');
  assert.ok(warning.message);
  const reply = await waitFor(serve.requests, (item) => item.method === 'POST' && item.url.includes('/permission/') && item.url.endsWith('/reply'), 'reply de recusa');
  assert.deepEqual(reply.body, {decision: 'reject'});
  assert.equal(events.some((item) => item.type === 'permission_request'), false, 'nunca abre diálogo');
});

test('1.19.5: o pedido inesperado também é recusado pelo campo reply', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, permission: {action: 'read', resources: ['*.env']}, permissionEvent: 'v2', permissionReply: 'reply'});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'leia'});
  await waitFor(events, (item) => item.type === 'warning' && item.code === 'OPENCODE_PERMISSION_REFUSED', 'aviso de recusa');
  const reply = await waitFor(serve.requests, (item) => item.method === 'POST' && item.url.includes('/permission/') && item.url.endsWith('/reply') && item.body?.reply === 'reject', 'reply de recusa');
  assert.deepEqual(reply.body, {reply: 'reject'});
});

test('controles: catálogo liga modelo e esforço, modelo fora do catálogo é recusa e a escolha válida vai ao servidor', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter} = createHarness(serve);
  t.after(() => adapter.stop());
  const before = await adapter.initializeControls();
  assert.equal(before.modelSelection, true);
  assert.equal(before.effort, false);
  await assert.rejects(adapter.setControls({model: 'opencode/nao-existe'}), (error) => error.notSent === true && keyOf(error) === 'opencode.controls.modelUnavailable');
  let saved = null;
  const after = await adapter.setControls({model: 'opencode/deepseek-v4.1-flash-free', effort: 'max'}, {persistSelection: (patch) => { saved = patch; }});
  assert.deepEqual(saved, {model: 'opencode/deepseek-v4.1-flash-free', effort: 'max'});
  assert.deepEqual(after.levels, ['low', 'high', 'max']);
  assert.deepEqual(serve.requests.find((item) => item.method === 'POST' && item.url.endsWith('/model')).body.model, {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', variant: 'max'});
});

/* #528: o modelo lembrado é aplicado como está. O catálogo atrasado não é
   prova de ausência; a recusa real do motor é que troca pelo padrão. */
test('sessão nova com modelo lembrado aplica o modelo mesmo fora do catálogo (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve, {selection: {model: 'opencode/modelo-que-sumiu', effort: 'max'}});
  t.after(() => adapter.stop());
  await adapter.connect();
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/modelo-que-sumiu', effort: 'max'}, 'a escolha salva continua até o motor recusar');
  const created = serve.requests.find((item) => item.method === 'POST' && item.url === '/api/session');
  assert.deepEqual(created.body.model, {id: 'modelo-que-sumiu', providerID: 'opencode', variant: 'max'}, 'o pedido de sessão leva o modelo salvo');
  assert.ok(serve.sessions.has(adapter.sessionId), 'a sessão abre normalmente');
  assert.equal(events.some((item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE'), false, 'sem catálogo não há aviso: o motor ainda não recusou');
});

/* #528: a sessão já existe no servidor; o catálogo pode ficar vazio/parcial
   para sempre que a escolha salva é aplicada de novo na sessão, sem recriar. */
test('reabrir sessão existente reaplica o modelo salvo mesmo com catálogo parcial (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, emptyCatalogReads: 1, partialCatalogReads: 20, catalogHiddenModels: ['opencode/big-pickle']});
  t.after(() => serve.close());
  seedSession(serve, {id: 'big-pickle', providerID: 'opencode'});
  const {adapter, events} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'opencode/big-pickle', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  assert.equal(events.some((item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE'), false, 'parcial não vira aviso');
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/big-pickle', effort: null});
  assert.equal(serve.requests.some((item) => item.method === 'POST' && item.url === '/api/session'), false, 'a sessão existente não é recriada');
  const applied = serve.requests.find((item) => item.method === 'POST' && item.url === `/api/session/${SERVER_ID}/model`);
  assert.deepEqual(applied.body.model, {id: 'big-pickle', providerID: 'opencode'}, 'a escolha salva volta à sessão existente');
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'big-pickle', providerID: 'opencode'});
});

test('connect não espera o catálogo; /api/model pendurado não segura a sessão (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, catalogDelayMs: 5000});
  t.after(() => serve.close());
  const {adapter} = createHarness(serve);
  t.after(() => adapter.stop());
  const started = Date.now();
  await adapter.connect();
  assert.ok(Date.now() - started < 1000, `connect levou ${Date.now() - started} ms`);
  assert.equal(serve.requests.some((item) => item.method === 'GET' && item.url === '/api/model'), false, 'o connect não leu o catálogo');
});

test('catálogo parcial estável não descarta a escolha salva (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, partialCatalogReads: 50, catalogHiddenModels: ['opencode/big-pickle']});
  t.after(() => serve.close());
  seedSession(serve, {id: 'big-pickle', providerID: 'opencode'});
  const {adapter, events} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'opencode/big-pickle', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.initializeControls();
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/big-pickle', effort: null}, 'a lista parcial não troca a escolha');
  assert.equal(events.some((item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE'), false);
});

test('escrita do modelo não valida: a escolha salva é aceita como está e só o turno recusa (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  seedSession(serve, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const {adapter, events} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/modelo-que-sumiu', effort: null}, 'a escolha salva continua na tela');
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'modelo-que-sumiu', providerID: 'opencode'}, 'a sessão recebeu a escolha como está');
  assert.equal(events.some((item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE'), false, 'a escrita aceita não vira aviso');
});

test('recusa no turno cai no padrão e avisa sem prometer resposta (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, refuseModelTurn: 'opencode/modelo-que-sumiu'});
  t.after(() => serve.close());
  seedSession(serve, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const {adapter, events, logs} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.send({id: 'u1', text: 'oi'});
  await waitFor(events, (item) => item.type === 'model_refusal', 'marca da recusa');
  const refusal = events.find((item) => item.type === 'model_refusal');
  assert.match(refusal?.turnKey || '', /^msg/, 'a marca nasce com o id da pergunta no servidor');
  const warning = await waitFor(events, (item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE', 'aviso de recusa no turno');
  assert.equal(warning.turnKey, refusal.turnKey, 'o aviso atualiza a mesma chave');
  assert.equal(serve.requests.filter((item) => item.method === 'POST' && item.url.endsWith('/prompt')).length, 1, 'o fake recebeu um único prompt: sem reenvio automático');
  assert.equal(warning.turnId, 'u1', 'o aviso carrega o turno recusado para a marca no diário');
  assert.equal(parseMessage(warning.message)?.key, 'opencode.controls.savedUnavailableRetry', 'a frase curta é a da marca persistente');
  assert.equal(warning.model?.id, 'deepseek-v4.1-flash-free', 'o aviso leva o padrão em uso');
  assert.deepEqual(warning.selection, {model: 'opencode/deepseek-v4.1-flash-free', effort: null}, 'a seleção recuperada viaja explícita para o serviço gravar (#651)');
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/deepseek-v4.1-flash-free', effort: null});
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'});
  assert.equal(serve.requests.filter((item) => item.method === 'POST' && item.url.endsWith('/model') && item.body?.model?.id === 'deepseek-v4.1-flash-free').length, 1, 'o padrão foi aplicado uma vez');
  assert.ok(logs.some(({line}) => line.includes('Model unavailable')), 'o detalhe técnico fica no desk.log');
});

test('model_not_found do Codex cai no mesmo fluxo de recusa da #528 (#577)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, failTurn: 'model-not-found'});
  t.after(() => serve.close());
  seedSession(serve, {id: 'gpt-6.2-astra', providerID: 'openai'});
  const {adapter, events, logs} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'openai/gpt-6.2-astra', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.send({id: 'u1', text: 'Responda apenas ok.'});
  const refusal = await waitFor(events, (item) => item.type === 'model_refusal', 'marca da recusa do Codex');
  const warning = await waitFor(events, (item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE', 'aviso da recusa do Codex');
  assert.equal(warning.turnKey, refusal.turnKey, 'a recusa mantém a chave do turno');
  assert.equal(parseMessage(warning.message)?.key, 'opencode.controls.savedUnavailableRetry', 'a frase é a mesma da #539');
  assert.equal(warning.model?.id, 'deepseek-v4.1-flash-free', 'a escolha ativa vira o padrão do servidor');
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'});
  assert.equal(events.some((item) => item.type === 'error'), false, 'o texto cru do provedor não vira erro na conversa');
  assert.ok(logs.some(({line}) => line.includes(String(MODEL_NOT_FOUND_400.message))), 'o texto real fica no desk.log');
});

test('invalid_grant marca o turno com o provedor a reconectar e não troca de modelo (#577)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, failTurn: 'auth-invalid-grant'});
  t.after(() => serve.close());
  seedSession(serve, {id: 'grok-4.7', providerID: 'xai'});
  const {adapter, events, logs} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'xai/grok-4.7', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.send({id: 'u1', text: 'Responda apenas ok.'});
  const mark = await waitFor(events, (item) => item.type === 'provider_auth', 'marca da conta expirada');
  assert.match(mark.turnKey, /^msg/, 'a marca usa o id da pergunta no servidor');
  assert.equal(parseMessage(mark.message)?.key, 'opencode.event.providerAuth');
  assert.equal(parseMessage(parseMessage(mark.message)?.args.provider)?.key, 'opencodeProviders.grok', 'a frase diz Grok, não xAI');
  assert.equal(events.some((item) => item.type === 'error'), false, 'o erro cru do provedor não entra na conversa');
  assert.equal(events.some((item) => item.type === 'model_refusal'), false, 'conta expirada não é recusa de modelo');
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'xai/grok-4.7', effort: null}, 'a escolha do aluno continua');
  const end = await waitFor(events, (item) => item.type === 'turn_end', 'fim do turno sem conta');
  assert.equal(end.isError, true);
  assert.ok(logs.some(({line}) => line.includes(String(INVALID_GRANT_400.message))), 'o JSON do xAI fica no desk.log');
});

/* Revisão da #577: a recusa de MODELO que chega por `session.error` (sem
   `execution.failed`) cai no mesmo fluxo da recusa: marca, troca para o
   padrão e nenhum texto cru de provedor na conversa. */
test('session.error de recusa de modelo troca o modelo como o execution.failed (#577)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, failTurn: 'model-not-found-session-error'});
  t.after(() => serve.close());
  seedSession(serve, {id: 'gpt-6.2-astra', providerID: 'openai'});
  const {adapter, events, logs} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'openai/gpt-6.2-astra', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.send({id: 'u1', text: 'Responda apenas ok.'});
  const refusal = await waitFor(events, (item) => item.type === 'model_refusal', 'marca da recusa via session.error');
  const warning = await waitFor(events, (item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE', 'aviso da recusa via session.error');
  assert.equal(warning.turnKey, refusal.turnKey, 'a recusa mantém a chave do turno');
  assert.equal(events.some((item) => item.type === 'error'), false, 'o session.error de recusa não vira erro cru na conversa');
  assert.equal(warning.model?.id, 'deepseek-v4.1-flash-free', 'a escolha ativa vira o padrão do servidor');
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'});
  assert.ok(logs.some(({line}) => line.includes(String(MODEL_NOT_FOUND_400.message))), 'o texto real fica no desk.log');
});

/* Revisão da #577: o detalhe cru do erro genérico é só para o desk.log; o
   evento que segue para a conversa/service não o carrega. */
test('detalhe cru do erro genérico fica no log e não chega ao evento (#577)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events, logs} = createHarness(serve);
  t.after(() => adapter.stop());
  adapter.receive('error', {code: 'OPENCODE_TURN_FAILED', message: '\uE000opencode.event.providerFailed', fatal: false, detail: 'texto cru do provedor zzz'});
  const erro = events.find((item) => item.type === 'error');
  assert.ok(erro, 'o erro curto chega à conversa');
  assert.equal(erro.detail, undefined, 'o detalhe cru não viaja no evento');
  assert.equal(JSON.stringify(erro).includes('texto cru do provedor zzz'), false, 'o texto cru não está no evento');
  assert.ok(logs.some(({line}) => line.includes('texto cru do provedor zzz')), 'o detalhe fica no desk.log');
});

/* #652: sem padrão aplicado a sessão do servidor mantém o modelo recusado
   (o 2.4.6 recusa `POST /model` com `null`), então a seleção local continua
   mostrando o recusado e cada envio novo avisa de novo em vez de repetir a
   recusa em silêncio sob um "automático" que mente. */
test('sem padrão aplicado o recusado continua visível e o reenvio avisa de novo (#652)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, refuseModelTurn: 'opencode/modelo-que-sumiu', defaultModelStatus: 503});
  t.after(() => serve.close());
  seedSession(serve, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const {adapter, events} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.send({id: 'u1', text: 'oi'});
  const warning = await waitFor(events, (item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE', 'aviso sem padrão');
  assert.equal(warning.turnId, 'u1', 'sem padrão a marca também fica presa ao turno');
  assert.equal(warning.model?.id, 'modelo-que-sumiu', 'o aviso carrega a escolha que continua ativa');
  assert.deepEqual(warning.selection, {model: 'opencode/modelo-que-sumiu', effort: null}, 'a seleção recuperada viaja explícita para o serviço gravar (#651)');
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/modelo-que-sumiu', effort: null}, 'a escolha recusada continua na tela');
  assert.equal(serve.requests.filter((item) => item.method === 'POST' && item.url.endsWith('/prompt')).length, 1, 'sem reenvio automático: um prompt só até aqui');
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'modelo-que-sumiu', providerID: 'opencode'}, 'a sessão não recebeu um padrão inexistente');
  await adapter.send({id: 'u2', text: 'de novo'});
  const avisos = () => events.filter((item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE');
  await waitFor(events, () => avisos().length >= 2, 'segundo aviso da recusa repetida');
  assert.equal(avisos().at(-1).turnId, 'u2', 'o reenvio recusado avisa de novo, sem silêncio');
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/modelo-que-sumiu', effort: null}, 'o chip continua honesto depois do reenvio');
});

test('padrão igual ao modelo recusado cai no aviso de escolher outro (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, refuseModelTurn: 'opencode/deepseek-v4.1-flash-free'});
  t.after(() => serve.close());
  seedSession(serve, {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'});
  const {adapter, events} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'opencode/deepseek-v4.1-flash-free', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.send({id: 'u1', text: 'oi'});
  const warning = await waitFor(events, (item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE', 'aviso de escolher outro');
  assert.equal(warning.model?.id, 'deepseek-v4.1-flash-free', 'o aviso carrega o modelo que continua na sessão');
  assert.deepEqual(warning.selection, {model: 'opencode/deepseek-v4.1-flash-free', effort: null});
  assert.equal(parseMessage(warning.message)?.key, 'opencode.controls.savedUnavailablePick');
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/deepseek-v4.1-flash-free', effort: null}, 'o padrão igual ao recusado não sai da tela: ele é a sessão (#652)');
  const posts = serve.requests.filter((item) => item.method === 'POST' && item.url.endsWith('/model')).map((item) => item.body.model);
  assert.deepEqual(posts, [{id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}], 'não reescreve o mesmo modelo como se fosse padrão');
});

/* Revisão da #657: o envio novo que chega DURANTE o POST do padrão invalida
   a troca atrasada (deliveryEpoch), mas o padrão já está na sessão — a
   seleção aplicada ainda precisa sair no aviso para o serviço gravar no
   descritor, senão descritor e sessão divergem. O predicado espera o POST do
   padrão (deepseek), não qualquer POST /model: o do connect já casava antes
   e o envio novo caía no GET /default da recuperação, que aborta em silêncio
   (#528) e deixa o aviso para o turno novo — sob carga o teste empacotava
   esse desfecho como falha. Com o POST do padrão em voo, o envio cai dentro
   dele (o epoch vira na chamada do send) e o aviso do u1 é o esperado. */
test('padrão aplicado com envio novo durante o POST ainda avisa a seleção aplicada (#657)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, refuseModelTurn: 'opencode/modelo-que-sumiu', modelPostDelayMs: 400});
  t.after(() => serve.close());
  seedSession(serve, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const {adapter, events} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.send({id: 'u1', text: 'oi'});
  await waitFor(events, (item) => item.type === 'turn_end' && item.isError, 'fim do turno recusado');
  await waitFor(serve.requests, (item) => item.method === 'POST' && item.url.endsWith('/model') && item.body?.model?.id === 'deepseek-v4.1-flash-free', 'POST do padrão em voo', 600);
  await adapter.send({id: 'u2', text: 'de novo'});
  const warning = await waitFor(events, (item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE' && item.turnId === 'u1', 'aviso do padrão aplicado', 600);
  /* O aviso tardio sai depois que o u2 virou o run corrente: o runId do
     evento é o da Q1 recusada, senão o chat carimba a marca no turno errado
     (§657 re-checagem). */
  const refusal = events.find((item) => item.type === 'model_refusal');
  assert.equal(warning.runId, refusal?.turnKey, 'o aviso tardio carrega o runId do turno recusado, não o corrente');
  assert.equal(warning.applied, true, 'o padrão foi aplicado antes do envio novo');
  assert.deepEqual(warning.selection, {model: 'opencode/deepseek-v4.1-flash-free', effort: null}, 'a seleção aplicada viaja para o serviço gravar');
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/deepseek-v4.1-flash-free', effort: null});
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}, 'sessão e seleção convergem');
});

test('envio reusa o catálogo carregado e não espera /api/model lento (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  const service = new NativeService({adapter, engine: 'opencode'});
  t.after(() => service.stop());
  await service.request('initialize_controls');
  const reads = serve.requests.filter((item) => item.method === 'GET' && item.url === '/api/model').length;
  assert.ok(reads > 0, 'a primeira leitura carregou o catálogo');
  serve.state.catalogDelay = 5000;
  const started = Date.now();
  await service.request('prompt', {message: 'envio sem esperar o catálogo'});
  assert.ok(Date.now() - started < 1000, `o envio levou ${Date.now() - started} ms`);
  assert.equal(serve.requests.filter((item) => item.method === 'GET' && item.url === '/api/model').length, reads, 'o envio não releu /api/model');
  await waitFor(events, (item) => item.type === 'turn_end', 'turno do envio');
});

test('sem seleção e com catálogo carregado o envio não relê nem aplica (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.initializeControls();
  const reads = serve.requests.filter((item) => item.method === 'GET' && item.url === '/api/model').length;
  const posts = serve.requests.filter((item) => item.method === 'POST' && item.url.endsWith('/model')).length;
  adapter.controls.selection = {model: null, effort: null};
  adapter.modelApplied = false;
  const snapshot = await adapter.initializeControls();
  assert.equal(serve.requests.filter((item) => item.method === 'GET' && item.url === '/api/model').length, reads, 'com catálogo na mão, não relê');
  assert.equal(serve.requests.filter((item) => item.method === 'POST' && item.url.endsWith('/model')).length, posts, 'sem seleção, não aplica nada');
  assert.deepEqual(snapshot.selection, {model: null, effort: null});
});

test('catálogo vazio lê duas vezes e aplica a escolha salva (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, emptyCatalogReads: 2});
  t.after(() => serve.close());
  seedSession(serve, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const {adapter} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  const reads = serve.requests.filter((item) => item.method === 'GET' && item.url === '/api/model').length;
  const posts = serve.requests.filter((item) => item.method === 'POST' && item.url.endsWith('/model')).length;
  adapter.modelApplied = false;
  const snapshot = await adapter.initializeControls();
  assert.equal(reads, 0, 'o connect não leu o catálogo');
  assert.equal(serve.requests.filter((item) => item.method === 'GET' && item.url === '/api/model').length, 2, 'vazio confere uma segunda vez');
  assert.equal(serve.requests.filter((item) => item.method === 'POST' && item.url.endsWith('/model')).length, posts + 1, 'com seleção ainda não aplicada, reaplica');
  assert.equal(snapshot.selection.model, 'opencode/modelo-que-sumiu');
});

test('setControls usa o catálogo do seletor e não relê uma lista que pode vir parcial (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.initializeControls({refresh: true});
  const reads = serve.requests.filter((item) => item.method === 'GET' && item.url === '/api/model').length;
  let saved = null;
  const snapshot = await adapter.setControls({model: 'opencode/deepseek-v4.1-flash-free', effort: 'high'}, {persistSelection: (patch) => { saved = patch; }});
  assert.equal(serve.requests.filter((item) => item.method === 'GET' && item.url === '/api/model').length, reads, 'setControls não relê o catálogo');
  assert.deepEqual(saved, {model: 'opencode/deepseek-v4.1-flash-free', effort: 'high'});
  assert.deepEqual(snapshot.selection, {model: 'opencode/deepseek-v4.1-flash-free', effort: 'high'});
});

test('aviso atrasado com Q2 já enviada não troca a seleção nem refaz nada (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, refuseModelTurn: 'opencode/modelo-que-sumiu', defaultModelDelayMs: 250});
  t.after(() => serve.close());
  seedSession(serve, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const {adapter, events} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.send({id: 'u1', text: 'Q1'});
  await waitFor(events, (item) => item.type === 'turn_end' && item.isError, 'fim do Q1 recusado');
  await waitFor(serve.requests, (item) => item.method === 'GET' && item.url === '/api/model/default', 'pedido do padrão atrasado');
  serve.state.refuseModelTurn = '';
  await adapter.send({id: 'u2', text: 'Q2'});
  await waitFor(events, (item) => item.type === 'turn_end' && !item.isError, 'fim do Q2');
  await new Promise((resolve) => setTimeout(resolve, 350)); // espera fixa: deixa o /default atrasado resolver
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/modelo-que-sumiu', effort: null}, 'a seleção não troca depois do Q2');
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'modelo-que-sumiu', providerID: 'opencode'}, 'a sessão segue com a escolha salva');
  assert.equal(events.some((item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE'), false, 'o aviso atrasado não aparece');
  assert.deepEqual(serve.requests.filter((item) => item.method === 'POST' && item.url.endsWith('/prompt')).map((item) => item.body.text), ['Q1', 'Q2'], 'nada é refeito sozinho');
});

test('aviso atrasado depois da escolha do aluno mantém a escolha dele (#528)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, refuseModelTurn: 'opencode/modelo-que-sumiu', defaultModelDelayMs: 300});
  t.after(() => serve.close());
  seedSession(serve, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const {adapter, events} = createHarness(serve, {resume: true, sessionId: SERVER_ID, selection: {model: 'opencode/modelo-que-sumiu', effort: null}});
  t.after(() => adapter.stop());
  await adapter.connect();
  await adapter.send({id: 'u1', text: 'Q1'});
  await waitFor(events, (item) => item.type === 'turn_end' && item.isError, 'fim do turno recusado');
  await waitFor(serve.requests, (item) => item.method === 'GET' && item.url === '/api/model/default', 'pedido do padrão atrasado');
  let saved = null;
  await adapter.setControls({model: 'opencode/big-pickle', effort: null}, {persistSelection: (patch) => { saved = patch; }});
  if (adapter.modelRecovery) await adapter.modelRecovery.catch(() => {});
  await new Promise((resolve) => setTimeout(resolve, 350)); // espera fixa: deixa o /default de 300 ms terminar
  assert.deepEqual(saved, {model: 'opencode/big-pickle', effort: null}, 'a escolha do aluno foi persistida');
  assert.deepEqual(adapter.controlsSnapshot().selection, {model: 'opencode/big-pickle', effort: null}, 'o aviso atrasado não pisa na escolha do aluno');
  assert.deepEqual(serve.sessions.get(SERVER_ID).model, {id: 'big-pickle', providerID: 'opencode'}, 'a sessão recebeu a escolha do aluno');
  assert.equal(events.some((item) => item.type === 'warning' && item.code === 'OPENCODE_MODEL_UNAVAILABLE'), false, 'sem aviso depois da escolha do aluno');
  const posts = serve.requests.filter((item) => item.method === 'POST' && item.url.endsWith('/model')).map((item) => item.body.model);
  assert.deepEqual(posts, [{id: 'modelo-que-sumiu', providerID: 'opencode'}, {id: 'big-pickle', providerID: 'opencode'}], 'o padrão atrasado não foi escrito');
});

test('reabrir conversa cuja sessão sumiu avisa e recria com o mesmo id', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve, {resume: true, sessionId: SERVER_ID});
  t.after(() => adapter.stop());
  await adapter.connect();
  assert.ok(events.some((item) => item.type === 'warning' && item.code === 'OPENCODE_SESSION_MISSING'));
  assert.ok(serve.sessions.has(SERVER_ID));
  assert.equal(serve.requests.find((item) => item.method === 'POST' && item.url === '/api/session').body.id, SERVER_ID);
  /* Reaberta, a conversa já tinha mandado as instruções: não repete. */
  await adapter.send({id: 'u1', text: 'continuando'});
  assert.equal(serve.requests.find((item) => item.url.endsWith('/prompt')).body.text, 'continuando');
});

test('servidor trocado pelo dono religa a sessão no servidor novo', async (t) => {
  const first = await createFakeOpencodeServe({password: PASSWORD});
  const second = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => Promise.all([first.close(), second.close()]));
  let lease = {baseUrl: first.url, password: PASSWORD, binary: '/fake/opencode'};
  const {adapter, adopted} = createHarness(first, {acquire: async () => lease});
  t.after(() => adapter.stop());
  await adapter.connect();
  lease = {...lease, baseUrl: second.url};
  await adapter.connect();
  assert.ok(second.sessions.has(adapter.sessionId));
  assert.equal(second.requests.find((item) => item.method === 'POST' && item.url === '/api/session').body.id, adapter.sessionId, 'o servidor novo recebe o id já cunhado');
  assert.deepEqual(adopted, [adapter.sessionId], 'o descritor grava o id uma vez só');
});

test('medidor de contexto usa os tokens reais da última resposta e o limite do catálogo', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, tokens: {input: 18000, output: 2000, reasoning: 0, cache: {read: 0, write: 0}}});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  assert.equal(await adapter.sessionUsage(), null);
  await adapter.send({id: 'u1', text: 'oi'});
  await waitFor(events, (item) => item.type === 'turn_end', 'turno');
  assert.deepEqual(await adapter.sessionUsage(), {tokens: 20000, contextWindow: 200000, percent: 10});
});

test('403 do grátis no SSE vira error não fatal com a frase própria e fecha o turno com erro (sem bolha muda)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, failTurn: 'free-tier'});
  t.after(() => serve.close());
  const {adapter, events, deliveries} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'uuid-1', text: 'Diga só: oi'});
  const end = await waitFor(events, (item) => item.type === 'turn_end', 'turn_end');
  const error = events.find((item) => item.type === 'error');
  assert.equal(parseMessage(error.message)?.key, 'opencode.event.freeTier');
  assert.equal(error.fatal, false);
  assert.ok(events.indexOf(error) < events.indexOf(end));
  assert.equal(end.isError, true);
  assert.equal(events.filter((item) => item.type === 'error').length, 1);
  assert.deepEqual(deliveries.map((item) => item.status), ['accepted', 'settled']);
});

test('limite do grátis (429 FreeUsageLimitError) falha no grátis e passa no pago, com a frase própria', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, failTurn: 'free-limit'});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.setControls({model: 'opencode/deepseek-v4.1-flash-free'});
  await adapter.send({id: 'u1', text: 'Diga só: oi'});
  const end = await waitFor(events, (item) => item.type === 'turn_end', 'turn_end do grátis');
  assert.equal(keyOf(events.find((item) => item.type === 'error')), 'opencode.event.freeLimit');
  assert.equal(end.isError, true);
  const errorsBefore = events.filter((item) => item.type === 'error').length;
  /* Modelo pago: reenviar funciona na mesma conversa (a sessão não trava). */
  await adapter.setControls({model: 'opencode/gpt-5.5'});
  await adapter.send({id: 'u2', text: 'Diga só: oi'});
  const answer = await waitFor(events, (item) => item.type === 'message_end', 'resposta do pago');
  assert.match(String(answer.message?.content?.[0]?.text || ''), /Resposta do OpenCode falso/);
  assert.equal(events.filter((item) => item.type === 'error').length, errorsBefore, 'o pago não repete o erro do grátis');
  assert.equal(events.filter((item) => item.type === 'turn_end').length, 2);
});

test('o MCP vem antes da sessão, o connect não lê o catálogo e o seletor lê depois', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const spans = [];
  const fetchImpl = async (input, init) => {
    const url = String(input);
    const start = performance.now();
    if (url.includes('/mcp/')) await new Promise((resolve) => setTimeout(resolve, 50));
    try { return await fetch(input, init); }
    finally { spans.push({url, start, end: performance.now()}); }
  };
  let acquires = 0;
  const {adapter, events} = createHarness(serve, {
    fetch: fetchImpl,
    acquire: async () => { acquires += 1; return {baseUrl: serve.url, password: PASSWORD, binary: '/fake/opencode'}; },
  });
  t.after(() => adapter.stop());
  await adapter.connect();
  assert.equal(spans.some((span) => span.url.includes('/api/model')), false, 'o connect não lê o catálogo');
  const mcp = spans.find((span) => span.url.includes('/mcp/'));
  const session = spans.find((span) => span.url.endsWith('/api/session'));
  const sse = spans.find((span) => span.url.includes('/api/event'));
  assert.ok(mcp && session && mcp.end <= session.start + 2, 'o MCP conecta antes da sessão');
  assert.ok(session && sse && sse.start + 2 >= session.end, 'o canal de eventos espera a sessão');
  assert.ok(events.some((event) => event.type === 'init' && event.sessionId));
  await adapter.initializeControls();
  assert.ok(spans.some((span) => span.url.includes('/api/model')), 'o seletor lê o catálogo fora do connect');
  assert.ok(acquires <= 2, 'controles prontos reusam o mesmo servidor (sem religar outro)');
});

test('steer aceito NÃO abre outro turno: a resposta interrompida não duplica (#89)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, turnDelayMs: 150});
  t.after(() => serve.close());
  const {adapter, events, deliveries} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'primeira'});
  await waitFor(events, (item) => item.type === 'turn_start', 'turno principal');
  const mainRun = events.find((item) => item.type === 'turn_start').runId;
  await adapter.send({id: 'u2', text: 'mude', delivery: 'steer'});
  assert.equal(events.filter((item) => item.type === 'turn_start').length, 1, 'steer não reabre o turno');
  await waitFor(events, (item) => item.type === 'turn_end', 'fim do turno');
  const after = events.filter((item) => item.type === 'message_end' || item.type === 'turn_end');
  assert.ok(after.every((item) => item.runId === mainRun), 'eventos seguem no MESMO runId');
  assert.deepEqual(deliveries, [{id: 'u1', status: 'accepted'}, {id: 'u2', status: 'accepted'}, {id: 'u1', status: 'settled'}],
    'o turno principal liquida a entrega principal, não o steer');
});

test('"Enviar agora" não espera a resposta em voo: interrupt com retomada no mesmo turno', async (t) => {
  /* O 2.2.7 só entrega o steer "antes da próxima chamada do modelo"; numa
     resposta só de texto, isso era depois do fim dela (revisão do Lucas,
     2026-12-04). A resposta longa aqui leva 5 s; o steer responde antes. */
  const serve = await createFakeOpencodeServe({password: PASSWORD, turnDelayMs: 5000});
  t.after(() => serve.close());
  const {adapter, events, deliveries} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'primeira'});
  await waitFor(events, (item) => item.type === 'turn_start', 'turno principal');
  const mainRun = events.find((item) => item.type === 'turn_start').runId;
  const started = performance.now();
  await adapter.send({id: 'u2', text: 'mude', delivery: 'steer'});
  const interrupt = serve.requests.find((item) => item.url.includes('/interrupt'));
  assert.ok(interrupt && /[?&]resume=true\b/.test(interrupt.url), 'o steer aceito pede interrupt com retomada');
  await waitFor(events, (item) => item.type === 'turn_end', 'fim do turno');
  assert.ok(performance.now() - started < 2000, 'a resposta ao steer não esperou a resposta longa');
  const end = events.find((item) => item.type === 'turn_end');
  assert.equal(end.cancelled, false, 'o eco do interrupt não fechou o turno como interrompido');
  assert.equal(events.filter((item) => item.type === 'turn_start').length, 1, 'steer não reabre o turno');
  assert.ok(events.filter((item) => item.type === 'message_end' || item.type === 'turn_end').every((item) => item.runId === mainRun), 'eventos seguem no MESMO runId');
  assert.deepEqual(deliveries, [{id: 'u1', status: 'accepted'}, {id: 'u2', status: 'accepted'}, {id: 'u1', status: 'settled'}]);
});

test('"Enviar agora" sem nada a retomar: o vigia fecha o turno', async () => {
  const {RESUME_WATCH_MS, watchResume} = require('../src/agents/opencode-steer-now.cjs');
  assert.ok(RESUME_WATCH_MS >= 2000, 'o vigia dá folga para o provedor responder');
  const settled = [];
  const adapter = {client: {}, turn: {id: 'u1'}, resumeWatch: null, settleTurn(end) { settled.push(end); this.turn = null; }};
  watchResume(adapter, 20);
  await new Promise((resolve) => setTimeout(resolve, 60)); // espera fixa: o vigia de 20 ms
  assert.deepEqual(settled, [{cancelled: true}], 'sem retomada, o turno fecha como interrompido');
  const other = {client: {}, turn: {id: 'u2'}, resumeWatch: null, settleTurn(end) { settled.push(end); }};
  watchResume(other, 20);
  other.turn = {id: 'u3'};
  await new Promise((resolve) => setTimeout(resolve, 60)); // espera fixa: o vigia de 20 ms
  assert.equal(settled.length, 1, 'um turno novo não é fechado pelo vigia do anterior');
});

test('erro imediato do provedor chega DEPOIS do turn_start e abre o diário (#89)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, failTurn: 'free-tier', turnDelayMs: 5});
  t.after(() => serve.close());
  const delayed = [];
  const {adapter, events} = createHarness(serve, {
    persistDelivery: async (patch) => { await new Promise((resolve) => setTimeout(resolve, 100)); delayed.push(patch); },
  });
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'oi'});
  await waitFor(events, (item) => item.type === 'turn_end', 'fim com erro');
  const order = events.filter((item) => ['turn_start', 'error', 'turn_end'].includes(item.type)).map((item) => item.type);
  assert.deepEqual(order, ['turn_start', 'error', 'turn_end']);
  assert.equal(events.find((item) => item.type === 'error').fatal, false);
  assert.equal(adapter.snapshot().busy, false);
});


test('stop cancela a subida pendente em vez de deixar a coluna em Chamando', async () => {
  /* Regressão do send-offline-ui: cancelar enquanto o servidor sobe precisa
     rejeitar o connect pendente; só limpar `live.bridge` deixava a janela
     presa em "Chamando o tutor…". */
  let rejectAcquire;
  let cancelCalls = 0;
  const adapter = new OpenCodeAdapter({conversationId: 'conv-cancel', sessionId: '', directory: '/tmp/mesa-ws/conv-cancel',
    acquire: () => new Promise((_resolve, reject) => { rejectAcquire = reject; }),
    cancelAcquire: () => { cancelCalls += 1; rejectAcquire?.(Error('subida cancelada')); },
    readVersion: fakeReadVersion, log: () => {}});
  const connecting = adapter.connect();
  await new Promise((resolve) => setTimeout(resolve, 20));
  adapter.stop();
  await assert.rejects(connecting, /subida cancelada/);
  assert.equal(cancelCalls, 1);
});

test('a sessão temporária é apagada com a pasta na query; 404 vira log, não sucesso (#93)', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  const logs = [];
  const {adapter} = createHarness(serve, {deleteSessionOnStop: true, log: (_area, line) => logs.push(line)});
  await adapter.connect();
  const id = adapter.sessionId;
  logs.length = 0; /* o connect registra o MCP (#55); o teste mede só a exclusão */
  assert.ok(serve.sessions.has(id));
  await adapter.stop();
  const deleted = serve.requests.find((item) => item.method === 'DELETE');
  assert.equal(deleted.url, `/api/session/${encodeURIComponent(id)}?location%5Bdirectory%5D=%2Ftmp%2Fmesa-ws%2Fconv-1`,
    'sem a pasta na query o 2.2.4 responde 404 e a sessão fica');
  assert.equal(serve.sessions.has(id), false, 'a sessão temporária some do servidor');
  assert.deepEqual(logs, [], 'a exclusão que deu certo não escreve log');

  const failures = [];
  const failing = new OpenCodeAdapter({conversationId: 'conv-404', sessionId: 'ses_404', directory: '/tmp/mesa-ws/conv-404',
    acquire: async () => { throw Error('não deveria conectar'); }, deleteSessionOnStop: true, log: (_area, line) => failures.push(line)});
  failing.client = {request: async () => ({ok: false, status: 404, payload: null, text: ''})};
  await failing.deleteTemporarySession();
  assert.equal(failures.length, 1, 'a recusa é registrada');
  assert.match(failures[0], /ses_404.*HTTP 404/);
});

/* Revisão do release: o lease ficava gravado depois da falha, e o segundo
   connect voltava cedo, "online" sobre uma sessão que nunca existiu. */
test('connect depois de falha ao criar a sessão tenta de novo e fica de fato conectado', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  let failures = 1;
  const failingFetch = async (url, init) => {
    if (failures > 0 && init?.method === 'POST' && new URL(url).pathname === '/api/session') {
      failures -= 1;
      return new Response(JSON.stringify({error: 'indisponível'}), {status: 500, headers: {'content-type': 'application/json'}});
    }
    return fetch(url, init);
  };
  const {adapter, events} = createHarness(serve, {fetch: failingFetch});
  t.after(() => adapter.stop());
  await assert.rejects(adapter.connect());
  await adapter.connect();
  assert.ok(events.some((event) => event.type === 'init' && event.sessionId));
  assert.ok(serve.requests.filter((item) => item.method === 'POST' && item.url === '/api/session').length >= 1);
});

/* `stop()` no meio do `bind()` invalida a ligação em voo: quando o `acquire`
   resolve (a subida segue para outra conversa), nada é instalado e nenhuma
   sessão é aberta. É geração, não flag: o adaptador religa depois (#57). */
test('stop invalida o bind pendente e o adaptador religa depois', async (t) => {
  let releaseAcquire;
  let cancelCalls = 0;
  const adapter = new OpenCodeAdapter({conversationId: 'conv-stale', sessionId: '', directory: '/tmp/mesa-ws/conv-stale',
    acquire: () => new Promise((resolve) => { releaseAcquire = resolve; }),
    /* Servidor dividido: cancelar aqui não aborta, a subida segue para outra conversa. */
    cancelAcquire: () => { cancelCalls += 1; },
    readVersion: fakeReadVersion, log: () => {}});
  const connecting = adapter.connect().then(() => ({ok: true}), (error) => ({error}));
  await new Promise((resolve) => setTimeout(resolve, 20));
  adapter.stop();
  assert.equal(cancelCalls, 1);
  releaseAcquire({baseUrl: 'http://127.0.0.1:9', password: 'x', binary: '/fake/opencode'});
  const outcome = await connecting;
  assert.equal(outcome.error?.notSent, true, 'o bind parado rejeita como cancelado');
  assert.equal(adapter.lease, null, 'nada instalado');
  assert.equal(adapter.client, null, 'nada instalado');
  assert.equal(adapter.sessionId, '', 'nenhum ses_ adotado');
  const serve = await createFakeOpencodeServe({password: PASSWORD});
  t.after(() => serve.close());
  t.after(() => adapter.stop());
  adapter.options.acquire = async () => ({baseUrl: serve.url, password: PASSWORD, binary: '/fake/opencode'});
  await adapter.connect();
  assert.ok(serve.sessions.has(adapter.sessionId), 'depois do stop o adaptador volta a ligar');
  assert.equal(serve.requests.filter((item) => item.method === 'POST' && item.url === '/api/session').length, 1,
    'nenhuma sessão foi aberta pelo bind parado');
});

/* O eco `session.execution.interrupted` do turno cancelado não fecha o turno
   novo: o `cancel()` já liquidou a entrega pelo HTTP e o evento do SSE chega
   depois, sem identificador de turno (#57). */
test('eco atrasado do interrupt não fecha o turno novo, e o interrupt de verdade fecha', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, turnDelayMs: 60000});
  t.after(() => serve.close());
  const {adapter, events, deliveries} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'primeira'});
  await adapter.cancel();
  await waitFor(events, (item) => item.type === 'turn_end', 'fim do turno cancelado');
  /* Eco perdido no caminho: o evento nunca veio pelo SSE (a conta segue
     devendo um eco, sem pendurar nada). */
  adapter.closeStream();
  await adapter.send({id: 'u2', text: 'segunda'});
  /* O fechamento acima zera a conta; o eco a dever é o do cenário. */
  adapter.turnGuard.noteInterrupt();
  assert.equal(adapter.snapshot().busy, true, 'o turno novo está em voo');
  const endsBefore = events.filter((item) => item.type === 'turn_end').length;
  /* O eco atrasado do turno antigo chega com o turno novo em voo. */
  adapter.receive('execution', {status: 'interrupted'});
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(events.filter((item) => item.type === 'turn_end').length, endsBefore, 'o eco não fecha o turno novo');
  assert.equal(adapter.snapshot().busy, true, 'o turno novo segue em voo');
  assert.deepEqual(deliveries.map((item) => item.status), ['accepted', 'settled', 'accepted'],
    'a entrega nova não é marcada como settled');
  /* E o interrupt de verdade (sem eco pendente) continua fechando o turno. */
  adapter.receive('execution', {status: 'interrupted'});
  const end = await waitFor(events, (item) => item.type === 'turn_end' && events.filter((e) => e.type === 'turn_end').length > endsBefore, 'fim do turno novo');
  assert.equal(end.cancelled, true);
  assert.deepEqual(deliveries.map((item) => item.status), ['accepted', 'settled', 'accepted', 'settled']);
});

test('eco que chega antes da resposta do interrupt não fica devendo', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, turnDelayMs: 60000});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  await adapter.send({id: 'u1', text: 'primeira'});
  adapter.receive('execution', {status: 'interrupted'});
  await adapter.cancel();
  assert.equal(adapter.turnGuard.interruptEchoes, 0, 'o eco já fechou o turno');
  const ends = events.filter((item) => item.type === 'turn_end').length;
  assert.equal(ends, 1);
});

/* Regressão do model-indicator-fit-ui: o Parar pode chegar antes de o prompt
   ser aceito (o botão nasce com o `busy` otimista). Sem esperar o envio, o
   interrupt não acha turno e o prompt seguinte abre o turno de novo — Parar
   perdido. */
test('Parar durante o envio espera o aceite e interrompe o turno', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, turnDelayMs: 60000});
  t.after(() => serve.close());
  const {adapter, events} = createHarness(serve);
  t.after(() => adapter.stop());
  const sending = adapter.send({id: 'u-race', text: 'pergunta imediata'});
  const stopped = await adapter.cancel();
  assert.deepEqual(stopped, {aborted: true}, 'o Parar vale mesmo antes do aceite');
  await sending;
  await waitFor(events, (item) => item.type === 'turn_end' && item.cancelled === true, 'turn_end cancelado');
  assert.equal(adapter.snapshot().busy, false, 'a coluna volta ao convite, não fica presa em Parar');
});
