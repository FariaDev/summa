/* Caça a bugs: `agent_settled` duplicado do MESMO turno. Um transporte que
   reentrega (reconexão, replay do host) não pode fechar o turno duas vezes:
   o segundo fecho emitia `desk-idle` de novo (a fila drenaria sobre um
   turno que ainda não abriu) e, voltando como cancelado, segurava a fila
   com `desk-held` sobre um turno que já tinha fechado bem. Os eventos
   entram pelo canal real (`pi-event`), como no `chat-events-ui.mjs`.
   Uso: `npm run hunts -- hunt-chat-settled`. */
import assert from 'node:assert/strict';
import {newRuntime, seedCourse, writeConfigJson, writeDeskJson, launchDesk, pageWindow, withArtifacts} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

await withArtifacts('hunt-chat-settled', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('hunt-chat-settled');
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
    const {turnState} = await import('./src/chat/chat-turn-state.mjs');
    if (!S.currentSession) S.currentSession = 'conv-hunt';
    window.__huntEvents = 0;
    window.__huntWindow = [];
    window.desk.onEvent(() => { window.__huntEvents++; });
    for (const name of ['desk-idle', 'desk-failed', 'desk-held']) window.addEventListener(name, () => window.__huntWindow.push(name));
    window.__huntState = () => ({
      busy: S.busy, turnCancelled: S.turnCancelled, turnClosed: turnState.turnClosed,
      win: [...window.__huntWindow],
    });
  });
  const conv = await page.evaluate(async () => (await import('./src/state.mjs')).S.currentSession);
  const state = () => page.evaluate(() => window.__huntState());
  let sent = 0;
  const send = async (payload) => {
    sent++;
    await bw.evaluate((win, event) => win.webContents.send('pi-event', event), payload);
    await page.waitForFunction((n) => window.__huntEvents >= n, sent, {timeout: 10000});
  };
  const idleCount = (st) => st.win.filter((name) => name === 'desk-idle').length;
  const heldCount = (st) => st.win.filter((name) => name === 'desk-held').length;

  /* Turno mínimo em ordem até o fecho. */
  const turnoLimpo = async (runId, marker) => {
    await send({type: 'agent_start', runId, conversationId: conv});
    await send({type: 'message_start', runId, conversationId: conv, message: {role: 'assistant', id: `m-${runId}`}});
    await send({type: 'message_update', runId, conversationId: conv, assistantMessageEvent: {type: 'text_delta', messageId: `m-${runId}`, contentIndex: 0, delta: marker}});
    await send({type: 'message_end', runId, conversationId: conv, message: {role: 'assistant', id: `m-${runId}`, content: [{type: 'text', text: marker}]}});
    await send({type: 'agent_settled', runId, conversationId: conv});
  };

  await turnoLimpo('run-alvo', 'resposta-alvo');
  let st = await pollUntil(state, (v) => v.busy === false && idleCount(v) === 1, {what: 'o fecho normal libera o turno e emite um desk-idle', timeout: 15000});
  assert.equal(st.turnClosed, true, 'o fecho normal recolhe o turno');

  /* O mesmo fecho chega de novo (reentrega): nada pode acontecer outra vez. */
  await send({type: 'agent_settled', runId: 'run-alvo', conversationId: conv});
  st = await state();
  assert.equal(idleCount(st), 1, `settled duplicado não emite desk-idle de novo (emitiu ${idleCount(st)})`);
  assert.equal(st.busy, false, 'settled duplicado não mexe no busy');

  /* E se o duplicado volta como cancelado: não segura a fila nem marca o
     cancelamento sobre o turno que fechou bem. */
  await send({type: 'agent_settled', runId: 'run-alvo', conversationId: conv, cancelled: true});
  st = await state();
  assert.equal(heldCount(st), 0, 'settled cancelado duplicado não segura a fila (desk-held)');
  assert.equal(st.turnCancelled, false, 'settled cancelado duplicado não marca turnCancelled');

  /* O fecho PRÓPRIO cancelado (o Parar já segurou a fila) segue valendo
     quando chega: libera o composer sem desk-held repetido. */
  await send({type: 'agent_start', runId: 'run-parar', conversationId: conv});
  await page.evaluate(async () => {
    const {turnState} = await import('./src/chat/chat-turn-state.mjs');
    const {settleTurn} = await import('./src/chat/chat-turn.mjs');
    turnState.stoppedTurn = true;
    settleTurn({reason: 'stopped'});
  });
  await send({type: 'agent_settled', runId: 'run-parar', conversationId: conv, cancelled: true});
  st = await state();
  assert.equal(heldCount(st), 0, 'fecho próprio do Parar não repete o desk-held');
  assert.equal(idleCount(st), 1, 'fecho cancelado não emite desk-idle');

  console.log('HUNT chat-settled PASSED');
});
