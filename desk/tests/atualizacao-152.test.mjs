/* Atualização 1.5.2 → atual (#721): o dado que a 1.5.2 deixou no disco abre
   na Mesa nova sem erro e sem perder arquivo. Os formatos abaixo são os crus
   da 1.5.2 (`git show v1.5.2:desk/config.cjs`, `.../src/agents/conversations.cjs`
   e o campo `claude` do descritor lateral), escritos à mão — nada é criado
   pelo código de hoje. O comportamento: config com engine `claude` cai no
   OpenCode (o campo nem entra na forma normalizada); sessão/sidechat/promoção
   Claude abrem só para leitura, com o arquivo intacto. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fakeIpcMain} from './fake-electron-shell.mjs';

const require = createRequire(import.meta.url);
const config = require('../config.cjs');
const conversations = require('../src/agents/conversations.cjs');
const sidechatStore = require('../sidechat-store.cjs');
const freePromotion = require('../free-promotion.cjs');
const {engineLabelPrefix} = require('../lib.cjs');
const {createTutorEngineHost} = require('../tutor-engine-host.cjs');
const {registerChatExportHost} = require('../chat-export-host.cjs');
const {registrarTutorLivro} = require('../src/livros/tutor-host.cjs');

const UUID = '11111111-2222-4333-8444-555555555555';
const SC_ID = `sc-${UUID}`;

function tempRuntime() {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-atual152-'));
  fs.mkdirSync(path.join(runtime, 'conversations'), {recursive: true});
  return runtime;
}

/** Descritor Claude exatamente como a 1.5.2 gravava (schemaVersion 1). */
function writeClaude152(runtime) {
  const file = path.join(runtime, 'conversations', `claude-${UUID}.json`);
  const descriptor = {
    schemaVersion: 1, engine: 'claude', id: UUID, nativeSessionId: UUID,
    nativeEstablished: true, courseId: 'calc', started: 1700000000000,
    preview: 'Como resolvo a lista?',
    messages: [
      {role: 'user', content: [{type: 'text', text: 'Como resolvo a lista?'}]},
      {role: 'assistant', content: [{type: 'text', text: 'Comece isolando o termo.'}]},
    ],
  };
  fs.writeFileSync(file, JSON.stringify(descriptor));
  return {file, descriptor};
}

test('config 1.5.2 com engine claude abre no OpenCode, sem o campo e sem quarentena', () => {
  const runtime = tempRuntime();
  try {
    const file = path.join(runtime, 'config.json');
    fs.writeFileSync(file, JSON.stringify({
      vaultPath: '/cofre', runtimePath: runtime, claudePath: '/bin/claude',
      opencodePath: '/bin/opencode', engine: 'claude',
      courses: [{id: 'calc', name: 'Cálculo', path: '/cofre/Calculo'}],
    }));
    assert.equal(config.quarantineCorruptConfig(file), '', 'config legível não vai para a cópia de quarentena');
    const normalized = config.readConfig(file);
    assert.equal(normalized.engine, undefined, 'o campo engine não entra na forma normalizada');
    assert.equal(normalized.claudePath, '/bin/claude', 'o claudePath antigo continua parseado (compat, sem uso)');
    assert.equal(normalized.courses[0].id, 'calc');
    assert.equal(normalized.opencodePath, '/bin/opencode');
  } finally { fs.rmSync(runtime, {recursive: true, force: true}); }
});

test('descritor Claude 1.5.2 lê com mensagens e o rótulo de motor antigo', () => {
  const runtime = tempRuntime();
  try {
    const {file} = writeClaude152(runtime);
    const before = fs.readFileSync(file, 'utf8');
    assert.equal(conversations.conversationEngine(file, {runtime}), 'claude');
    const record = conversations.readNativeConversation(file, {runtime});
    assert.equal(record.messages.length, 2);
    assert.equal(record.messages[1].content[0].text, 'Comece isolando o termo.');
    assert.equal(engineLabelPrefix('claude'), 'Claude Code · ');
    assert.equal(fs.readFileSync(file, 'utf8'), before, 'ler não reescreve o arquivo');
  } finally { fs.rmSync(runtime, {recursive: true, force: true}); }
});

test('chat lateral Claude 1.5.2 (campo `claude` no disco) lê com nativePath', () => {
  const runtime = tempRuntime();
  try {
    const {file} = writeClaude152(runtime);
    fs.mkdirSync(sidechatStore.sidechatsDir(runtime), {recursive: true});
    /* No disco da 1.5.2 o caminho nativo morava no campo `claude`. */
    fs.writeFileSync(sidechatStore.descriptorPath(runtime, SC_ID), JSON.stringify({
      schemaVersion: 1, id: SC_ID, engine: 'claude', mainSession: file,
      courseId: 'calc', createdAt: 1700000000000, updatedAt: 1700000001000,
      draft: '', messages: [], claude: file, delivery: null,
      context: {mainSession: file, refs: [], study: {title: '', xopp: ''}, at: 1700000000000, digest: 'd', key: 'k'},
      contextDeliveredKey: '',
    }));
    const descriptor = sidechatStore.readDescriptorRaw(runtime, SC_ID);
    assert.equal(descriptor?.engine, 'claude');
    assert.equal(descriptor?.nativePath, file);
    assert.equal(sidechatStore.conversationList([{path: file, label: 'Antiga', engine: 'claude'}])[0].engine, 'claude',
      'a lista preserva o motor antigo, sem rotular como retomável');
  } finally { fs.rmSync(runtime, {recursive: true, force: true}); }
});

test('diário de promoção com engine claude é resolvido no boot, sem apagar o descritor', () => {
  const runtime = tempRuntime();
  try {
    const {file} = writeClaude152(runtime);
    const token = 'promocao152';
    const journalDir = freePromotion.journalDir(runtime, token);
    fs.mkdirSync(path.join(journalDir, 'backups'), {recursive: true});
    const descriptorFile = file;
    const journal = {
      version: 1, token, phase: 'prepared', freeSessionId: 'livre152',
      courseId: 'calc', courseName: 'Cálculo', folderPath: path.join(runtime, 'pasta'),
      nativePath: file, engine: 'claude', descriptorFile,
      configFile: '', deskFile: '', courseEntry: null, courseState: null,
      files: {}, createdAt: '', updatedAt: '',
    };
    fs.writeFileSync(freePromotion.journalFile(runtime, token), JSON.stringify(journal));
    const before = fs.readFileSync(file, 'utf8');
    const actions = freePromotion.recover(runtime, {
      store: {rollbackPromotion() {}, promotionPlan: () => null},
      log: () => {},
    });
    assert.deepEqual(actions.map((a) => a.action), ['rolled-back']);
    assert.equal(fs.existsSync(journalDir), false, 'o diário transitório sai ao desfazer');
    assert.equal(fs.readFileSync(file, 'utf8'), before, 'o descritor do usuário fica byte a byte');
  } finally { fs.rmSync(runtime, {recursive: true, force: true}); }
});

/* Queda no meio do turno Claude (#888 revisão): a 1.5.2 morria com o sidecar
   `.turn` em `accepted` e a pergunta pendente só nele. Abrir, exportar e
   abrir o tutor do livro mostram a pendente em memória, mas o descritor e o
   sidecar ficam byte a byte — recuperação que escreve é só para motor vivo. */
const PENDING_TEXT = 'pergunta presa no turno';

function writeClaudeWithTurn(runtime, courseId = 'calc') {
  const {file} = writeClaude152(runtime);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  raw.courseId = courseId;
  fs.writeFileSync(file, JSON.stringify(raw));
  const turn = `${file}${conversations.TURN_METADATA_SUFFIX}`;
  fs.writeFileSync(turn, JSON.stringify({
    delivery: {id: 'd1', status: 'accepted'}, nativeEstablished: true,
    pendingMessages: [{role: 'user', content: [{type: 'text', text: PENDING_TEXT}]}],
  }));
  const readOrNull = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
  return {
    file, turn,
    bytes: () => [readOrNull(file), readOrNull(turn)],
  };
}

const messageTexts = (messages) => (messages || []).map((m) =>
  (m.content || []).filter((p) => p.type === 'text').map((p) => p.text).join('\n'));

test('sessão Claude com turno em voo: abrir mostra a pendente e nada muda no disco', () => {
  const runtime = tempRuntime();
  try {
    const {file, bytes} = writeClaudeWithTurn(runtime);
    const before = bytes();
    const live = {config: {}, session: file, courseId: 'calc', course: '', bridge: null, state: {}};
    const host = createTutorEngineHost({live, runtime, deskDir: path.resolve(import.meta.dirname, '..'), TEST_MODE: false, FREE_ID: 'mesa-free'});
    const data = host.conversationData();
    assert.ok(messageTexts(data.messages).includes(PENDING_TEXT), 'a pergunta pendente aparece na tela');
    assert.deepEqual(bytes(), before, 'descritor e sidecar byte a byte depois de abrir');
  } finally { fs.rmSync(runtime, {recursive: true, force: true}); }
});

test('sessão Claude com turno em voo: exportar mostra a pendente e nada muda no disco', async () => {
  const runtime = tempRuntime();
  try {
    const {file, bytes} = writeClaudeWithTurn(runtime);
    const before = bytes();
    const ipcMain = fakeIpcMain();
    const labels = {'export.you': 'Você', 'export.imageAttached': '[imagem]', 'export.exportedOn': 'em {date}'};
    const live = {config: {}, courses: [{id: 'calc', name: 'Cálculo'}], courseId: 'calc', session: file, bridge: null, win: null,
      languageHost: {t: (key, args) => (labels[key] || key).replace('{date}', args?.date || '')}};
    registerChatExportHost({registrar: ipcMain, live, runtime, envRuntime: runtime, dialog: null, shell: null, appendLog: () => {}, engine: () => 'claude'});
    const result = await ipcMain.invoke('export-chat');
    assert.equal(result.saved, true);
    assert.match(fs.readFileSync(result.file, 'utf8'), new RegExp(PENDING_TEXT), 'a pergunta pendente entra na exportação');
    assert.deepEqual(bytes(), before, 'descritor e sidecar byte a byte depois de exportar');
  } finally { fs.rmSync(runtime, {recursive: true, force: true}); }
});

test('sessão Claude com turno em voo: tutor do livro mostra a pendente e nada muda no disco', async () => {
  const runtime = tempRuntime();
  const LIVRO = 'd'.repeat(64);
  try {
    const {turn, bytes} = writeClaudeWithTurn(runtime, `livro:${LIVRO}`);
    const before = bytes();
    const dir = path.join(runtime, 'livros', LIVRO);
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(path.join(dir, 'indice.json'), JSON.stringify({
      versao: 5, paginas: 4, secoes: [], origemSumario: null, semTexto: [],
      blocos: [{pagina: 2, passo: 1, tipo: 'texto', caixa: [0, 0, 10, 10], texto: 'Trecho'}],
      paginasRespostas: [], respostas: {}, capitulos: 0, figuras: 0,
      leituraBase: {revisao: 'teste', pagina: 1, leuAte: {pagina: 2, passo: 1}, inverter: false, largura: false, zoom: 1, texto: false, ativa: true},
    }) + '\n');
    fs.writeFileSync(path.join(dir, 'tutor.json'), JSON.stringify({id: UUID, engine: 'claude'}) + '\n');
    const handlers = new Map();
    registrarTutorLivro({
      runtime,
      registrar: {handle: (name, fn) => handlers.set(name, fn)},
      allowSender: () => true,
      engine: () => 'opencode',
      connect: () => { throw Error('livro legado não liga canal'); },
      emit: () => {},
      promptImages: () => [],
      ler: async () => ({texto: 'Trecho'}),
      t: (key) => key,
    });
    const estado = await handlers.get('livros-tutor-abrir')({sender: {}}, LIVRO, {});
    assert.ok(estado.mensagens.map((m) => m.text).includes(PENDING_TEXT), 'a pergunta pendente aparece no painel do livro');
    assert.deepEqual(bytes(), before, 'descritor e sidecar byte a byte depois de abrir o livro');
    assert.ok(fs.existsSync(turn), 'o sidecar continua no disco');
  } finally { fs.rmSync(runtime, {recursive: true, force: true}); }
});
