// @ts-check
/* Acessibilidade (pedido do Lucas em 2026-12-04): cinco escolhas de estado de
   interface, no `desk.json` e nunca no `config.json`. Os padrões são o que a
   Summa já fazia; quem não mexe não vê diferença.

   - reduceMotion: liga a mesma redução de movimento que o sistema liga com
     `prefers-reduced-motion` (motion.css e as regras de cada tela). Desligado,
     a Summa segue o sistema; não há "nunca reduzir", porque desligar o pedido
     do sistema iria contra quem precisa dele.
   - uiScale: tamanho da interface inteira (zoom da janela), 90% a 150%.
   - moreContrast: textos secundários e bordas mais escuros (ou claros no escuro).
     Desligado, a Summa segue o sistema (`prefers-contrast`).
   - underlineLinks: links e botões com cara de link sempre sublinhados.
   - textSpacing: mais entrelinha e mais espaço entre parágrafos na conversa,
     nos Livros e no Caderno (style.css). Não vale para PDF nem fórmula.

   A parte pura (`normalizeAccessibility`) também roda no processo principal
   (desk-state-sanitize.cjs), para o desk.json nunca guardar valor estranho. */

import {lightEffects} from './effects.mjs';
import {paintChoiceStrip} from './choice-strip.mjs';

export const UI_SCALES = /** @type {const} */ ([0.9, 1, 1.1, 1.25, 1.5]);

/** @typedef {{reduceMotion: boolean, uiScale: number, moreContrast: boolean, underlineLinks: boolean, textSpacing: boolean}} Accessibility */

/** @type {Readonly<Accessibility>} */
export const DEFAULT_ACCESSIBILITY = Object.freeze({reduceMotion: false, uiScale: 1, moreContrast: false, underlineLinks: false, textSpacing: false});

/**
 * Normaliza o que veio do desk.json ou de um controle; o que faltar ou vier
 * errado fica com `current` (e, por fim, com o padrão).
 * @param {unknown} value
 * @param {Partial<Accessibility>} [current]
 * @returns {Accessibility}
 * @example normalizeAccessibility({uiScale: 1.25}) // {reduceMotion:false, uiScale:1.25, moreContrast:false, underlineLinks:false, textSpacing:false}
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
    textSpacing: flag('textSpacing'),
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
  toggle(root, 'motion', next.reduceMotion || lightEffects() ? 'reduce' : '');
  toggle(root, 'contrast', systemContrast(doc, next) || next.moreContrast ? 'more' : '');
  toggle(root, 'underlineLinks', next.underlineLinks ? 'true' : '');
  toggle(root, 'textSpacing', next.textSpacing ? 'wide' : '');
  globalThis.window?.desk?.setUiScale?.(next.uiScale);
  /* Os controles das Configurações acompanham (como os seletores de leitura). */
  for (const [id, on] of /** @type {const} */ ([['a11y-motion', next.reduceMotion], ['a11y-contrast', next.moreContrast], ['a11y-underline', next.underlineLinks], ['a11y-spacing', next.textSpacing]])) {
    const input = /** @type {HTMLInputElement | null} */ (doc.getElementById(id));
    if (input) input.checked = on;
  }
  paintChoiceStrip(doc.getElementById('a11y-scale'), String(next.uiScale));
  return next;
}

/** Documento → a última escolha e o pedido do sistema, ouvido uma vez só. */
const contrastQueries = /** @type {WeakMap<Document, {query: MediaQueryList | undefined, moreContrast: boolean}>} */ (new WeakMap());

/** O sistema pede mais contraste? Se o pedido mudar com o app aberto, a tela acompanha.
 * @param {Document} doc @param {Accessibility} next @returns {boolean} */
function systemContrast(doc, next) {
  let seen = contrastQueries.get(doc);
  if (!seen) {
    const entry = {query: doc.defaultView?.matchMedia?.('(prefers-contrast: more)'), moreContrast: false};
    entry.query?.addEventListener?.('change', (event) => toggle(doc.documentElement, 'contrast', entry.moreContrast || event.matches ? 'more' : ''));
    contrastQueries.set(doc, seen = entry);
  }
  seen.moreContrast = next.moreContrast;
  return !!seen.query?.matches;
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
