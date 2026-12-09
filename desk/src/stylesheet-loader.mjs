// @ts-check
/* Folhas de estilo sob demanda (#640): as superfícies que só aparecem depois
   de um clique (Configurações, Guia e Sobre, primeira abertura, Livros, aba
   Livre e afins) não entram na partida. Cada carregador espera
   `ensureStylesheet` antes de pintar a sua superfície, então nada abre sem
   estilo. A posição na cascata é a original: as folhas que estavam no
   `@import` do `desk-areas.css` entram logo depois do link dele, na ordem
   original; as que eram `link` no fim do `index.html` vão para o fim do
   `<head>`, também na ordem original. */

const AREAS_ANCHOR = 'link[data-desk-areas]';

/**
 * As folhas adiadas, na ordem da cascata de cada grupo. `areas`: estavam no
 * `@import` do `desk-areas.css`. `end`: eram `link` no fim do `index.html`.
 * @type {ReadonlyArray<{href: string, anchor: 'areas' | 'end'}>}
 */
export const DEFERRED_STYLESHEETS = Object.freeze([
  {href: 'src/study/free-study.css', anchor: 'areas'},
  {href: 'src/settings/settings.css', anchor: 'areas'},
  {href: 'src/mascote/trio.css', anchor: 'areas'},
  {href: 'src/setup/first-run.css', anchor: 'areas'},
  {href: 'src/help-about.css', anchor: 'areas'},
  {href: 'src/materials/pdf-template.css', anchor: 'end'},
  {href: 'src/materials/pdf-models.css', anchor: 'end'},
  {href: 'src/materials/pdf-model-lista.css', anchor: 'end'},
  {href: 'src/materials/pdf-model-apostila.css', anchor: 'end'},
  {href: 'src/materials/pdf-model-resumo.css', anchor: 'end'},
  {href: 'src/materials/pdf-model-simulado.css', anchor: 'end'},
  {href: 'src/materials/pdf-model-formulario.css', anchor: 'end'},
  {href: 'src/release-notes.css', anchor: 'end'},
  {href: 'src/opencode-providers.css', anchor: 'end'},
  {href: 'src/mini-mode.css', anchor: 'end'},
  {href: 'src/livros-estante.css', anchor: 'end'},
  {href: 'src/livros/leitor.css', anchor: 'end'},
]);

/** @type {Map<string, {href: string, anchor: 'areas' | 'end', rank: number}>} */
const REGISTRY = new Map(DEFERRED_STYLESHEETS.map((entry, rank) => [entry.href, {...entry, rank}]));

/** @type {Map<string, Promise<void>>} */
const pending = new Map();

/**
 * Onde a folha entra: antes da primeira folha adiada do mesmo grupo com rank
 * maior, senão depois da última do grupo; o grupo `areas` mora logo depois do
 * link do `desk-areas.css` e o `end`, no fim do `<head>`.
 * @param {string} href caminho relativo ao `desk/`
 * @param {Array<{href: string, anchor: string, rank: number}>} inserted folhas adiadas já inseridas, na ordem do DOM
 * @returns {{before: string | null, after: string | null, anchor: 'areas' | 'end'}}
 * @example deferredInsertion('src/help-about.css', [{href: 'src/settings/settings.css', anchor: 'areas', rank: 1}])
 *   // {before: null, after: 'src/settings/settings.css', anchor: 'areas'}
 */
export function deferredInsertion(href, inserted) {
  /** @type {{href: string, anchor: 'areas' | 'end', rank: number}} */
  const entry = REGISTRY.get(href) || {href, anchor: 'end', rank: Number.MAX_SAFE_INTEGER};
  const group = inserted.filter((item) => item.anchor === entry.anchor);
  const before = group.find((item) => item.rank > entry.rank);
  if (before) return {before: before.href, after: null, anchor: entry.anchor};
  const after = group[group.length - 1];
  return {before: null, after: after ? after.href : null, anchor: entry.anchor};
}

/**
 * Insere a folha na posição que `deferredInsertion` calcula.
 * @param {HTMLLinkElement} link @param {string} href
 * @returns {void}
 */
function insertDeferredLink(link, href) {
  const inserted = [...document.querySelectorAll('link[data-deferred-stylesheet]')].map((el) => {
    const known = REGISTRY.get(el.dataset.deferredStylesheet || '') || {anchor: 'end', rank: Number.MAX_SAFE_INTEGER};
    return {href: el.dataset.deferredStylesheet || '', anchor: known.anchor, rank: known.rank};
  });
  const spot = deferredInsertion(href, inserted);
  const byHref = (target) => document.querySelector(`link[data-deferred-stylesheet="${target}"]`);
  if (spot.before) { byHref(spot.before)?.before(link); return; }
  if (spot.after) { byHref(spot.after)?.after(link); return; }
  if (spot.anchor === 'areas') {
    const anchor = document.querySelector(AREAS_ANCHOR);
    if (anchor) { anchor.after(link); return; }
  }
  document.head.append(link);
}

/**
 * Garante a folha ligada e carregada antes de a superfície pintar. Chamada
 * repetida devolve a mesma promessa; folha que falha sai do mapa (a próxima
 * tentativa insere de novo) e a promessa rejeita com o caminho e o esperado.
 * @param {string} href caminho relativo ao `desk/` (ex.: `'src/settings/settings.css'`)
 * @returns {Promise<void>}
 * @example await ensureStylesheet('src/settings/settings.css');
 */
export function ensureStylesheet(href) {
  if (typeof document === 'undefined') return Promise.resolve();
  const known = pending.get(href);
  if (known) return known;
  /** @type {Promise<void>} */
  const promise = new Promise((resolve, reject) => {
    const absolute = new URL(href, document.baseURI).href;
    const existing = /** @type {HTMLLinkElement[]} */ ([...document.querySelectorAll('link[rel="stylesheet"]')]).find((el) => el.href === absolute);
    if (existing) {
      if (existing.sheet) { resolve(); return; }
      existing.addEventListener('load', () => resolve(), {once: true});
      existing.addEventListener('error', () => reject(new Error(`Não consegui carregar a folha de estilo ${href}; esperado: o arquivo CSS em ${href} acessível.`)), {once: true});
      return;
    }
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = absolute;
    link.dataset.deferredStylesheet = href;
    link.addEventListener('load', () => resolve(), {once: true});
    link.addEventListener('error', () => {
      link.remove();
      pending.delete(href);
      reject(new Error(`Não consegui carregar a folha de estilo ${href}; esperado: o arquivo CSS em ${href} acessível.`));
    }, {once: true});
    insertDeferredLink(link, href);
  });
  pending.set(href, promise);
  promise.catch(() => pending.delete(href));
  return promise;
}
