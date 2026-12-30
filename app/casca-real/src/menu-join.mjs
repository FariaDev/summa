// @ts-check
/* O menu e o botão que o abriu são uma peça só: o menu encosta no botão, alinha
   por um dos lados dele e deixa a borda aberta na largura do encontro. O desenho
   é do `menus.css`; aqui só a conta do lugar. Quem abre chama `joinMenu` depois de
   pôr o menu no lugar de sempre; botão fora de vista ou longe fica como estava. */

/** Raio da curva entre o lado do botão e a borda do menu; igual ao do `menus.css`. */
export const FOOT = 8;

/** @typedef {{left: number, right: number, width: number}} Span */

/**
 * Onde o menu começa e que cantos do encontro são retos.
 * @param {Span} button @param {Span} menu @param {Span} room até onde o menu pode ir
 * @returns {{left: number, flushLeft: boolean, flushRight: boolean}}
 * @example joinPlace({left: 10, right: 40, width: 30}, {left: 12, right: 112, width: 100}, {left: 0, right: 300, width: 300}).left // 9
 */
export function joinPlace(button, menu, room) {
  /* A borda do menu corre por fora do botão, 1px de cada lado. */
  const start = button.left - 1, end = button.right + 1 - menu.width;
  const fits = (/** @type {number} */ left) => left >= room.left && left + menu.width <= room.right;
  const nearStart = Math.abs(menu.left - button.left) <= Math.abs(menu.right - button.right);
  const order = nearStart ? [start, end] : [end, start];
  const left = order.find(fits) ?? Math.max(room.left, Math.min(order[0], room.right - menu.width));
  return {left, flushLeft: left > start - FOOT - 4, flushRight: left + menu.width < button.right + 1 + FOOT + 4};
}

/** O botão de cada menu aberto, para refazer a conta quando a janela muda de tamanho. @type {Map<HTMLElement, HTMLElement>} */
const pairs = new Map();

/** @param {HTMLElement} menu @returns {boolean} se juntou de novo @example rejoinMenu(menu) */
export function rejoinMenu(menu) {
  const button = pairs.get(menu);
  if (!button) return false;
  if (!menu.isConnected || !button.isConnected) { pairs.delete(menu); return false; }
  return !menu.hidden && !!menu.getClientRects().length && joinMenu(button, menu);
}
globalThis.window?.addEventListener?.('resize', () => { for (const menu of [...pairs.keys()]) rejoinMenu(menu); });

/**
 * Junta o menu ao botão. Vale até o próximo `joinMenu` do mesmo par: ao fechar, o
 * menu some no lugar e o botão volta à cor dele pelo `aria-expanded`.
 * @param {HTMLElement|null|undefined} button
 * @param {HTMLElement|null|undefined} menu já à vista e no lugar
 * @returns {boolean} se juntou
 * @example joinMenu(button, menu)
 */
export function joinMenu(button, menu) {
  if (!button || !menu) return false;
  if (!button.getClientRects?.().length) {
    button.removeAttribute?.('data-joined');
    menu.removeAttribute?.('data-joined');
    return false;
  }
  pairs.set(menu, button);
  /* `offset*` e não o retângulo: a entrada pode estar no meio do caminho. */
  const parent = getComputedStyle(menu).position === 'fixed' ? null : /** @type {HTMLElement|null} */ (menu.offsetParent);
  const frame = parent?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight);
  const host = {left: frame.left + (parent?.clientLeft ?? 0), top: frame.top + (parent?.clientTop ?? 0), width: parent?.clientWidth ?? innerWidth, height: parent?.clientHeight ?? innerHeight};
  const at = button.getBoundingClientRect(), width = menu.offsetWidth, left = host.left + menu.offsetLeft;
  const down = host.top + menu.offsetTop + menu.offsetHeight / 2 > at.top + at.height / 2;
  const edge = 4;
  const place = joinPlace(at, {left, right: left + width, width}, {left: host.left + edge, right: host.left + host.width - edge, width: host.width - 2 * edge});
  Object.assign(menu.style, {left: `${place.left - host.left}px`, right: 'auto'},
    down ? {top: `${at.bottom - host.top}px`, bottom: 'auto'} : {bottom: `${host.top + host.height - at.top}px`, top: 'auto'});
  menu.style.setProperty('--join-x', `${at.left - place.left}px`);
  menu.style.setProperty('--join-w', `${at.width}px`);
  button.style.setProperty('--join-b', `${button.clientLeft}px`);
  if (getComputedStyle(button).position === 'static') button.style.position = 'relative';
  for (const el of [button, menu]) {
    el.dataset.joined = down ? 'down' : 'up';
    el.toggleAttribute('data-flush-left', place.flushLeft);
    el.toggleAttribute('data-flush-right', place.flushRight);
  }
  return true;
}
