/* Caça a bugs: o guarda do delta tardio (#825) sobre a combinação #825+#829.
   O guarda olhar só a marca `messageEnded` barrava também a mensagem NOVA
   que chega sem `message_start` — host que abre direto pelo delta (ou pelo
   fim): no mesmo turno, depois do `message_end` da mensagem 1, os deltas
   da mensagem 2 (outro messageId) eram descartados como se fossem o pedaço
   velho e o texto sumia. O guarda tem de valer só para a mensagem JÁ
   encerrada (mesmo messageId, ou sem messageId e sem mensagem nova
   aberta); mensagem nova com identidade própria é adotada. Inclui a
   conferência de que o `agent_start` de turno novo zera a marca. Os
   eventos entram pelo canal real (`pi-event`), como nos demais hunts de
   chat. Uso: `npm run hunts -- hunt-chat-delta-nova`. */
import assert from 'node:assert/strict';
import {newRuntime, seedCourse, writeConfigJson, writeDeskJson, launchDesk, pageWindow, withArtifacts} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

await withArtifacts('hunt-chat-delta-nova', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('hunt-chat-delta-nova');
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
    window.desk.onEvent(() => { window.__huntEvents++; });
    window.__huntBubbles = () => [...document.querySelectorAll('#messages .message.assistant .body')].map((el) => String(el.innerText || ''));
    window.__huntState = () => ({messageEnded: turnState.messageEnded, assistantId: turnState.assistantId});
  });
  const conv = await page.evaluate(async () => (await import('./src/state.mjs')).S.currentSession);
  const bubbles = () => page.evaluate(() => window.__huntBubbles());
  const state = () => page.evaluate(() => window.__huntState());
  let sent = 0;
  const send = async (payload) => {
    sent++;
    await bw.evaluate((win, event) => win.webContents.send('pi-event', event), payload);
    await page.waitForFunction((n) => window.__huntEvents >= n, sent, {timeout: 10000});
  };
  /* A pintura ao vivo assenta por sondagem (duas leituras iguais a 150 ms). */
  const assentada = async () => {
    let anterior = null;
    await pollUntil(async () => {
      const leitura = JSON.stringify(await bubbles());
      const estavel = leitura === anterior;
      anterior = leitura;
      return estavel;
    }, (v) => v === true, {what: 'a pintura das bolhas assenta', timeout: 15000, interval: 150});
    return bubbles();
  };
  const com = (list, text) => list.filter((b) => b.includes(text));

  /* A — caminho Pi (sem runId/conversationId): mensagem 2 abre direto pelo
     delta, sem message_start, depois do message_end da mensagem 1. */
  await send({type: 'agent_start'});
  await send({type: 'message_start', message: {role: 'assistant', id: 'm-a1'}});
  await send({type: 'message_update', assistantMessageEvent: {type: 'text_delta', messageId: 'm-a1', contentIndex: 0, delta: 'primeira-fala'}});
  await send({type: 'message_end', message: {role: 'assistant', id: 'm-a1', content: [{type: 'text', text: 'primeira-fala'}]}});
  assert.equal((await state()).messageEnded, true, 'A: a marca de encerrada sobe no message_end');
  /* Porteira de boot: a conexão de fundo pode remontar o histórico e
     limpar a tela uma vez; daqui em diante a primeira fala já assentou. */
  await pollUntil(bubbles, (list) => list.some((b) => b.includes('primeira-fala')), {what: 'a primeira fala assenta antes da segunda', timeout: 15000});
  await send({type: 'message_update', assistantMessageEvent: {type: 'text_delta', messageId: 'm-a2', contentIndex: 0, delta: 'segunda-fala'}});
  await send({type: 'message_update', assistantMessageEvent: {type: 'text_delta', messageId: 'm-a2', contentIndex: 0, delta: ' continua'}});
  await send({type: 'message_end', message: {role: 'assistant', id: 'm-a2', content: [{type: 'text', text: 'segunda-fala continua'}]}});
  await send({type: 'agent_settled'});
  let all = await assentada();
  assert.equal(com(all, 'segunda-fala continua').length, 1, `A: mensagem nova aberta pelo delta aparece (${JSON.stringify(all)})`);
  assert.equal(com(all, 'primeira-fala').length, 1, 'A: a primeira fala fica intacta');

  /* A2 — o mesmo sem etiqueta nenhuma de mensagem (delta sem messageId e
     sem message_start depois do fim): sem identidade nova não há como
     distinguir do pedaço velho — segue descartado, como na #825. */
  await send({type: 'agent_start'});
  await send({type: 'message_start', message: {role: 'assistant', id: 'm-a3'}});
  await send({type: 'message_update', assistantMessageEvent: {type: 'text_delta', messageId: 'm-a3', contentIndex: 0, delta: 'terceira'}});
  await send({type: 'message_end', message: {role: 'assistant', id: 'm-a3', content: [{type: 'text', text: 'terceira'}]}});
  await send({type: 'message_update', assistantMessageEvent: {type: 'text_delta', contentIndex: 0, delta: ' SEM-ID-TARDE'}});
  await send({type: 'agent_settled'});
  all = await assentada();
  assert.deepEqual(com(all, 'SEM-ID-TARDE'), [], `A2: delta sem messageId depois do fim segue descartado (${JSON.stringify(all)})`);

  /* B — variante etiquetada (runId/conversationId): mensagem 2 pelo delta. */
  await send({type: 'agent_start', runId: 'run-b', conversationId: conv});
  await send({type: 'message_start', runId: 'run-b', conversationId: conv, message: {role: 'assistant', id: 'm-b1'}});
  await send({type: 'message_update', runId: 'run-b', conversationId: conv, assistantMessageEvent: {type: 'text_delta', messageId: 'm-b1', contentIndex: 0, delta: 'b-primeira'}});
  await send({type: 'message_end', runId: 'run-b', conversationId: conv, message: {role: 'assistant', id: 'm-b1', content: [{type: 'text', text: 'b-primeira'}]}});
  await send({type: 'message_update', runId: 'run-b', conversationId: conv, assistantMessageEvent: {type: 'text_delta', messageId: 'm-b2', contentIndex: 0, delta: 'b-segunda'}});
  await send({type: 'message_end', runId: 'run-b', conversationId: conv, message: {role: 'assistant', id: 'm-b2', content: [{type: 'text', text: 'b-segunda'}]}});
  await send({type: 'agent_settled', runId: 'run-b', conversationId: conv});
  all = await assentada();
  assert.equal(com(all, 'b-segunda').length, 1, `B: mensagem nova pelo delta aparece também etiquetada (${JSON.stringify(all)})`);

  /* C — regressão da #825: delta da MESMA mensagem encerrada não entra. */
  await send({type: 'agent_start', runId: 'run-c', conversationId: conv});
  await send({type: 'message_start', runId: 'run-c', conversationId: conv, message: {role: 'assistant', id: 'm-c1'}});
  await send({type: 'message_update', runId: 'run-c', conversationId: conv, assistantMessageEvent: {type: 'text_delta', messageId: 'm-c1', contentIndex: 0, delta: 'c-fechado'}});
  await send({type: 'message_end', runId: 'run-c', conversationId: conv, message: {role: 'assistant', id: 'm-c1', content: [{type: 'text', text: 'c-fechado'}]}});
  await send({type: 'message_update', runId: 'run-c', conversationId: conv, assistantMessageEvent: {type: 'text_delta', messageId: 'm-c1', contentIndex: 0, delta: ' TARDE'}});
  await send({type: 'agent_settled', runId: 'run-c', conversationId: conv});
  all = await assentada();
  assert.deepEqual(com(all, 'TARDE'), [], `C: delta da mesma mensagem encerrada segue fora (${JSON.stringify(all)})`);
  assert.equal(com(all, 'c-fechado').length, 1, 'C: a bolha fica com o texto assentado');

  /* D — turno novo: o agent_start zera a marca (resetAssistantBuffers), e o
     primeiro delta do turno seguinte vale mesmo sem message_start. */
  await send({type: 'agent_start', runId: 'run-d', conversationId: conv});
  let st = await state();
  assert.equal(st.messageEnded, false, 'D: agent_start de turno novo zera messageEnded');
  await send({type: 'message_update', runId: 'run-d', conversationId: conv, assistantMessageEvent: {type: 'text_delta', messageId: 'm-d1', contentIndex: 0, delta: 'd-direto'}});
  await send({type: 'message_end', runId: 'run-d', conversationId: conv, message: {role: 'assistant', id: 'm-d1', content: [{type: 'text', text: 'd-direto'}]}});
  await send({type: 'agent_settled', runId: 'run-d', conversationId: conv});
  all = await assentada();
  assert.equal(com(all, 'd-direto').length, 1, `D: delta direto no turno novo aparece (${JSON.stringify(all)})`);

  /* E — mensagem nova que chega só pelo message_end (sem delta nem
     message_start), depois do fim da anterior: nenhuma mensagem aberta,
     o fim abre direto e o texto assenta. */
  await send({type: 'agent_start'});
  await send({type: 'message_start', message: {role: 'assistant', id: 'm-e1'}});
  await send({type: 'message_update', assistantMessageEvent: {type: 'text_delta', messageId: 'm-e1', contentIndex: 0, delta: 'e-primeira'}});
  await send({type: 'message_end', message: {role: 'assistant', id: 'm-e1', content: [{type: 'text', text: 'e-primeira'}]}});
  await send({type: 'message_end', message: {role: 'assistant', id: 'm-e2', content: [{type: 'text', text: 'direto-do-fim'}]}});
  await send({type: 'agent_settled'});
  all = await assentada();
  assert.equal(com(all, 'direto-do-fim').length, 1, `E: mensagem só pelo message_end assenta (${JSON.stringify(all)})`);
  assert.equal(com(all, 'e-primeira').length, 1, 'E: a primeira fala fica intacta');

  console.log('HUNT chat-delta-nova PASSED');
});
