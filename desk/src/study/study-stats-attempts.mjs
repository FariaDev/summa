// @ts-check
import {t} from '../ui-text.mjs';

/* "Exercícios com mais tentativas" nas Estatísticas (rodada 4): os exercícios
   em que você voltou a conferir duas vezes ou mais no período, do mais tentado
   ao menos. A Summa não sabe se a resolução estava certa; o número é de envios
   ao tutor com uma captura do Conferir. Fica escondido quando não há nenhum. */

const STYLE_ID = 'study-stats-attempts-style';
/** A seção do painel montado (há um painel por janela). @type {HTMLElement|null} */
let current = null;
const CSS = `
.study-stats-attempts{margin:0}
.study-stats-attempts h3{margin:0 0 6px; font-size:var(--fs-xs); font-weight:600; color:var(--muted)}
.study-stats-attempts ol{margin:0; padding:0; list-style:none; font-size:var(--fs-sm)}
.study-stats-attempts li{display:flex; justify-content:space-between; gap:12px; padding:6px 0; border-top:1px solid var(--border)}
.study-stats-attempts li span:first-child{min-width:0; overflow-wrap:anywhere}
.study-stats-attempts li span:last-child{color:var(--muted); font-variant-numeric:tabular-nums; white-space:nowrap}
`;

/** @param {string} tag @param {string} [textContent] */
function node(tag, textContent = '') {
  const el = document.createElement(tag);
  if (textContent) el.textContent = textContent;
  return el;
}

/**
 * Monta a seção (escondida até ter o que mostrar).
 * @returns {HTMLElement}
 * @example form.append(attemptsSection())
 */
export function attemptsSection() {
  if (!document.getElementById(STYLE_ID)) {
    const style = node('style', CSS);
    style.setAttribute('id', STYLE_ID);
    document.head.append(style);
  }
  const section = node('section');
  section.className = 'study-stats-attempts';
  section.setAttribute('id', 'study-stats-attempts');
  section.hidden = true;
  const title = node('h3', t('stats.attempts.title'));
  title.setAttribute('id', 'study-stats-attempts-title');
  const list = node('ol');
  list.setAttribute('aria-labelledby', 'study-stats-attempts-title');
  section.append(title, list);
  current = section;
  return section;
}

/**
 * Preenche a lista com `summary.attempts`.
 * @param {Array<{exercise:string, attempts:number}>} attempts
 * @example renderAttempts(summary.attempts || [])
 */
export function renderAttempts(attempts) {
  const section = current;
  if (!section) return;
  section.hidden = !attempts.length;
  section.querySelector('ol')?.replaceChildren(...attempts.map((one) => {
    const item = node('li');
    item.append(node('span', String(one.exercise || '')), node('span', t('stats.attempts.count', {count: Number(one.attempts) || 0})));
    return item;
  }));
}

/**
 * Troca o título de idioma (a lista se refaz no próximo render).
 * @example relabelAttempts()
 */
export function relabelAttempts() {
  const title = current?.querySelector('h3');
  if (title) title.textContent = t('stats.attempts.title');
}
