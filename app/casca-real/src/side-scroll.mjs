// @ts-check
/* O miolo da lateral que rola: o esmaecido das bordas e o item aberto à vista. */
import {S} from './state.mjs';

const box = () => /** @type {HTMLElement|null} */ (document.querySelector('#side-scroll'));

/**
 * De que lado há mais, para o esmaecido.
 * @param {{scrollTop: number, scrollHeight: number, clientHeight: number}} view
 * @returns {{up: boolean, down: boolean}}
 * @example moreSides({scrollTop: 0, scrollHeight: 900, clientHeight: 400}) // {up: false, down: true}
 */
export function moreSides({scrollTop, scrollHeight, clientHeight}) {
  return {up: scrollTop > 1, down: scrollHeight - clientHeight - scrollTop > 1};
}

function paintEdges() {
  const el = box();
  if (!el) return;
  const tools = /** @type {HTMLElement|null} */ (el.querySelector('.side-tools'));
  el.style.setProperty('--pin', `${tools && getComputedStyle(tools).position === 'sticky' ? tools.offsetHeight : 0}px`);
  const {up, down} = moreSides(el);
  el.classList.toggle('more-up', up);
  el.classList.toggle('more-down', down);
}

/** Põe à vista a sessão e a matéria abertas; sem lugar para as duas, fica a matéria. */
export function revealCurrent() {
  paintEdges();
  const el = box();
  for (const selector of ['#side-sessions [aria-current=true]', '#course-tabs .here']) el?.querySelector(selector)?.scrollIntoView({block: 'nearest'});
  paintEdges();
}

/** Liga uma vez, no boot. @example initSideScroll(); */
export function initSideScroll() {
  const el = box();
  if (!el) return;
  let shown = '';
  /* Cada repintura refaz as linhas; só a troca de matéria ou de sessão mexe na rolagem. */
  const painted = () => {
    const now = JSON.stringify([S.currentCourseId, S.currentSession]);
    if (now === shown) { paintEdges(); return; }
    shown = now;
    revealCurrent();
  };
  el.addEventListener('scroll', paintEdges, {passive: true});
  window.addEventListener('desk-courses-painted', painted);
  window.addEventListener('desk-sessions-painted', () => queueMicrotask(painted));
  new ResizeObserver(paintEdges).observe(el);
  painted();
}
