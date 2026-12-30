// @ts-check
/* As abas da matéria, só a regra: o que é uma aba, como o estado salvo vira
   abas e como a 1.5.3 migra (`summa-redesenho/redesign/PLANO.md`, fatia 4).
   Sem DOM: a tira é do `tabs.mjs`, e o `estado-shim.mjs` saneia com a mesma
   função o que lê e grava. A lista `pdfs` manda; `tabs` só diz a ordem. */

/** Abas que não são PDF e que existem uma vez por matéria. */
export const TOOL_TAB_IDS = ['review', 'geogebra', '/livros', 'plan', 'settings', 'guide', 'sidechat'];
export const MAX_PDF_TABS = 40;
const PDF_TAB = 'pdf:';
const MAX_TAB_ID = 4096;

/** @typedef {{path?: string|null, page?: number, zoom?: number, rotation?: number, scrollX?: number, scrollY?: number, invert?: boolean, minimized?: boolean}} SavedPdf */
/** @typedef {{order: string[], active: string, beside: boolean}} SavedTabs */

/** @param {string} path @returns {string} @example pdfTabId('/m/Lista 3.pdf') // 'pdf:/m/Lista 3.pdf' */
export function pdfTabId(path) {
  return PDF_TAB + path;
}

/** Caminho da aba de PDF; '' quando a aba é outra coisa.
 * @param {unknown} id @returns {string} @example tabPdfPath('review') // '' */
export function tabPdfPath(id) {
  return typeof id === 'string' && id.startsWith(PDF_TAB) ? id.slice(PDF_TAB.length) : '';
}

/** @param {unknown} id @returns {boolean} @example isToolTab('plan') // true */
export function isToolTab(id) {
  return TOOL_TAB_IDS.includes(String(id));
}

/**
 * O campo `tabs` como sai do disco: forma certa e ids conhecidos, sem conferir
 * se o PDF ainda existe (isso é do `restoreTabs`). Ausente ou torto = `null`,
 * que quer dizer "gravado pela 1.5.3".
 * @param {unknown} raw @returns {SavedTabs|null}
 * @example sanitizeTabs({order: ['pdf:/a.pdf', 'x'], active: 'x'}) // {order: ['pdf:/a.pdf'], active: '', beside: false}
 */
export function sanitizeTabs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const {order, active, beside} = /** @type {Record<string, unknown>} */ (raw);
  if (!Array.isArray(order)) return null;
  const valid = (/** @type {unknown} */ id) => typeof id === 'string' && id.length <= MAX_TAB_ID && (isToolTab(id) || !!tabPdfPath(id));
  const clean = [...new Set(order.filter(valid))].slice(0, MAX_PDF_TABS + TOOL_TAB_IDS.length);
  return {order: clean, active: clean.includes(active) ? String(active) : '', beside: beside === true};
}

/**
 * O papel que o aluno escolheu em cada PDF, `{caminho: 'dark' | 'light'}`, como
 * sai do disco. Ausente ou torto = `null`, que quer dizer "gravado pela 1.5.3".
 * @param {unknown} raw @returns {Record<string, 'dark'|'light'>|null}
 * @example sanitizePdfPapers({'/a.pdf': 'dark', '/b.pdf': 'azul'}) // {'/a.pdf': 'dark'}
 */
export function sanitizePdfPapers(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const entries = Object.entries(raw).filter(([path, paper]) => path && path !== '__proto__' && path.length <= MAX_TAB_ID && (paper === 'dark' || paper === 'light'));
  return Object.fromEntries(entries);
}

/** @param {(SavedPdf|null|undefined)[]} pdfs @returns {SavedPdf[]} os com arquivo, sem repetir */
function withFile(pdfs) {
  const seen = new Set();
  return /** @type {SavedPdf[]} */ (pdfs.filter((pdf) => {
    if (!pdf?.path || seen.has(pdf.path)) return false;
    seen.add(pdf.path);
    return true;
  }));
}

/**
 * Os dois lugares e as abas de um estado da 1.5.3, que só tinha os dois leitores.
 * @param {SavedPdf[]} files @param {boolean} secondVisible
 * @returns {{first: string, beside: boolean}}
 */
function migrateReaders(files, secondVisible) {
  const [a, b] = files;
  if (!b) return {first: a?.path || '', beside: false};
  if (a.minimized && !b.minimized) return {first: b.path || '', beside: false};
  return {first: a.path || '', beside: secondVisible && !b.minimized};
}

/**
 * O estado salvo vira a tira e a ordem dos leitores. `pdfs` volta com os lugares
 * 0 e 1 (os dois leitores) primeiro; o primeiro é sempre o que está à vista.
 * @param {{pdfs?: (SavedPdf|null|undefined)[], tabs?: unknown, preferred?: (string|null|undefined)[], secondVisible?: boolean, sidechat?: boolean}} saved
 * @returns {{pdfs: SavedPdf[], order: string[], active: string, beside: boolean}}
 * @example restoreTabs({pdfs: [{path: '/a.pdf'}, {path: '/b.pdf'}], secondVisible: true}).beside // true
 */
export function restoreTabs({pdfs = [], tabs = null, preferred = [], secondVisible = false, sidechat = false}) {
  const known = sanitizeTabs(tabs);
  let files = withFile(pdfs);
  /** Matéria nunca aberta: o que o app já escolhia, uma aba de cada vez. */
  const suggested = !known && !files.length;
  if (!known) files = withFile([...pdfs.slice(0, 2).map((pdf, i) => (pdf?.path ? pdf : {path: preferred[i]})), ...preferred.map((path) => ({path})), ...files]);
  const paths = files.map((pdf) => String(pdf.path));
  const {first, beside} = known
    ? {first: paths.includes(tabPdfPath(known.active)) ? tabPdfPath(known.active) : paths[0] || '', beside: known.beside}
    : migrateReaders(files, secondVisible && !suggested);
  const order = known ? known.order.filter((id) => isToolTab(id) || paths.includes(tabPdfPath(id))) : [];
  for (const path of paths) if (!order.includes(pdfTabId(path))) order.push(pdfTabId(path));
  /* A conversa à parte que a 1.5.3 deixou aberta à direita vira aba, atrás. */
  if (!known && sidechat) order.push('sidechat');
  const two = beside && files.length > 1;
  /* Lado a lado, os dois lugares ficam como estavam; sozinha, a aba aberta vem
     para o primeiro leitor. */
  const keepPlaces = two && paths.indexOf(first) < 2;
  const front = files.find((pdf) => pdf.path === first);
  const placed = keepPlaces || !front ? files : [front, ...files.filter((pdf) => pdf !== front)];
  return {pdfs: placed, order, active: known?.active || (first ? pdfTabId(first) : ''), beside: two};
}

/** Até onde a aba encolhe antes de ir para o menu "mais abas". */
export const TAB_MIN = 168;

/**
 * As abas que vão para o menu "mais abas". Cada uma encolhe até `TAB_MIN`; se
 * ainda assim não couber, saem as do fim, e a que está à vista na folha fica.
 * @param {{width: number, keep: boolean, min?: number}[]} tabs largura natural, na ordem da tira; `min` troca o `TAB_MIN`
 * @param {number} room largura da tira sem o botão do menu
 * @param {number} more largura que o botão do menu ocupa
 * @param {number} gap vão entre duas abas
 * @returns {number[]} os índices escondidos
 * @example overflowTabs([{width: 90, keep: true}, {width: 90, keep: false}], 120, 40, 2) // [1]
 */
export function overflowTabs(tabs, room, more, gap) {
  const least = tabs.map(({width, min = TAB_MIN}) => Math.min(width, min) + gap);
  const total = least.reduce((sum, width) => sum + width, -gap);
  if (total <= room) return [];
  let used = tabs.reduce((sum, tab, index) => sum + (tab.keep ? least[index] : 0), more - gap);
  let full = false;
  return tabs.flatMap((tab, index) => {
    if (tab.keep) return [];
    full ||= used + least[index] > room;
    if (full) return [index];
    used += least[index];
    return [];
  });
}

/**
 * Parte o nome para as reticências caírem no meio: provas da mesma matéria só
 * diferem no fim ("1a avaliação de M003-A 2018-2" e "… M003-B 2019-2").
 * @param {string} name
 * @returns {[string, string]} o começo, que encolhe, e o fim, que fica
 * @example splitTabName('1a avaliação de M003-A 2018-2') // ['1a avaliação de', ' M003-A 2018-2']
 */
export function splitTabName(name) {
  const chars = [...name];
  if (chars.length < 20) return [name, ''];
  const from = chars.length - 14;
  const space = chars.findIndex((char, index) => index >= from && index <= chars.length - 5 && char === ' ');
  const at = space < 0 ? chars.length - 7 : space;
  return [chars.slice(0, at).join(''), chars.slice(at).join('')];
}

/**
 * O clique que abre a lista por dentro do menu + não é um clique fora dela.
 * O caminho do evento vale mesmo quando o menu já se refez e soltou o botão.
 * @param {{composedPath: () => unknown[]}} event
 * @param {unknown} menu
 */
export function clickOutsideMenu(event, menu) {
  return !event.composedPath().includes(menu);
}
