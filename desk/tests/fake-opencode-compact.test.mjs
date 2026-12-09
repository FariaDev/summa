/* A compactação automática DURANTE o turno (#623 item 8): com
   `FAKE_OPENCODE_AUTO_COMPACT_DURING=1` e `AFTER>1`, o fake contava o turno
   duas vezes (`autoCompactBeforeEnd` e `scheduleAutoCompact` incrementavam
   `session.turns`), então a compactação disparava no turno errado. O turno
   seguinte tem de compactar DURANTE o turno 2 — e nada no turno 1. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createFakeOpencodeServe} from './fake-opencode.mjs';

const require = createRequire(import.meta.url);
const {NativeService} = require('../src/agents/service.cjs');
const {OpenCodeAdapter} = require('../src/agents/opencode-adapter.cjs');
const {nativePersistence} = require('../src/agents/native-persistence.cjs');
const conversations = require('../src/agents/conversations.cjs');

const PASSWORD = 'senha-de-teste';
const fakeReadVersion = async () => 'opencode v2.2.4';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(events, predicate, label) {
  for (let i = 0; i < 300; i++) {
    if (events.some(predicate)) return;
    await sleep(10);
  }
  throw Error(`evento não chegou: ${label}`);
}

const settledCount = (events) => events.filter((event) => event.type === 'agent_settled').length;
/* O serviço traduz o fim da compactação automática no aviso
   `OPENCODE_COMPACTED` (o `compaction_start` interno não sai do adaptador). */
const compactionNotices = (events) => events.filter((event) => event.type === 'desk_warn' && event.code === 'OPENCODE_COMPACTED').length;

test('compactação durante o turno 2 (AFTER=2) não dispara no turno 1', async (t) => {
  const serve = await createFakeOpencodeServe({password: PASSWORD, autoCompact: 'ended', autoCompactAfter: 2, autoCompactDuring: true, autoCompactDelayMs: 10});
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-fake-compact-'));
  const descriptor = conversations.createNativeConversation({runtime, courseId: 'calc', engine: 'opencode'});
  const persistence = nativePersistence({descriptor, runtime, preview: ''});
  const adapter = new OpenCodeAdapter({conversationId: 'conv-1', sessionId: '', directory: '/tmp/mesa-ws/conv-1',
    acquire: async () => ({baseUrl: serve.url, password: PASSWORD, binary: '/fake/opencode'}),
    persistDelivery: persistence.persistDelivery, readVersion: fakeReadVersion,
    onSessionId: (id) => conversations.updateNativeConversation(descriptor, {nativeSessionId: id}, {runtime})});
  const service = new NativeService({adapter, engine: 'opencode', onMessages: persistence.onMessages,
    lastTurn: persistence.lastTurn, onTurn: persistence.onTurn});
  const events = [];
  service.on('event', (event) => events.push(event));
  t.after(async () => { service.stop(); await serve.close(); fs.rmSync(runtime, {recursive: true, force: true}); });

  await service.request('prompt', {message: 'Primeiro turno'});
  await waitFor(events, () => settledCount(events) >= 1, 'primeiro turno');
  await sleep(300);
  assert.equal(compactionNotices(events), 0, 'nada de compactação no turno 1 (AFTER=2)');

  await service.request('prompt', {message: 'Segundo turno'});
  await waitFor(events, () => settledCount(events) >= 2, 'segundo turno');
  await sleep(300);
  assert.equal(compactionNotices(events), 1, 'a compactação dispara uma vez, no turno 2');
  assert.ok(events.findIndex((event) => event.type === 'desk_warn' && event.code === 'OPENCODE_COMPACTED') < events.findLastIndex((event) => event.type === 'agent_settled'),
    'a compactação do turno 2 chega antes do fim dele (DURING)');
});
