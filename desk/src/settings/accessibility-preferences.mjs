// @ts-check
/* Acessibilidade (pedido do Lucas em 2026-12-04): quatro escolhas de estado de
   interface, no `desk.json` e nunca no `config.json`. Os padrões são o que a
   Summa já fazia; quem não mexe não vê diferença.

   - reduceMotion: liga a mesma redução de movimento que o sistema liga com
     `prefers-reduced-motion` (motion.css e as regras de cada tela). Desligado,
     a Summa segue o sistema; não há "nunca reduzir", porque desligar o pedido
     do sistema iria contra quem precisa dele.
   - uiScale: tamanho da interface inteira (zoom da janela), 90% a 150%.
   - moreContrast: textos secundários e bordas mais escuros (ou claros no escuro).
   - underlineLinks: links e botões com cara de link sempre sublinhados.

   A parte pura (`normalizeAccessibility`) também roda no processo principal
   (desk-state-sanitize.cjs), para o desk.json nunca guardar valor estranho. */

export const UI_SCALES = /** @type {const} */ ([0.9, 1, 1.1, 1.25, 1.5]);

/** @typedef {{reduceMotion: boolean, uiScale: number, moreContrast: boolean, underlineLinks: boolean}} Accessibility */

/** @type {Readonly<Accessibility>} */
export const DEFAULT_ACCESSIBILITY = Object.freeze({reduceMotion: false, uiScale: 1, moreContrast: false, underlineLinks: false});

/**
 * Normaliza o que veio do desk.json ou de um controle; o que faltar ou vier
 * errado fica com `current` (e, por fim, com o padrão).
 * @param {unknown} value
 * @param {Partial<Accessibility>} [current]
 * @returns {Accessibility}
 * @example normalizeAccessibility({uiScale: 1.25}) // {reduceMotion:false, uiScale:1.25, moreContrast:false, underlineLinks:false}
 */
export function normalizeAccessibility(value, current = DEFAULT_ACCESSIBILITY) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? /** @type {Record<string, unknown>} */ (value) : {};
  const base = {...DEFAULT_ACCESSIBILITY, ...(current && typeof current === 'object' ? current : {})};
  const flag = (/** @type {keyof Accessibility} */ key) => (typeof source[key] === 'boolean' ? /** @type {boolean} */ (source[key]) : base[key] === true);
  const scale = Number(source.uiScale);
  const fallbackScale = UI_SCALES.includes(/** @type {any} */ (base.uiScale)) ? base.uiScale : 1;
  return {
    reduceMotion: flag('reduceMotion'),
    uiScale: UI_SCALES.includes(/** @type {any} */ (scale)) ? scale : fallbackScale,
    moreContrast: flag('moreContrast'),
    underlineLinks: flag('underlineLinks'),
  };
}

/**
 * Pinta as escolhas no documento (atributos no `<html>`) e ajusta o zoom da
 * janela. Devolve o valor normalizado.
 * @param {unknown} value
 * @param {Document} [doc]
 * @returns {Accessibility}
 */
export function applyAccessibility(value, doc = document) {
  const next = normalizeAccessibility(value);
  const root = doc.documentElement;
  toggle(root, 'motion', next.reduceMotion ? 'reduce' : '');
  toggle(root, 'contrast', next.moreContrast ? 'more' : '');
  toggle(root, 'underlineLinks', next.underlineLinks ? 'true' : '');
  globalThis.window?.desk?.setUiScale?.(next.uiScale);
  /* Os controles das Configurações acompanham (como os seletores de leitura). */
  for (const [id, on] of /** @type {const} */ ([['a11y-motion', next.reduceMotion], ['a11y-contrast', next.moreContrast], ['a11y-underline', next.underlineLinks]])) {
    const input = /** @type {HTMLInputElement | null} */ (doc.getElementById(id));
    if (input) input.checked = on;
  }
  const scale = /** @type {HTMLSelectElement | null} */ (doc.getElementById('a11y-scale'));
  if (scale) scale.value = String(next.uiScale);
  return next;
}

/** @param {HTMLElement} root @param {string} key @param {string} value */
function toggle(root, key, value) {
  if (value) root.dataset[key] = value;
  else delete root.dataset[key];
}

/**
 * Pede menos movimento? A escolha da Summa ou o sistema. Para quem anima em JS
 * (rolagem suave, mascote).
 * @param {Document} [doc]
 * @returns {boolean}
 */
export function reducedMotion(doc = document) {
  if (doc.documentElement.dataset.motion === 'reduce') return true;
  return !!doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
