// @ts-check
import {foldSearch} from '../pdf/pdf-find.mjs';
import {t} from '../ui-text.mjs';

/* Lista de sessões como a busca de comandos (pedido do Lucas, 2026-12-04): o
   título da sessão abre um painel no meio da janela, com um campo de busca em
   cima. Digitar filtra pelo título, pela prévia e pela data, sem acento; as
   setas andam pela lista e Enter abre. As linhas continuam montadas por
   `course-conversations.mjs#renderConversations`; aqui ficam só a busca, o
   destaque e o teclado. */

/** @returns {HTMLInputElement|null} */
const field = () => /** @type {HTMLInputElement|null} */ (document.getElementById('conv-search'));
/** @returns {HTMLElement[]} */
const rows = () => [...document.querySelectorAll('#conv-list .conv-row')].map((row) => /** @type {HTMLElement} */ (row));
const shown = () => rows().filter((row) => !row.hidden);

/** @param {string} text @param {string[]} tokens @returns {Node[]} */
function marked(text, tokens) {
  if (!tokens.length) return [document.createTextNode(text)];
  const folded = foldSearch(text);
  const spans = [];
  for (const token of tokens) for (let at = folded.indexOf(token); at !== -1; at = folded.indexOf(token, at + token.length)) spans.push([at, at + token.length]);
  spans.sort((a, b) => a[0] - b[0]);
  const out = [];
  let cursor = 0;
  for (const [start, end] of spans) {
    if (start < cursor) continue;
    if (start > cursor) out.push(document.createTextNode(text.slice(cursor, start)));
    const mark = document.createElement('mark');
    mark.textContent = text.slice(start, end);
    out.push(mark);
    cursor = end;
  }
  if (cursor < text.length) out.push(document.createTextNode(text.slice(cursor)));
  return out;
}

/** @param {HTMLElement|null} active */
function setActive(active) {
  const input = field();
  for (const row of rows()) {
    const on = row === active;
    row.classList.toggle('active', on);
    row.setAttribute('aria-selected', String(on));
  }
  if (active) {
    input?.setAttribute('aria-activedescendant', active.id);
    active.scrollIntoView({block: 'nearest'});
  } else input?.removeAttribute('aria-activedescendant');
}

function filter() {
  const tokens = foldSearch(field()?.value || '').split(/\s+/).filter(Boolean);
  /** @type {HTMLElement|null} */
  let first = null;
  for (const row of rows()) {
    const hit = tokens.every((token) => foldSearch(row.dataset.search || '').includes(token));
    row.hidden = !hit;
    for (const part of row.querySelectorAll('[data-text]')) part.replaceChildren(...marked(/** @type {HTMLElement} */ (part).dataset.text || '', tokens));
    if (hit && !first) first = row;
  }
  const list = document.getElementById('conv-list');
  let none = /** @type {HTMLElement|null} */ (list?.querySelector('.conv-none') || null);
  if (!first && rows().length && list) {
    if (!none) {
      none = document.createElement('p');
      none.className = 'conv-empty conv-none';
      list.append(none);
    }
    none.textContent = t('header.sessionsNone');
  } else none?.remove();
  /* Sem busca, a linha marcada é a sessão aberta; com busca, a primeira que bate. */
  setActive(tokens.length ? first : (shown().find((row) => row.classList.contains('current')) || first));
}

/** @param {number} step */
function move(step) {
  const list = shown();
  if (!list.length) return;
  const at = list.findIndex((row) => row.classList.contains('active'));
  setActive(list[(at + step + list.length) % list.length]);
}

/**
 * Limpa a busca, marca a sessão aberta e põe o foco no campo. Chamado quando o
 * painel abre, depois de a lista ser montada.
 * @returns {void}
 * @example resetSessionSearch();
 */
export function resetSessionSearch() {
  const input = field();
  if (!input) return;
  input.value = '';
  rows().forEach((row, index) => {
    if (!row.id) row.id = `conv-row-${index + 1}`;
    row.setAttribute('role', 'option');
  });
  filter();
  input.focus();
}

/**
 * Liga a busca e o teclado do painel de sessões. Idempotente.
 * @returns {void}
 * @example initSessionSwitcher();
 */
export function initSessionSwitcher() {
  const input = field();
  if (!input || input.dataset.wired) return;
  input.dataset.wired = '1';
  input.addEventListener('input', filter);
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown') {event.preventDefault(); move(1);}
    else if (event.key === 'ArrowUp') {event.preventDefault(); move(-1);}
    else if (event.key === 'Enter') {
      event.preventDefault();
      /** @type {HTMLElement|null} */ (document.querySelector('#conv-list .conv-row.active:not([hidden])'))?.click();
    }
  });
  /* O mouse também marca, para Enter e clique dizerem a mesma coisa. */
  document.getElementById('conv-list')?.addEventListener('pointermove', (event) => {
    const row = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest?.('.conv-row'));
    if (row && !row.classList.contains('active')) setActive(row);
  });
}
