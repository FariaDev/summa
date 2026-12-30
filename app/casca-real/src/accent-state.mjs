// @ts-check
/* Cor de destaque: a da matéria aberta ou Grafite. É estado de interface, como
   o tema; o nome é o que o `desk.json` grava (lei `accent.bend`). A cor em si
   entra por `data-subject` (subject.mjs); Grafite a apaga por `data-accent`. */
import core from './generated/accent.core.js';

/** As escolhas na ordem das opções; a cor da matéria é o padrão. */
export const ACCENT_IDS = /** @type {const} */ (['subject', 'graphite']);

/**
 * O nome que vale para um valor salvo. Violeta, que saiu, vira a cor da matéria.
 * @param {unknown} raw
 * @param {string} [fallback] o que vale quando `raw` não é uma escolha
 * @returns {string}
 * @example normalizeAccent('violet') // 'subject'
 */
export function normalizeAccent(raw, fallback = 'subject') {
  const kept = {$: fallback === 'graphite' ? 'AccentGraphite' : 'AccentSubject'};
  const value = typeof raw === 'string' ? {$: 'Some', value: raw} : {$: 'None'};
  return core.accentOrDefault(value, kept).$ === 'AccentGraphite' ? 'graphite' : 'subject';
}

/**
 * Aplica e marca a cor de destaque.
 * @param {any} S
 * @param {unknown} value
 * @param {Document} [doc]
 */
export function applyAccentState(S, value, doc = document) {
  S.currentAccent = normalizeAccent(value);
  if (S.currentAccent === 'graphite') doc.documentElement.dataset.accent = 'graphite';
  else delete doc.documentElement.dataset.accent;
  for (const option of doc.querySelectorAll('.accent-option[data-accent]')) {
    const on = option.getAttribute('data-accent') === S.currentAccent;
    option.setAttribute('aria-checked', String(on));
    /** @type {HTMLElement} */ (option).tabIndex = on ? 0 : -1;
  }
}
