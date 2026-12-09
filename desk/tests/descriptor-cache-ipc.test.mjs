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
    /* O boot grava o descritor uma vez depois do `connected` do renderer: o
       `serve` cunha o ses_ na abertura da sessão e o adaptador o persiste
       (`onSessionId` em opencode-tutor-host.cjs), o que muda o mtime. Sem
       esperar essa gravação, ela cai entre o carimbo mais abaixo e a
       releitura e a asserção falha sem defeito nenhum — foi assim nos runs
       48284614825, 48281489004, 48323756404, 48284924113 e 48277294526.
       Espera-se a condição (o ses_ no descritor), não um prazo fixo. */
    await pollUntil(() => readJsonSnapshot(file), record => Boolean(record?.nativeSessionId), {timeout: 30000, what: 'o ses_ nativo gravado no descritor'});
    await interruptNextHistoryRead(app, file);
    const interrupted = await page.evaluate(() => window.desk.init());
    assert.equal(interrupted.session, file);
    assert.equal(interrupted.conversationStatus.invalid, true);
    const stamp = fs.statSync(file).mtimeMs;

    const retried = await page.evaluate(() => window.desk.init());
    assert.equal(fs.statSync(file).mtimeMs, stamp);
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
