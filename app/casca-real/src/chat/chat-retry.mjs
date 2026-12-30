// @ts-check
import {$, S, capabilities, toast, toastFailure } from '../state.mjs';
import { t, LANGUAGE_EVENT } from '../ui-text.mjs';
import { icon } from '../../icons.mjs';
import { UNKNOWN_RETRY_KEY, retryFailureKey } from '../retry-text.mjs';

/* "Tentar de novo" na linha de metadados da ÚLTIMA resposta do tutor (#164).
   O botão nasce só no último balão do tutor e se muda para o novo quando a
   resposta seguinte termina; durante o turno fica desabilitado, não some.
   A recusa vem por código do serviço e a frase sai do catálogo de idioma.
   O turno que falhou sem resposta ganha o mesmo botão no diário (achado 2 da
   rodada 3 de UI/UX): o clique refaz a última pergunta — reenvio manual, por
   decisão do Lucas, nunca automático — e, quando a falha é a recusa do
   modelo, um atalho abre o popover de modelo que já existe. */

const RETRY_CLASS = 'msg-retry';
let calling = false;

function retryButtons() {
  return [...document.querySelectorAll(`#messages .${RETRY_CLASS}`)];
}

function paintRetry(button) {
  button.disabled = calling || !!S.busy;
}

function paintAll() {
  for (const button of retryButtons()) paintRetry(button);
}

function labelRetry(button) {
  const text = t('talk.retry');
  button.setAttribute('aria-label', text);
  button.title = text;
}

function makeRetryButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = RETRY_CLASS;
  button.innerHTML = icon('rotateCcw');
  labelRetry(button);
  button.addEventListener('click', event => {
    event.stopPropagation();
    void retryLastAnswer();
  });
  return button;
}

/** Leva o botão para a última resposta dada (ou o tira quando o motor não refaz).
 * @param {Element|null|undefined} el balão da última resposta
 * @returns {HTMLElement|null} o botão no lugar, quando existe
 * @example markRetryAnswer(document.querySelector('#messages .message:last-child'));
 */
export function markRetryAnswer(el) {
  if (!el) return null;
  if (capabilities().retryLastTurn !== true) {
    clearRetryAnswer();
    return null;
  }
  /* O turno falhado mais novo já tem o refazer no diário: ele manda no botão
     único até uma resposta nova nascer depois dele. */
  const errorRetry = document.querySelector('#messages .work-error-actions .msg-retry');
  if (errorRetry && (el.compareDocumentPosition(errorRetry) & Node.DOCUMENT_POSITION_FOLLOWING)) return null;
  const actions = el.querySelector?.('.message-actions');
  if (!actions) return null;
  for (const other of retryButtons()) if (other.parentElement !== actions) other.remove();
  let button = actions.querySelector(`.${RETRY_CLASS}`);
  if (!button) {
    button = makeRetryButton();
    actions.append(button);
  }
  paintRetry(button);
  return button;
}

/** Tira o botão do DOM (troca de motor, conversa recarregada ou turno refeito). */
export function clearRetryAnswer() {
  for (const button of retryButtons()) button.remove();
}

/* Atalho para o popover de modelo que já existe: clica o indicador, como a
   dica do seletor faz (#128); já aberto, não fecha por engano. O rótulo é o
   nome acessível do próprio popover (`composer.modelPopAria`). */
function makeModelButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'model-connect work-model-action';
  button.textContent = t('composer.modelPopAria');
  button.addEventListener('click', event => {
    event.stopPropagation();
    const pop = $('#model-pop');
    if (pop && !pop.hidden) return;
    (/** @type {HTMLElement|null} */ (document.querySelector('#model-indicator')))?.click();
  });
  return button;
}

/** As classes de erro que já existem no chat, sem texto novo por erro: o
 * turno fechado em `error` (ou a ferramenta que falhou sem motivo no log) e,
 * dentro dele, a recusa do modelo — a marca `marca-modelo` do turno vivo ou
 * o passo que o histórico reconstruiu da `turnMark` (`modelRefusal`).
 * @param {any} log log do segmento já fechado
 * @returns {{failed: boolean, modelRefusal: boolean}}
 * @example errorKindOf({reason:'error',steps:[{id:'marca-modelo',status:'error'}]}) // {failed:true, modelRefusal:true}
 */
export function errorKindOf(log) {
  const steps = Array.isArray(log?.steps) ? log.steps : [];
  const reason = String(log?.reason || '');
  const failed = reason === 'error' || (!reason && steps.some(step => step?.status === 'error'));
  const modelRefusal = failed && steps.some(step => step?.id === 'marca-modelo' || step?.modelRefusal === true);
  return {failed, modelRefusal};
}

/**
 * Decora o diário de um turno falhado com a saída do aluno (achado 2 da
 * rodada 3 de UI/UX): o MESMO `msg-retry` das respostas — o clique refaz a
 * última pergunta, sem reenvio automático — e, quando a falha é a recusa do
 * modelo, o atalho que abre o popover de modelo. Um botão só por conversa:
 * o refazer do erro tira o da resposta anterior, e uma resposta nova tira o
 * do erro (`markRetryAnswer`). Chamado pela visão do diário a cada pintura
 * de turno fechado; o limite do grátis fica fora (já tem o aviso dele).
 * @param {HTMLElement} root o `article.work` do turno
 * @param {any} log log do segmento
 * @param {boolean} live turno ainda aberto não ganha ação
 * @param {{isFreeLimit?: boolean}} [options]
 * @returns {void}
 * @example decorateFailedTurn(workEl, {reason:'error', steps:[{id:'marca-modelo', status:'error'}]}, false);
 */
export function decorateFailedTurn(root, log, live, {isFreeLimit = false} = {}) {
  root.querySelector('.work-error-actions')?.remove();
  if (live || isFreeLimit) return;
  const {failed, modelRefusal} = errorKindOf(log);
  if (!failed) return;
  const canRetry = capabilities().retryLastTurn === true;
  const hasModelButton = modelRefusal && !!document.querySelector('#model-indicator');
  if (!canRetry && !hasModelButton) return;
  for (const other of retryButtons()) if (!root.contains(other)) other.remove();
  const actions = document.createElement('div');
  actions.className = 'work-error-actions';
  if (canRetry) actions.append(makeRetryButton());
  if (hasModelButton) actions.append(makeModelButton());
  root.append(actions);
}

/* O que pertence ao último turno: a resposta, o diário de leituras e os quadros
   de atividade que vieram depois do último balão do aluno. Cartões e avisos são
   da conversa, não do turno, e ficam. */
function lastTurnNodes() {
  const box = $('#messages');
  if (!box) return [];
  const lastUser = [...box.querySelectorAll('.message.user')].at(-1);
  const nodes = [];
  for (let node = lastUser?.nextElementSibling; node; node = node.nextElementSibling) {
    if (node.matches?.('.message.assistant, article.work, .activity-slot')) nodes.push(node);
  }
  return nodes;
}

function refusalText(code) {
  const key = retryFailureKey(code);
  return key === UNKNOWN_RETRY_KEY ? t(key, { code: String(code ?? 'unknown') }) : t(key);
}

/**
 * Refaz o último turno pelo motor e tira a resposta antiga do DOM; o stream
 * normal desenha a nova, sem repetir a pergunta.
 * @returns {Promise<void>} ex.: await retryLastAnswer();
 */
async function retryLastAnswer() {
  if (calling) return;
  calling = true;
  paintAll();
  try {
    const oldTurn = lastTurnNodes();
    const result = await window.desk.retryLastTurn();
    if (result?.refused === true) {
      toast(refusalText(result.code));
      return;
    }
    for (const node of oldTurn) node.remove();
  } catch (error) {
    if (typeof error?.code === 'string' && error.code) toast(refusalText(error.code));
    else toastFailure(error);
  } finally {
    calling = false;
    paintAll();
  }
}

function syncRetry() {
  if (capabilities().retryLastTurn !== true) {
    clearRetryAnswer();
    return;
  }
  const box = $('#messages');
  if (!box) return;
  const answers = [...box.querySelectorAll('.message:not(.user)')].filter(el => el.querySelector('.msg-review'));
  markRetryAnswer(answers.at(-1));
}

if (typeof window !== 'undefined') {
  window.addEventListener('desk-busy', paintAll);
  window.addEventListener('desk-engine-facts', syncRetry);
  window.addEventListener(LANGUAGE_EVENT, () => {
    for (const button of retryButtons()) labelRetry(button);
  });
}
