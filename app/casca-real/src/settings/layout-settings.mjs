// @ts-check
/* Nomes padrão dos dois leitores. O núcleo os grava em português
   (`configCore.defaultDesk`); a tela os mostra no idioma da interface, e o que a
   pessoa digitou passa direto (auditorias rodadas 5 e 7). */
import {currentLanguage, t} from '../ui-text.mjs';

/** Os padrões nos dois idiomas, por leitor. */
const KNOWN_LABELS = [
  ['Enunciado', 'Problems'],
  ['Formulário & apoio', 'Formula sheet & support'],
];
const KNOWN_TOGGLE = ['Formulário', 'Formula sheet'];

/** Começo do nome dos PDFs principais: guardado em português, mostrado no idioma da
 * interface. A escolha do arquivo aceita os dois (`escolherPdfPreferidoMetodos`). */
const DEFAULT_TERMS = [['Limites', 'Limits'], ['Formul', 'Formula']];
const english = () => currentLanguage() === 'en';

/** Termo padrão do leitor no idioma de agora. @param {number} index 0 ou 1 @returns {string} */
export const defaultTerm = (index) => DEFAULT_TERMS[index][english() ? 1 : 0];

/**
 * Termo guardado no idioma de agora; o digitado passa direto.
 * @param {string} term @param {number} index @returns {string}
 * @example translatedTerm('Limites', 0) // 'Limits' em inglês
 */
export const translatedTerm = (term, index) => (term === DEFAULT_TERMS[index][0] ? defaultTerm(index) : term);

/**
 * O que guardar: ver o padrão traduzido não é edição, então ele volta como estava.
 * @param {string} typed @param {string[]} saved @param {number} index @returns {string}
 * @example savedTerm('Limits', ['Limites'], 0) // 'Limites'
 */
export const savedTerm = (typed, saved, index) => (typed === defaultTerm(index) && saved.includes(DEFAULT_TERMS[index][0]) ? DEFAULT_TERMS[index][0] : typed);

/** Rótulo padrão do leitor no idioma de agora. @param {number} index 0 ou 1 @returns {string} */
export const defaultPanelLabel = (index) => t(index === 0 ? 'tabs.panel.statement' : 'tabs.panel.formula');
/** Nome padrão do botão do segundo leitor. @returns {string} */
export const defaultPanelToggle = () => t('tabs.referenceToggle');

/**
 * Rótulo padrão no idioma de agora; o digitado passa direto.
 * @param {string} label @returns {string}
 * @example translatedPanelLabel('Enunciado') // 'Problems' em inglês
 */
export function translatedPanelLabel(label) {
  if (label === 'Enunciado') return t('tabs.panel.statement');
  if (label === 'Formulário & apoio') return t('tabs.panel.formula');
  return label;
}

/**
 * Nome padrão do botão no idioma de agora; o digitado passa direto.
 * @param {string} toggle @returns {string}
 */
export function translatedPanelToggle(toggle) {
  return toggle === 'Formulário' ? t('tabs.referenceToggle') : toggle;
}

/**
 * O que guardar no lugar do digitado: mostrar o padrão traduzido não é edição,
 * então ele volta como estava salvo.
 * @param {string} typed @param {string} saved @param {number} index @returns {string}
 * @example savedPanelLabel('Problems', 'Enunciado', 0) // 'Enunciado'
 */
export function savedPanelLabel(typed, saved, index) {
  const known = KNOWN_LABELS[index] || [];
  return typed === translatedPanelLabel(saved) || (known.includes(typed) && (!saved || known.includes(saved))) ? saved : typed;
}

/** O mesmo para o botão do segundo leitor. @param {string} typed @param {string} saved @returns {string} */
export function savedPanelToggle(typed, saved) {
  return typed === translatedPanelToggle(saved) || (KNOWN_TOGGLE.includes(typed) && (!saved || KNOWN_TOGGLE.includes(saved))) ? saved : typed;
}
