// @ts-check
/* A lateral que abre, encolhe ou some: a folha já nasce na largura nova e só
   escorrega até o lugar, por `transform`. Nada muda de largura a cada quadro, e
   por isso os PDFs se desenham uma vez só. */
import {reducedMotion} from './settings/accessibility-preferences.mjs';

const sheet = () => /** @type {HTMLElement|null} */ (document.querySelector('#references'));
const nav = () => /** @type {HTMLElement|null} */ (document.querySelector('body>header'));
const docked = () => !document.body.classList.contains('nav-minimal');

/** @param {HTMLElement} el @param {Keyframe[]} frames @returns {Animation} */
function slide(el, frames) {
  const style = getComputedStyle(document.documentElement);
  return el.animate(frames, {duration: parseFloat(style.getPropertyValue('--t-base')) || 200, easing: style.getPropertyValue('--ease-out').trim() || 'ease-out'});
}

/**
 * Guarda onde a folha está; a função devolvida, chamada com a tela já mudada, a leva de lá até aqui.
 * @returns {() => void}
 * @example const settle = beginSlide(); mudar(); settle();
 */
export function beginSlide() {
  const page = sheet(), bar = nav();
  if (!page?.animate || !bar || reducedMotion()) return () => {};
  const from = page.getBoundingClientRect().left, was = docked();
  return () => {
    const by = from - page.getBoundingClientRect().left;
    if (!by) return;
    slide(page, [{transform: `translateX(${by}px)`}, {transform: 'none'}]);
    if (docked() === was) return;
    if (!was) { slide(bar, [{transform: 'translateX(-100%)'}, {transform: 'none'}]); return; }
    /* Saindo, ela conserva o desenho de encaixada até passar da borda. */
    document.body.classList.add('nav-leaving');
    slide(bar, [{transform: 'none'}, {transform: 'translateX(-100%)'}]).finished
      .catch(() => {}).then(() => document.body.classList.remove('nav-leaving'));
  };
}

/**
 * O tutor que abre vem do lado dele; o que recolhe reaparece como caixa, vindo de baixo.
 * @param {boolean} collapsed como ele ficou
 * @returns {void}
 * @example settleTutor(true);
 */
export function settleTutor(collapsed) {
  const column = /** @type {HTMLElement|null} */ (document.querySelector('#sidebar'));
  if (!column?.animate || reducedMotion()) return;
  slide(column, [{translate: collapsed ? '0 16px' : '24px 0', opacity: 0}, {translate: 'none', opacity: 1}]);
}
