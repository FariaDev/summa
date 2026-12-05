/* `ver_progresso`: só o que o app conta do Caderno. O serviço recorta pela
   sessão, a ponte entrega pela rota `/progress` e os dois motores usam o mesmo
   texto. O disco é um runtime temporário de verdade. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {progressText} from '../src/extensions/summa-progresso/guide.mjs';
import {viewProgress} from '../src/extensions/summa-progresso/client.mjs';
import {progressTool, mesaTools} from '../src/extensions/summa-mcp/tools.mjs';
import {message} from '../src/i18n.mjs';
import {createActivityBridge} from '../activity-bridge.cjs';
import {createStudyServices} from '../src/study-data/services.cjs';

const require = createRequire(import.meta.url);
const review = require('../review.cjs');

test('o texto do progresso traz contagens e fontes, e nunca um nível de domínio', () => {
  assert.equal(progressText({due: 0, active: 0, inactive: 0, items: []}), 'O Caderno está vazio: nenhum item guardado ainda.');
  const text = progressText({due: 2, active: 5, inactive: 1, items: [{question: 'O que é\n uma base?', name: 'A.pdf', page: 3}, {question: 'Sem fonte', name: '', page: 0}]});
  assert.equal(text, 'Caderno: 2 para revisar agora, 5 ativos, 1 inativos.\nVencidos há mais tempo:\n- O que é uma base? (A.pdf, p. 3)\n- Sem fonte');
  assert.doesNotMatch(text, /domín|nível/i);
});

test('o serviço conta o Caderno da sessão, limita a cinco perguntas e recusa sessão trocada', () => {
  const runtime = mkdtempSync(join(tmpdir(), 'summa-progresso-'));
  const course = join(runtime, 'curso');
  mkdirSync(course);
  const pdf = join(course, 'A.pdf');
  writeFileSync(pdf, 'x');
  try {
    for (let n = 1; n <= 7; n++) {
      review.reviewSave(runtime, {courseId: 'curso', mode: 'add', item: {question: `Pergunta ${n} ${'q'.repeat(300)}`, attempt: 'a', solution: 's', difficulty: '', ref: {name: 'A.pdf', page: n, path: pdf}}});
    }
    const services = createStudyServices({
      runtime: () => runtime,
      courses: () => [{id: 'curso', name: 'Curso', path: course}],
      scope: () => ({courseId: 'curso', conversation: 'sessao', freeSessionId: ''}),
      allowed: () => new Set([pdf]),
      persist() {},
    });
    const result = services.progressSummary(null);
    assert.equal(result.active, 7);
    assert.equal(result.inactive, 0);
    assert.equal(result.due, 7);
    assert.equal(result.items.length, 5);
    assert.ok(result.items.every((item) => item.question.length <= 160 && item.name === 'A.pdf' && item.page >= 1));
    assert.throws(() => services.progressSummary({courseId: 'outra'}), /err\.progress\.sessionChanged/);
  } finally {
    rmSync(runtime, {recursive: true, force: true});
  }
});

test('ponte de atividades: /progress entrega o resumo com o escopo da concessão', async () => {
  const granted = [];
  const bridge = createActivityBridge({
    publish: async () => ({id: 'a', version: 1, title: 't'}),
    progressSummary: async (scope) => {
      granted.push(scope);
      return {due: 1, active: 2, inactive: 0, items: [{question: 'P', name: 'A.pdf', page: 2}]};
    },
  });
  await bridge.start();
  try {
    const grant = bridge.grant({courseId: 'curso', conversationId: 'sessao', generation: 1});
    const response = await fetch(grant.url.replace(/\/activity$/, '/progress'), {method: 'POST', headers: {'content-type': 'application/json', 'x-mesa-token': grant.token}, body: '{}'});
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {progress: true, due: 1, active: 2, inactive: 0, items: [{question: 'P', name: 'A.pdf', page: 2}]});
    assert.equal(granted[0].courseId, 'curso');
    const refused = await fetch(grant.url.replace(/\/activity$/, '/progress'), {method: 'POST', headers: {'content-type': 'application/json', 'x-mesa-token': 'errado'}, body: '{}'});
    assert.notEqual(refused.status, 200);
    assert.deepEqual(await viewProgress(grant), {due: 1, active: 2, inactive: 0, items: [{question: 'P', name: 'A.pdf', page: 2}]});
  } finally {
    await bridge.close();
  }
});

test('MCP do OpenCode: ver_progresso lê pela ponte, erra sem ponte e some do chat lateral', async () => {
  const grant = {url: 'http://127.0.0.1:9/activity', token: 't'};
  const tool = progressTool({grant, view: async (received) => {
    assert.equal(received, grant);
    return {due: 1, active: 1, inactive: 0, items: []};
  }});
  assert.equal(tool.name, 'ver_progresso');
  assert.deepEqual(tool.inputSchema.properties, {});
  assert.match((await tool.call({})).content[0].text, /Caderno: 1 para revisar agora/);
  await assert.rejects(viewProgress(null), /disponível nesta sessão/);
  const failing = progressTool({grant, view: async () => { throw Error('boom'); }});
  assert.equal((await failing.call({})).isError, true);
  const main = mesaTools({LEARNING_DESK_ACTIVITY_BRIDGE: JSON.stringify(grant)});
  assert.equal(main.some((entry) => entry.name === 'ver_progresso'), true);
  const side = mesaTools({LEARNING_DESK_ACTIVITY_BRIDGE: JSON.stringify(grant), LEARNING_DESK_PDF_ONLY: '1'});
  assert.equal(side.some((entry) => entry.name === 'ver_progresso'), false);
});

test('MCP do Claude: ver_progresso chama o serviço da sessão e só entra com o callback', async () => {
  const {createStudyToolsServer} = require('../src/agents/study-tools.cjs');
  async function run(viewProgress, call) {
    const server = await createStudyToolsServer({viewProgress});
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({name: 'teste', version: '1.0.0'});
    await server.instance.connect(b);
    await client.connect(a);
    try { return await call(client); } finally { await client.close(); await server.instance.close(); }
  }
  const names = await run(null, async (client) => (await client.listTools()).tools.map((tool) => tool.name));
  assert.equal(names.includes('ver_progresso'), false);
  const result = await run(async () => ({due: 3, active: 4, inactive: 0, items: []}), async (client) => {
    assert.equal((await client.listTools()).tools.find((tool) => tool.name === 'ver_progresso').annotations.readOnlyHint, true);
    return client.callTool({name: 'ver_progresso', arguments: {}});
  });
  assert.match(result.content[0].text, /Caderno: 3 para revisar agora, 4 ativos/);
  const failed = await run(async () => { throw Error(message('err.progress.sessionChanged')); }, (client) => client.callTool({name: 'ver_progresso', arguments: {}}));
  assert.equal(failed.isError, true);
  assert.match(failed.content[0].text, /sessão mudou/);
});
