/* Caça a bugs: gravação do `ses_` do OpenCode no descritor (#771). O achado:
   o callback do host lateral devolve o retorno de `updateNativeConversation`,
   que é `null` quando o descritor não está lá — e o adaptador tratava
   `null` como sucesso, marcava o id como gravado e nunca tentava de novo
   (o histórico do motor se perderia na reabertura, o defeito da #767 por
   outra porta). De quebra, a conclusão tardia de uma gravação antiga
   apagava o "já loguei" da sessão nova. Hunt puro de Node, com o adaptador
   falso nomeado abaixo. Uso: `npm run hunts -- hunt-session-record`. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {adoptSession, recordSessionId} = require('../src/agents/opencode-session-record.mts');
const conversations = require('../src/agents/conversations.cjs');

/* Adaptador falso nomeado: o estado mínimo que adopt/recordSessionId leem
   e escrevem, com o log capturado para conferir "logou uma vez". */
function fakeAdaptador({sessionId = '', onSessionId} = {}) {
  const adapter = {
    sessionId, sessionIdRecorded: false, sessionIdFailureLogged: false,
    reader: {sessionId: null},
    options: {onSessionId},
    logs: [],
    log: (scope, line) => adapter.logs.push(`${scope}: ${line}`),
  };
  return adapter;
}

/* 1. Recusa (false) mantém pendente sem logar; a volta grava. */
{
  let gravar = false;
  const written = [];
  const adapter = fakeAdaptador({sessionId: 'ses_aaa111', onSessionId: (id) => {
    if (!gravar) return false;
    written.push(id);
    return {ok: true};
  }});
  await recordSessionId(adapter);
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, false, 'recusa não marca gravado');
  assert.deepEqual(adapter.logs, [], 'recusa não é falha: sem log');
  gravar = true;
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, true);
  assert.deepEqual(written, ['ses_aaa111']);
}
/* 2. Exceção loga uma vez por período pendente; o sucesso limpa e fecha. */
{
  let chamadas = 0;
  const adapter = fakeAdaptador({sessionId: 'ses_bbb222', onSessionId: () => {
    chamadas++;
    if (chamadas <= 2) throw new Error('EPERM simulado');
    return {ok: true};
  }});
  await recordSessionId(adapter);
  await recordSessionId(adapter);
  assert.equal(adapter.logs.length, 1, 'duas falhas seguidas logam uma vez só');
  assert.match(adapter.logs[0], /EPERM simulado/);
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, true);
  assert.equal(adapter.sessionIdFailureLogged, false);
  await recordSessionId(adapter);
  assert.equal(chamadas, 3, 'gravado não chama o callback de novo');
}
/* 3. Rejeição assíncrona é falha comum; host void (undefined) fecha. */
{
  let chamadas = 0;
  const adapter = fakeAdaptador({sessionId: 'ses_ccc333', onSessionId: async () => {
    chamadas++;
    if (chamadas === 1) throw new Error('rejeitado');
  }});
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, false);
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, true, 'retorno undefined (host void) continua fechando');
}
/* 4. O ACHADO: callback devolve null (nada foi gravado) — continua
      pendente e a próxima tentativa grava de verdade. */
{
  let modo = 'null';
  const written = [];
  const adapter = fakeAdaptador({sessionId: 'ses_ddd444', onSessionId: (id) => {
    if (modo === 'null') return null;
    written.push(id);
    return {ok: true};
  }});
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, false, 'null não é gravação: continua pendente');
  modo = 'grava';
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, true);
  assert.deepEqual(written, ['ses_ddd444']);
}
/* 5. Troca de sessão com a gravação antiga em voo: a conclusão tardia não
      fecha a sessão nova nem apaga o "já loguei" dela. */
{
  let abrirPortao;
  const portao = new Promise((resolve) => { abrirPortao = resolve; });
  const adapter = fakeAdaptador({onSessionId: (id) => {
    if (id === 'ses_velha') return portao.then(() => ({ok: true}));
    throw new Error('EPERM na nova');
  }});
  const adotandoVelha = adoptSession(adapter, 'ses_velha');
  await adoptSession(adapter, 'ses_nova');
  assert.equal(adapter.logs.length, 1, 'a falha da sessão nova logou uma vez');
  abrirPortao();
  await adotandoVelha;
  assert.equal(adapter.sessionId, 'ses_nova');
  assert.equal(adapter.sessionIdRecorded, false, 'a conclusão tardia não fecha a sessão nova');
  assert.equal(adapter.sessionIdFailureLogged, true, 'a conclusão tardia não apaga o logged da nova');
  await recordSessionId(adapter);
  assert.equal(adapter.logs.length, 1, 'a nova falha não loga de novo');
}
/* 6. Sem sessão ou sem callback: nada acontece. */
{
  const semSessao = fakeAdaptador({sessionId: '', onSessionId: () => { throw new Error('não devia chamar'); }});
  await recordSessionId(semSessao);
  const semCallback = fakeAdaptador({sessionId: 'ses_xyz999', onSessionId: undefined});
  await recordSessionId(semCallback);
  assert.equal(semCallback.sessionIdRecorded, false);
}
/* 7. Integração com o descritor de verdade e o callback do host lateral:
      o arquivo some antes da gravação (update devolve null) e volta; o
      ses_ tem de acabar gravado e a reabertura lê a mesma sessão. */
{
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-hunt-ses-'));
  const descriptor = conversations.createNativeConversation({runtime, courseId: 'calc', engine: 'opencode'});
  const salvo = fs.readFileSync(descriptor, 'utf8');
  const adapter = fakeAdaptador({onSessionId: (id) => conversations.updateNativeConversation(descriptor, {nativeSessionId: id}, {runtime})});
  fs.unlinkSync(descriptor);
  await adoptSession(adapter, 'ses_eee555');
  assert.equal(adapter.sessionIdRecorded, false, 'sem descritor no disco, o ses_ continua pendente');
  fs.writeFileSync(descriptor, salvo);
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, true);
  assert.equal(conversations.readNativeConversation(descriptor, {runtime}).nativeSessionId, 'ses_eee555');
  fs.rmSync(runtime, {recursive: true, force: true});
}

console.log('HUNT session-record PASSED');
