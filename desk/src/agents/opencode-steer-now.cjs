// @ts-check
'use strict';

/* "Enviar agora" no OpenCode (revisão do Lucas, 2026-12-04): o steer do
   servidor entra "antes da próxima chamada do modelo" (descrição do
   `Session.Inbox.Delivery` no binário 2.2.7). Numa resposta só de texto a
   próxima chamada é depois do fim dela, então a mensagem esperava o turno
   acabar, e o botão promete "Interromper a resposta e enviar agora".

   Depois do aceite do steer, a Mesa pede `POST /interrupt?resume=true`: o
   servidor para a execução em voo e "resume pending steering input" (mesma
   fonte). O `session.execution.interrupted` desse pedido é eco nosso e não
   fecha o turno: o mesmo turno segue com a resposta à mensagem nova.

   Se nada retomar (o steer já tinha sido consumido no instante do interrupt e
   a resposta a ele foi cortada), o vigia fecha o turno como interrompido para
   o tutor não ficar ocupado para sempre. */

const {CANCEL_INTERRUPT_TIMEOUT_MS} = require('./opencode-cancel.cjs');

/* Sem nenhum evento da sessão depois do eco, o turno fecha. */
const RESUME_WATCH_MS = 4000;

/**
 * O `interrupted` da resposta (`{data: {interrupted}}` ou `{interrupted}`).
 * @param {unknown} payload
 * @returns {boolean|null} `null` quando o servidor não disse
 * @example interruptedFlag({data: {interrupted: false}}) // false
 */
function interruptedFlag(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const record = /** @type {Record<string, unknown>} */ (payload);
  const data = record.data && typeof record.data === 'object' ? /** @type {Record<string, unknown>} */ (record.data) : record;
  return typeof data.interrupted === 'boolean' ? data.interrupted : null;
}

/**
 * Faz o steer aceito valer já: interrompe a execução em voo e manda o servidor
 * retomar com a mensagem pendente.
 * @param {any} adapter o OpenCodeAdapter
 * @returns {Promise<boolean>} `true` quando o servidor interrompeu
 * @example await steerNow(adapter);
 */
async function steerNow(adapter) {
  if (!adapter.client || !adapter.turn) return false;
  /* O eco pode chegar antes da resposta do POST: a dívida nasce antes. */
  adapter.turnGuard.onResume = () => watchResume(adapter);
  adapter.turnGuard.noteResume();
  /** @type {{ok?: boolean, payload?: unknown}|null} */
  let response = null;
  try {
    response = await adapter.http().request('POST', adapter.route('/interrupt'), {query: {resume: 'true'}, timeoutMs: CANCEL_INTERRUPT_TIMEOUT_MS});
  } catch (error) {
    adapter.log('opencode', `steer sem interrupt (a mensagem entra no próximo passo): ${error?.message || error}`);
  }
  const interrupted = Boolean(response?.ok) && interruptedFlag(response?.payload) !== false;
  if (!interrupted) adapter.turnGuard.dropResume();
  return interrupted;
}

/**
 * Liga o vigia depois do eco do interrupt com retomada: qualquer evento que o
 * adaptador repasse (o começo da resposta nova, um delta) prova a retomada.
 * @param {any} adapter o OpenCodeAdapter (um EventEmitter de `event`)
 * @param {number} [ms]
 * @returns {void}
 * @example watchResume(adapter);
 */
function watchResume(adapter, ms = RESUME_WATCH_MS) {
  clearResumeWatch(adapter);
  const turn = adapter.turn;
  const stop = () => clearResumeWatch(adapter);
  const timer = setTimeout(() => {
    stop();
    if (adapter.client && adapter.turn && adapter.turn === turn) adapter.settleTurn({cancelled: true});
  }, ms);
  timer.unref?.();
  adapter.on?.('event', stop);
  adapter.resumeWatch = {timer, stop};
}

/** @param {any} adapter @returns {void} */
function clearResumeWatch(adapter) {
  const watch = adapter.resumeWatch;
  if (!watch) return;
  adapter.resumeWatch = null;
  clearTimeout(watch.timer);
  adapter.off?.('event', watch.stop);
}

module.exports = {RESUME_WATCH_MS, interruptedFlag, steerNow, watchResume, clearResumeWatch};
