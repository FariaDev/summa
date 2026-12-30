// @ts-check
/* Onde ficam as matérias (redesenho, fatia 5): na lateral, numa lateral só de
   ícones ou, no Minimal, na barra das abas. Estado de interface deste computador, como a densidade; não
   entra no `estado.json`. Sem DOM. */
const KEY = 'mesa.nav';

/** `auto`: a lateral inteira vira a de ícones quando a janela é pequena.
 * @typedef {{layout: 'side'|'compact'|'minimal', all: boolean, auto: boolean}} NavState */

/** Até aqui não cabem a lateral inteira, o tutor e um PDF legível. */
export const SMALL_WINDOW = 1280;
/** Até aqui a lateral inteira não cabe nem que a pessoa peça. */
const TIGHT_WINDOW = 900;

/** @param {unknown} raw texto salvo @returns {NavState}
 * @example navStateOf('{"layout":"minimal"}') // {layout: 'minimal', all: false, auto: true} */
export function navStateOf(raw) {
  let saved = null;
  try {
    saved = JSON.parse(String(raw || 'null'));
  } catch { /* valor torto = padrão */ }
  const layout = saved?.layout === 'minimal' || saved?.layout === 'compact' ? saved.layout : 'side';
  return {layout, all: saved?.all === true, auto: saved?.auto !== false};
}

/** A lateral está só com os ícones? @param {NavState} state @param {number} width largura da janela
 * @returns {boolean} @example railShown({layout: 'side', all: false, auto: true}, 1200) // true */
export function railShown({layout, auto}, width) {
  if (layout === 'minimal') return false;
  return layout === 'compact' || width <= TIGHT_WINDOW || (auto && width < SMALL_WINDOW);
}

/** O que o botão da lateral e o ⌘. fazem: em janela pequena, abrem e encolhem; na
 * larga, escondem e mostram. @param {NavState} state @param {number} width
 * @returns {{act: 'open'|'shrink'|'hide'|'keep', patch: Partial<NavState>}}
 * @example toggleOf({layout: 'side', all: false, auto: true}, 1200).act // 'open' */
export function toggleOf(state, width) {
  if (state.layout === 'minimal') return {act: 'keep', patch: {layout: 'side'}};
  if (width > TIGHT_WINDOW) {
    if (railShown(state, width)) return {act: 'open', patch: {layout: 'side', auto: false}};
    if (width < SMALL_WINDOW) return {act: 'shrink', patch: {auto: true}};
  }
  return {act: 'hide', patch: {layout: 'minimal'}};
}

/** @returns {NavState} */
export function readNavState() {
  try {
    return navStateOf(localStorage.getItem(KEY));
  } catch {
    return navStateOf('');
  }
}

/** @param {Partial<NavState>} patch @returns {NavState} o estado que ficou */
export function writeNavState(patch) {
  const next = {...readNavState(), ...patch};
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* sem armazenamento, vale só nesta execução */ }
  return next;
}
