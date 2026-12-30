// @ts-check
/* Leitura e acesso: reduzir movimento, tamanho da interface, mais contraste,
   sublinhar links e texto espaçado (accessibility-preferences.mjs). Como o tema, cada escolha
   vale na hora e fica no `desk.json`. */

import {$, S, save} from '../state.mjs';
import {applyAccessibility, UI_SCALES} from './accessibility-preferences.mjs';
import {initChoiceStrip} from './choice-strip.mjs';

const percent = (/** @type {number} */ scale) => `${Math.round(scale * 100)}%`;

/** Liga os controles. Idempotente: quem chama é `initAppearanceSettings`. */
export function initAccessibilitySettings() {
  const group = $('#settings-sec-leitura');
  if (!group || group.dataset.wired) return;
  group.dataset.wired = 'true';
  const choose = (/** @type {Record<string, unknown>} */ change) => {
    S.a11y = applyAccessibility({...S.a11y, ...change});
    save(true);
  };
  for (const [id, key] of /** @type {const} */ ([['#a11y-motion', 'reduceMotion'], ['#a11y-contrast', 'moreContrast'], ['#a11y-underline', 'underlineLinks'], ['#a11y-spacing', 'textSpacing']])) {
    $(id)?.addEventListener('change', (event) => choose({[key]: /** @type {HTMLInputElement} */ (event.currentTarget).checked}));
  }
  initChoiceStrip($('#a11y-scale'), {
    values: UI_SCALES.map(String),
    value: String(S.a11y?.uiScale ?? 1),
    labelOf: (scale) => percent(Number(scale)),
    pick: (scale) => choose({uiScale: Number(scale)}),
  });
  applyAccessibility(S.a11y);
}
