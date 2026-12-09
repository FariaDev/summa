// Motor do tutor que saiu do main.cjs (#43 fase 2), com um estado vivo falso.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fakeEngineLauncher} from './fake-executable.mjs';
import {createFakeOpencodeServe} from './fake-opencode.mjs';

const require = createRequire(import.meta.url);
const {createTutorEngineHost} = require('../tutor-engine-host.cjs');
const {createOpenCodeTutorHost} = require('../opencode-tutor-host.cjs');
const prompts = require('../src/agents/desk-prompts.cjs');

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-engine-'));
after(() => fs.rmSync(runtime, {recursive: true, force: true}));

/** Estado vivo mínimo, no formato do `live` do main. */
function fakeLive(overrides = {}) {
  return {config: {piPath: '', claudePath: '', vaultPath: ''}, session: path.join(runtime, 'pi-1.jsonl'), courseId: 'calc',
    course: '', bridge: null, state: {}, languageHost: {tutor: () => 'pt-BR'}, ...overrides};
}
const deskDir = path.resolve(import.meta.dirname, '..');

test('o motor padrão do release é OpenCode sem consultar a configuração dos binários', () => {
  const live = fakeLive();
  Object.defineProperty(live.config, 'claudePath', {get: () => assert.fail('a escolha não descobre binários')});
  const host = createTutorEngineHost({live, runtime, deskDir, TEST_MODE: false, FREE_ID: 'mesa-free'});
  assert.equal(host.defaultEngine(), 'opencode');
  assert.match(path.basename(host.resumeSession('', 'calc')), /^opencode-/);
});

test('o motor padrão em teste respeita o Claude visível e detectado', () => {
  const env = {LEARNING_DESK_VISIBLE_ENGINES: 'claude,opencode', LEARNING_DESK_CLAUDE: path.join(deskDir, 'tests', 'fixtures', 'claude-sdk-fake.mjs')};
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: true, FREE_ID: 'mesa-free'});
    assert.equal(host.defaultEngine(), 'claude');
    process.env.LEARNING_DESK_VISIBLE_ENGINES = 'opencode';
    assert.equal(host.defaultEngine(), 'opencode');
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('engine trata descritor Claude gerenciado como Claude mesmo sem o arquivo', () => {
  const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: false, FREE_ID: 'mesa-free'});
  assert.equal(host.engine(path.join(runtime, 'claude-12345678-1234-1234-1234-123456789abc.json')), 'claude');
  assert.equal(host.engine(), 'pi');
});

test('claudeProfile fica vazio na aba Livre e usa os templates numa matéria', () => {
  const live = fakeLive({courseId: 'mesa-free'});
  const host = createTutorEngineHost({live, runtime, deskDir, TEST_MODE: false, FREE_ID: 'mesa-free'});
  assert.deepEqual(host.claudeProfile(), []);
  live.courseId = 'calc';
  assert.deepEqual(host.claudeProfile().map((entry) => entry.name), ['TUTOR.md', 'LEARNER.md']);
});

test('prepareClaudeSide recusa descritor de outra matéria e cria o workspace do próprio', () => {
  const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: false, FREE_ID: 'mesa-free'});
  assert.throws(() => host.prepareClaudeSide({id: 'x', courseId: 'outra'}), /wrongCourse|Claude/);
  const prepared = host.prepareClaudeSide({id: 'lado', courseId: 'calc'});
  assert.equal(prepared.cwd, path.join(runtime, 'claude-workspaces', 'lado'));
  assert.ok(fs.statSync(prepared.cwd).isDirectory());
  assert.equal(typeof prepared.systemPrompt, 'string');
});

test('fora dos testes não há SDK simulado nem detector injetado', () => {
  const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: false, FREE_ID: 'mesa-free'});
  assert.equal(host.testClaudeSdkLoader(), undefined);
  assert.equal(host.claudeDetector(), undefined);
});

test('OpenCode (#57): o nome gerenciado diz o motor e o preparo usa a pasta e o prompt próprios', () => {
  const conversations = require('../src/agents/conversations.cjs');
  const {parseMessage} = require('../src/i18n.mjs');
  const live = fakeLive({languageHost: {tutor: () => 'pt-BR'}});
  const host = createTutorEngineHost({live, runtime, deskDir, TEST_MODE: false, FREE_ID: 'mesa-free'});
  assert.equal(host.engine(path.join(runtime, 'opencode-12345678-1234-1234-1234-123456789abc.json')), 'opencode');
  assert.equal(host.isNative('opencode'), true);
  assert.equal(host.isNative('pi'), false);
  live.session = conversations.createNativeConversation({runtime, courseId: 'calc', engine: 'opencode'});
  live.course = path.join(runtime, 'Courses', 'calc');
  fs.mkdirSync(live.course, {recursive: true});
  const prepared = host.prepareOpenCode();
  assert.equal(prepared.cwd, path.join(runtime, 'opencode-workspaces', prepared.record.id));
  assert.equal(prepared.workspaceRoots, undefined, 'sem W/jaula no Claude (#91)');
  assert.ok(fs.statSync(prepared.cwd).isDirectory());
  assert.match(prepared.systemPrompt(), /ferramenta geogebra/);
  assert.equal(host.conversationData({messages: false}).engine, 'opencode');
  live.courseId = 'outra';
  assert.throws(() => host.prepareOpenCode(), (error) => parseMessage(error.message)?.key === 'err.opencode.wrongCourse');
});

test('nos testes de janela o OpenCode só vem do LEARNING_DESK_OPENCODE (nunca o do usuário)', () => {
  const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: true, FREE_ID: 'mesa-free'});
  const before = process.env.LEARNING_DESK_OPENCODE;
  try {
    delete process.env.LEARNING_DESK_OPENCODE;
    assert.equal(host.openCodeBinary(), '');
    process.env.LEARNING_DESK_OPENCODE = path.join(deskDir, 'tests', 'fake-opencode.mjs');
    assert.equal(host.openCodeBinary(), process.env.LEARNING_DESK_OPENCODE);
  } finally {
    if (before === undefined) delete process.env.LEARNING_DESK_OPENCODE; else process.env.LEARNING_DESK_OPENCODE = before;
  }
});

test('a próxima mensagem do mesmo OpenCode recebe a regra atual da busca na web', async (t) => {
  const conversations = require('../src/agents/conversations.cjs');
  const servers = [];
  const live = fakeLive({courseId: 'mesa-free',
    session: conversations.createNativeConversation({runtime, courseId: 'mesa-free', engine: 'opencode'}),
    languageHost: {tutor: () => 'pt-BR', tutorLanguage: () => 'pt-BR'}, activityBridge: {grant: () => null}});
  const {prepareOpenCode} = createTutorEngineHost({live, runtime, deskDir, TEST_MODE: false, FREE_ID: 'mesa-free'});
  const host = createOpenCodeTutorHost({live, runtime, prepareOpenCode, ggbBridge: () => '', appendLog: () => {},
    captureActivityScope: () => ({}), openCodeBinary: () => '/fake/opencode', readVersion: async () => '2.3.2',
    createOwner: ({settingsPrint}) => ({acquire: async () => {
      const print = settingsPrint();
      if (servers.at(-1)?.print !== print) servers.push({print, serve: await createFakeOpencodeServe({password: 'test'})});
      return {baseUrl: servers.at(-1).serve.url, password: 'test', binary: '/fake/opencode'};
    }})});
  const {adapter} = host.connect();
  t.after(async () => {
    await adapter.stop();
    await Promise.all(servers.map(({serve}) => serve.close()));
  });
  await adapter.connect();
  const sessionId = adapter.sessionId;
  const rule = /A busca na web está ligada \(websearch\)/;
  const instructions = () => [...servers.at(-1).serve.sessions.get(sessionId).instructions.values()].join('');
  assert.doesNotMatch(instructions(), rule);

  for (const enabled of [true, false]) {
    live.state = {webSearch: enabled};
    await adapter.send({id: `web-${enabled}`, text: 'Qual é a derivada de x²?'});
    const {requests} = servers.at(-1).serve;
    const publish = requests.findIndex(({method, url}) => method === 'PUT' && url.includes(`/${sessionId}/instructions/entries/`));
    const send = requests.findIndex(({method, url}) => method === 'POST' && url === `/api/session/${sessionId}/prompt`);
    assert.ok(publish >= 0 && send > publish, 'publica as instruções antes do envio no mesmo ses_');
    assert.equal(rule.test(instructions()), enabled, `regra websearch na próxima mensagem (webSearch=${enabled})`);
  }
  assert.equal(servers.length, 3);
});

test('A4/B2: o lateral OpenCode não leva ofertas; a Livre não oferece propor_revisao nos dois motores nativos', () => {
  const conversations = require('../src/agents/conversations.cjs');
  const live = fakeLive({courseId: 'mesa-free'});
  const host = createTutorEngineHost({live, runtime, deskDir, TEST_MODE: false, FREE_ID: 'mesa-free'});
  live.session = conversations.createNativeConversation({runtime, courseId: 'mesa-free', engine: 'opencode'});
  const free = host.prepareOpenCode();
  assert.doesNotMatch(free.systemPrompt(), /propor_revisao/, 'Livre: sem caderno, sem oferta de revisão');
  const side = host.prepareOpenCodeSide({id: 'lado-oc', courseId: 'mesa-free'});
  assert.equal(side.systemPrompt.includes(prompts.mainSessionPrompt({pdf: false})), false, 'lateral: sem as ofertas da principal');
  assert.doesNotMatch(side.systemPrompt, /ferramenta geogebra|ver_figura|um quadro/, 'lateral: só ler_pdf existe');
  assert.match(side.systemPrompt, /Este chat lateral só lê e busca nos PDFs/);
  live.courseId = 'calc';
  live.session = conversations.createNativeConversation({runtime, courseId: 'calc', engine: 'opencode'});
  assert.match(host.prepareOpenCode().systemPrompt(), /propor_revisao/, 'matéria: revisão continua oferecida');
  live.courseId = 'mesa-free';
  live.session = conversations.createNativeConversation({runtime, courseId: 'mesa-free', engine: 'claude'});
  assert.doesNotMatch(host.prepareClaude().systemPrompt, /propor_revisao/);
  live.courseId = 'calc';
  live.session = conversations.createNativeConversation({runtime, courseId: 'calc', engine: 'claude'});
  assert.match(host.prepareClaude().systemPrompt, /propor_revisao/);
});

test('resumeSession no release só OpenCode começa uma sessão nova, sem tocar o Pi antigo (#release OpenCode)', () => {
  const before = process.env.LEARNING_DESK_OPENCODE;
  const beforePath = process.env.PATH;
  const empty = path.join(runtime, 'pi-vazio.jsonl');
  const withHistory = path.join(runtime, 'pi-com-historico.jsonl');
  fs.writeFileSync(empty, '');
  fs.writeFileSync(withHistory, `${JSON.stringify({type: 'message', message: {role: 'user', content: 'oi'}})}\n`);
  try {
    process.env.LEARNING_DESK_OPENCODE = path.join(deskDir, 'tests', 'fake-opencode.mjs');
    process.env.PATH = path.dirname(process.execPath);
    const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: true, FREE_ID: 'mesa-free'});
    const next = host.resumeSession(empty, 'calc');
    assert.match(path.basename(next), /^opencode-[0-9a-f-]{36}\.json$/, 'o marcador vazio vira o motor visível');
    assert.equal(fs.readFileSync(empty, 'utf8'), '', 'o arquivo antigo não é tocado');
    assert.match(path.basename(host.resumeSession(withHistory, 'calc')), /^opencode-[0-9a-f-]{36}\.json$/, 'a sessão Pi antiga abre nova no OpenCode');
    assert.equal(fs.readFileSync(withHistory, 'utf8'), `${JSON.stringify({type: 'message', message: {role: 'user', content: 'oi'}})}\n`, 'o histórico antigo continua no disco');
  } finally {
    if (before === undefined) delete process.env.LEARNING_DESK_OPENCODE; else process.env.LEARNING_DESK_OPENCODE = before;
    process.env.PATH = beforePath;
  }
});

test('sessão Pi antiga sem Pi mostra o histórico em somente leitura (#93)', () => {
  const file = path.join(runtime, 'pi-antigo-sem-motor.jsonl');
  const raw = [
    {type: 'message', message: {role: 'user', content: [{type: 'text', text: 'pergunta antiga'}]}},
    {type: 'message', message: {role: 'assistant', content: [{type: 'text', text: 'resposta antiga'}]}},
  ].map((entry) => JSON.stringify(entry)).join('\n') + '\n';
  fs.writeFileSync(file, raw);
  const host = createTutorEngineHost({live: fakeLive({session: file}), runtime, deskDir, TEST_MODE: true, FREE_ID: 'mesa-free'});
  const data = host.conversationData();
  assert.equal(data.engine, 'pi');
  assert.deepEqual(data.visibleEngines, host.visibleEngines(), 'a vista vai no payload de toda conversa');
  assert.deepEqual(data.messages.map((message) => [message.role, message.content[0].text]), [['user', 'pergunta antiga'], ['assistant', 'resposta antiga']]);
  assert.equal(fs.readFileSync(file, 'utf8'), raw, 'o JSONL nunca é tocado');
  assert.equal(host.conversationData({messages: false}).messages, undefined, 'a leitura pesada só quando pedida');
});

test('legacyHistory conta as linhas ilegíveis que ficaram de fora (#87)', () => {
  const file = path.join(runtime, 'pi-parcial.jsonl');
  fs.writeFileSync(file, `{\n${JSON.stringify({type: 'message', message: {role: 'user', content: 'oi'}})}\n`);
  const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: true, FREE_ID: 'mesa-free'});
  const stats = {};
  assert.deepEqual(host.legacyHistory(file, stats).map((message) => message.content[0].text), ['oi']);
  assert.equal(stats.skippedLines, 1);
  assert.equal(host.legacyHistory(file).length, 1, 'sem stats continua devolvendo só as mensagens');
});

test('legacyHistory ignora cabeçalho, ferramenta e raciocínio; só conta ilegível e mídia perdida (#87)', () => {
  const now = Date.now();
  const file = path.join(runtime, 'pi-realista.jsonl');
  fs.writeFileSync(file, [
    JSON.stringify({type: 'session', sessionId: 'abc', model: 'x'}),
    JSON.stringify({type: 'message', message: {role: 'user', content: 'oi'}}),
    JSON.stringify({type: 'message', message: {role: 'assistant', content: [{type: 'thinking', thinking: 'hmm'}, {type: 'toolCall', id: 'c1', name: 'buscar', arguments: {}}], timestamp: now}}),
    JSON.stringify({type: 'message', message: {role: 'toolResult', toolCallId: 'c1', toolName: 'buscar', isError: false, content: [{type: 'text', text: 'achado'}], timestamp: now}}),
    JSON.stringify({type: 'message', message: {role: 'assistant', content: [{type: 'text', text: 'resposta'}]}}),
  ].join('\n') + '\n');
  const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: true, FREE_ID: 'mesa-free'});
  const stats = {};
  assert.deepEqual(host.legacyHistory(file, stats).map((message) => message.content[0].text), ['oi', 'resposta']);
  assert.equal(stats.skippedLines || 0, 0, 'cabeçalho, ferramenta e raciocínio existem em toda conversa e não disparam o aviso');

  const lossy = path.join(runtime, 'pi-com-perda.jsonl');
  fs.writeFileSync(lossy, [
    '{linha quebrada',
    JSON.stringify({type: 'message', message: {role: 'user', content: 'oi'}}),
    JSON.stringify({type: 'message', message: {role: 'user', content: [{type: 'image', data: 'aGVsbG8='}]}}),
  ].join('\n') + '\n');
  const lossyStats = {};
  assert.deepEqual(host.legacyHistory(lossy, lossyStats).map((message) => message.content[0].text), ['oi']);
  assert.equal(lossyStats.skippedLines, 2, 'JSON ilegível e fala com imagem entram no aviso');
});

/* #87: a passagem entra na criação pela mesma função de sessão nova e o
   `sessionInfo` devolve a linhagem para a lista. */
test('newSessionPath grava a passagem no destino e sessionInfo devolve origin', () => {
  const conversations = require('../src/agents/conversations.cjs');
  const live = fakeLive();
  const host = createTutorEngineHost({live, runtime, deskDir, TEST_MODE: true, FREE_ID: 'mesa-free'});
  const source = conversations.createNativeConversation({runtime, courseId: 'calc', engine: 'opencode'});
  const before = fs.readFileSync(source, 'utf8');
  const target = host.newSessionPath('calc', 'opencode', {
    importedTranscript: 'Matéria: Cálculo\nQuestão: Lista 3',
    origin: {session: source, engine: 'opencode'},
    handoff: {kind: 'digest', bytes: 94, createdAt: 1700000000000},
  });
  const record = conversations.readNativeConversation(target, {runtime});
  assert.equal(record.importedTranscript, 'Matéria: Cálculo\nQuestão: Lista 3');
  assert.deepEqual(record.origin, {session: source, engine: 'opencode'});
  assert.deepEqual(host.sessionInfo(target).origin, {session: source, engine: 'opencode'});
  assert.equal(fs.readFileSync(source, 'utf8'), before, 'a origem segue intacta');
});

/* #76: a sessão OpenCode nova prefere o padrão marcado, depois o último modelo
   e esforço usados; sem os dois, deixa o padrão do OpenCode. O Claude não muda. */
test('sessão nova OpenCode usa o último modelo e esforço quando não há padrão (#76)', () => {
  const conversations = require('../src/agents/conversations.cjs');
  const live = fakeLive({state: {modelLast: {provider: 'opencode', id: 'deepseek-v4.1-flash-free', effort: 'high'}}});
  const host = createTutorEngineHost({live, runtime, deskDir, TEST_MODE: true, FREE_ID: 'mesa-free'});
  assert.deepEqual(host.openCodeDefault(), {model: 'opencode/deepseek-v4.1-flash-free', effort: 'high'}, 'o livro usa o mesmo padrão do tutor');
  const last = conversations.readNativeConversation(host.newSessionPath('calc', 'opencode'), {runtime});
  assert.equal(last.engine, 'opencode');
  assert.equal(last.model, 'opencode/deepseek-v4.1-flash-free');
  assert.equal(last.effort, 'high');
  live.state = {...live.state, modelDefault: {provider: 'opencode', id: 'gpt-5.5', effort: 'low'}};
  const marked = conversations.readNativeConversation(host.newSessionPath('calc', 'opencode'), {runtime});
  assert.equal(marked.model, 'opencode/gpt-5.5', 'o padrão marcado manda mesmo com um último guardado');
  assert.equal(marked.effort, 'low');
  live.state = {};
  const plain = conversations.readNativeConversation(host.newSessionPath('calc', 'opencode'), {runtime});
  assert.equal('model' in plain, false, 'sem padrão nem último, a sessão abre no padrão do OpenCode');
  live.state = {modelLast: {provider: 'opencode', id: 'deepseek-v4.1-flash-free', effort: 'high'}};
  const beforeVisible = process.env.LEARNING_DESK_VISIBLE_ENGINES;
  try {
    process.env.LEARNING_DESK_VISIBLE_ENGINES = 'claude,opencode';
    const claude = conversations.readNativeConversation(host.newSessionPath('calc', 'claude'), {runtime});
    assert.equal(claude.engine, 'claude');
    assert.equal('model' in claude, false, 'o Claude Code não herda o último modelo do OpenCode');
  } finally {
    if (beforeVisible === undefined) delete process.env.LEARNING_DESK_VISIBLE_ENGINES; else process.env.LEARNING_DESK_VISIBLE_ENGINES = beforeVisible;
  }
});

/* Corte do tail exatamente no início de uma linha: nenhuma linha se perde e
   nenhum corte falso é contado (antes, a primeira linha inteira caía e o aviso
   somava um corte que não houve). O ajuste vai no conteúdo da ÚLTIMA linha: o
   prefixo fica parado e o ponto de corte passeia até alinhar. */
test('legacyHistory com tail alinhado no início da linha mantém tudo sem corte', () => {
  const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: true, FREE_ID: 'mesa-free'});
  const CAP = 200000;
  const line = (role, text) => `${JSON.stringify({type: 'message', message: {role, content: text}})}\n`;
  const first = line('user', 'PRIMEIRA-LINHA-INTEIRA');
  const fixed = line('user', 'linha do meio');
  const repeats = Math.ceil(CAP / Buffer.byteLength(fixed)) + 1;
  const head = first + fixed.repeat(repeats);
  let picked = '';
  for (let pad = 0; pad < Buffer.byteLength(fixed) * 2 + 10; pad++) {
    const candidate = head + line('user', `FIM-${'Z'.repeat(pad)}`);
    const cut = Buffer.byteLength(candidate) - CAP;
    if (cut > 0 && Buffer.from(candidate).subarray(cut - 1, cut).toString() === '\n') {
      picked = candidate;
      break;
    }
  }
  assert.ok(picked, 'sem alinhamento exato na varredura');
  const file = path.join(runtime, 'pi-alinhado.jsonl');
  fs.writeFileSync(file, picked);
  const stats = {};
  const got = host.legacyHistory(file, stats, {tail: true});
  const raw = Buffer.from(picked);
  const cut = raw.length - CAP;
  let offset = 0;
  const lines = [];
  for (const chunk of picked.split('\n')) {
    if (chunk) lines.push({at: offset, text: JSON.parse(chunk).message.content});
    offset += Buffer.byteLength(chunk) + 1;
  }
  const kept = lines.filter((entry) => entry.at >= cut);
  assert.ok(kept.length > 0 && kept[0].at === cut, 'a primeira linha mantida começa exatamente no corte');
  assert.deepEqual(got.map((message) => message.content[0].text), kept.map((entry) => entry.text), 'nenhuma linha inteira podia cair');
  assert.equal(stats.skippedLines || 0, 0, 'sem linha perdida, sem corte a contar');
});

/* Corte no meio de uma linha: só o pedaço cortado cai e o corte é contado. */
test('legacyHistory com tail no meio da linha descarta só o pedaço e conta um', () => {
  const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: true, FREE_ID: 'mesa-free'});
  const CAP = 200000;
  const line = (role, text) => `${JSON.stringify({type: 'message', message: {role, content: text}})}\n`;
  const fixed = line('user', `enchimento-${'x'.repeat(90)}`);
  const repeats = Math.ceil(CAP / Buffer.byteLength(fixed)) + 1;
  const head = line('user', 'COMECO') + fixed.repeat(repeats);
  let picked = '';
  for (let pad = 0; pad < Buffer.byteLength(fixed) * 2 + 10; pad++) {
    const candidate = head + line('user', `FIM-${'Z'.repeat(pad)}`);
    const cut = Buffer.byteLength(candidate) - CAP;
    if (cut > 0 && Buffer.from(candidate).subarray(cut - 1, cut).toString() !== '\n') {
      picked = candidate;
      break;
    }
  }
  assert.ok(picked, 'sem corte no meio na varredura');
  const file = path.join(runtime, 'pi-cortado.jsonl');
  fs.writeFileSync(file, picked);
  const stats = {};
  const got = host.legacyHistory(file, stats, {tail: true});
  assert.ok(got.length >= 1);
  assert.equal(stats.skippedLines, 1, 'o pedaço cortado conta um');
});

test('engineFactsPrime aquece a versão sem mudar o gate do OpenCode antigo (#desempenho)', async () => {
  const before = process.env.LEARNING_DESK_OPENCODE;
  /* Fake em Node com lançador `.cmd` no Windows: o script `sh` não roda lá e
     a versão vinha vazia (CI do PR #162). */
  const oldScript = path.join(runtime, 'opencode-antigo.mjs');
  fs.writeFileSync(oldScript, '#!/usr/bin/env node\nconsole.log(\'1.19.5\');\n', {mode: 0o755});
  const oldBinary = fakeEngineLauncher(oldScript);
  try {
    process.env.LEARNING_DESK_OPENCODE = path.join(deskDir, 'tests', 'fake-bun-bin', 'opencode');
    const host = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: false, FREE_ID: 'mesa-free'});
    assert.equal(await host.engineFactsPrime(), null);
    assert.equal(host.engineFacts().opencode, process.env.LEARNING_DESK_OPENCODE, '2.2.7 continua sendo motor pronto');
    assert.equal(host.openCodeBinary(), process.env.LEARNING_DESK_OPENCODE);

    process.env.LEARNING_DESK_OPENCODE = oldBinary;
    const oldHost = createTutorEngineHost({live: fakeLive(), runtime, deskDir, TEST_MODE: false, FREE_ID: 'mesa-free'});
    assert.equal(await oldHost.engineFactsPrime(), null);
    assert.equal(oldHost.engineFacts().opencode, '', '1.x continua fora da fila depois do aquecimento');
    assert.equal(oldHost.engineFacts().opencodeOld, '1.19.5');
    assert.equal(oldHost.openCodeBinary(), '');
  } finally {
    if (before === undefined) delete process.env.LEARNING_DESK_OPENCODE; else process.env.LEARNING_DESK_OPENCODE = before;
  }
});
