/* Caracterização do despachante de eventos do chat (#723): a sequência
   completa entra pelo canal real (`pi-event` → `window.desk.onEvent`) e cada
   fase confere o que o evento muda no estado (`S`/`turnState`) e na tela
   (bolhas, diário, toast, aviso), na ordem em que os eventos chegam. Este
   teste nasceu ANTES de o despacho sair de `chat.mjs` para `chat-events.mjs`
   e tem de ficar verde sem mudar assert dos dois lados da mudança.
   A sonda entra DEPOIS do handler do chat no `Set` do preload: quando a
   contagem sobe, o despacho daquele evento já rodou por inteiro. */
import assert from 'node:assert/strict';
import {newRuntime, seedCourse, writeConfigJson, writeDeskJson, launchDesk, pageWindow, withArtifacts} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

await withArtifacts('chat-events', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('chat-events');
  const course = seedCourse(runtime, 'calc');
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo', path: course}]});
  writeDeskJson(runtime, {courseId: 'calc'});
  const app = ctx.app = await launchDesk({runtime});
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  await page.waitForSelector('#messages', {timeout: 30000});
  const bw = await pageWindow(app, page);

  const setup = await page.evaluate(async () => {
    const {S} = await import('./src/state.mjs');
    const {turnState} = await import('./src/chat/chat-turn-state.mjs');
    if (!S.currentSession) S.currentSession = 'conv-carac';
    S.busyStall = 7;
    window.__caracEvents = [];
    window.__caracWindow = [];
    window.desk.onEvent((e) => { window.__caracEvents.push(e && typeof e === 'object' ? String(e.type || '') : typeof e); });
    for (const name of ['desk-idle', 'desk-failed', 'desk-held']) window.addEventListener(name, () => window.__caracWindow.push(name));
    window.__caracStall = (n) => { S.busyStall = n; };
    window.__caracState = () => {
      const steps = (turnState.turnLog?.steps || []).map((s) => ({
        id: String(s.id || ''), kind: s.kind || '', status: s.status || '',
        name: String(s.name || s.toolName || ''), text: String(s.text || ''), error: String(s.error || ''),
      }));
      const bubbles = [...document.querySelectorAll('#messages .message')].map((el) => ({
        text: String(el.querySelector('.body')?.innerText || ''),
        time: el.querySelector('.message-time')?.textContent || '',
        title: el.querySelector('.message-time')?.title || '',
        latest: el.hasAttribute('data-latest-answer'),
        user: el.classList.contains('user'),
      }));
      const note = document.querySelector('#free-limit-note');
      return {
        busy: S.busy, connected: S.connected, busyStall: S.busyStall, turnCancelled: S.turnCancelled,
        runId: turnState.turnRunId, promptArmed: turnState.promptArmed, stoppedTurn: turnState.stoppedTurn,
        turnClosed: turnState.turnClosed, hasLog: !!turnState.turnLog,
        assistantId: turnState.assistantId, assistantText: turnState.assistantText,
        assistantEnded: turnState.assistantEnded, messageEnded: turnState.messageEnded,
        thinkingOpenKey: turnState.thinkingOpenKey, steps, lastRun: turnState.lastSettledTurn?.runId ?? null,
        limitEntries: turnState.limitEntries.length, limitShown: turnState.limitShown,
        activityNotice: turnState.activityNotice?.message ?? null,
        turnFreeLimit: turnState.turnFreeLimit, turnHadAnswer: turnState.turnHadAnswer,
        bubbles, toasts: [...document.querySelectorAll('#toast > *')].map((el) => String(el.textContent || '')),
        events: [...window.__caracEvents], win: [...window.__caracWindow],
        note: note ? {hidden: note.hidden, text: String(note.querySelector('.free-limit-text')?.textContent || '')} : null,
        dialogOpen: document.querySelector('#pi-dialog')?.open ?? null,
        composer: document.getElementById('composer-field')?.value ?? null,
        activityText: String(document.querySelector('#activity')?.textContent || ''),
        autoCompactHidden: document.querySelector('#auto-compact')?.hidden ?? null,
        workCount: document.querySelectorAll('#messages article.work').length,
      };
    };
    return {session: S.currentSession, connected: S.connected};
  });
  const conv = setup.session;
  const state = () => page.evaluate(() => window.__caracState());
  let sent = 0;
  const send = async (payload) => {
    sent++;
    await bw.evaluate((win, event) => win.webContents.send('pi-event', event), payload);
    await page.waitForFunction((n) => window.__caracEvents.length >= n, sent, {timeout: 10000});
  };
  const idleCount = (st) => st.win.filter((name) => name === 'desk-idle').length;
  const failedCount = (st) => st.win.filter((name) => name === 'desk-failed').length;
  const bubbleCom = (st, text) => st.bubbles.filter((b) => !b.user && b.text.includes(text));

  /* Guarda de entrada: evento que não é objeto volta sem tocar em nada. */
  await send('lixo');
  let st = await state();
  assert.equal(st.hasLog, false, 'evento não-objeto não abre turno');
  assert.equal(st.events[0], 'string', 'a sonda viu o evento não-objeto');

  /* Fase A — o turno inteiro, em ordem: start → thinking → texto → tool →
     message_end → settled. Cada evento só vale sobre o estado que o
     anterior deixou (identidade do bloco, chave do pensamento, bolha única). */
  const upd = (assistantMessageEvent, extra = {}) => ({type: 'message_update', runId: 'run-1', conversationId: conv, assistantMessageEvent, ...extra});
  await send({type: 'agent_start', runId: 'run-1', conversationId: conv});
  st = await state();
  assert.equal(st.busyStall, 0, 'agent_start zera o stall');
  assert.deepEqual([st.runId, st.promptArmed, st.hasLog, st.busy, st.stoppedTurn, st.turnCancelled],
    ['run-1', true, true, true, false, false], 'agent_start arma o turno e abre o diário');
  await send({type: 'message_start', runId: 'run-1', conversationId: conv, message: {role: 'assistant', id: 'm1'}});
  st = await state();
  assert.deepEqual([st.assistantId, st.assistantText], ['m1', ''], 'message_start fixa a identidade do bloco');
  await send(upd({type: 'thinking_start', messageId: 'm1', contentIndex: 0}));
  st = await state();
  assert.equal(st.thinkingOpenKey, 'm1#0', 'thinking_start abre a chave da rajada');
  await send(upd({type: 'thinking_delta', messageId: 'm1', contentIndex: 0, delta: 'pensando alto'}));
  st = await state();
  assert.ok(st.steps.some((s) => s.kind === 'thinking' && s.text.includes('pensando alto')),
    `thinking_delta vira passo no diário (${JSON.stringify(st.steps)})`);
  await page.waitForFunction(() => [...document.querySelectorAll('#messages article.work')].some((el) => el.textContent.includes('pensando alto')), null, {timeout: 10000});
  await send(upd({type: 'thinking_end', messageId: 'm1', contentIndex: 0, content: 'pensamento final'}));
  st = await state();
  assert.deepEqual([st.thinkingOpenKey, st.steps.some((s) => s.text.includes('pensamento final'))], [null, true],
    'thinking_end fecha a chave e o conteúdo final substitui o delta');
  await send(upd({type: 'text_start', messageId: 'm1', contentIndex: 1}));
  await send(upd({type: 'text_delta', messageId: 'm1', contentIndex: 1, delta: 'Olá'}));
  await send(upd({type: 'text_delta', messageId: 'm1', contentIndex: 1, delta: ' mundo'}));
  st = await state();
  assert.equal(st.assistantText, 'Olá mundo', 'deltas de texto acumulam na bolha viva');
  await page.waitForFunction(() => [...document.querySelectorAll('#messages .message')].some((el) => el.querySelector('.body')?.innerText.includes('Olá mundo')), null, {timeout: 10000});
  await send(upd({type: 'text_end', messageId: 'm1', contentIndex: 1, content: 'Olá mundo'}));
  st = await state();
  assert.equal(st.assistantEnded, true, 'text_end encerra o bloco de fala');
  assert.equal(bubbleCom(st, 'Olá mundo').length, 1, 'text_end assenta a bolha viva, sem duplicar');
  await send(upd({type: 'toolcall_end', messageId: 'm1', contentIndex: 2, toolCall: {id: 'tool-1', name: 'read_file', arguments: {path: 'x.pdf'}}}));
  st = await state();
  assert.ok(st.steps.some((s) => s.id === 'tool-1' && s.status === 'running'),
    `toolcall_end declara o passo pendente (${JSON.stringify(st.steps)})`);
  await send({type: 'tool_execution_start', runId: 'run-1', conversationId: conv, toolCallId: 'tool-1', toolName: 'read_file', args: {path: 'x.pdf'}});
  st = await state();
  assert.ok(st.steps.some((s) => s.id === 'tool-1' && s.status === 'running'), 'tool_execution_start mantém o mesmo passo');
  await send({type: 'tool_execution_end', runId: 'run-1', conversationId: conv, toolCallId: 'tool-1', toolName: 'read_file', result: 'conteúdo lido', isError: false});
  st = await state();
  assert.ok(st.steps.some((s) => s.id === 'tool-1' && s.status !== 'running'),
    `tool_execution_end fecha o passo (${JSON.stringify(st.steps)})`);
  await send({type: 'message_end', runId: 'run-1', conversationId: conv, message: {
    role: 'assistant', id: 'm1', timestamp: 1700000000000, model: 'prov/modelo-teste', modelName: 'Modelo Teste',
    content: [{type: 'text', text: 'Olá mundo'}], contentIndexes: [1],
  }});
  st = await state();
  const ola = bubbleCom(st, 'Olá mundo');
  assert.equal(ola.length, 1, 'message_end reconcilia o bloco pelo contentIndex, sem segunda bolha');
  assert.ok(ola[0].time.includes('Modelo Teste'), `message_end carimba modelo na bolha (${ola[0].time})`);
  assert.equal(ola[0].title, 'prov/modelo-teste', 'o title da hora é o modelo completo');
  assert.equal(ola[0].latest, true, 'message_end marca a bolha como última resposta');
  assert.deepEqual([st.messageEnded, st.turnHadAnswer], [true, true], 'message_end fecha a mensagem e registra resposta');
  await send({type: 'agent_settled', runId: 'run-1', conversationId: conv});
  st = await state();
  assert.deepEqual([st.busy, st.hasLog, st.turnClosed, st.lastRun, idleCount(st)], [false, false, true, 'run-1', 1],
    'agent_settled recolhe o turno e dispara desk-idle uma vez');

  /* Fase B — descarte por identidade: evento de outra conversa não pinta, e
     o fecho atrasado do turno anterior não recolhe o turno novo. */
  await send({type: 'agent_start', runId: 'run-2', conversationId: conv});
  await send({type: 'message_start', runId: 'run-2', conversationId: `${conv}-outra`, message: {role: 'assistant', id: 'intruso'}});
  st = await state();
  assert.equal(st.assistantId, null, 'message_start de outra conversa é descartado por conversationId');
  await send({type: 'agent_settled', runId: 'run-1', conversationId: conv});
  st = await state();
  assert.deepEqual([st.runId, st.hasLog, st.busy, idleCount(st)], ['run-2', true, true, 1],
    'agent_settled atrasado (run-1) não recolhe o turno run-2');
  await send({type: 'message_start', runId: 'run-1', conversationId: conv, message: {role: 'assistant', id: 'atrasado'}});
  st = await state();
  assert.equal(st.assistantId, null, 'message_start com run morto é stale e não fixa identidade');
  await send({type: 'agent_settled', runId: 'run-2', conversationId: conv});
  st = await state();
  assert.deepEqual([st.hasLog, idleCount(st)], [false, 2], 'o fecho do próprio turno recolhe e emite o segundo desk-idle');

  /* Fase C — retry: o começo zera o stall e ocupa; o fim sem sucesso marca
     o turno parado e falha a fila; o settled cancelado NÃO emite desk-held
     porque o Parar já segurou a fila (aborted). */
  await send({type: 'agent_start', runId: 'run-3', conversationId: conv});
  await page.evaluate(() => window.__caracStall(9));
  await send({type: 'auto_retry_start', attempt: 2, maxAttempts: 5, delayMs: 3000});
  st = await state();
  assert.deepEqual([st.busyStall, st.busy], [0, true], 'auto_retry_start zera o stall e mantém ocupado');
  await send({type: 'auto_retry_end', success: false});
  st = await state();
  assert.deepEqual([st.stoppedTurn, failedCount(st)], [true, 1], 'auto_retry_end sem sucesso para o turno e emite desk-failed');
  await send({type: 'agent_settled', runId: 'run-3', conversationId: conv, cancelled: true});
  st = await state();
  assert.deepEqual([st.busy, st.hasLog, st.turnCancelled, idleCount(st), st.win.includes('desk-held')],
    [false, false, true, 2, false], 'settled cancelado após retry: sem desk-idle e sem desk-held repetido');

  /* Fase D — turn_mark e as variantes do desk_warn: nenhum mexe em busy,
     conexão ou fila; cada código conhecido ganha o seu lugar (diário, toast,
     faixa) e o desconhecido fica só no console. */
  await send({type: 'agent_start', runId: 'run-4', conversationId: conv});
  await send({type: 'turn_mark', runId: 'run-4', message: 'turno recusado pelo modelo'});
  st = await state();
  assert.ok(st.steps.some((s) => s.error.includes('turno recusado pelo modelo')),
    `turn_mark do run dono entra no diário (${JSON.stringify(st.steps)})`);
  await send({type: 'desk_warn', code: 'OPENCODE_MCP_FAILED', message: 'mcp falhou aqui'});
  st = await state();
  assert.ok(st.toasts.some((t) => t.includes('mcp falhou aqui')), 'OPENCODE_MCP_FAILED vai para o toast');
  await send({type: 'desk_warn', code: 'OPENCODE_COMPACTED', message: 'conversa resumida aqui'});
  st = await state();
  assert.ok(st.toasts.some((t) => t.includes('conversa resumida aqui')), 'OPENCODE_COMPACTED vai para o toast');
  await send({type: 'desk_warn', code: 'OPENCODE_MODEL_UNAVAILABLE', message: 'modelo indisponível aqui', model: {provider: 'prov-fake', id: 'mod-x', name: 'Mod X'}, thinkingLevel: ''});
  st = await state();
  assert.ok(st.toasts.some((t) => t.includes('modelo indisponível aqui')), 'recusa de modelo sem turnId vai para o toast');
  assert.equal(st.busy, true, 'desk_warn não mexe no busy');
  await send({type: 'desk_warn', code: 'CLAUDE_RATE_LIMITED', message: 'limite de uso atingido', rateLimit: {type: 'five_hour', resetsAt: new Date(Date.now() + 3600000).toISOString()}});
  st = await state();
  assert.deepEqual([st.limitEntries >= 1, st.limitShown !== ''], [true, true], 'limite do Claude entra na faixa guardada por janela');
  await send({type: 'desk_warn', code: 'CLAUDE_OVERLOADED', message: 'serviço sobrecarregado'});
  st = await state();
  assert.ok(String(st.activityNotice).includes('sobrecarregado'), 'aviso de atividade do Claude é guardado e toastado');
  const toastsAntes = (await state()).toasts;
  await send({type: 'desk_warn', code: 'CODIGO_DESCONHECIDO', message: 'só console'});
  st = await state();
  assert.deepEqual(st.toasts, toastsAntes, 'desk_warn desconhecido não toast nem faixa');
  assert.deepEqual([st.busy, st.hasLog], [true, true], 'desk_warn nunca fecha turno');
  await send({type: 'agent_settled', runId: 'run-4', conversationId: conv});
  st = await state();
  assert.deepEqual([st.limitEntries, st.activityNotice, idleCount(st)], [0, null, 3],
    'o fecho do turno limpa os avisos e emite desk-idle');

  /* Fase E — desk_error: o não-fatal entra no diário sem derrubar nada; o de
     compactação ganha cartão próprio e sai cedo; o do limite grátis escreve
     o passo ANTES do await da conta (#145) e, se o modelo trocar durante a
     espera, o aviso velho não volta (#118). */
  /* A conexão com o motor sobe em segundo plano e pode virar `true` no meio
     da fase (visto no Windows): assentamos o valor dela antes de capturar o
     "antes", senão a assert compara contra um instantâneo em trânsito. */
  await page.evaluate(async () => { const {S} = await import('./src/state.mjs'); S.connected = true; });
  const conectadoAntes = await pollUntil(async () => (await state()).connected, (v) => v === true, {what: 'a conexão assentada antes da fase E', timeout: 30000});
  await send({type: 'agent_start', runId: 'run-5', conversationId: conv});
  st = await state();
  assert.equal(st.connected, conectadoAntes, 'a conexão segue assentada na abertura do turno');
  await send({type: 'desk_error', code: 'ERRO_X', message: 'erro recuperável aqui', fatal: false});
  st = await state();
  assert.ok(st.steps.some((s) => s.error.includes('erro recuperável aqui')),
    `desk_error não-fatal entra no diário (${JSON.stringify(st.steps)})`);
  assert.deepEqual([st.connected, st.hasLog, failedCount(st)], [conectadoAntes, true, 1],
    'não-fatal não derruba conexão, turno nem fila');
  assert.ok(st.activityText.includes('erro recuperável aqui'), 'não-fatal deixa o motivo na faixa de atividade');
  const trabalhosAntes = (await state()).workCount;
  await send({type: 'desk_error', code: 'OPENCODE_COMPACT_FAILED', message: 'falha crua de compactação'});
  st = await state();
  assert.equal(st.workCount, trabalhosAntes + 1, 'falha de compactação ganha o cartão no histórico');
  assert.equal(st.toasts.some((t) => t.includes('falha crua de compactação')), false,
    'o texto cru da compactação não vira toast');
  assert.equal(st.connected, conectadoAntes, 'falha de compactação sai cedo, sem tocar na conexão');
  /* A troca DURANTE o await (#118) entra por um getter em `turnRunId`: a
     leitura da captura agenda a troca num microtask — ele corre antes da
     resposta do IPC, então a continuação só passa se a guarda sumir. */
  const runOriginal = await page.evaluate(async () => {
    const {hideFreeLimitNote} = await import('./src/study/free-limit-notice.mjs');
    hideFreeLimitNote();
    const {turnState} = await import('./src/chat/chat-turn-state.mjs');
    let current = turnState.turnRunId;
    let queued = false;
    Object.defineProperty(turnState, 'turnRunId', {configurable: true, enumerable: true,
      get() {
        if (!queued) { queued = true; queueMicrotask(() => { current = '__carac-run-trocado'; }); }
        return current;
      },
      set(v) { current = v; }});
    window.__caracTurnState = turnState;
    return current;
  });
  /* Sem `state()` fresco aqui: ler o retrato leria `turnRunId` e dispararia o
     getter antes da captura do handler. O `st` de cima é pré-getter. */
  const errosAntes = st.steps.filter((s) => s.kind === 'error').length;
  await send({type: 'desk_error', message: 'opencode.event.freeLimit', fatal: false});
  st = await state();
  assert.equal(st.turnFreeLimit, true, 'limite grátis marca o turno');
  assert.equal(st.steps.filter((s) => s.kind === 'error').length, errosAntes + 1,
    'o passo de erro do limite nasce ANTES da consulta da conta (#145)');
  await page.waitForFunction(() => window.__caracTurnState.turnRunId === '__carac-run-trocado', null, {timeout: 10000});
  st = await state();
  assert.ok(st.note === null || st.note.hidden, `run trocado durante o await: o aviso velho não volta (#118) (${JSON.stringify(st.note)})`);
  await page.evaluate(async (run) => {
    const {turnState} = await import('./src/chat/chat-turn-state.mjs');
    Object.defineProperty(turnState, 'turnRunId', {configurable: true, enumerable: true, writable: true, value: run});
  }, runOriginal);
  await send({type: 'desk_error', message: 'opencode.event.freeLimit', fatal: false});
  await page.waitForFunction(() => { const n = document.querySelector('#free-limit-note'); return n && !n.hidden; }, null, {timeout: 10000});
  st = await state();
  assert.ok(st.note && !st.note.hidden && st.note.text.includes('O modelo grátis não respondeu aqui'),
    `segundo limite sem troca mostra o aviso (${JSON.stringify(st.note)})`);
  assert.ok(st.steps.some((s) => s.error.includes('não respondeu aqui')),
    'o diário vivo recebe a frase da variante sem conta');
  await send({type: 'agent_settled', runId: 'run-5', conversationId: conv});
  st = await state();
  assert.equal(idleCount(st), 4, 'o fecho após o limite emite desk-idle');

  /* Fase F — extension_ui_request: notify toast (erro ainda desocupa), select
     abre o diálogo do tutor e o cancelamento o tira sem resposta; o texto do
     editor entra no composer. */
  await send({type: 'agent_start', runId: 'run-6', conversationId: conv});
  await send({type: 'extension_ui_request', method: 'notify', message: 'aviso do motor', notifyType: 'info'});
  st = await state();
  assert.deepEqual([st.toasts.some((t) => t.includes('aviso do motor')), st.busy], [true, true],
    'notify comum toast e mantém ocupado');
  await send({type: 'extension_ui_request', method: 'notify', message: 'falha do motor', notifyType: 'error'});
  st = await state();
  assert.deepEqual([st.toasts.some((t) => t.includes('falha do motor')), st.busy], [true, false],
    'notify de erro toast e desocupa');
  await send({type: 'extension_ui_request', method: 'select', id: 'req-carac', title: 'Escolha um', options: ['A', 'B']});
  await page.waitForFunction(() => document.querySelector('#pi-dialog')?.open === true, null, {timeout: 10000});
  st = await state();
  assert.equal(st.dialogOpen, true, 'select abre o diálogo do tutor');
  await send({type: 'agent_request_cancelled', id: 'req-carac'});
  await page.waitForFunction(() => document.querySelector('#pi-dialog')?.open === false, null, {timeout: 10000});
  st = await state();
  assert.equal(st.dialogOpen, false, 'agent_request_cancelled fecha o diálogo daquele id');
  await send({type: 'extension_ui_request', method: 'set_editor_text', text: 'texto vindo do motor'});
  await page.waitForFunction(() => document.getElementById('composer-field')?.value === 'texto vindo do motor', null, {timeout: 10000});
  st = await state();
  assert.equal(st.composer, 'texto vindo do motor', 'set_editor_text escreve no composer');
  await send({type: 'agent_settled', runId: 'run-6', conversationId: conv});
  st = await state();
  assert.equal(idleCount(st), 5, 'o fecho da fase de diálogos emite desk-idle');

  /* Fase G — message_end sem message_start (a fala chega só no fim): a bolha
     nasce do bloco do fim, com hora e modelo do evento. */
  await send({type: 'agent_start', runId: 'run-8', conversationId: conv});
  await send({type: 'message_end', runId: 'run-8', conversationId: conv, message: {
    role: 'assistant', id: 'm8', timestamp: 1700000000000, model: 'prov/mod8', modelName: 'Modelo Oito',
    content: [{type: 'text', text: 'só no fim'}],
  }});
  st = await state();
  const fim = bubbleCom(st, 'só no fim');
  assert.equal(fim.length, 1, 'message_end sem start pinta a fala do fim');
  assert.deepEqual([fim[0].time.includes('Modelo Oito'), fim[0].title, st.messageEnded], [true, 'prov/mod8', true],
    'carimba modelo e fecha a mensagem');
  await send({type: 'agent_settled', runId: 'run-8', conversationId: conv});
  st = await state();
  assert.equal(idleCount(st), 6, 'o fecho sem start emite desk-idle');

  /* Fase H — desk_error fatal por último: desarma, recolhe o turno como
     erro, derruba a conexão e falha a fila, tudo no mesmo evento. */
  await send({type: 'agent_start', runId: 'run-9', conversationId: conv});
  await send({type: 'desk_error', message: 'queda fatal aqui', fatal: true});
  st = await state();
  assert.deepEqual([st.promptArmed, st.hasLog, st.busy, st.connected, st.autoCompactHidden, failedCount(st)],
    [false, false, false, false, true, 2], 'fatal recolhe o turno, derruba a conexão e emite desk-failed');

  /* A ordem dos eventos na sonda é a ordem dos envios acima: trocar dois
     ramos do despachante ou pular um efeito quebra as fases, não esta lista. */
  assert.deepEqual(st.events, [
    'string',
    'agent_start', 'message_start',
    'message_update', 'message_update', 'message_update', 'message_update',
    'message_update', 'message_update', 'message_update', 'message_update',
    'tool_execution_start', 'tool_execution_end', 'message_end', 'agent_settled',
    'agent_start', 'message_start', 'agent_settled', 'message_start', 'agent_settled',
    'agent_start', 'auto_retry_start', 'auto_retry_end', 'agent_settled',
    'agent_start', 'turn_mark',
    'desk_warn', 'desk_warn', 'desk_warn', 'desk_warn', 'desk_warn', 'desk_warn',
    'agent_settled',
    'agent_start', 'desk_error', 'desk_error', 'desk_error', 'desk_error', 'agent_settled',
    'agent_start', 'extension_ui_request', 'extension_ui_request', 'extension_ui_request',
    'agent_request_cancelled', 'extension_ui_request', 'agent_settled',
    'agent_start', 'message_end', 'agent_settled',
    'agent_start', 'desk_error',
  ], 'a sequência de tipos vista pela sonda é a dos envios, na ordem');
  assert.deepEqual(st.win, ['desk-idle', 'desk-idle', 'desk-failed', 'desk-idle', 'desk-idle', 'desk-idle', 'desk-idle', 'desk-failed'],
    'idle/failed da janela saem só nos fechos certos, nesta ordem');
});

console.log('chat-events-ui: ok');
