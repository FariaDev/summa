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

const require = createRequire(import.meta.url);
const config = require('../config.cjs');
const conversations = require('../src/agents/conversations.cjs');
const sidechatStore = require('../sidechat-store.cjs');
const freePromotion = require('../free-promotion.cjs');
const {engineLabelPrefix} = require('../lib.cjs');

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
