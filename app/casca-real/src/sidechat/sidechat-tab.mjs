// @ts-check
/* A conversa à parte na folha: uma aba como o Plano. O nó é montado uma vez no
   primeiro uso e só some de vista; quem põe e tira a aba é o `header-tabs.mjs`,
   que avisa por `desk-stage-panel`. */
import {$, S, toast} from '../state.mjs';
import {setChatFull} from '../chat/chat-full.mjs';
import {closeTab, keepTab} from '../tabs.mjs';
import {mountSidechat, setSidechatVisible, sidechatElement} from './sidechat-loader.mjs';

export const SIDECHAT_TAB_ID = 'sidechat';

/** @returns {boolean} a conversa à parte está na folha */
export function sidechatOpen() {
  return S.stagePanel === SIDECHAT_TAB_ID;
}

let focusNext = false;

function focusEntry() {
  if (!focusNext || !sidechatOpen()) return;
  focusNext = false;
  const entry = sidechatElement()?.querySelector('#sidechat-composer:not([hidden]) #sidechat-prompt:not(:disabled)') ?? sidechatElement()?.querySelector('#sidechat-more');
  if (entry instanceof HTMLElement) entry.focus({preventScroll: true});
}

/** @returns {Promise<void>} */
async function show() {
  try {
    const stage = $('#sidechat-stage');
    if (stage && !sidechatElement()) await mountSidechat(stage);
    /* Durante a carga a pessoa pode ter trocado de aba. */
    if (!sidechatOpen()) return;
    setSidechatVisible(true);
    focusEntry();
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error));
  }
}

/**
 * Liga a aba: `open` é o `selectTab` das abas.
 * @param {(id: string) => unknown} open @returns {void}
 * @example initSidechatTab(selectTab)
 */
export function initSidechatTab(open) {
  window.addEventListener('desk-stage-panel', (event) => {
    if (/** @type {CustomEvent} */ (event).detail?.id === SIDECHAT_TAB_ID) void show();
    else if (sidechatElement()) setSidechatVisible(false);
  });
  /* Pelo menu ⋯ o foco vai para a caixa; em tela cheia a folha volta. */
  window.addEventListener('desk-sidechat-open', (event) => {
    if (/** @type {CustomEvent} */ (event).detail?.behind) {
      keepTab(SIDECHAT_TAB_ID);
      return;
    }
    focusNext = true;
    setChatFull(false);
    if (sidechatOpen()) focusEntry();
    else open(SIDECHAT_TAB_ID);
  });
  window.addEventListener('desk-sidechat-close', () => { void closeTab(SIDECHAT_TAB_ID); });
}
