import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {launchDesk, newRuntime, reviewShot, screenshotDirectory, seedCourse, seedNativeSession, writeConfigJson, writeDeskJson} from './helpers.mjs';
import {closeApp} from './proc-tree.mjs';
import {pollUntil, readJsonSnapshot} from './waits.mjs';

async function interruptNextHistoryRead(app, file) {
  await app.evaluate(({app}, file) => {
    const fs = process.getBuiltinModule('node:fs');
    const path = process.getBuiltinModule('node:path');
    const require = process.getBuiltinModule('node:module').createRequire(path.join(app.getAppPath(), 'main.cjs'));
    const {DescriptorCache} = require('./src/agents/descriptor-cache.cjs');
    const get = DescriptorCache.prototype.get;
    DescriptorCache.prototype.get = function withReadFailure(candidate, options) {
      if (candidate !== file || !options?.messages) return get.call(this, candidate, options);
      DescriptorCache.prototype.get = get;
      const old = new Date(2000, 0, 1);
      fs.utimesSync(file, old, old);
      const read = fs.readFileSync;
      fs.readFileSync = function temporaryReadFailure(target, ...args) {
        if (target === file) throw Object.assign(new Error('simulated read failure'), {code: 'EIO'});
        return read.call(this, target, ...args);
      };
      try { return get.call(this, candidate, options); }
      finally { fs.readFileSync = read; }
    };
  }, file);
}

test('IPC: histórico da sessão reaparece depois de uma falha temporária de leitura', async () => {
  const runtime = newRuntime('descriptor-cache');
  const courseId = 'Synthetic';
  const course = seedCourse(runtime, courseId);
  const answer = 'O gráfico sintético tem uma raiz dupla.';
  const file = seedNativeSession(runtime, [{role: 'assistant', content: [{type: 'text', text: answer}]}], {courseId});
  writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: courseId, name: 'Matéria sintética', path: course}]});
  writeDeskJson(runtime, {courseId, session: file});
  const app = await launchDesk({runtime});
  try {
    const page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForFunction(async file => {
      const {S} = await import('./src/state.mjs');
      return S.currentSession === file && S.connected && !S.connecting;
    }, file);
    await interruptNextHistoryRead(app, file);
    const interrupted = await page.evaluate(() => window.desk.init());
    assert.equal(interrupted.session, file);
    assert.equal(interrupted.conversationStatus.invalid, true);
    /* O retry não pode regravar a conversa, mas o mtime sozinho não prova
       isso: o boot ainda pode persistir o ses_ cunhado pelo serve depois
       deste ponto (`onSessionId`), mudando o mtime sem tocar nas mensagens
       — runs 48284614825, 48281489004, 48323756404, 48284924113,
       48277294526. E esse ses_ também pode nunca chegar ao descritor: se a
       gravação do `adoptSession` falhar, o adaptador só registra no log e o
       próximo connect reaproveita a ligação sem tentar de novo (run
       48343346082, Windows: 30 s de espera com o campo ainda nulo). Por
       isso a comparação é de conteúdo sem os campos de identidade do boot
       e o mtime só é cobrado quando eles não mudaram entre as leituras:
       aí, qualquer regrava apareceria no carimbo. */
    const readDescriptor = () => pollUntil(() => readJsonSnapshot(file), record => Boolean(record), {timeout: 10000, what: 'o descritor legível'});
    const withoutBootIdentity = record => {
      const copy = {...record};
      delete copy.nativeSessionId;
      delete copy.nativeEstablished;
      return copy;
    };
    const before = await readDescriptor();
    const stamp = fs.statSync(file).mtimeMs;

    const retried = await page.evaluate(() => window.desk.init());
    const after = await readDescriptor();
    assert.deepEqual(withoutBootIdentity(after), withoutBootIdentity(before));
    if (after.nativeSessionId === before.nativeSessionId && after.nativeEstablished === before.nativeEstablished) {
      const again = fs.statSync(file).mtimeMs;
      const settled = readJsonSnapshot(file);
      if (settled?.nativeSessionId === before.nativeSessionId && settled?.nativeEstablished === before.nativeEstablished) assert.equal(again, stamp);
    }
    if (process.env.MESA_REVIEW_SHOTS) {
      await page.evaluate(async data => (await import('./src/state.mjs')).loadCourse(data), retried);
      if (!retried.conversationStatus.invalid) await page.locator('#messages').getByText(answer).waitFor();
      const shots = screenshotDirectory('descriptor-cache');
      await reviewShot(page, shots, 'estado.png');
      console.log('captura: ' + path.join(shots, 'estado.png'));
    }
    assert.equal(retried.conversationStatus.invalid, false);
    assert.ok(retried.messages.some(message => message.content.some(part => part.text === answer)));
  } finally {
    await closeApp(app);
  }
});
