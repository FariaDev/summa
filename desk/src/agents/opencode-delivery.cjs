// @ts-check
'use strict';

/* Entrega do prompt/comando ao `opencode serve` (#89): o aceite comprovado
   abre o turno pelo SSE, a recusa comprovada pode repetir e o resto é
   incerteza. Fica fora do adaptador porque o mesmo caminho serve prompt,
   comando e steer, e misturar isso com sessão/histórico passava o teto de
   linhas do módulo. */

const deliveryCore = require('../generated/agentdelivery.core.js').default;
const {isRefusal, wireItem} = require('./opencode-http.cjs');
const {message} = require('../i18n.mjs');
const {steerNow} = require('./opencode-steer-now.cjs');

const PROMPT_TIMEOUT_MS = 120000;

/**
 * @param {string} key
 * @param {Record<string, string|number>} args
 * @param {Record<string, unknown>} flags
 * @returns {Error & Record<string, unknown>}
 */
const failure = (key, args, flags) => /** @type {Error & Record<string, unknown>} */ (Object.assign(Error(message(key, args)), flags));

/** @param {unknown} payload @returns {boolean} */
const inboxUser = (payload) => { const item = wireItem(payload); return item.type === 'user' || item.role === 'user'; };

/**
 * @typedef {{cancelled: boolean, opened: boolean, closed: boolean, endEmitted: boolean, interruptOk: boolean, done: boolean,
 *   run: Promise<unknown>|null}} DeliveryToken
 */
/**
 * @typedef {{turn: {id: string, token?: DeliveryToken, model?: string}|null, controls?: {selection?: {model?: string | null}}, busy: boolean, runId: string,
 *   http: () => import('./opencode-http.cjs').OpenCodeClient, ensureEvents: () => Promise<boolean>,
 *   delivery: (status: string, id: string) => Promise<void>, emitEvent: (type: string, payload?: Record<string, unknown>) => void,
 *   receive: (type: string, payload: Record<string, unknown>) => void,
 *   cancelledAcceptance?: (token: DeliveryToken, id: string) => Promise<unknown>}} AdmissionPort
 */

/**
 * O steer aceito NÃO abre outro turno: o principal continua com o mesmo
 * `runId`, o mesmo diário e o mesmo `turn.id` a liquidar. Um `turn_start` no
 * meio dele reiniciava os balões e a resposta interrompida aparecia duas vezes
 * ao vivo (teste manual do Mac, 2026-10-31).
 *
 * `messageId` é o id que o SERVIDOR deu à fala do aluno (#164): é o que o
 * revert do OpenCode recebe. Sem ele, a Mesa só teria o UUID local e não
 * conseguiria refazer sem duplicar a pergunta.
 * @param {AdmissionPort} port
 * @param {string} id
 * @param {import('./opencode-http.cjs').OpenCodeResponse} response
 * @param {{steer?: boolean, token?: DeliveryToken|null}} [options]
 * @returns {Promise<{id: string, accepted: true, messageId?: string, cancelled?: boolean}>}
 */
async function openTurn(port, id, response, {steer = false, token = null} = {}) {
  const item = wireItem(response.payload);
  const messageId = inboxUser(response.payload) && typeof item.id === 'string' && item.id ? item.id : '';
  /* O Parar chegou antes do aceite: a mensagem foi escrita, mas o turno não
     pode abrir — interrompe já e fecha a entrega (o `turn_end` do Parar já
     saiu). Sem esta checagem, o tutor respondia depois de o aluno parar. */
  if (token?.cancelled) {
    await port.delivery('accepted', id);
    await port.cancelledAcceptance?.(token, id);
    return {id, accepted: true, ...(messageId ? {messageId} : {}), cancelled: true};
  }
  if (steer) {
    await port.delivery('accepted', id);
    if (token?.cancelled) await port.cancelledAcceptance?.(token, id);
    /* "Enviar agora": o steer só valeria na próxima chamada do modelo; o
       interrupt com retomada faz ele valer já (`opencode-steer-now.cjs`). */
    else await steerNow(port);
    return {id, accepted: true, ...(messageId ? {messageId} : {}), ...(token?.cancelled ? {cancelled: true} : {})};
  }
  port.runId = String(inboxUser(response.payload) ? item.id || id : id);
  port.busy = true;
  port.turn = {id, ...(token ? {token} : {}), model: String(port.controls?.selection?.model || '')};
  if (token) token.opened = true;
  /* Antes de qualquer espera: um erro imediato do provedor chega enquanto a
     fase `accepted` é gravada, e sem o `turn_start` a UI só mostrava um toast
     passageiro (modelo padrão sem acesso; teste manual do Mac, 2026-10-31). */
  /* O id da mensagem no servidor (`msg_…`) é a chave que sobrevive ao
     histórico do servidor e ao descritor regravado por app antigo (#551). */
  port.emitEvent('turn_start', {id, messageId});
  await port.delivery('accepted', id);
  if (token?.cancelled) await port.cancelledAcceptance?.(token, id);
  return {id, accepted: true, ...(messageId ? {messageId} : {}), ...(token?.cancelled ? {cancelled: true} : {})};
}

/**
 * Manda um prompt ou comando e classifica a resposta pelo núcleo.
 * @param {AdmissionPort} port
 * @param {{id: string, route: string, body: Record<string, unknown>, accepts: (response: import('./opencode-http.cjs').OpenCodeResponse) => boolean,
 *   action: string, onRefused?: () => void, steer?: boolean, token?: DeliveryToken|null}} admission
 * @returns {Promise<{id: string, accepted: true, cancelled?: boolean}>}
 */
async function admitTurn(port, {id, route, body, accepts, action, onRefused, steer = false, token = null}) {
  if (!await port.ensureEvents()) throw failure('opencode.noEvents', {}, {notSent: true});
  let response;
  try {
    response = await port.http().request('POST', route, {body, timeoutMs: PROMPT_TIMEOUT_MS});
  } catch (error) {
    /* Envio já cancelado: o Parar não vira incerteza e não trava o próximo
       Enviar. O aceite tardio, quando existe, é interrompido em `openTurn`. */
    if (!token?.cancelled) await port.delivery('uncertain', id);
    throw error;
  }
  const accepted = accepts(response);
  const verdict = deliveryCore.outcome(accepted, !accepted && !isRefusal(response.status)).$;
  if (verdict === 'DeliveryOutcome.Accepted') return openTurn(port, id, response, {steer, token});
  if (verdict === 'DeliveryOutcome.Refused') {
    onRefused?.();
    await port.delivery('refused', id);
    throw failure('err.opencode.refused', {action, status: response.status}, {notSent: true, status: response.status});
  }
  if (!token?.cancelled) await port.delivery('uncertain', id);
  throw failure('err.opencode.unconfirmed', {action, status: response.status}, {uncertain: true, notSent: false, status: response.status});
}

/* O detalhe cru que vai ao desk.log não pode levar segredo nem caminho
   pessoal (#577, re-revisão): cobre Bearer com token inteiro, atribuições de
   chave/token/senha/segredo (inclusive `key=` genérico, #654), chave nua
   `sk-…` e o segmento de home (`/Users/<nome>/…`, `/home/<nome>/…` e
   `C:\Users\<nome>\…` viram `~`). O resto fica legível — é o detalhe que o
   conserto lê. */
/** @param {unknown} value @returns {string} */
function redactErrorDetail(value) {
  return String(value || '')
    .replace(/(?:[A-Za-z]:)?[\\/]Users[\\/][^\\/\\s"':]+/gi, '~')
    .replace(/\/(?:Users|home)\/[^/\s"':]+/g, '~')
    .replace(/((?:api[\s_-]?key|(?:access|refresh)[\s_-]?token|token|password|secret|authorization)["']?\s*[:=]\s*["']?(?:Bearer\s+)?)[^\s"',}]+/gi, '$1***')
    .replace(/(\bkey["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1***')
    .replace(/\bBearer\s+\S+/gi, 'Bearer ***')
    /* Chave nua dos provedores que o app oferece: OpenAI `sk-`, xAI `xai-`,
       Groq `gsk_`, Google `AIza` (#577, revisão da #588). */
    .replace(/\b(sk-|xai-|gsk_|AIza)[A-Za-z0-9_-]{8,}/g, '$1***')
    .slice(0, 400);
}

/** @param {unknown} value @returns {string} */
function stringStatus(value) {
  if (!value || typeof value !== 'object') return '';
  const status = /** @type {{status?: unknown}} */ (value).status;
  return typeof status === 'string' ? status : '';
}

module.exports = {PROMPT_TIMEOUT_MS, admitTurn, failure, inboxUser, openTurn, redactErrorDetail, stringStatus};
