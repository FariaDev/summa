// @ts-check
/* Relógio congelado da prova no renderer (`relogio-prova-src`): com
   `SUMMA_NATIVO_RELOGIO_PROVA` (preload do Rust -> global
   `__SUMMA_NATIVO_RELOGIO_PROVA_MS__`), `Date.now()` e `new Date()` dos
   caminhos citados na lacuna (`course-conversations.mjs`,
   `chat/chat-conferir.mjs`, `chat-events`, `chat-turn`, `worklog/*`)
   devolvem o instante congelado — o mesmo que a fiel enxerga com
   `Date.now` trocado por CDP; sem prova, seguem a hora real. O shim
   clássico sombreia o `Date` real (`casca.html` gerado) para que os
   waits/sondas dele continuem no relógio real. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {instalarDomRenderer, instalarDeskFake, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';
import {INSTANTE_CONGELADO_MS} from '../scripts/semente-estado-travado.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const GLOBAL = '__SUMMA_NATIVO_RELOGIO_PROVA_MS__';
const DataReal = globalThis.Date;

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
instalarDeskFake({});

/** @param {Error & {code?: string}} erro */
function moduloAusente(erro) {
  return erro?.code === 'ERR_MODULE_NOT_FOUND';
}

/**
 * Liga o relógio de prova para os módulos do renderer (simula o preload do
 * Rust: põe o global e avalia `relogio-prova-renderer.mjs`, que congela
 * `Date`). Sem a costura (código anterior à correção), o módulo não existe:
 * segue sem congelar para os testes de caminho mostrarem a hora real.
 * @param {number} instanteMs @param {string} rotulo
 */
async function ativarRelogioDeProva(instanteMs, rotulo) {
  const DataAnterior = globalThis.Date;
  globalThis[GLOBAL] = instanteMs;
  /** @type {any} */
  let modulo = null;
  try {
    modulo = await import(`../casca-real/relogio-prova-renderer.mjs?${rotulo}`);
  } catch (erro) {
    if (!moduloAusente(erro)) throw erro;
  }
  return {
    modulo,
    restaurar() {
      globalThis.Date = DataAnterior;
      delete globalThis[GLOBAL];
    },
  };
}

function limparProva() {
  delete globalThis[GLOBAL];
  globalThis.Date = DataReal;
}

/** @param {number} valor @param {{antes: number, depois: number}} faixa @param {string} rotulo */
function entre(valor, faixa, rotulo) {
  assert.ok(Number.isFinite(valor) && valor >= faixa.antes && valor <= faixa.depois,
    `${rotulo}: recebido ${valor}; esperado entre ${faixa.antes} e ${faixa.depois} (hora real)`);
}

/* ---------------- costura do renderer ---------------- */

test('relógio de prova do renderer: inerte sem prova; com prova congela Date.now e new Date', async () => {
  limparProva();
  const injetado = await import('../casca-real/relogio-prova-renderer.mjs?unit-funcoes');
  assert.equal(typeof injetado.instanteRelogioProva, 'function');
  assert.equal(injetado.instanteRelogioProva(undefined), null);
  assert.equal(injetado.instanteRelogioProva(null), null);
  assert.equal(injetado.instanteRelogioProva(0), null);
  assert.equal(injetado.instanteRelogioProva(-1), null);
  assert.equal(injetado.instanteRelogioProva(1.5), null);
  assert.equal(injetado.instanteRelogioProva('1734188400000'), null);
  assert.equal(injetado.instanteRelogioProva(INSTANTE_CONGELADO_MS), INSTANTE_CONGELADO_MS);

  const antesSem = DataReal.now();
  await import('../casca-real/relogio-prova-renderer.mjs?unit-inerte');
  const meioSem = new DataReal().getTime();
  const depoisSem = DataReal.now();
  assert.equal(globalThis.Date, DataReal, 'sem global de prova, Date continua o nativo');
  entre(meioSem, {antes: antesSem, depois: depoisSem}, 'new Date() sem prova');
  assert.ok(depoisSem - antesSem >= 0);

  const ctx = await ativarRelogioDeProva(INSTANTE_CONGELADO_MS, 'unit-congelado');
  try {
    assert.ok(ctx.modulo, 'casca-real/relogio-prova-renderer.mjs precisa existir');
    assert.notEqual(globalThis.Date, DataReal, 'com prova, o renderer recebe o Date congelado');
    const t0 = globalThis.Date.now();
    await new Promise((resolve) => setTimeout(resolve, 12));
    const t1 = globalThis.Date.now();
    assert.equal(t0, INSTANTE_CONGELADO_MS, 'Date.now() congela no instante da prova');
    assert.equal(t1, INSTANTE_CONGELADO_MS, 'Date.now() continua no instante depois do tempo real');
    const agora = new globalThis.Date();
    assert.equal(agora.getTime(), INSTANTE_CONGELADO_MS, 'new Date() sem argumento nasce no instante congelado');
    assert.equal(agora.toISOString(), new DataReal(INSTANTE_CONGELADO_MS).toISOString());
    assert.equal(globalThis.Date(), new DataReal(INSTANTE_CONGELADO_MS).toString(), 'Date() chamado sem new devolve o texto do instante');
    assert.equal(new globalThis.Date(0).getTime(), 0, 'new Date(0) com argumento explícito não muda');
    assert.equal(new globalThis.Date(2026, 11, 14, 12, 0, 0).getTime(), new DataReal(2026, 11, 14, 12, 0, 0).getTime());
    assert.equal(globalThis.Date.parse('2026-01-02T03:04:05Z'), DataReal.parse('2026-01-02T03:04:05Z'));
    assert.equal(globalThis.Date.UTC(2026, 0, 2), DataReal.UTC(2026, 0, 2));
    assert.ok(agora instanceof globalThis.Date, 'instanceof Date segue verdadeiro');
    class SubData extends globalThis.Date {}
    assert.equal(new SubData().getTime(), INSTANTE_CONGELADO_MS);

    const alvo = {Date: DataReal};
    const restaurar = injetado.congelarDataDoRenderizador(INSTANTE_CONGELADO_MS, alvo);
    assert.equal(new alvo.Date().getTime(), INSTANTE_CONGELADO_MS);
    assert.equal(alvo.Date.now(), INSTANTE_CONGELADO_MS);
    restaurar();
    assert.equal(alvo.Date, DataReal, 'restaurar devolve o Date original no alvo');
  } finally {
    ctx.restaurar();
  }
});

/* ---------------- worklog/* ---------------- */

test('worklog/*: horários no instante congelado com prova (iguais à fiel); hora real sem prova', async () => {
  const worklog = await import('../casca-real/src/worklog/worklog.mjs');

  limparProva();
  {
    const antes = DataReal.now();
    const log = worklog.createLog();
    worklog.thinkingDelta(log, 'pensa');
    worklog.closeThinking(log);
    const passo = worklog.startTool(log, {id: 't1', name: 'buscar', args: {query: 'x'}});
    worklog.finishTool(log, {id: 't1', result: {content: 'ok'}});
    const erro = worklog.addError(log, 'falhou');
    const compacto = worklog.addCompactionError(log, 'compacto');
    worklog.finishLog(log, {reason: 'fim'});
    const depois = DataReal.now();
    entre(log.startedAt, {antes, depois}, 'createLog().startedAt');
    entre(log.steps[0].startedAt, {antes, depois}, 'thinkingDelta().startedAt');
    entre(log.steps[0].endedAt, {antes, depois}, 'closeThinking().endedAt');
    entre(passo.startedAt, {antes, depois}, 'startTool().startedAt');
    entre(passo.endedAt, {antes, depois}, 'finishTool().endedAt');
    entre(erro.startedAt, {antes, depois}, 'addError().startedAt');
    entre(compacto.startedAt, {antes, depois}, 'addCompactionError().startedAt');
    entre(log.endedAt, {antes, depois}, 'finishLog().endedAt');
  }

  const ctx = await ativarRelogioDeProva(INSTANTE_CONGELADO_MS, 'worklog');
  try {
    const log = worklog.createLog();
    assert.equal(log.startedAt, INSTANTE_CONGELADO_MS, 'worklog.mjs:222 createLog(Date.now())');
    worklog.thinkingDelta(log, 'pensa');
    assert.equal(log.steps[0].startedAt, INSTANTE_CONGELADO_MS, 'worklog.mjs:235 thinkingDelta(Date.now())');
    worklog.closeThinking(log);
    assert.equal(log.steps[0].endedAt, INSTANTE_CONGELADO_MS, 'worklog.mjs:242 closeThinking(Date.now())');
    const passo = worklog.startTool(log, {id: 't1', name: 'buscar', args: {query: 'x'}});
    assert.equal(passo.startedAt, INSTANTE_CONGELADO_MS, 'worklog.mjs:308 startTool(Date.now())');
    worklog.finishTool(log, {id: 't1', result: {content: 'ok'}});
    assert.equal(passo.endedAt, INSTANTE_CONGELADO_MS, 'worklog.mjs:316 finishTool(Date.now())');
    const erro = worklog.addError(log, 'falhou');
    assert.equal(erro.startedAt, INSTANTE_CONGELADO_MS, 'worklog.mjs:324 addError(Date.now())');
    assert.equal(erro.endedAt, INSTANTE_CONGELADO_MS);
    const compacto = worklog.addCompactionError(log, 'compacto');
    assert.equal(compacto.startedAt, INSTANTE_CONGELADO_MS, 'worklog.mjs:332 addCompactionError(Date.now())');
    worklog.finishLog(log, {reason: 'fim'});
    assert.equal(log.endedAt, INSTANTE_CONGELADO_MS, 'worklog.mjs:338 finishLog(Date.now())');

    const logFiel = worklog.createLog(INSTANTE_CONGELADO_MS);
    worklog.thinkingDelta(logFiel, 'pensa', INSTANTE_CONGELADO_MS);
    worklog.closeThinking(logFiel, INSTANTE_CONGELADO_MS);
    const passoFiel = worklog.startTool(logFiel, {id: 't1', name: 'buscar', args: {query: 'x'}, now: INSTANTE_CONGELADO_MS});
    worklog.finishTool(logFiel, {id: 't1', result: {content: 'ok'}, now: INSTANTE_CONGELADO_MS});
    const erroFiel = worklog.addError(logFiel, 'falhou', INSTANTE_CONGELADO_MS);
    const compactoFiel = worklog.addCompactionError(logFiel, 'compacto', INSTANTE_CONGELADO_MS);
    worklog.finishLog(logFiel, {now: INSTANTE_CONGELADO_MS, reason: 'fim'});
    assert.deepEqual(log, logFiel, 'porte congelado gera o mesmo diário que a fiel com Date.now=INSTANTE');
    assert.equal(passo.startedAt, passoFiel.startedAt);
    assert.equal(erro.startedAt, erroFiel.startedAt);
    assert.equal(compacto.startedAt, compactoFiel.startedAt);
  } finally {
    ctx.restaurar();
  }
});

test('worklog-view: o now padrão do diário vivo usa o relógio congelado (meta 1 s, não dias de parede)', async () => {
  const worklog = await import('../casca-real/src/worklog/worklog.mjs');
  const view = await import('../casca-real/src/worklog/worklog-view.mjs');
  const tools = await import('../casca-real/src/worklog/worklog-tools.mjs');
  const logAntigo = worklog.createLog(INSTANTE_CONGELADO_MS);
  const metaUmSegundo = tools.formatDuration(0);

  limparProva();
  const linhaReal = view.workRowFrom(logAntigo, {live: true});
  assert.notEqual(linhaReal.meta, metaUmSegundo,
    `sem prova o now padrão de workRowFrom é a hora real (recebido ${JSON.stringify(linhaReal.meta)})`);

  const ctx = await ativarRelogioDeProva(INSTANTE_CONGELADO_MS, 'worklog-view');
  try {
    const linhaCongelada = view.workRowFrom(logAntigo, {live: true});
    assert.equal(linhaCongelada.meta, metaUmSegundo,
      'worklog-view.mjs:183 now=Date.now() congela em INSTANTE (início INSTANTE -> duração zero)');
    const linhaFiel = view.workRowFrom(logAntigo, {live: true, now: INSTANTE_CONGELADO_MS});
    assert.deepEqual(linhaCongelada, linhaFiel, 'porte congelado = fiel com now explícito (mesmos dois lados)');
  } finally {
    ctx.restaurar();
  }
});

/* ---------------- course-conversations.mjs ---------------- */

test('course-conversations: conversationWhen enxerga o "hoje" congelado com prova e o dia real sem prova', async () => {
  const conversas = await import('../casca-real/src/course-conversations.mjs');
  const {S} = await import('../casca-real/src/state.mjs');
  const {formatDate} = await import('../casca-real/src/ui-text.mjs');

  const preparar = async (itens) => {
    S.currentCourseId = 'curso-b1';
    S.currentSession = '';
    S.engine = 'opencode';
    S.sessions = [];
    S.modelCatalog = [];
    globalThis.desk.conversations = async () => itens;
    await conversas.renderConversations();
    const lista = doc.querySelector('#conv-list');
    const botao = lista.children[0];
    assert.ok(botao, 'a conversa da resposta precisa aparecer na lista');
    return botao.querySelector('.conv-meta').textContent;
  };

  limparProva();
  {
    const agora = DataReal.now();
    const metaReal = await preparar([{id: 'c1', title: 'Revisão', preview: 'oi', at: agora, engine: 'opencode'}]);
    const esperadoReal = formatDate(new DataReal(agora), {hour: '2-digit', minute: '2-digit'});
    assert.equal(metaReal, esperadoReal,
      'sem prova a conversa de agora mostra só a hora do dia real (conversationWhen usa new Date() real)');
  }

  const ctx = await ativarRelogioDeProva(INSTANTE_CONGELADO_MS, 'course-conversations');
  try {
    const metaCongelada = await preparar([
      {id: 'c1', title: 'Revisão', preview: 'oi', at: INSTANTE_CONGELADO_MS, engine: 'opencode'},
    ]);
    const esperadoCongelado = formatDate(new DataReal(INSTANTE_CONGELADO_MS), {hour: '2-digit', minute: '2-digit'});
    assert.equal(metaCongelada, esperadoCongelado,
      'course-conversations.mjs:113/115 new Date() no instante congelado: a conversa da semente é "hoje" (só hora)');
    assert.ok(!metaCongelada.includes('/'), `esperado rótulo sem data no mesmo dia congelado; recebido ${JSON.stringify(metaCongelada)}`);
  } finally {
    ctx.restaurar();
  }
});

/* ---------------- chat/chat-conferir.mjs ---------------- */

test('chat-conferir: capturedAt fica no instante congelado com prova e na hora real sem prova', async () => {
  const {conferir} = await import('../casca-real/src/chat/chat-conferir.mjs');
  const {S} = await import('../casca-real/src/state.mjs');
  const preparar = () => {
    S.captureOk = true;
    S.busy = false;
    S.appConfig = {desk: {studyContext: false}};
    S.currentCourseId = '';
    S.currentSession = '';
    S.attachments = [];
    S.pdfAttachments = [];
    S.attachGen = 0;
    S.connected = false;
    S.supportsImages = true;
    S.captureLock = null;
    globalThis.desk.captureReady = async () => ({
      title: 'Caderno', dataUrl: 'data:image/png;base64,iVBORw0KGgo=', app: 'Xournal++',
    });
  };

  limparProva();
  {
    preparar();
    const antes = DataReal.now();
    await conferir();
    const depois = DataReal.now();
    assert.equal(S.attachments.length, 1, 'a captura precisa virar anexo');
    entre(S.attachments[0].capturedAt, {antes, depois}, 'capturedAt sem prova');
  }

  const ctx = await ativarRelogioDeProva(INSTANTE_CONGELADO_MS, 'chat-conferir');
  try {
    preparar();
    await conferir();
    assert.equal(S.attachments.length, 1, 'a captura precisa virar anexo');
    assert.equal(S.attachments[0].capturedAt, INSTANTE_CONGELADO_MS,
      'chat-conferir.mjs:64 capturedAt:Date.now() no instante congelado');
  } finally {
    ctx.restaurar();
  }
});

/* ---------------- chat-events / chat-turn ---------------- */

/**
 * Roda um turno principal completo pelos eventos reais do dispatcher.
 * @param {string} runId
 */
async function rodarTurnoPrincipal(runId) {
  const eventos = await import('../casca-real/src/chat/chat-events.mjs');
  const turno = await import('../casca-real/src/chat/chat-turn.mjs');
  const {turnState} = await import('../casca-real/src/chat/chat-turn-state.mjs');
  const {S} = await import('../casca-real/src/state.mjs');
  const worklog = await import('../casca-real/src/worklog/worklog.mjs');
  S.busy = false;
  S.currentSession = '';
  S.appConfig = {};
  S.modelCatalog = [];
  S.capabilities = {};
  S.turnCancelled = false;
  S.busyStall = 0;
  const {handleChatEvent} = eventos.createChatEvents({paintFreeLimitTurn: async () => {}});

  handleChatEvent({type: 'agent_start', runId});
  const logInicial = turnState.turnLog;
  const segInicial = turnState.turnTrack?.segs?.[0] || null;
  handleChatEvent({type: 'message_start', message: {role: 'assistant', id: `msg_${runId}`}});
  handleChatEvent({type: 'message_update', assistantMessageEvent: {type: 'thinking_delta', delta: 'pensa', messageId: `msg_${runId}`}});
  const passoPensamento = logInicial?.steps?.at(-1) || null;
  handleChatEvent({type: 'message_update', assistantMessageEvent: {type: 'text_delta', delta: 'Oi', messageId: `msg_${runId}`, contentIndex: 0}});
  handleChatEvent({type: 'tool_execution_start', toolCallId: `t_${runId}`, toolName: 'buscar', args: {query: 'x'}});
  const passoFerramenta = (logInicial?.steps || []).find((s) => s.id === `t_${runId}`) || null;
  handleChatEvent({type: 'tool_execution_end', toolCallId: `t_${runId}`, toolName: 'buscar', result: {content: 'ok'}});
  const segFechado = turnState.turnTrack?.segs?.find((s) => !s.closed) || null;
  handleChatEvent({type: 'message_update', assistantMessageEvent: {type: 'text_end', content: 'Oi', messageId: `msg_${runId}`, contentIndex: 0}});
  const bloco = [...turnState.assistantBlocks.values()][0] || null;
  const blocoTimeTextEnd = bloco?.el?._time;
  handleChatEvent({type: 'message_end', message: {role: 'assistant', id: `msg_${runId}`, content: [{type: 'text', text: 'Oi'}]}});
  const blocoTimeMessageEnd = bloco?.el?._time;
  handleChatEvent({type: 'turn_mark', runId, message: 'Modelo indisponível.'});
  const marcaLog = [...(turnState.turnLog?.steps || [])].find((s) => s.id === 'marca-modelo') || null;
  const startedAntesSettle = logInicial?.startedAt;
  const segsAntesSettle = turnState.turnTrack?.segs?.map((s) => ({startedAt: s.startedAt, endedAt: s.endedAt, closed: s.closed})) || [];
  handleChatEvent({type: 'agent_settled', runId, cancelled: true});
  const logFinal = turnState.lastSettledTurn?.log || logInicial;
  const segsFinais = (turnState.lastSettledTurn?.segs || []).map((s) => ({startedAt: s.startedAt, endedAt: s.endedAt, closed: s.closed}));

  /* paintLive com log antigo (startedAt fixo) destaca o default Date.now() da faixa. */
  handleChatEvent({type: 'agent_start', runId: `${runId}-live`});
  const logVivo = turnState.turnLog;
  if (logVivo) logVivo.startedAt = INSTANTE_CONGELADO_MS;
  turno.paintLive();
  const faixa = doc.querySelector('#activity');
  const textoFaixa = faixa?.textContent || '';
  turno.settleTurn({reason: 'teste'});

  return {
    worklog,
    logInicial, segInicial, passoPensamento, passoFerramenta, segFechado,
    blocoTimeTextEnd, blocoTimeMessageEnd, marcaLog, startedAntesSettle,
    segsAntesSettle, logFinal, segsFinais, textoFaixa, faixaDuracao: worklog.formatDuration(0),
  };
}

test('chat-events/chat-turn: todos os horários do chat principal seguem o relógio congelado com prova; hora real sem prova', async () => {
  limparProva();
  const antes = DataReal.now();
  const real = await rodarTurnoPrincipal('r-real');
  const depois = DataReal.now();
  entre(real.logInicial?.startedAt, {antes, depois}, 'chat-turn.mjs:174 createLog(Date.now())');
  entre(real.segInicial?.startedAt, {antes, depois}, 'chat-turn.mjs:186 openSegment(Date.now())');
  entre(real.passoPensamento?.startedAt, {antes, depois}, 'worklog.thinkingDelta via chat-events.mjs:102');
  entre(real.passoFerramenta?.startedAt, {antes, depois}, 'chat-turn.mjs:215 startTool(Date.now())');
  entre(real.passoFerramenta?.endedAt, {antes, depois}, 'chat-events.mjs:210 finishTool(Date.now())');
  entre(real.blocoTimeTextEnd, {antes, depois}, 'chat-events.mjs:130 setMessageTime(Date.now())');
  entre(real.blocoTimeMessageEnd, {antes, depois}, 'chat-events.mjs:152 message_end sem timestamp usa Date.now()');
  entre(real.marcaLog?.startedAt, {antes, depois}, 'chat-turn.mjs:422 markRefusedTurn(Date.now())');
  entre(real.logFinal?.endedAt, {antes, depois}, 'chat-turn.mjs:385 finishLog(Date.now())');
  assert.ok(real.segsAntesSettle.some((s) => s.endedAt > 0 && s.endedAt >= antes && s.endedAt <= depois),
    `chat-turn.mjs:348 closeSegment(Date.now()) sem prova precisa cair na faixa real; recebido ${JSON.stringify(real.segsAntesSettle)}`);
  assert.ok(!real.textoFaixa.trim().endsWith(`· ${real.faixaDuracao}`),
    `chat-turn.mjs:335 paintLive sem prova precisa usar a hora real (${JSON.stringify(real.textoFaixa)})`);

  const ctx = await ativarRelogioDeProva(INSTANTE_CONGELADO_MS, 'chat-eventos');
  try {
    const congelado = await rodarTurnoPrincipal('r-congelado');
    assert.equal(congelado.logInicial?.startedAt, INSTANTE_CONGELADO_MS, 'chat-turn.mjs:174 createLog(Date.now())');
    assert.equal(congelado.segInicial?.startedAt, INSTANTE_CONGELADO_MS, 'chat-turn.mjs:186 openSegment(Date.now())');
    assert.equal(congelado.passoPensamento?.startedAt, INSTANTE_CONGELADO_MS, 'thinking_delta usa Date.now() congelado');
    assert.equal(congelado.passoFerramenta?.startedAt, INSTANTE_CONGELADO_MS, 'chat-turn.mjs:215 startTool(Date.now())');
    assert.equal(congelado.passoFerramenta?.endedAt, INSTANTE_CONGELADO_MS, 'chat-events.mjs:210 finishTool(Date.now())');
    assert.equal(congelado.blocoTimeTextEnd, INSTANTE_CONGELADO_MS, 'chat-events.mjs:130 setMessageTime(Date.now())');
    assert.equal(congelado.blocoTimeMessageEnd, INSTANTE_CONGELADO_MS, 'chat-events.mjs:152 Date.now() fallback');
    assert.equal(congelado.marcaLog?.startedAt, INSTANTE_CONGELADO_MS, 'chat-turn.mjs:422 markRefusedTurn(Date.now())');
    assert.equal(congelado.logFinal?.endedAt, INSTANTE_CONGELADO_MS, 'chat-turn.mjs:385 finishLog(Date.now())');
    assert.ok(congelado.segsAntesSettle.some((s) => s.endedAt === INSTANTE_CONGELADO_MS),
      `chat-turn.mjs:348 closeSegment(Date.now()) no instante congelado; recebido ${JSON.stringify(congelado.segsAntesSettle)}`);
    assert.ok(congelado.textoFaixa.trim().endsWith(`· ${congelado.faixaDuracao}`),
      `chat-turn.mjs:335 paintLive com log antigo deve mostrar duração congelada (${JSON.stringify(congelado.textoFaixa)})`);
  } finally {
    ctx.restaurar();
  }
});

/* ---------------- casca.html (shim) e fidelidade ---------------- */

test('casca.html: o shim clássico sombreia Date real antes dos módulos embutidos', () => {
  const html = readFileSync(path.join(RAIZ, 'casca.html'), 'utf8').replace(/\r\n?/g, '\n');
  const bloco = html.match(/<script>(\n\/\* Shim da casca embutido[\s\S]*?\n)<\/script>/)?.[1];
  assert.ok(bloco, 'bloco do shim embutido presente em casca.html');
  const inicio = bloco.indexOf('(() => {\n');
  assert.ok(inicio >= 0, 'IIFE do shim presente');
  assert.ok(
    bloco.slice(inicio + '(() => {\n'.length).startsWith('const Date = globalThis.Date;\n'),
    'a primeira linha do IIFE do shim precisa capturar o Date real (waits/sondas do shim não congelam)',
  );
  const shim = readFileSync(path.join(RAIZ, 'casca-real', 'shim-boot.mjs'), 'utf8');
  assert.match(shim, /^\/\/ @ts-check\nconst Date = globalThis\.Date;/, 'shim-boot.mjs também sombreia Date no import ESM (testes)');
});

test('verify:fidelidade passa: casca-real/src só muda nos liberados do redesenho', () => {
  const resultado = spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'verificar-fidelidade-renderer.mjs')], {encoding: 'utf8'});
  assert.equal(resultado.status, 0, resultado.stderr);
  assert.match(resultado.stdout, /verify:fidelidade: ok/);
});
