// @ts-check
/* Segurar ⌘ (Ctrl fora do Mac) mostra os atalhos: quando mostrar e onde pôr
   cada etiqueta. Sem DOM; quem lê a tela é o `key-hints.mjs`. */

/** Tempo com a tecla sozinha até as etiquetas aparecerem. */
export const HOLD_MS = 700;

/** @typedef {{left: number, top: number, right: number, bottom: number}} Box */

/**
 * Máquina do gesto. Só a tecla do sistema, sozinha, arma; qualquer outra coisa
 * desarma, e só uma nova batida dela arma de novo.
 * @param {{isMac: boolean, show: () => void, hide: () => void, wait?: typeof setTimeout, cancel?: typeof clearTimeout}} deps
 * @example const hold = createHold({isMac: true, show, hide}); hold.keydown(event)
 */
export function createHold({isMac, show, hide, wait = setTimeout, cancel = clearTimeout}) {
  const own = isMac ? 'Meta' : 'Control';
  /** @type {any} */
  let timer = 0;
  let shown = false;
  function stop() {
    cancel(timer);
    timer = 0;
    if (!shown) return;
    shown = false;
    hide();
  }
  /** @param {{key: string, repeat?: boolean, shiftKey?: boolean, altKey?: boolean, metaKey?: boolean, ctrlKey?: boolean}} event */
  function keydown(event) {
    const alone = event.key === own && !event.shiftKey && !event.altKey && !(isMac ? event.ctrlKey : event.metaKey);
    if (!alone) return stop();
    if (event.repeat || timer || shown) return;
    timer = wait(() => { timer = 0; shown = true; show(); }, HOLD_MS);
  }
  return {keydown, keyup: (/** @type {{key: string}} */ event) => { if (event.key === own) stop(); }, stop};
}

const GAP = 4;
/** @param {Box} a @param {Box} b */
const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Onde cabe a etiqueta de um botão sem cair sobre um vizinho: no fim da linha
 * larga; senão abaixo, acima, ao lado ou montada no canto do próprio botão.
 * @param {Box} target o botão
 * @param {{width: number, height: number}} size da etiqueta
 * @param {Box[]} taken vizinhos e etiquetas já postas
 * @param {{width: number, height: number}} view
 * @returns {{left: number, top: number}|null} null quando não há lugar livre
 * @example placeHint({left: 0, top: 0, right: 30, bottom: 30}, {width: 28, height: 18}, [], {width: 800, height: 600})
 */
export function placeHint(target, {width, height}, taken, view) {
  const middleX = (target.left + target.right) / 2 - width / 2;
  const middleY = (target.top + target.bottom) / 2 - height / 2;
  const wide = target.right - target.left >= width * 3;
  const spots = [
    ...(wide ? [[target.right - width - GAP * 2, middleY]] : []),
    [middleX, target.bottom + GAP],
    [middleX, target.top - height - GAP],
    [target.right + GAP, middleY],
    [target.left - width - GAP, middleY],
    [target.right - width / 2, target.bottom - height / 2],
    [target.left - width / 2, target.bottom - height / 2],
  ];
  for (const [x, y] of spots) {
    /* Puxar para dentro da janela mais que isto poria a etiqueta sobre o próprio botão. */
    if (Math.abs(x - Math.min(Math.max(x, 2), view.width - width - 2)) > GAP * 3 || Math.abs(y - Math.min(Math.max(y, 2), view.height - height - 2)) > GAP) continue;
    const left = Math.round(Math.min(Math.max(x, 2), view.width - width - 2));
    const top = Math.round(Math.min(Math.max(y, 2), view.height - height - 2));
    const box = {left, top, right: left + width, bottom: top + height};
    if (!taken.some((other) => overlaps(box, other))) return {left, top};
  }
  return null;
}
