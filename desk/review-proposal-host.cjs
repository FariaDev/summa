// @ts-check
'use strict';

/* Proposta de card do tutor. O diálogo é o que já existe; este host só segura
   uma proposta por vez e grava se `proposalEnters` deixar. Janela fechada,
   prazo e troca de sessão devolvem pendente — o turno do tutor não fica preso.
   Prazo e turno abortado só respondem ao tutor: o diálogo fica aberto, porque
   fechá-lo jogaria fora o que o aluno estava editando, e um "aprovar" depois
   ainda grava. */

const crypto = require('node:crypto');
const reviewCore = require('./src/generated/review.core.js').default;
const {normalizeOne} = require('./review.cjs');
const {message} = require('./src/i18n.mjs');
const {describeReceived} = require('./src/error-detail.mjs');
const {isPlainObject} = require('./src/plain-object.mts');
const {studentTurns} = require('./src/student-turn.mts');

const DEFAULT_TIMEOUT_MS = 120000;
const RENDERER_STATUSES = new Set(['approved', 'edited', 'discarded', 'busy']);
/* `F.normalize` é recursiva: cada turno vai ao núcleo com no máximo 4.000
   caracteres e a união não passa de 12.000. O excesso é descartado; na dúvida,
   o campo fica vazio. */
const MAX_TURN_CHARS = 4000;
const MAX_UNION_CHARS = 12000;
/* O corte dos três campos é do núcleo (`fitQuestion`/`fitAttempt`/
   `fitDifficulty`, que contam code points): cortar aqui com `slice` contaria
   unidades UTF-16 e partiria um par substituto no limite (#574). */

/**
 * @param {{status: string, saved?: boolean, item?: Record<string, any> | null, reason?: string}} input
 * @returns {{proposed: true, status: string, saved: boolean, item: Record<string, any> | null, reason?: string}}
 */
function agentResult({status, saved = false, item = null, reason = ''}) {
  const out = /** @type {{proposed: true, status: string, saved: boolean, item: Record<string, any> | null, reason?: string}} */ ({proposed: true, status, saved, item});
  if (reason) out.reason = reason;
  return out;
}

/**
 * Limita os turnos do aluno para a comparação: até cinco turnos, 4.000
 * caracteres por turno e 12.000 na união. O excesso é descartado; na dúvida,
 * o campo fica vazio.
 * @param {unknown} turns
 * @returns {string[]}
 * @example reviewTurns(['a'.repeat(5000)])[0].length // 4000
 */
/* Cortes em code points (#662): slice em UTF-16 partia par substituto no
   limite e deixava metade alta solta no turno. */
/** @param {string} text @param {number} limit @returns {string} */
function takeCodePoints(text, limit) {
  return [...text].slice(0, limit).join('');
}

/** @param {string} text @param {number} limit @returns {string} */
function takeLastCodePoints(text, limit) {
  const points = [...text];
  return points.slice(points.length - limit).join('');
}

function reviewTurns(turns) {
  const capped = (Array.isArray(turns) ? turns : [])
    .filter((turn) => typeof turn === 'string' && turn.trim())
    .slice(-5)
    .map((turn) => takeCodePoints(turn, MAX_TURN_CHARS));
  let budget = MAX_UNION_CHARS;
  const kept = [];
  for (let index = capped.length - 1; index >= 0 && budget > 0; index -= 1) {
    const turn = capped[index];
    const total = [...turn].length;
    const part = total > budget ? takeLastCodePoints(turn, budget) : turn;
    kept.unshift(part);
    budget -= [...part].length;
  }
  return kept;
}

function noteFromTurns(note, turns, fit) {
  const capped = fit(note);
  for (const turn of turns) {
    const found = reviewCore.proposalNote(capped, turn);
    if (found) return found;
  }
  return '';
}

/* O modelo não manda referência: o renderer resolve pela conversa (#582). A pergunta
   vai intacta (o aluno edita); tentativa e dificuldade só podem ser fala do
   aluno (#536): o card entra na revisão espaçada, então campo poluído custa a
   revisão inteira. Os três campos são limitados aos tetos do schema antes de
   qualquer comparação. */
function proposalFields(raw, turns, log) {
  if (!isPlainObject(raw)) throw new Error(message('err.bridge.badPayload', {what: 'review-proposal', received: describeReceived(raw)}));
  /* NFC + trim Unicode na fronteira (#662), como no normalizeOne do review. */
  const fronteira = (/** @type {unknown} */ value) => (typeof value === 'string' ? value.normalize('NFC').trim() : '');
  const question = reviewCore.fitQuestion(fronteira(raw.question));
  if (!question) throw new Error(message('review.error.questionRequired'));
  const reviewed = reviewTurns(turns);
  const attempt = noteFromTurns(fronteira(raw.attempt), reviewed, reviewCore.fitAttempt);
  const difficulty = noteFromTurns(fronteira(raw.difficulty), reviewed, reviewCore.fitDifficulty);
  if (typeof raw.attempt === 'string' && raw.attempt.trim() && !attempt) log('review', 'a tentativa do card proposto não é fala do aluno e foi descartada (#536)');
  if (typeof raw.difficulty === 'string' && raw.difficulty.trim() && !difficulty) log('review', 'a dificuldade do card proposto não é fala do aluno e foi descartada (#536)');
  return {
    question,
    attempt,
    difficulty,
    errorKind: typeof raw.errorKind === 'string' ? raw.errorKind : undefined,
  };
}

/* O agente vê nome e página. O caminho fica no arquivo e na lista da janela. */
function publicItem(item) {
  if (!item) return null;
  const ref = item.ref || {};
  return {question: item.question, attempt: item.attempt, difficulty: item.difficulty, errorKind: item.errorKind, ref: {name: ref.name, page: ref.page}};
}

/** @typedef {{courseId: string, conversationId: string, freeSessionId: string, generation: number}} ReviewScope */

/**
 * @param {{window?: () => Electron.BrowserWindow | null, scopeIsCurrent: (scope: ReviewScope) => boolean,
 *   canReview?: (scope: ReviewScope) => boolean, save: (scope: ReviewScope, item: object) => unknown,
 *   allowSender?: (event: Electron.IpcMainInvokeEvent) => boolean, timeoutMs?: number,
 *   deliver?: (win: Electron.BrowserWindow, payload: object) => boolean,
 *   studentTurns?: (scope: ReviewScope) => string[], log?: (area: string, line: string) => void}} options
 * @example const host = createReviewProposalHost({window: () => win, scopeIsCurrent, save, allowSender})
 */
function createReviewProposalHost({window: windowOf, scopeIsCurrent, canReview = () => true, save, allowSender, timeoutMs = DEFAULT_TIMEOUT_MS, deliver, studentTurns: turnsOf = (scope) => studentTurns(scope.conversationId), log = () => {}} = /** @type {any} */ ({})) {
  if (typeof scopeIsCurrent !== 'function') throw new Error('scopeIsCurrent ausente');
  if (typeof save !== 'function') throw new Error('save ausente');
  const pending = new Map();
  const waitMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS;

  /* O tutor recebe uma resposta só; a proposta pode seguir viva depois dela. */
  function answer(job, result) {
    clearTimeout(job.timer);
    if (job.answered) return;
    job.answered = true;
    job.resolve(result);
  }

  function settle(id, result) {
    const job = pending.get(id);
    if (!job) return false;
    pending.delete(id);
    job.win?.off?.('closed', job.onClosed);
    answer(job, result);
    return true;
  }

  function detach(id, reason) {
    const job = pending.get(id);
    if (job) answer(job, agentResult({status: 'pending', reason}));
  }

  /* O cancelamento chega ao renderer antes do settle: o `close` do diálogo é
     síncrono e, com `_proposalSilent`, não responde de novo. */
  function cancel(id, reason) {
    const job = pending.get(id);
    if (!job) return;
    try { job.win?.webContents?.send?.('review-proposal-cancel', {id, reason}); } catch { /* a janela já foi */ }
    settle(id, agentResult({status: 'pending', reason}));
  }

  function deliverTo(win, payload) {
    try {
      if (deliver) return deliver(win, payload) !== false;
      win.webContents.send('review-proposal', payload);
      return true;
    } catch {
      return false;
    }
  }

  /** @param {any} scope @param {any} raw @param {{signal?: any}} [options] */
  async function propose(scope, raw, {signal} = {}) {
    if (!scopeIsCurrent(scope)) throw new Error(message('review.error.sessionChanged'));
    if (!canReview(scope)) throw new Error(message('review.error.free'));
    if (pending.size) return Promise.resolve(agentResult({status: 'busy', reason: 'open'}));
    let fields;
    try {
      fields = proposalFields(raw, turnsOf(scope), log);
    } catch (error) {
      log('review', `proposta recusada: ${error?.message || error}`);
      throw error;
    }
    if (signal?.aborted) return Promise.resolve(agentResult({status: 'pending', reason: 'cancelled'}));
    const win = typeof windowOf === 'function' ? windowOf() : null;
    if (!win || win.isDestroyed?.()) return Promise.resolve(agentResult({status: 'pending', reason: 'window'}));
    const id = crypto.randomUUID();
    const captured = {...scope};
    let resolve;
    const done = new Promise((res) => { resolve = res; });
    const job = {resolve, scope: captured, win, timer: null, onClosed: () => cancel(id, 'window')};
    pending.set(id, job);
    win.on?.('closed', job.onClosed);
    const payload = {id, ...fields};
    if (!deliverTo(win, payload)) {
      settle(id, agentResult({status: 'pending', reason: 'window'}));
      return done;
    }
    job.timer = setTimeout(() => detach(id, 'timeout'), waitMs);
    job.timer.unref?.();
    watchAbort(signal, id);
    return done;
  }

  function watchAbort(signal, id) {
    if (!signal) return;
    const onAbort = () => detach(id, 'cancelled');
    signal.addEventListener('abort', onAbort, {once: true});
  }

  function respond(event, payload) {
    if (typeof allowSender !== 'function' || !allowSender(event)) throw new Error(message('err.ipc.senderDenied', {channel: 'review-proposal-respond'}));
    const id = typeof payload?.id === 'string' ? payload.id : '';
    const job = pending.get(id);
    if (!job) return {ok: false, stale: true};
    const status = typeof payload.status === 'string' ? payload.status : '';
    if (!RENDERER_STATUSES.has(status)) return rejectStatus(id, status);
    if (!scopeIsCurrent(job.scope)) {
      settle(id, agentResult({status: 'pending', reason: 'session'}));
      return {ok: false, stale: true};
    }
    if (!reviewCore.proposalEnters(status)) return release(id, status);
    return commit(id, status, payload.item, job.scope);
  }

  function rejectStatus(id, status) {
    settle(id, agentResult({status: 'discarded', reason: 'status'}));
    return {ok: false, error: message('review.error.proposalStatus', {received: status || 'vazio'})};
  }

  function release(id, status) {
    const agent = agentResult({status, reason: status === 'busy' ? 'open' : ''});
    settle(id, agent);
    return {ok: true, ...agent};
  }

  function commit(id, status, rawItem, scope) {
    const item = normalizeOne(rawItem);
    if (!item) {
      settle(id, agentResult({status: 'discarded', reason: 'invalid'}));
      return {ok: false, error: message('review.error.itemInvalid')};
    }
    let items;
    try { items = save(scope, item); } catch (error) {
      settle(id, agentResult({status: 'discarded', reason: 'save'}));
      return {ok: false, error: error.message || message('review.error.itemInvalid')};
    }
    const agent = agentResult({status, saved: true, item: publicItem(item)});
    settle(id, agent);
    return {ok: true, ...agent, items};
  }

  function cancelAll(reason) {
    for (const id of [...pending.keys()]) cancel(id, reason);
  }

  function register(registrar) {
    registrar.handle('review-proposal-respond', (event, payload) => respond(event, payload));
  }

  return {propose, respond, cancelAll, register, get pending() { return pending; }};
}

module.exports = {createReviewProposalHost, reviewTurns, DEFAULT_TIMEOUT_MS};
