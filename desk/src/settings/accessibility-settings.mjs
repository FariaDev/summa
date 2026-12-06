// @ts-check
/* Grupo "Acessibilidade" de Aparência e avisos: reduzir movimento, tamanho da
   interface, mais contraste e sublinhar links (accessibility-preferences.mjs).
   Como o tema e a leitura, cada escolha vale na hora e fica no `desk.json`;
   Cancelar/Esc não a desfazem. O markup mora aqui (o `index.html` só pode
   encolher) e entra antes do primeiro `setUiLanguage`, para nascer traduzido. */

import {$, S, save} from '../state.mjs';
import {applyAccessibility, UI_SCALES} from './accessibility-preferences.mjs';

const percent = (/** @type {number} */ scale) => `${Math.round(scale * 100)}%`;

const MARKUP = `
<div id="a11y-mode" class="set-group" role="group" aria-labelledby="a11y-label">
 <span class="set-group-label" id="a11y-label" data-i18n="settings.a11y">Acessibilidade</span>
 <label class="set-check"><input type="checkbox" id="a11y-motion" aria-describedby="a11y-motion-note"><span data-i18n="settings.a11y.motion">Reduzir movimento</span></label>
 <p class="fine" id="a11y-motion-note" data-i18n="settings.a11y.motion.note">Desligado, a Summa segue o sistema.</p>
 <label><span data-i18n="settings.a11y.scale">Tamanho da interface</span>
  <select id="a11y-scale">${UI_SCALES.map((scale) => `<option value="${scale}">${percent(scale)}</option>`).join('')}</select>
 </label>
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
  $('#a11y-scale')?.addEventListener('change', (event) => choose({uiScale: Number(/** @type {HTMLSelectElement} */ (event.currentTarget).value)}));
  applyAccessibility(S.a11y);
}
