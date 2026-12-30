// @ts-check
import {foldSearch} from '../pdf/pdf-find.mjs';
import {t} from '../ui-text.mjs';
import {WAIT_MS} from '../palette-studies.mjs';
import searchCore from '../generated/studysearch.core.js';

/* Lista de sessões como a busca de comandos (pedido do Lucas, 2026-12-04): o
   título da sessão abre um painel no meio da janela, com um campo de busca em
   cima. Digitar filtra pelo título, pela prévia e pela data, sem acento; as
   setas andam pela lista e Enter abre. As linhas continuam montadas por
   `course-conversations.mjs#renderConversations`; aqui ficam só a busca, o
   destaque e o teclado.

   O filtro responde na hora. Depois de uma espera, a mesma busca da ⌘K procura
   no que foi dito nas sessões da matéria, e quem só bate ali entra abaixo, com
   o trecho no lugar da prévia. */

const MIN_QUERY = Number(searchCore.minQueryChars());
/* O teto de achados do núcleo: a mesma conversa ocupa até três deles. */
const LIMIT = Number(searchCore.maxLimit());

/** @typedef {{id: string, fileName?: string, title?: string, snippet?: string}} Hit */
/** @typedef {{search: (payload: {query: string, scope: {sources: string[], courses: string[]}, limit: number}) => Promise<{hits?: Hit[]}>,
 *   cancel?: () => void,
 *   open: (hit: Hit) => any, courseId: () => string, onError?: (error: unknown) => void, waitMs?: number}} SearchHost */

/** @type {SearchHost|null} */
let host = null;
/** Melhor achado de cada conversa, pelo nome do arquivo dela. @type {Map<string, Hit>} */
let hits = new Map();
let found = '';
let busy = false;
let turn = 0;
/** @type {ReturnType<typeof setTimeout>|undefined} */
let timer;
/** @type {WeakMap<HTMLElement, Hit>} */
const saidIn = new WeakMap();
/** Cache do texto dobrado de cada linha, invalidado se `dataset.search` mudar. @type {WeakMap<HTMLElement, {raw: string, folded: string}>} */
const foldedSearchOf = new WeakMap();

/** @param {HTMLElement} row @returns {string} */
function rowSearchFolded(row) {
  const raw = row.dataset.search || '';
  const cached = foldedSearchOf.get(row);
  if (cached && cached.raw === raw) return cached.folded;
  const folded = foldSearch(raw);
  foldedSearchOf.set(row, {raw, folded});
  return folded;
}

/** @param {string} path @returns {string} */
const fileOf = (path) => path.split(/[/\\]/).pop() || '';
const closed = () => document.getElementById('conversations-pop')?.hidden === true;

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

/** @param {HTMLElement|null} active @param {boolean} [scroll] */
function setActive(active, scroll = true) {
  const input = field();
  for (const row of rows()) {
    const on = row === active;
    row.classList.toggle('active', on);
    row.setAttribute('aria-selected', String(on));
  }
  if (active) {
    input?.setAttribute('aria-activedescendant', active.id);
    if (scroll) active.scrollIntoView({block: 'nearest'});
  } else input?.removeAttribute('aria-activedescendant');
}

/** O trecho vem com até 48 letras antes da palavra, e a linha só mostra uma:
 * sem aparar o começo, o destaque ficaria de fora.
 * @param {string} snippet @param {string[]} tokens @returns {string} */
function around(snippet, tokens) {
  const folded = foldSearch(snippet);
  const spots = tokens.map((token) => folded.indexOf(token)).filter((at) => at >= 0);
  const at = spots.length ? Math.min(...spots) : 0;
  if (at <= 24) return snippet;
  const space = snippet.lastIndexOf(' ', at - 12);
  return `…${snippet.slice(space > 0 ? space + 1 : at - 12)}`;
}

/** @param {HTMLElement} row @returns {Hit|null} */
function hitOf(row) {
  const typed = (field()?.value || '').trim();
  const hit = typed.length >= MIN_QUERY ? hits.get(fileOf(row.dataset.id || '')) : undefined;
  if (!hit) return null;
  /* Enquanto a resposta nova não chega, só fica o trecho que ainda contém o texto. */
  return found === typed || foldSearch(`${hit.title || ''} ${hit.snippet || ''}`).includes(foldSearch(typed)) ? hit : null;
}

/** @param {boolean} [keep] mantém a linha marcada, se ela continuar à vista */
function filter(keep = false) {
  const tokens = foldSearch(field()?.value || '').split(/\s+/).filter(Boolean);
  const before = rows();
  const was = before.find((row) => row.classList.contains('active')) || null;
  /** @type {HTMLElement[]} */
  const titled = [];
  /** @type {HTMLElement[]} */
  const spoken = [];
  /** @type {HTMLElement[]} */
  const out = [];
  for (const row of [...before].sort((a, b) => Number(a.dataset.order || 0) - Number(b.dataset.order || 0))) {
    row.querySelector('[data-found]')?.remove();
    saidIn.delete(row);
    const searchable = tokens.length ? rowSearchFolded(row) : '';
    const match = tokens.every((token) => searchable.includes(token));
    const hit = match ? null : hitOf(row);
    row.hidden = !match && !hit;
    if (!row.hidden) {
      for (const part of row.querySelectorAll('[data-text]')) part.replaceChildren(...marked(/** @type {HTMLElement} */ (part).dataset.text || '', tokens));
    }
    (match ? titled : hit ? spoken : out).push(row);
    if (!hit) continue;
    saidIn.set(row, hit);
    let preview = /** @type {HTMLElement|null} */ (row.querySelector('.conv-preview'));
    if (!preview) {
      preview = document.createElement('span');
      preview.className = 'conv-preview';
      preview.dataset.found = '1';
      row.append(preview);
    }
    preview.replaceChildren(...marked(around(String(hit.snippet || ''), tokens), tokens));
  }
  const list = document.getElementById('conv-list');
  const ordered = [...titled, ...spoken, ...out];
  if (list && ordered.some((row, index) => row !== before[index])) list.append(...ordered);
  const first = titled[0] || spoken[0] || null;
  let none = /** @type {HTMLElement|null} */ (list?.querySelector('.conv-none') || null);
  /* "Nenhuma" só depois que a busca no texto terminou. */
  if (!first && !busy && before.length && list) {
    if (!none) {
      none = document.createElement('p');
      none.className = 'conv-empty conv-none';
      list.append(none);
    }
    none.textContent = t('header.sessionsNone');
  } else none?.remove();
  /* Sem busca, a linha marcada é a sessão aberta; com busca, a primeira que bate. */
  const next = keep && was && !was.hidden ? was
    : tokens.length ? first : (shown().find((row) => row.classList.contains('current')) || first);
  /* Achado que chega depois não rola a lista debaixo de quem está lendo. */
  setActive(next, !(keep && next === was));
}

function cancel() {
  clearTimeout(timer);
  turn++;
  if (busy) host?.cancel?.();
  busy = false;
}

/** @param {number} mine @param {string} query @param {string} course */
async function searchText(mine, query, course) {
  if (!host || mine !== turn || closed()) return;
  /** @type {Map<string, Hit>|null} */
  let next = null;
  try {
    const result = await host.search({query, scope: {sources: ['conversa'], courses: [course]}, limit: LIMIT});
    next = new Map();
    /* Vêm do melhor para o pior. O achado no título (`:t`) só vale se a
       conversa não tiver uma fala com o texto. */
    for (const hit of result?.hits || []) {
      const name = String(hit.fileName || '');
      const held = next.get(name);
      if (name && (!held || (held.id.endsWith(':t') && !hit.id.endsWith(':t')))) next.set(name, hit);
    }
  } catch (error) {
    if (mine === turn) host.onError?.(error);
  }
  if (mine !== turn || closed() || host.courseId() !== course) return;
  busy = false;
  if (next) {
    hits = next;
    found = query;
  }
  filter(true);
}

function typed() {
  cancel();
  const query = (field()?.value || '').trim();
  const course = host?.courseId() || '';
  if (query.length < MIN_QUERY) hits = new Map();
  else if (host && course) {
    busy = true;
    const mine = turn;
    timer = setTimeout(() => searchText(mine, query, course), host.waitMs ?? WAIT_MS);
  }
  filter();
}

/**
 * Liga a busca no texto das sessões ao host.
 * @param {SearchHost} next
 * @returns {void}
 * @example connectSessionSearch({search: window.desk.studySearch, open, courseId: () => 'calc'});
 */
export function connectSessionSearch(next) {
  host = next;
}

/**
 * Para a linha achada pelo que foi dito: quem abre a sessão no ponto da fala.
 * `null` nas outras, que abrem a sessão como sempre.
 * @param {HTMLElement} row
 * @returns {(() => any)|null}
 * @example await (foundSpeech(row) || (() => openConversation(id)))();
 */
export function foundSpeech(row) {
  const hit = saidIn.get(row);
  const opener = host;
  return hit && opener ? () => opener.open(hit) : null;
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
  cancel();
  hits = new Map();
  rows().forEach((row, index) => {
    row.dataset.order = String(index);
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
  input.addEventListener('input', typed);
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
