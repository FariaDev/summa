// @ts-check
/* Cartões `quiz`/`perguntar` do chat lateral (#92). O estado e o canal
   continuam em `sidechat.mjs`; este módulo só monta a lista, atualiza o
   cartão pelo id e trata o evento `card` que o manager emite. */

import {toast} from '../state.mjs';
import {message as uiMessage} from '../i18n.mjs';
import {cardElement, updateCard} from '../cards-view.mjs';

/**
 * Troca o cartão na lista do lateral (ou inclui, se for novo).
 * @param {{cards: Record<string, any>[]}} state
 * @param {Record<string, any>} card
 * @returns {void}
 * @example replaceSideCard(state, card)
 */
export function replaceSideCard(state, card) {
  if (!card || typeof card.id !== 'string') return;
  const index = state.cards.findIndex((item) => item.id === card.id);
  if (index < 0) state.cards.push(card);
  else state.cards[index] = card;
}

/**
 * Callbacks do cartão para o canal `sidechat-card-*`; o id do chat e o do
 * cartão são campos distintos (o manager resolve o escopo pelo primeiro).
 * @param {{cards: Record<string, any>[], id: string}} state
 * @param {() => Record<string, any>} api
 * @returns {{answer: Function, draft: Function, dismiss: Function, conclude: Function}}
 * @example const callbacks = sideCardApi(state, api);
 */
export function sideCardApi(state, api) {
  return {
    answer: (cardId, answer) => api().sidechatCardAnswer({id: state.id, cardId, answer}).then((card) => { replaceSideCard(state, card); return card; }),
    draft: (cardId, draft) => api().sidechatCardDraft({id: state.id, cardId, draft}).then((card) => { replaceSideCard(state, card); return card; }),
    dismiss: (cardId) => api().sidechatCardDismiss({id: state.id, cardId}).then((card) => { replaceSideCard(state, card); return card; }),
    conclude: (cardId) => api().sidechatCardConclude({id: state.id, cardId}).then((result) => { if (result?.card) replaceSideCard(state, result.card); return result; }),
  };
}

/** Cada cartão guarda o elemento dele: recriá-lo apagava o que estava sendo digitado.
 * @type {Map<string, {element: HTMLElement, card: Record<string, any>}>} */
const mounted = new Map();

/**
 * Os elementos dos cartões, em ordem de criação.
 * @param {{cards: Record<string, any>[], id?: string}} state
 * @param {ReturnType<typeof sideCardApi>} api callbacks de `sideCardApi`
 * @returns {HTMLElement[]}
 * @example renderSideCards(state, sideCardApi(state, api));
 */
export function renderSideCards(state, api) {
  const keyOf = (/** @type {Record<string, any>} */ card) => `${state.id || ''}\n${card.id}`;
  const live = new Set(state.cards.map(keyOf));
  for (const key of mounted.keys()) if (!live.has(key)) mounted.delete(key);
  return [...state.cards].sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0)).map((card) => {
    const key = keyOf(card);
    const known = mounted.get(key);
    if (known) {
      if (known.card !== card) updateCard(known.element, card, api);
      known.card = card;
      return known.element;
    }
    const element = cardElement(card, api);
    mounted.set(key, {element, card});
    return element;
  });
}

/**
 * Trata `{type:'card', cardType:'shown'|'sending'|'update'|'failed', card}`.
 * @param {Record<string, any>} event
 * @param {{cards: Record<string, any>[]}} state
 * @param {() => void} render
 * @returns {void}
 * @example handleSideCardEvent(event, state, renderMessages)
 */
export function handleSideCardEvent(event, state, render) {
  const card = event.card;
  if (card && typeof card.id === 'string') {
    replaceSideCard(state, card);
    render();
  }
  if (event.cardType === 'failed') toast(String(event.error || uiMessage('quiz.sendFailed')));
}
