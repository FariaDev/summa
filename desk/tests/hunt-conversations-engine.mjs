/* Caça a bugs: descritor nativo sem nome de motor e `engine` obrigatório
   (#730), mais a tradução `claude`↔`nativePath` do chat lateral na
   fronteira do disco. Nenhum achado nesta leva — o hunt fica como proteção
   da matriz de engine, da imutabilidade do id nativo, da contenção por
   runtime e do formato gravado. Hunt puro de Node.
   Uso: `npm run hunts -- hunt-conversations-engine`. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const conversations = require('../src/agents/conversations.cjs');
const store = require('../sidechat-store.cjs');

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-hunt-engine-'));
const arquivos = () => fs.readdirSync(path.join(runtime, 'conversations')).sort();

/* 1. Engine obrigatório: o que não é claude/opencode lança e não grava —
      esquecer o engine não pode nascer claude silencioso (#717). */
for (const engine of [undefined, null, '', 'pi', 'Claude', 'CLAUDE', 42, {}, ['claude']]) {
  const antes = fs.existsSync(path.join(runtime, 'conversations')) ? arquivos().length : 0;
  assert.throws(() => conversations.createNativeConversation({runtime, courseId: 'c', engine}), /engine/, `engine=${JSON.stringify(engine)}`);
  const depois = fs.existsSync(path.join(runtime, 'conversations')) ? arquivos().length : 0;
  assert.equal(depois, antes, `engine=${JSON.stringify(engine)} não grava nada`);
}
assert.throws(() => conversations.descriptorPath(runtime, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), /engine/, 'descriptorPath sem engine lança');
assert.throws(() => conversations.descriptorPath(runtime, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'pi'), /engine/, 'descriptorPath pi lança');

/* 2. Update não ressuscita descritor apagado. */
{
  const file = conversations.createNativeConversation({runtime, courseId: 'c', engine: 'claude'});
  fs.unlinkSync(file);
  assert.equal(conversations.updateNativeConversation(file, {model: 'x'}, {runtime}), null);
  assert.equal(fs.existsSync(file), false, 'o arquivo apagado não volta');
  assert.equal(conversations.conversationEngine(file, {runtime}), 'pi');
}
/* 3. Contenção: descritor de outro runtime não é lido nem promovido —
      com o runtime errado é estrangeiro (pi), com o certo é o motor dele. */
{
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-hunt-engine-outro-'));
  const file = conversations.createNativeConversation({runtime, courseId: 'c', engine: 'opencode'});
  assert.equal(conversations.conversationEngine(file, {runtime}), 'opencode');
  assert.equal(conversations.readNativeConversation(file, {runtime: other}), null);
  assert.equal(conversations.conversationMetadata(file, {runtime: other}).engine, 'pi');
  fs.rmSync(other, {recursive: true, force: true});
}
/* 4. Identidade nativa imutável nos dois motores: gravar o mesmo de novo
      é idempotente (o retry do ses_ depende disso); trocar lança. */
{
  const file = conversations.createNativeConversation({runtime, courseId: 'c', engine: 'opencode'});
  assert.equal(conversations.updateNativeConversation(file, {nativeSessionId: 'ses_aaa111'}, {runtime}).nativeSessionId, 'ses_aaa111');
  assert.equal(conversations.updateNativeConversation(file, {nativeSessionId: 'ses_aaa111'}, {runtime}).nativeSessionId, 'ses_aaa111');
  assert.throws(() => conversations.updateNativeConversation(file, {nativeSessionId: 'ses_bbb222'}, {runtime}), /imutável/);
  const claude = conversations.createNativeConversation({runtime, courseId: 'c', engine: 'claude'});
  const id = conversations.readNativeConversation(claude, {runtime}).nativeSessionId;
  assert.equal(conversations.updateNativeConversation(claude, {nativeSessionId: id}, {runtime}).nativeSessionId, id);
  assert.throws(() => conversations.updateNativeConversation(claude, {nativeSessionId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'}, {runtime}), /imutável/);
  assert.throws(() => conversations.updateNativeConversation(claude, {nativeSessionId: null}, {runtime}), /nativeSessionId inválido/);
}
/* 5. Chat lateral: o disco guarda `claude`, a memória fala `nativePath` —
      a tradução mora só na fronteira do sidechat-store. */
{
  const rt = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-hunt-engine-sc-'));
  const id = 'sc-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const sidechatFile = path.join(rt, 'sidechats', `${id}.json`);
  const base = {
    schemaVersion: 1, id, engine: 'claude', mainSession: '/rt/conversations/claude-x.json', courseId: 'c',
    createdAt: 1, updatedAt: 1, draft: '', messages: [],
    context: {mainSession: '/m', refs: [], study: {title: '', xopp: ''}, at: 1, digest: '', key: ''},
    contextDeliveredKey: '', nativePath: '/rt/conversations/claude-uuid.json', delivery: null,
  };
  store.saveDescriptor(rt, base);
  const disk = JSON.parse(fs.readFileSync(sidechatFile, 'utf8'));
  assert.equal(disk.claude, '/rt/conversations/claude-uuid.json', 'no disco o campo é claude (formato antigo)');
  assert.equal('nativePath' in disk, false, 'nativePath não vaza para o disco');
  assert.equal(store.readDescriptorRaw(rt, id).nativePath, '/rt/conversations/claude-uuid.json');
  /* Arquivo antigo, só com claude, lê o caminho velho. */
  fs.writeFileSync(sidechatFile, JSON.stringify({...disk, claude: '/antigo/claude-velho.json'}));
  assert.equal(store.readDescriptorRaw(rt, id).nativePath, '/antigo/claude-velho.json');
  /* Os dois campos juntos: o formato do disco (claude) é o autoritativo. */
  fs.writeFileSync(sidechatFile, JSON.stringify({...disk, nativePath: '/ambos/native.json'}));
  assert.equal(store.readDescriptorRaw(rt, id).nativePath, disk.claude);
  /* Só nativePath no disco não é descritor desta versão (o formato gravado
     é `claude`): invisível, nunca adivinhado. */
  const soNative = {...disk};
  delete soNative.claude;
  soNative.nativePath = '/novo/claude-novo.json';
  fs.writeFileSync(sidechatFile, JSON.stringify(soNative));
  assert.equal(store.readDescriptorRaw(rt, id), null);
  /* Pi legado: sessão de arquivo, claude null no disco, volta intacto. */
  store.saveDescriptor(rt, {...base, engine: 'pi', session: '/sessao-pi.jsonl', nativePath: null});
  const pi = store.readDescriptorRaw(rt, id);
  assert.deepEqual({engine: pi.engine, nativePath: pi.nativePath, session: pi.session}, {engine: 'pi', nativePath: null, session: '/sessao-pi.jsonl'});
  fs.rmSync(rt, {recursive: true, force: true});
}

console.log('HUNT conversations-engine PASSED');
