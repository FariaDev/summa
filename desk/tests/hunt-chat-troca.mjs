/* Caça a bugs: troca de conversa no meio do stream. O que era da conversa
   velha não pode pintar na nova — nem etiquetado com o conversationId/runId
   antigo (já coberto), nem sem etiqueta quando os eventos não carregam
   identidade de turno (caminho Pi): um delta ou um `message_end` da
   mensagem velha, chegando depois que a conversa nova abriu o próprio
   turno, nascia como bolha estranha na tela errada. A troca simulada
   espelha a real (`state.mjs`): busy cai, a sessão vira a corrente e o
   histórico remonta. Uso: `npm run hunts -- hunt-chat-troca`. */
import assert from 'node:assert/strict';
import {newRuntime, seedCourse, writeConfigJson, writeDeskJson, launchDesk, pageWindow, withArtifacts} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

await withArtifacts('hunt-chat-troca', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('hunt-chat-troca');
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
    if (!S.currentSession) S.currentSession = 'conv-velha';
    window.__huntEvents = 0;
    window.desk.onEvent(() => { window.__huntEvents++; });
    window.__huntBubbles = () => [...document.querySelectorAll('#messages .message.assistant .body')].map((el) => String(el.innerText || ''));
    window.__huntSwitch = async (session) => {
      const {S: state, setBusy} = await import('./src/state.mjs');
      const {showHistory} = await import('./src/chat/chat.mjs');
      setBusy(false);
      state.currentSession = session;
      showHistory([], [], null);
    };
  });
  const convVelha = await page.evaluate(async () => (await import('./src/state.mjs')).S.currentSession);
  const bubbles = () => page.evaluate(() => window.__huntBubbles());
  const switchTo = (session) => page.evaluate((s) => window.__huntSwitch(s), session);
  let sent = 0;
  const send = async (payload) => {
    sent++;
    await bw.evaluate((win, event) => win.webContents.send('pi-event', event), payload);
    await page.waitForFunction((n) => window.__huntEvents >= n, sent, {timeout: 10000});
  };
  const updVelha = (assistantMessageEvent) => ({type: 'message_update', runId: 'run-velha', conversationId: convVelha, assistantMessageEvent});
  /* A pintura ao vivo assenta por sondagem (duas leituras iguais a
     150 ms): sem ela a bolha infiltrada ainda não tem texto na leitura. */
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

  /* Turno na conversa velha, troca no meio, delta velho etiquetado e sem
     etiqueta enquanto a nova está parada: nada pinta. */
  await send({type: 'agent_start', runId: 'run-velha', conversationId: convVelha});
  await send({type: 'message_start', runId: 'run-velha', conversationId: convVelha, message: {role: 'assistant', id: 'm-velha'}});
  await send(updVelha({type: 'text_delta', messageId: 'm-velha', contentIndex: 0, delta: 'da-conversa-velha'}));
  await switchTo('conv-nova');
  let all = await bubbles();
  assert.deepEqual(all, [], 'a troca apaga a bolha viva da conversa velha');
  await send({type: 'message_update', conversationId: convVelha, assistantMessageEvent: {type: 'text_delta', messageId: 'm-velha', contentIndex: 0, delta: ' etiquetado-tarde'}});
  await send({type: 'message_update', assistantMessageEvent: {type: 'text_delta', messageId: 'm-velha', contentIndex: 0, delta: ' sem-etiqueta-tarde'}});
  all = await bubbles();
  assert.deepEqual(all, [], `delta tardio não pinta na conversa nova parada (${JSON.stringify(all)})`);

  /* A conversa nova abre turno próprio sem etiquetas (estilo Pi); o delta
     da mensagem velha chega no meio dele e não pode nascer bolha. */
  await send({type: 'agent_start'});
  await send({type: 'message_start', message: {role: 'assistant', id: 'm-nova'}});
  await send({type: 'message_update', assistantMessageEvent: {type: 'text_delta', messageId: 'm-nova', contentIndex: 0, delta: 'resposta-nova'}});
  await send({type: 'message_update', assistantMessageEvent: {type: 'text_delta', messageId: 'm-velha', contentIndex: 0, delta: ' infiltrou'}});
  await send({type: 'message_end', message: {role: 'assistant', id: 'm-nova', content: [{type: 'text', text: 'resposta-nova'}]}});
  await send({type: 'agent_settled'});
  all = await assentada('resposta-nova');
  assert.deepEqual(all.filter((b) => b.includes('infiltrou')), [], `delta da mensagem velha não infiltra no turno novo (${JSON.stringify(all)})`);
  assert.equal(all.filter((b) => b.trim() === 'resposta-nova').length, 1, 'a resposta nova fecha numa bolha só');

  /* O `message_end` velho sem etiqueta, no meio do turno novo, também não
     pode assentar texto estranho na conversa errada. */
  await send({type: 'agent_start'});
  await send({type: 'message_start', message: {role: 'assistant', id: 'm-nova-2'}});
  await send({type: 'message_update', assistantMessageEvent: {type: 'text_delta', messageId: 'm-nova-2', contentIndex: 0, delta: 'segunda-resposta'}});
  /* Ordem adversária (corrida real do CI, jobs 149002338930/149002675693):
     o fecho atrasado do turno anterior e o `agent_start` do turno de novo,
     sem etiqueta, com a mensagem nova aberta. Nem recolhimento nem reentrega
     podem apagar a identidade da mensagem aberta — sem ela o guarda perde
     o `message_end` velho logo abaixo e os blocos se partem em duas bolhas.
     Antes deles, a adoção de sessão do boot: `currentSession` troca e volta
     no meio da fala, recolhendo o turno como `switched` com o DOM intacto. */
  await page.evaluate(async () => {
    const {S} = await import('./src/state.mjs');
    S.currentSession = 'conv-boot';
    window.dispatchEvent(new Event('desk-conversation-changed'));
    S.currentSession = 'conv-nova';
  });
  await send({type: 'agent_settled'});
  await send({type: 'agent_start'});
  await send({type: 'message_end', message: {role: 'assistant', id: 'm-velha', content: [{type: 'text', text: 'texto-velho'}]}});
  await send({type: 'message_end', message: {role: 'assistant', id: 'm-nova-2', content: [{type: 'text', text: 'segunda-resposta'}]}});
  await send({type: 'agent_settled'});
  all = await assentada('segunda-resposta');
  assert.deepEqual(all.filter((b) => b.includes('texto-velho')), [], `message_end velho não assenta na conversa nova (${JSON.stringify(all)})`);
  assert.equal(all.filter((b) => b.trim() === 'segunda-resposta').length, 1, 'a segunda resposta fecha numa bolha só');

  /* Proteção existente: erro fatal recolhe a corrida e o replay do MESMO
     run depois da queda não pinta de novo (sem duplicar a fala). */
  await switchTo(convVelha);
  await send({type: 'agent_start', runId: 'run-queda', conversationId: convVelha});
  await send({type: 'message_start', runId: 'run-queda', conversationId: convVelha, message: {role: 'assistant', id: 'm-queda'}});
  await send({type: 'message_update', runId: 'run-queda', conversationId: convVelha, assistantMessageEvent: {type: 'text_delta', messageId: 'm-queda', contentIndex: 0, delta: 'parcial-d'}});
  await send({type: 'desk_error', code: 'QUEDA', message: 'conexão caiu no teste', fatal: true, conversationId: convVelha});
  await send({type: 'agent_start', runId: 'run-queda', conversationId: convVelha});
  await send({type: 'message_start', runId: 'run-queda', conversationId: convVelha, message: {role: 'assistant', id: 'm-queda'}});
  await send({type: 'message_update', runId: 'run-queda', conversationId: convVelha, assistantMessageEvent: {type: 'text_delta', messageId: 'm-queda', contentIndex: 0, delta: 'parcial-d'}});
  await send({type: 'message_end', runId: 'run-queda', conversationId: convVelha, message: {role: 'assistant', id: 'm-queda', content: [{type: 'text', text: 'parcial-d completo'}]}});
  await send({type: 'agent_settled', runId: 'run-queda', conversationId: convVelha});
  /* Pintura assenta por sondagem, como no assentada() acima. */
  let anteriorQueda = null;
  await pollUntil(async () => {
    const leitura = JSON.stringify(await bubbles());
    const estavel = leitura === anteriorQueda;
    anteriorQueda = leitura;
    return estavel;
  }, (v) => v === true, {what: 'a pintura das bolhas assenta', timeout: 15000, interval: 150});
  all = await bubbles();
  assert.deepEqual(all.filter((b) => b.includes('completo')), [], `replay de corrida recolhida não pinta (${JSON.stringify(all)})`);
  assert.ok(all.filter((b) => b.includes('parcial-d')).length <= 1, 'o replay não duplica a fala na tela');

  console.log('HUNT chat-troca PASSED');
});
