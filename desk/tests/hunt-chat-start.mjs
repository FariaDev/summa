/* Caça a bugs: `agent_start` duplicado no meio do stream do MESMO turno.
   Um transporte que reentrega o começo do turno não pode apagar os buffers
   da fala em voo: os deltas anteriores viravam uma bolha órfã com texto
   parcial e o texto final nascia numa segunda bolha. Os eventos entram
   pelo canal real (`pi-event`), como no `chat-events-ui.mjs`.
   Uso: `npm run hunts -- hunt-chat-start`. */
import assert from 'node:assert/strict';
import {newRuntime, seedCourse, writeConfigJson, writeDeskJson, launchDesk, pageWindow, withArtifacts} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

await withArtifacts('hunt-chat-start', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('hunt-chat-start');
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

  /* Turno normal, sem repetição: uma bolha só com o texto inteiro. */
  await send({type: 'agent_start', runId: 'run-normal', conversationId: conv});
  await send({type: 'message_start', runId: 'run-normal', conversationId: conv, message: {role: 'assistant', id: 'm-normal'}});
  await send(upd('run-normal', {type: 'text_delta', messageId: 'm-normal', contentIndex: 0, delta: 'turno normal'}));
  await send({type: 'message_end', runId: 'run-normal', conversationId: conv, message: {role: 'assistant', id: 'm-normal', content: [{type: 'text', text: 'turno normal'}]}});
  await send({type: 'agent_settled', runId: 'run-normal', conversationId: conv});
  let all = await pollUntil(bubbles, (list) => list.some((b) => b.includes('turno normal')), {what: 'a bolha do turno normal aparece', timeout: 15000});
  assert.equal(all.filter((b) => b.includes('turno normal')).length, 1, 'turno normal fecha numa bolha só');

  /* O começo do turno chega de novo, já com texto em voo: a fala não pode
     se partir em duas bolhas nem perder o que já chegou. */
  await send({type: 'agent_start', runId: 'run-dup', conversationId: conv});
  await send({type: 'message_start', runId: 'run-dup', conversationId: conv, message: {role: 'assistant', id: 'm-dup'}});
  await send(upd('run-dup', {type: 'text_delta', messageId: 'm-dup', contentIndex: 0, delta: 'parte-um'}));
  await send({type: 'agent_start', runId: 'run-dup', conversationId: conv});
  await send(upd('run-dup', {type: 'text_delta', messageId: 'm-dup', contentIndex: 0, delta: ' parte-dois'}));
  await send({type: 'message_end', runId: 'run-dup', conversationId: conv, message: {role: 'assistant', id: 'm-dup', content: [{type: 'text', text: 'parte-um parte-dois'}]}});
  await send({type: 'agent_settled', runId: 'run-dup', conversationId: conv});
  await pollUntil(bubbles, (list) => list.some((b) => b.includes('parte-um parte-dois')), {what: 'a bolha final do turno repetido aparece', timeout: 15000});
  /* A pintura ao vivo assenta por sondagem (duas leituras iguais a 150 ms):
     sem ela a leitura pega a bolha órfã ainda vazia e o hunt passa sem
     enxergar o defeito. */
  let anterior = null;
  await pollUntil(async () => {
    const leitura = JSON.stringify(await bubbles());
    const estavel = leitura === anterior;
    anterior = leitura;
    return estavel;
  }, (v) => v === true, {what: 'a pintura das bolhas assenta', timeout: 15000, interval: 150});
  all = await bubbles();
  assert.equal(all.filter((b) => b.includes('parte-um parte-dois')).length, 1, `start duplicado não duplica a bolha (${JSON.stringify(all)})`);
  assert.deepEqual(all.filter((b) => b.trim() === 'parte-um'), [], `os deltas de antes do start repetido não ficam órfãos (${JSON.stringify(all)})`);

  console.log('HUNT chat-start PASSED');
});
