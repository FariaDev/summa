// @ts-check
/* A espera do tutor, sempre no fim da conversa. Antes do primeiro sinal, e no vão
   entre um passo e outro, o diário vivo não existe: a frase ficava embaixo, colada
   na caixa, com outro desenho. Aqui ela usa a mesma linha do diário, no mesmo lugar. */
import {thinkingLine} from '../thinking-mark.mjs';

/** Com texto chegando há menos disso, a própria resposta mostra que ele trabalha. */
export const QUIET_MS = 1500;
/** @type {HTMLElement|null} */
let line = null;
/** @type {MutationObserver|null} */
let last = null;

/**
 * Mostra ou tira a espera. Com o diário vivo na tela, ela nunca aparece.
 * @param {boolean} on @param {{since?: number}} [options] `since`: o começo do turno
 * @returns {boolean} se ficou à vista
 * @example turnWait(true, {since: Date.now()})
 */
export function turnWait(on, {since = Date.now()} = {}) {
  const list = document.querySelector('#messages');
  const show = !!list && on && !list.querySelector('.work[data-live="true"]');
  document.querySelector('#activity')?.toggleAttribute('data-quiet', show);
  if (!show) {
    last?.disconnect();
    line?.remove();
    line = last = null;
    return false;
  }
  if (line?.parentNode === list) return true;
  const end = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  line = thinkingLine(since);
  line.classList.add('turn-wait');
  list.append(line);
  if (end) list.scrollTop = list.scrollHeight;
  /* A mensagem que chega depois entra acima dela. */
  if (typeof MutationObserver === 'function') {
    last ??= new MutationObserver(() => {
      /* O diário vivo chegou: ele fala no lugar da espera. */
      if (list.querySelector('.work[data-live="true"]')) { turnWait(false); return; }
      if (line?.parentNode === list && list.lastElementChild !== line) list.append(line);
    });
    last.disconnect();
    last.observe(list, {childList: true});
  }
  return true;
}
