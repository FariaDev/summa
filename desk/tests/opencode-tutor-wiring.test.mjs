/* Fiação do tutor OpenCode (#57): o que os motores nativos gravam no
   descritor, o prefixo do motor na lista, a escolha de modelo/esforço, o MCP
   `mesa` sem chave e o host que delega o ciclo de vida ao dono do servidor e
   identifica chamadas de atividade. Tudo por código-fonte e fakes com nome:
   sem Electron, sem servidor e sem rede. */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseMessage} from '../src/i18n.mjs';
import {trackTempDir} from './temp-dir.mjs';

const require = createRequire(import.meta.url);
const {nativePersistence, previewOf} = require('../src/agents/native-persistence.cjs');
const conversations = require('../src/agents/conversations.cjs');
const {engineLabelPrefix} = require('../lib.cjs');
const {selectionFromChange} = require('../src/agents/opencode-controls.cjs');
const {createOpenCodeTutorHost, mesaMcpConfig, MCP_SERVER} = require('../opencode-tutor-host.cjs');

const temps = [];
function tempDir() {
  const dir = trackTempDir(fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-oc-')));
  temps.push(dir);
  return dir;
}
after(() => {
  for (const dir of temps) fs.rmSync(dir, {recursive: true, force: true});
});

test('previewOf prefere a prévia já guardada; sem ela, usa a primeira fala do aluno cortada em 160', () => {
  const long = 'a'.repeat(200);
  const messages = [
    {role: 'assistant', content: [{type: 'text', text: 'resposta'}]},
    {role: 'user', content: [{type: 'thinking', thinking: 'pensar'}, {type: 'text', text: long}]},
    {role: 'user', content: [{type: 'text', text: 'segunda fala'}]},
  ];
  assert.equal(previewOf(messages, 'fallback'), 'fallback', 'a prévia guardada é o título da sessão e manda');
  assert.equal(previewOf(messages, ''), 'a'.repeat(160));
  assert.equal(previewOf([{role: 'user', content: [{type: 'thinking', thinking: 'pensar'}]}], 'sem texto'), 'sem texto');
  assert.equal(previewOf([], 'sem fala'), 'sem fala');
});

test('nativePersistence grava entrega aceita, mensagens, prefixo e modelo no descritor OpenCode', () => {
  const runtime = tempDir();
  const descriptor = conversations.createNativeConversation({runtime, courseId: 'c', engine: 'opencode'});
  const persistence = nativePersistence({descriptor, runtime, preview: 'prévia da lista'});

  persistence.persistDelivery({id: 'd1', status: 'accepted'});
  let record = conversations.readNativeConversation(descriptor, {runtime});
  assert.deepEqual(record.delivery, {id: 'd1', status: 'accepted'});
  assert.equal(record.nativeEstablished, true);

  const messages = [
    {role: 'assistant', content: [{type: 'text', text: 'resposta'}]},
    {role: 'user', content: [{type: 'text', text: 'primeira fala'}]},
    {role: 'user', content: [{type: 'text', text: 'segunda fala'}]},
  ];
  persistence.onMessages(messages, {importedPrefixLength: 2});
  record = conversations.readNativeConversation(descriptor, {runtime});
  assert.deepEqual(record.messages, messages);
  assert.equal(record.importedPrefixLength, 2);
  assert.equal(record.preview, 'prévia da lista', 'onMessages não reescreve a prévia guardada pela primeira fala');

  persistence.onSelection({model: 'opencode/big-pickle'});
  record = conversations.readNativeConversation(descriptor, {runtime});
  assert.equal(record.model, 'opencode/big-pickle');
});

test('engineLabelPrefix só marca Claude e OpenCode; Pi e valores estranhos ficam vazios', () => {
  assert.equal(engineLabelPrefix('claude'), 'Claude Code · ');
  assert.equal(engineLabelPrefix('opencode'), 'OpenCode · ');
  for (const engine of ['pi', '', undefined, 'toString']) assert.equal(engineLabelPrefix(engine), '');
});

test('selectionFromChange troca para provider/id, zera esforço, aceita default e recusa modelo/esforço inválidos', () => {
  const current = {model: 'opencode/antigo', effort: 'high'};
  assert.deepEqual(selectionFromChange(current, {model: {provider: 'anthropic', id: 'claude-sonnet'}}), {model: 'anthropic/claude-sonnet', effort: null});
  assert.deepEqual(selectionFromChange(current, {level: 'default'}), {model: 'opencode/antigo', effort: null});
  assert.deepEqual(selectionFromChange(current, {level: 'high'}), {model: 'opencode/antigo', effort: 'high'});
  assert.deepEqual(selectionFromChange(current, {}), current);

  for (const model of [{provider: '', id: 'x'}, {provider: 'p'}, null]) {
    assert.throws(() => selectionFromChange(current, {model}), (error) => {
      assert.equal(parseMessage(error.message)?.key, 'err.model.notInTutor');
      return true;
    });
  }
  assert.throws(() => selectionFromChange(current, {level: 7}), (error) => {
    assert.equal(parseMessage(error.message)?.key, 'err.model.effort');
    return true;
  });
});

test('mesaMcpConfig monta o MCP local com o Node do app, as pontes e o idioma, nunca uma chave', () => {
  const grant = {scope: 'atividade', expires: 123};
  const materialGrant = {scope: 'material', expires: 456};
  const config = mesaMcpConfig({execPath: '/electron', ggbBridge: '/tmp/ggb.json', activityGrant: grant, materialGrant, tutorLanguage: 'pt-BR'});
  assert.equal(config.type, 'local');
  assert.deepEqual(config.command, ['/electron', MCP_SERVER]);
  assert.equal(config.enabled, true);
  assert.equal(config.codemode, false, '#70: sem Code Mode, as ferramentas aparecem como mesa_<nome> e o quadro tem slot');
  assert.equal(config.environment.ELECTRON_RUN_AS_NODE, '1');
  assert.equal(config.environment.LEARNING_DESK_GGB_BRIDGE, '/tmp/ggb.json');
  assert.equal(config.environment.LEARNING_DESK_ACTIVITY_BRIDGE, JSON.stringify(grant));
  assert.equal(config.environment.LEARNING_DESK_MATERIAL_BRIDGE, JSON.stringify(materialGrant));
  assert.equal(config.environment.LEARNING_DESK_TUTOR_LANGUAGE, 'pt-BR');
  assert.equal(config.environment.LEARNING_DESK_PDF_ONLY, undefined, 'a sessão principal não fica só com o PDF');
  assert.ok(!Object.keys(config.environment).some((name) => name.includes('KEY')));
  const side = mesaMcpConfig({execPath: '/electron', ggbBridge: '/tmp/ggb.json', activityGrant: grant, tutorLanguage: 'pt-BR', pdfOnly: true});
  assert.equal(side.environment.LEARNING_DESK_PDF_ONLY, '1');
  assert.equal(side.environment.LEARNING_DESK_GGB_BRIDGE, '');
  assert.equal(side.environment.LEARNING_DESK_ACTIVITY_BRIDGE, JSON.stringify(grant));
  assert.equal(side.environment.LEARNING_DESK_MATERIAL_BRIDGE, '');

  const withoutGrant = mesaMcpConfig({execPath: '/electron', ggbBridge: '/tmp/ggb.json', activityGrant: null, tutorLanguage: 'en'});
  assert.equal(withoutGrant.environment.LEARNING_DESK_ACTIVITY_BRIDGE, '');
  assert.ok(!Object.keys(withoutGrant.environment).some((name) => name.includes('KEY')));
});

test('o host do tutor delega sweep e stop ao dono falso e identifica só chamadas OpenCode depois do connect', async () => {
  const calls = [];
  const seen = {};
  function fakeServeOwner(options) {
    seen.options = options;
    return {
      acquire: () => {
        calls.push('acquire');
        return Promise.resolve({baseUrl: 'http://fake', password: '', binary: '/fake/opencode'});
      },
      stop: () => { calls.push('stop'); },
      sweepAtBoot: () => {
        calls.push('sweepAtBoot');
        return {killed: [], skipped: [], entry: null};
      },
    };
  }

  const runtime = tempDir();
  const live = {opencodeHost: {keyEnv: () => ({})}};
  const host = createOpenCodeTutorHost({
    live,
    runtime,
    ggbBridge: () => '/tmp/ggb.json',
    appendLog: () => {},
    captureActivityScope: () => ({scope: 'teste'}),
    prepareOpenCode: () => { throw new Error('connect não deveria rodar neste teste'); },
    openCodeBinary: () => '/fake/opencode',
    createOwner: fakeServeOwner,
    readPersonal: () => ({}),
  });

  assert.equal(seen.options.cwd, path.join(runtime, 'opencode-workspaces'));
  assert.equal(seen.options.ledgerDir, runtime);
  /* #91: o servidor da Mesa nasce com as ferramentas nativas desligadas. */
  const env = seen.options.baseEnv?.();
  assert.equal(env?.OPENCODE_CONFIG_DIR, path.join(runtime, 'opencode-config'));
  assert.equal(env?.OPENCODE_CONFIG_CONTENT, undefined, 'o diretório gravado vence o JSON inline');
  assert.equal(env?.OPENCODE_PERMISSION, undefined, 'nunca volta ao ask herdado');
  const serveConfig = JSON.parse(fs.readFileSync(path.join(env.OPENCODE_CONFIG_DIR, 'opencode.json'), 'utf8'));
  assert.equal(serveConfig.plugin, undefined, 'sem plugin da jaula');
  assert.equal(serveConfig.tools, undefined, 'sem tools: o Zen precisa de read na lista');
  assert.equal(serveConfig.permission.bash, 'deny');
  assert.deepEqual(serveConfig.permission.read, {'*': 'deny', '/mesa-nada-existe/*': 'allow'});

  const otherEngine = {engine: 'claude', paramsHash: 'h1'};
  assert.strictEqual(await host.identifyCaller(otherEngine), otherEngine);
  const alreadyClaimed = {engine: 'opencode', paramsHash: 'h2', toolCallId: 'call_1'};
  assert.strictEqual(await host.identifyCaller(alreadyClaimed), alreadyClaimed);
  const beforeConnect = {engine: 'opencode', paramsHash: 'h3'};
  assert.strictEqual(await host.identifyCaller(beforeConnect), beforeConnect);

  assert.deepEqual(host.sweepAtBoot(), {killed: [], skipped: [], entry: null});
  host.stop();
  assert.deepEqual(calls, ['sweepAtBoot', 'stop']);
});

test('connect liga o serviço OpenCode e o livro casa a atividade do MCP com o id visto no SSE', async () => {
  const runtime = tempDir();
  const session = conversations.createNativeConversation({runtime, courseId: 'c', engine: 'opencode'});
  const record = conversations.readNativeConversation(session, {runtime});
  const grants = [];
  const live = {session, opencodeHost: {keyEnv: () => ({})}, languageHost: {tutorLanguage: () => 'pt-BR', t: (key) => key === 'opencode.session.title' ? 'Summa' : key,
      tutorT: (key) => key === 'opencode.mcp.unavailableTutor' ? 'As ferramentas da Summa não estão disponíveis nesta sessão.' : key},
    activityBridge: {grant: (scope, options) => { grants.push(options); return {url: 'http://127.0.0.1:1/a', token: 't'}; }},
    tutorMaterialBridge: {grant: () => ({url: 'http://127.0.0.1:1/p', token: 'm'})}};
  const host = createOpenCodeTutorHost({live, runtime, ggbBridge: () => '/tmp/ggb.json', appendLog: () => {},
    captureActivityScope: () => ({conversationId: session}), openCodeBinary: () => '',
    prepareOpenCode: () => ({cwd: runtime, systemPrompt: 'mesa', record}),
    createOwner: () => ({acquire: () => Promise.reject(Error('sem servidor no teste')), stop: () => {}, sweepAtBoot: () => ({})})});
  const service = host.connect();
  assert.equal(service.engine, 'opencode');
  assert.equal(service.adapter.options.sessionTitle, 'Summa', 'o título da sessão sai traduzido (#93)');
  assert.equal(service.adapter.options.mcpUnavailableNote(), 'As ferramentas da Summa não estão disponíveis nesta sessão.',
    '#55: a linha de indisponibilidade vem do idioma do tutor no host');
  assert.deepEqual(grants, [{engine: 'opencode'}]);
  const {pickPayload} = require('../activity-bridge.cjs');
  const args = {title: 'Derivada', objective: 'ver', alternativeMarkdown: 'texto', html: '<p>x</p>'};
  service.adapter.emit('event', {type: 'tool_start', name: 'mesa_criar_atividade', id: 'call_9', args});
  const caller = await host.identifyCaller({engine: 'opencode', paramsHash: pickPayload(args).paramsHash});
  assert.equal(caller.toolCallId, 'call_9');
  host.release();
  const after = {engine: 'opencode', paramsHash: 'x'};
  assert.strictEqual(await host.identifyCaller(after), after);
});

test('o chat lateral OpenCode herda matéria/Livre no grant para listar_materiais', () => {
  const runtime = tempDir();
  const descriptor = conversations.createNativeConversation({runtime, courseId: 'c', engine: 'opencode'});
  const record = conversations.readNativeConversation(descriptor, {runtime});
  const grants = [];
  const live = {courseId: 'c', session: 'principal', freeSessionId: '', opencodeHost: {keyEnv: () => ({})},
    languageHost: {tutorLanguage: () => 'pt-BR'},
    activityBridge: {grant: (scope) => { grants.push(scope); return {url: 'http://127.0.0.1:1/a', token: 't'}; }, revoke: () => {}}};
  const host = createOpenCodeTutorHost({live, runtime, ggbBridge: () => '/tmp/ggb.json', appendLog: () => {},
    captureActivityScope: () => ({courseId: 'c', conversationId: 'principal', freeSessionId: '', generation: 7}),
    prepareOpenCode: () => ({cwd: runtime, systemPrompt: 'mesa', record}),
    prepareOpenCodeSide: () => ({cwd: runtime, systemPrompt: 'lateral'}),
    openCodeBinary: () => '',
    createOwner: () => ({acquire: () => Promise.reject(Error('sem servidor no teste')), stop: () => {}, sweepAtBoot: () => ({})})});
  host.connectSide({descriptor, record});
  assert.deepEqual(grants[0], {courseId: 'c', conversationId: descriptor, freeSessionId: '', generation: 7});
  host.release();
});

/* #653: o lateral e o tutor do Livros nascem do MESMO connectSide — a recusa
   do modelo grava a marca no descritor (o serviço desiste em silêncio sem
   `persistTurnMark`), o aviso da #657 atualiza texto/estado e grava a seleção
   recuperada, e a leitura seguinte injeta a marca depois da pergunta. */
test('connectSide (lateral e Livros) persiste a marca da recusa e injeta no histórico (#653)', async () => {
  for (const via of [{label: 'lateral'}, {label: 'livros', id: 'b'.repeat(64), bookId: 'b'.repeat(64)}]) {
    const runtime = tempDir();
    const descriptor = conversations.createNativeConversation({runtime, courseId: via.bookId ? 'livro:' + via.bookId : 'c', engine: 'opencode'});
    conversations.updateNativeConversation(descriptor, {messages: [{role: 'user', uuid: 'u1', content: [{type: 'text', text: 'pergunta recusada'}]}], model: 'opencode/modelo-que-sumiu'}, {runtime});
    const record = conversations.readNativeConversation(descriptor, {runtime});
    const host = createOpenCodeTutorHost({runtime,
      live: {courseId: 'c', session: 'principal', freeSessionId: '', opencodeHost: {keyEnv: () => ({})},
        languageHost: {tutorLanguage: () => 'pt-BR'},
        activityBridge: {grant: () => ({url: 'http://127.0.0.1:1/a', token: 't1'}), revoke: () => {}}},
      ggbBridge: () => '/tmp/ggb.json', appendLog: () => {},
      captureActivityScope: () => ({courseId: 'c', conversationId: 'principal', freeSessionId: '', generation: 7}),
      prepareOpenCodeSide: () => ({cwd: runtime, systemPrompt: 'lateral'}),
      openCodeBinary: () => '',
      createOwner: () => ({acquire: () => Promise.reject(Error('sem servidor no teste')), stop: () => {}, sweepAtBoot: () => ({})})});
    const service = host.connectSide({descriptor, record, id: via.id || '', bookId: via.bookId || ''});
    service.adapter.emit('event', {type: 'model_refusal', conversationId: descriptor, runId: 'r1', turnKey: 'u1', message: 'Modelo indisponível.', at: 7});
    let saved = conversations.readNativeConversation(descriptor, {runtime});
    assert.deepEqual(saved.turnMarks, [{turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 7}], `${via.label}: a recusa grava a marca no descritor`);
    service.adapter.emit('event', {type: 'warning', conversationId: descriptor, runId: 'r1', code: 'OPENCODE_MODEL_UNAVAILABLE', message: 'Modelo indisponível; troquei para o padrão. Envie de novo.', turnId: 'u1', turnKey: 'u1', applied: true, selection: {model: 'opencode/deepseek-v4.1-flash-free', effort: null}, at: 9});
    saved = conversations.readNativeConversation(descriptor, {runtime});
    assert.deepEqual(saved.turnMarks, [{turnKey: 'u1', text: 'Modelo indisponível; troquei para o padrão. Envie de novo.', state: 'fallback', at: 7}], `${via.label}: o aviso atualiza a marca no mesmo turno`);
    assert.equal(saved.model, 'opencode/deepseek-v4.1-flash-free', `${via.label}: a seleção recuperada (#657) foi gravada`);
    const history = await service.request('get_messages');
    assert.equal(history.messages.length, 2, `${via.label}: o histórico injeta a marca`);
    assert.equal(history.messages[1].role, 'assistant', `${via.label}: a marca entra como fala do assistente`);
    assert.equal(history.messages[1].turnMark?.text, 'Modelo indisponível; troquei para o padrão. Envie de novo.', `${via.label}: a marca injetada é a do aviso`);
    assert.equal(history.messages[1].turnMark?.turnKey, 'u1', `${via.label}: a marca fica depois da pergunta dona`);
    service.stop();
    host.release();
  }
});
