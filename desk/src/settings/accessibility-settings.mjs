// @ts-check
/* Grupo "Acessibilidade" de Aparência e avisos: reduzir movimento, tamanho da
   interface, mais contraste e sublinhar links (accessibility-preferences.mjs).
   Como o tema e a leitura, cada escolha vale na hora e fica no `desk.json`;
   Cancelar/Esc não a desfazem. O markup mora aqui (o `index.html` só pode
   encolher) e entra antes do primeiro `setUiLanguage`, para nascer traduzido. */

import {$, S, save} from '../state.mjs';
import {applyAccessibility, UI_SCALES} from './accessibility-preferences.mjs';
import {initChoiceStrip} from './choice-strip.mjs';

const percent = (/** @type {number} */ scale) => `${Math.round(scale * 100)}%`;

const MARKUP = `
<div id="a11y-mode" class="set-group" role="group" aria-labelledby="a11y-label">
 <span class="set-group-label" id="a11y-label" data-i18n="settings.a11y">Acessibilidade</span>
 <label class="set-check"><input type="checkbox" id="a11y-motion" aria-describedby="a11y-motion-note"><span data-i18n="settings.a11y.motion">Reduzir movimento</span></label>
 <p class="fine" id="a11y-motion-note" data-i18n="settings.a11y.motion.note">Desligado, a Summa segue o sistema.</p>
 <div class="set-row"><span class="set-text"><span id="a11y-scale-label" data-i18n="settings.a11y.scale">Tamanho da interface</span></span><div id="a11y-scale" class="effort-strip setup-segmented" role="radiogroup" aria-labelledby="a11y-scale-label"></div></div>
 <label class="set-check"><input type="checkbox" id="a11y-contrast"><span data-i18n="settings.a11y.contrast">Mais contraste</span></label>
 <label class="set-check"><input type="checkbox" id="a11y-underline"><span data-i18n="settings.a11y.underline">Sublinhar links</span></label>
</div>`;

/**
 * Insere o grupo antes dos avisos de conclusão, uma vez só.
 * @param {Document} [doc]
 * @returns {boolean} true quando o markup entrou agora
 */
export function mountAccessibilitySettings(doc = document) {
  const notify = doc.querySelector('#settings-sec-avisos #notify-mode');
  if (!notify || doc.querySelector('#a11y-mode')) return false;
  notify.insertAdjacentHTML('beforebegin', MARKUP);
  return true;
}

/** Liga os controles. Idempotente: quem chama é `initAppearanceSettings`. */
export function initAccessibilitySettings() {
  const group = $('#a11y-mode');
  if (!group || group.dataset.wired) return;
  group.dataset.wired = 'true';
  const choose = (/** @type {Record<string, unknown>} */ change) => {
    S.a11y = applyAccessibility({...S.a11y, ...change});
    save(true);
  };
  for (const [id, key] of /** @type {const} */ ([['#a11y-motion', 'reduceMotion'], ['#a11y-contrast', 'moreContrast'], ['#a11y-underline', 'underlineLinks']])) {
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
