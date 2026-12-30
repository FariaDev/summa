// @ts-check
/* Efeitos: Completos ou Leves (redesign-comportamento.md nº 26). Leves tira
   figura animada, sombra e desfoque, para gastar menos bateria. O CSS troca os
   tokens por `data-effects`; a parte sem animação usa o mesmo `data-motion` de
   "Reduzir movimento". Fica nesta janela, como a densidade. */
import {initChoiceStrip} from './choice-strip.mjs';
import {t} from '../ui-text.mjs';

const KEY = 'mesa.effects';
const LABELS = {full: 'settings.effects.full', light: 'settings.effects.light'};

/** @returns {boolean} @example if (lightEffects()) return; */
export function lightEffects() {
  try { return localStorage.getItem(KEY) === 'light'; } catch { return false; }
}

/** Pinta a escolha na raiz. @param {Document} [doc] @returns {void} */
export function applyEffects(doc = document) {
  if (lightEffects()) doc.documentElement.dataset.effects = 'light';
  else delete doc.documentElement.dataset.effects;
}

/** @param {() => void} changed chamado depois de cada troca @returns {void} @example initEffects(() => applyAccessibility(S.a11y)); */
export function initEffects(changed) {
  applyEffects();
  initChoiceStrip(/** @type {HTMLElement|null} */ (document.querySelector('#effects-mode')), {
    values: ['full', 'light'],
    value: lightEffects() ? 'light' : 'full',
    labelOf: (value) => t(LABELS[value]),
    pick: (value) => {
      try { localStorage.setItem(KEY, value); } catch { /* sem armazenamento, vale só agora */ }
      applyEffects();
      changed();
    },
  });
}
