/* Caça a bugs: `text_delta` atrasado depois que a fala já fechou. Um delta
   reentregue após o `message_end` (ou após o `text_end` do bloco) mutava a
   bolha assentada — o texto final crescia com o pedaço velho em silêncio.
   Os eventos entram pelo canal real (`pi-event`), como no
   `chat-events-ui.mjs`. Uso: `npm run hunts -- hunt-chat-delta`. */
import assert from 'node:assert/strict';
import {newRuntime, seedCourse, writeConfigJson, writeDeskJson, launchDesk, pageWindow, withArtifacts} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

await withArtifacts('hunt-chat-delta', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('hunt-chat-delta');
  const course = seedCourse(runtime, 'calc');
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo', path: course}]});
  writeDeskJson(runtime, {courseId: 'calc'});
  const app = ctx.app = await launchDesk({runtime});
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  await page.waitForSelector('#messages', {timeout: 30000});
  const bw = await pageWindow(app, page);

  await page.evaluate(async () => {
    const {S} = await import('./src/state.mjs');
    if (!S.currentSession) S.currentSession = 'conv-hunt';
    window.__huntEvents = 0;
    window.desk.onEvent(() => { window.__huntEvents++; });
    window.__huntBubbles = () => [...document.querySelectorAll('#messages .message.assistant .body')].map((el) => String(el.innerText || ''));
  });
  const conv = await page.evaluate(async () => (await import('./src/state.mjs')).S.currentSession);
  const bubbles = () => page.evaluate(() => window.__huntBubbles());
  let sent = 0;
  const send = async (payload) => {
    sent++;
    await bw.evaluate((win, event) => win.webContents.send('pi-event', event), payload);
    await page.waitForFunction((n) => window.__huntEvents >= n, sent, {timeout: 10000});
  };
  const upd = (runId, assistantMessageEvent) => ({type: 'message_update', runId, conversationId: conv, assistantMessageEvent});
  /* A pintura ao vivo assenta por sondagem (duas leituras iguais a
     150 ms): sem ela a bolha mutada ainda mostra o texto velho na leitura. */
  const assentada = async (marker) => {
    await pollUntil(bubbles, (list) => list.some((b) => b.includes(marker)), {what: `a bolha "${marker}" aparece`, timeout: 15000});
    let anterior = null;
    await pollUntil(async () => {
      const leitura = JSON.stringify(await bubbles());
      const estavel = leitura === anterior;
      anterior = leitura;
      return estavel;
    }, (v) => v === true, {what: 'a pintura das bolhas assenta', timeout: 15000, interval: 150});
    return bubbles();
  };

  /* Delta reentregue depois do `message_end`, antes do fecho do turno. */
  await send({type: 'agent_start', runId: 'run-delta-a', conversationId: conv});
  await send({type: 'message_start', runId: 'run-delta-a', conversationId: conv, message: {role: 'assistant', id: 'm-delta-a'}});
  await send(upd('run-delta-a', {type: 'text_delta', messageId: 'm-delta-a', contentIndex: 0, delta: 'fechado'}));
  await send({type: 'message_end', runId: 'run-delta-a', conversationId: conv, message: {role: 'assistant', id: 'm-delta-a', content: [{type: 'text', text: 'fechado'}]}});
  await send(upd('run-delta-a', {type: 'text_delta', messageId: 'm-delta-a', contentIndex: 0, delta: ' TARDE'}));
  await send({type: 'agent_settled', runId: 'run-delta-a', conversationId: conv});
  let all = await assentada('fechado');
  assert.deepEqual(all.filter((b) => b.includes('TARDE')), [], `delta depois do message_end não entra na bolha (${JSON.stringify(all)})`);
  assert.equal(all.filter((b) => b.trim() === 'fechado').length, 1, 'a bolha fica com o texto do message_end');

  /* Delta reentregue depois do `text_end` do bloco, ainda na mesma
     mensagem: o bloco encerrado não pode crescer de novo. */
  await send({type: 'agent_start', runId: 'run-delta-b', conversationId: conv});
  await send({type: 'message_start', runId: 'run-delta-b', conversationId: conv, message: {role: 'assistant', id: 'm-delta-b'}});
  await send(upd('run-delta-b', {type: 'text_start', messageId: 'm-delta-b', contentIndex: 0}));
  await send(upd('run-delta-b', {type: 'text_delta', messageId: 'm-delta-b', contentIndex: 0, delta: 'bloco'}));
  await send(upd('run-delta-b', {type: 'text_end', messageId: 'm-delta-b', contentIndex: 0, content: 'bloco'}));
  await send(upd('run-delta-b', {type: 'text_delta', messageId: 'm-delta-b', contentIndex: 0, delta: ' TARDE'}));
  await send({type: 'message_end', runId: 'run-delta-b', conversationId: conv, message: {role: 'assistant', id: 'm-delta-b', content: [{type: 'text', text: 'bloco'}]}});
  await send({type: 'agent_settled', runId: 'run-delta-b', conversationId: conv});
  all = await assentada('bloco');
  assert.deepEqual(all.filter((b) => b.includes('TARDE')), [], `delta depois do text_end não entra na bolha (${JSON.stringify(all)})`);
  assert.equal(all.filter((b) => b.trim() === 'bloco').length, 1, 'a bolha fica com o texto do text_end');

  console.log('HUNT chat-delta PASSED');
});
