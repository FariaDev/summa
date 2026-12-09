// node tests/chat-turn-mark-guard-ui.mjs — o `turn_mark` de um runId alheio
// não pinta no turno vivo; o do runId dono pinta (#551). Importa os módulos
// reais do renderer e monta um turno em memória, sem motor.
import assert from 'node:assert/strict';
import {newRuntime, seedCourse, writeConfigJson, writeDeskJson, launchDesk, pageWindow, withArtifacts} from './helpers.mjs';

await withArtifacts('chat-turn-mark-guard', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('turn-mark-guard');
  const course = seedCourse(runtime, 'calc');
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo', path: course}]});
  writeDeskJson(runtime, {courseId: 'calc'});
  const app = ctx.app = await launchDesk({runtime});
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  await page.waitForSelector('#messages', {timeout: 30000});

  const result = await page.evaluate(async () => {
    const {turnState} = await import('./src/chat/chat-turn-state.mjs');
    const turn = await import('./src/chat/chat-turn.mjs');
    const worklog = await import('./src/worklog/worklog.mjs');
    const timeline = await import('./src/timeline.mjs');
    const saved = {log: turnState.turnLog, track: turnState.turnTrack, run: turnState.turnRunId, last: turnState.lastSettledTurn};
    const workBefore = document.querySelectorAll('#messages article.work').length;
    turnState.lastSettledTurn = null;
    turnState.turnRunId = 'run-1';
    turnState.turnLog = worklog.createLog(Date.now());
    turnState.turnTrack = timeline.beginTrack(timeline.createTrack());
    const foreign = turn.markRefusedTurn({runId: 'run-2', text: 'não deve pintar'});
    const afterForeign = turnState.turnLog.steps.length;
    const own = turn.markRefusedTurn({runId: 'run-1', text: 'Modelo indisponível.'});
    const afterOwn = turnState.turnLog.steps.length;
    for (const el of [...document.querySelectorAll('#messages article.work')].slice(workBefore)) el.remove();
    turnState.turnLog = saved.log;
    turnState.turnTrack = saved.track;
    turnState.turnRunId = saved.run;
    turnState.lastSettledTurn = saved.last;
    return {foreign, afterForeign, own, afterOwn};
  });

  assert.equal(result.foreign, false, 'turn_mark de runId alheio não pinta');
  assert.equal(result.afterForeign, 0, 'o runId alheio não ganha passo');
  assert.equal(result.own, true, 'turn_mark do runId dono pinta');
  assert.equal(result.afterOwn, 1, 'o runId dono ganha um passo só');

  /* #654: o aviso de recusa que chega atrasado (outro turno já abriu) não
     volta como toast — com turnId, a marca fica com o turno/descritor. */
  await page.evaluate(async () => {
    const {turnState} = await import('./src/chat/chat-turn-state.mjs');
    const worklog = await import('./src/worklog/worklog.mjs');
    const timeline = await import('./src/timeline.mjs');
    turnState.lastSettledTurn = null;
    turnState.turnRunId = 'run-1';
    turnState.turnLog = worklog.createLog(Date.now());
    turnState.turnTrack = timeline.beginTrack(timeline.createTrack());
    document.querySelector('#toast')?.replaceChildren();
    /* Ouve o mesmo canal que o handler do chat: registrado depois dele, o
       flag só acende quando o aviso já foi tratado (ordem do Set do preload). */
    window.__avisoVisto = false;
    window.desk?.onEvent?.(() => { window.__avisoVisto = true; });
  });
  await (await pageWindow(app, page)).evaluate((bw, payload) => bw.webContents.send('pi-event', payload), {
    type: 'desk_warn', code: 'OPENCODE_MODEL_UNAVAILABLE', turnId: 'u1', runId: 'run-2',
    message: 'opencode.controls.savedUnavailableRetry', model: undefined, thinkingLevel: '',
  });
  await page.waitForFunction(() => window.__avisoVisto === true, null, {timeout: 10000});
  const late = await page.evaluate(async () => {
    const {turnState} = await import('./src/chat/chat-turn-state.mjs');
    const steps = turnState.turnLog?.steps.length ?? -1;
    for (const el of document.querySelectorAll('#messages article.work')) el.remove();
    turnState.turnLog = null;
    return {steps, toasts: document.querySelector('#toast')?.childElementCount ?? -1};
  });
  assert.equal(late.toasts, 0, `aviso atrasado com turnId não vira toast (veio ${late.toasts})`);
  assert.equal(late.steps, 0, 'a marca alheia não pinta no turno novo');
});

console.log('chat-turn-mark-guard-ui: ok');
