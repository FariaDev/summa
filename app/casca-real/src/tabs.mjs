// @ts-check
/* A tira de abas (redesenho, fatia 4): os PDFs da matéria, as ferramentas
   abertas e, na sessão Livre, os materiais e as peças. A regra do estado salvo
   é do `tabs-model.mjs`; quem abre e fecha cada ferramenta continua sendo o
   `header-tabs.mjs`, que entra por `connectTabs`.

   Dois leitores bastam para qualquer número de abas: sem lado a lado, a aba
   aberta fica sempre no primeiro; com lado a lado, clicar numa aba fora de
   vista troca o leitor que tem o foco. */
import {joinMenu} from './menu-join.mjs';
import {$, S, save, toast} from './state.mjs';
import {icon} from '../icons.mjs';
import {t, LANGUAGE_EVENT} from './ui-text.mjs';
import {platformKeyText} from './platform-key-text.mjs';
import {pdfMemory} from './pdf/pdf-memory.mjs';
import {rememberPdfReader} from './pdf/pdf-zoom.mjs';
import {pdfPaperChosenDark} from './pdf/pdf-papers.mjs';
import {createMaterialPicker} from './material-picker-ui.mjs';
import {clickOutsideMenu, isToolTab, overflowTabs, pdfTabId, splitTabName, TAB_MIN, tabPdfPath} from './tabs-model.mjs';
import {formOpen, roomForTwo, toggleReferencePanel, setOpen as setBeside} from './support.mjs';
import {menuStep} from './menu-roving.mjs';
import {forgetClosedTab, nextClosedTab, rememberClosedTab, reopenSlot} from './closed-tabs.mjs';
import {bindTabDrag} from './tab-drag.mjs';
import sideCore from './generated/sidedrop.core.js';
import {xournalMenuAvailable} from './study/xournal-menu.mjs';

/** @typedef {import('./pdf/pdf.mjs').PdfPanel} PdfPanel */
/** @typedef {{id: string, name: string, path?: string}} FreePiece */
/** @typedef {{materials: FreePiece[]|null, pieces: FreePiece[], open: string, select: (id: string) => void, close: (id: string) => void}} FreeFacts */

/** Quantos PDFs o menu + mostra antes do "Ver todos". */
const ADD_MENU_PDFS = 6;
const TOOL_ICON = {review: 'book', geogebra: 'graph', '/livros': 'bookshelf', plan: 'listChecks', settings: 'settings', guide: 'help', sidechat: 'messageSquare'};

/** @type {{order: string[], focus: number}} */
const strip = {order: [], focus: 0};
/** @type {FreeFacts|null} */
let free = null;
/** @type {{open: (id: string) => unknown, leaveTool: () => void, activeTool: () => string, closeSettings: () => Promise<boolean>}} */
const host = {open: () => {}, canOpen: () => true, leaveTool: () => {}, activeTool: () => '', closeSettings: async () => true};
let painted = '';
/** As reaberturas em fila: ⌘⇧T repetido não embaralha as posições. */
let reopening = Promise.resolve(false);
/** @type {ReturnType<typeof createMaterialPicker>} */
let picker = null;

const pdfPaths = () => strip.order.map(tabPdfPath).filter(Boolean);
/** Os PDFs com aba, na ordem da tira. @returns {string[]} @example openPdfPaths() */
export const openPdfPaths = () => pdfPaths();
const beside = () => !!S.refVisible;

/** O leitor à vista que recebe a próxima aba. @returns {PdfPanel|undefined} */
function focusedReader() {
  return beside() ? S.panels[strip.focus] ?? S.panels[0] : S.panels[0];
}

/** A aba aberta. @returns {string} */
export function activeTab() {
  const tool = host.activeTool();
  if (tool) return tool;
  if (free?.open) return free.open;
  const path = focusedReader()?.path;
  return path ? pdfTabId(path) : '';
}

/* ---------- estado ---------- */

/** A matéria entrou: a ordem vem do `restoreTabs`. Antes de os leitores carregarem.
 * @param {string[]} order @param {string} active @returns {void}
 * @example beginTabs(['pdf:/m/Lista.pdf'], 'pdf:/m/Lista.pdf') */
export function beginTabs(order, active) {
  strip.order = [...order];
  strip.focus = Math.max(0, S.panels.findIndex((panel) => panel.path && pdfTabId(panel.path) === active));
  free = null;
  const tool = host.activeTool();
  if (tool && !strip.order.includes(tool)) strip.order.push(tool);
  paintTabs();
}

/** @returns {import('./tabs-model.mjs').SavedTabs} */
export function tabsSnapshot() {
  return {order: strip.order.filter((id) => isToolTab(id) || tabPdfPath(id)), active: activeTab(), beside: formOpen()};
}

/** Os PDFs em aba que não estão em nenhum dos dois leitores, com o lugar de cada um. */
export function hiddenPdfSnapshot() {
  const loaded = new Set(S.panels.map((panel) => panel.path));
  return pdfPaths().filter((path) => !loaded.has(path)).map((path) => ({
    path, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, ...pdfMemory.get(path), invert: pdfPaperChosenDark(path), minimized: false,
  }));
}

/** Um leitor vai abrir `path`: a aba nasce ao lado da que ele mostrava, e um PDF
 * nunca fica nos dois leitores (o outro fica com o que saiu daqui).
 * @param {PdfPanel} panel @param {string|null} previous o que ele mostrava @returns {void} */
export function readerLoads(panel, previous) {
  const {path} = panel;
  if (!path) return;
  const id = pdfTabId(path);
  if (!strip.order.includes(id)) {
    const at = previous ? strip.order.indexOf(pdfTabId(previous)) : -1;
    strip.order.splice(at < 0 ? strip.order.length : at + 1, 0, id);
  }
  const other = S.panels.find((reader) => reader !== panel && reader.path === path);
  if (other) {
    if (previous && previous !== path && strip.order.includes(pdfTabId(previous))) void other.load(previous);
    else other.clear();
  }
  paintTabs();
}

/** O leitor clicado ou focado passa a ser o da aba aberta. @param {PdfPanel} panel @returns {void} */
export function readerFocused(panel) {
  const index = S.panels.indexOf(panel);
  if (index < 0 || index === strip.focus) return;
  strip.focus = index;
  paintTabs();
}

/** Põe um PDF numa folha escolhida, pelo nome dela. O que já está na outra troca
 * de lado com o desta, cada um na página em que estava.
 * @param {PdfPanel} panel @param {string} path @returns {void}
 * @example showInReader(S.panels[1], '/m/Lista 3.pdf') */
export function showInReader(panel, path) {
  strip.focus = Math.max(0, S.panels.indexOf(panel));
  if (path && path !== panel.path) {
    S.panels.find((reader) => reader !== panel && reader.path === path)?.keepPlace();
    void panel.load(path);
  }
  paintTabs();
  save();
}

/** O menu do nome da folha: os PDFs com aba, o desta folha marcado.
 * @param {PdfPanel} panel @param {HTMLElement} box @returns {void} */
export function fillFilesMenu(panel, box) {
  box.replaceChildren(...pdfPaths().map((path) => {
    const {name} = faceOf(pdfTabId(path));
    const item = menuItem(name, path === panel.path ? 'check' : 'file', () => showInReader(panel, path));
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(path === panel.path));
    item.title = name;
    return item;
  }));
}

/** Os materiais e as peças da sessão Livre são as abas dela. Na matéria,
 * `materials` é `null` (os PDFs são dela) e só vêm as peças que o aluno abriu;
 * sem nenhuma, `null`.
 * @param {FreeFacts|null} facts @returns {void} */
export function setFreeTabs(facts) {
  free = facts;
  if (!facts?.materials) {
    const pieces = facts?.pieces.map((piece) => piece.id) ?? [];
    strip.order = [...new Set([...strip.order.filter((id) => isToolTab(id) || tabPdfPath(id) || pieces.includes(id)), ...pieces])];
  } else {
    const pdfs = facts.materials.filter((item) => item.path).map((item) => pdfTabId(String(item.path)));
    const kept = strip.order.filter((id) => isToolTab(id) || pdfs.includes(id) || S.panels.some((panel) => panel.path && pdfTabId(panel.path) === id) || facts.pieces.some((piece) => piece.id === id));
    strip.order = [...new Set([...kept, ...pdfs, ...facts.pieces.map((piece) => piece.id)])];
  }
  paintTabs();
}

/* ---------- abrir e fechar ---------- */

/**
 * Mostra um PDF na aba dele, em qualquer dos leitores à vista, e sai da
 * ferramenta aberta. `page` leva à página.
 * @param {string} path @param {{page?: number}} [options]
 * @returns {PdfPanel|undefined} o leitor que ficou com ele
 * @example showPdf('/m/Lista 3.pdf', {page: 2})
 */
export function showPdf(path, {page} = {}) {
  host.leaveTool();
  if (free?.open) free.select('');
  const visible = beside() ? S.panels : S.panels.slice(0, 1);
  const shown = visible.find((panel) => panel.path === path);
  const panel = shown ?? focusedReader();
  if (!panel) return undefined;
  strip.focus = S.panels.indexOf(panel);
  rememberPdfReader(panel);
  if (!shown) void panel.load(path, page ? {...pdfMemory.get(path), page, scrollY: 0} : {});
  else if (page) panel.goto(page);
  paintTabs();
  save();
  return panel;
}

/** @param {string} id @returns {void} */
export function activateTab(id) {
  const path = tabPdfPath(id);
  if (path) showPdf(path);
  else if (isToolTab(id)) host.open(id);
  else {
    host.leaveTool();
    free?.select(id);
    paintTabs();
  }
}

/** Ctrl+Tab: a aba ao lado, dando a volta. @param {number} step @returns {void} @example cycleTab(1) */
export function cycleTab(step) {
  const count = strip.order.length, at = strip.order.indexOf(activeTab());
  if (!count || (count === 1 && at === 0)) return;
  activateTab(strip.order[at < 0 ? (step > 0 ? 0 : count - 1) : (at + step + count) % count]);
}

const isPiece = (/** @type {string} */ id) => !!free?.pieces.some((piece) => piece.id === id);
/* Na Livre, material não fecha: fechar daria a impressão de apagar. A peça
   fecha, porque volta pelo cartão da conversa. */
const closable = (/** @type {string} */ id) => isToolTab(id) || isPiece(id) || (!free?.materials && !!tabPdfPath(id));

/** Põe a ferramenta na tira sem abrir. @param {string} id @returns {void} @example keepTab('sidechat') */
export function keepTab(id) {
  if (strip.order.includes(id)) return;
  strip.order.push(id);
  paintTabs();
  save();
}

/** @param {string} id @returns {Promise<void>} @example await closeTab('review') */
export async function closeTab(id) {
  const at = strip.order.indexOf(id);
  if (at < 0 || !closable(id)) return;
  if (id === 'settings' && !(await host.closeSettings())) return;
  if (id === 'guide' && !(await host.closeGuide())) return;
  const active = activeTab() === id;
  strip.order = strip.order.filter((other) => other !== id);
  if (!isPiece(id)) rememberClosedTab(courseKey(), {id, at, place: placeOf(id)});
  const next = strip.order[at] ?? strip.order[at - 1] ?? '';
  const path = tabPdfPath(id);
  const piece = isPiece(id);
  if (piece) free?.close(id);
  if (path) closePdf(path);
  else if (active) {
    if (next) activateTab(next);
    else if (!piece) host.leaveTool();
  }
  paintTabs();
  save();
}

const courseKey = () => String(S.currentCourseId || '');
/** A última aba fechada que ainda pode voltar. */
const lastClosed = () => nextClosedTab(courseKey(), strip.order);

/** Onde o aluno estava no PDF desta aba. @param {string} id */
function placeOf(id) {
  const path = tabPdfPath(id);
  if (!path) return undefined;
  S.panels.find((panel) => panel.path === path)?.keepPlace?.();
  return pdfMemory.get(path);
}

/** ⌘⇧T: a última aba fechada volta ao lugar dela, na página em que estava.
 * Repetir volta à anterior; arquivo que sumiu do disco é pulado.
 * @returns {Promise<boolean>} false sem aba para reabrir @example await reopenTab() */
export function reopenTab() {
  reopening = reopening.then(reopenNext, reopenNext);
  return reopening;
}

async function reopenNext() {
  const course = courseKey();
  for (let tab = lastClosed(); tab; tab = lastClosed()) {
    const path = tabPdfPath(tab.id);
    const exists = !path || await (window.desk?.pdfExists?.(path) ?? true);
    /* A matéria trocou enquanto se conferia o disco: a aba fica para depois. */
    if (course !== courseKey()) return false;
    forgetClosedTab(course, tab.id);
    if (!exists) continue;
    if (path && tab.place) pdfMemory.set(path, tab.place);
    strip.order.splice(reopenSlot(tab.at, strip.order.length), 0, tab.id);
    activateTab(tab.id);
    return true;
  }
  return false;
}

/** Fecha as que não estão à vista. @returns {Promise<void>} */
async function closeHiddenTabs() {
  const keep = new Set([activeTab(), ...(beside() ? S.panels.map((panel) => panel.path && pdfTabId(panel.path)) : [])]);
  for (const id of strip.order.filter((other) => !keep.has(other))) await closeTab(id);
}

/** O leitor que mostrava o PDF fechado pega a aba vizinha; sem vizinha, lado a
 * lado vira uma folha só. @param {string} path */
function closePdf(path) {
  const panel = S.panels.find((reader) => reader.path === path);
  if (!panel) return;
  const [first, second] = S.panels;
  const spare = pdfPaths().find((other) => !S.panels.some((reader) => reader.path === other));
  const visible = panel === first || beside();
  if (visible && spare) {
    void panel.load(spare);
    return;
  }
  const remaining = panel === first ? second?.path : '';
  if (beside()) setBeside(false);
  strip.focus = 0;
  if (remaining) void first.load(remaining);
  if (panel === first && !remaining) first.clear();
  if (panel === second || remaining) second?.clear();
}

/** Divide a folha ou fica só com a do botão clicado; a outra volta quando dividir
 * de novo. @param {PdfPanel} [from] */
function toggleBeside(from) {
  const [first, second] = S.panels;
  if (beside() && from === second && second.path) showInReader(first, second.path);
  if (!beside() && second && !second.path) {
    const paths = pdfPaths();
    const at = first.path ? paths.indexOf(first.path) : -1;
    const next = paths[at + 1] ?? paths.find((path) => path !== first.path);
    if (next && next !== first.path) void second.load(next);
  }
  strip.focus = 0;
  toggleReferencePanel();
}

/* ---------- arrastar para um lado ---------- */

/** Há outro PDF para ficar ao lado, e a janela comporta os dois.
 * @param {string} id */
const canDrop = (id) => !!tabPdfPath(id) && !!S.panels[1] && roomForTwo() && pdfPaths().length > 1;

/**
 * Põe o PDF da aba num lado da folha, abrindo o lado a lado. Cada PDF volta na
 * página em que estava; a regra de quem fica onde é do `sidedrop.core.js`.
 * @param {string} id @param {boolean} toRight @returns {void}
 * @example dropBeside('pdf:/m/Lista 3.pdf', true)
 */
export function dropBeside(id, toRight) {
  if (!canDrop(id)) return;
  const [first, second] = S.panels;
  const two = beside();
  const paths = pdfPaths().reduceRight((tail, head) => ({$: 'Con', head, tail}), /** @type {any} */ ({$: 'Nil'}));
  const {left, right} = sideCore.drop(toRight, tabPdfPath(id), first.path || '', two ? second.path || '' : '', paths);
  if (!left) return;
  host.leaveTool();
  if (free?.open) free.select('');
  first.keepPlace?.();
  second.keepPlace?.();
  if (!two) setBeside(true);
  if (first.path !== left) void first.load(left);
  if (second.path !== right) void second.load(right);
  strip.focus = toRight ? 1 : 0;
  paintTabs();
  save();
}

/* ---------- a tira ---------- */

/** @param {string} id @returns {{name: string, icon: string}} */
function faceOf(id) {
  const path = tabPdfPath(id);
  if (path) {
    const name = free?.materials?.find((item) => item.path === path)?.name || S.library.find((item) => item.path === path)?.name || path.split(/[/\\]/).at(-1) || '';
    return {name: name.replace(/\.pdf$/i, ''), icon: ''};
  }
  if (isToolTab(id)) {
    const names = {review: t('tabs.review'), geogebra: 'GeoGebra', '/livros': t('tabs.livros'), plan: t('plan.trigger'), settings: t('chrome.settings'), guide: t('guide.tab'), sidechat: t('sidechat.tab')};
    return {name: names[id], icon: TOOL_ICON[id]};
  }
  return {name: free?.pieces.find((piece) => piece.id === id)?.name || '', icon: 'layers'};
}

/** @param {string} name da aba @returns {HTMLButtonElement} */
function closeButton(name) {
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'tab-close';
  close.tabIndex = -1;
  close.title = t('tabs.close', {name});
  close.setAttribute('aria-label', close.title);
  close.innerHTML = icon('close');
  return close;
}

/** @param {string} id @param {boolean} active @returns {HTMLElement} */
function tabNode(id, active, shown) {
  const face = faceOf(id);
  const box = document.createElement('div');
  box.className = 'tab';
  box.classList.toggle('on', active);
  /* A folha ao lado também está à vista: a aba dela sobe junto, sem a cor. */
  box.classList.toggle('shown', shown);
  box.classList.toggle('tab-tool', !!face.icon);
  box.setAttribute('role', 'presentation');
  box.dataset.tab = id;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tab-open';
  button.setAttribute('role', 'tab');
  button.setAttribute('aria-selected', String(active));
  button.setAttribute('aria-controls', 'stage');
  button.tabIndex = active ? 0 : -1;
  button.title = face.name;
  button.innerHTML = icon(face.icon || 'file');
  const label = document.createElement('span');
  const [head, tail] = splitTabName(face.name);
  if (tail) {
    label.className = 'tab-name';
    for (const part of [head, tail]) label.append(Object.assign(document.createElement('span'), {textContent: part}));
  } else label.textContent = face.name;
  button.append(label);
  box.append(button);
  if (closable(id)) {
    box.append(closeButton(face.name));
  }
  return box;
}

/** O nome do PDF na barra de cada folha, o mesmo da aba. */
function paintSheetNames() {
  for (const panel of S.panels) {
    const button = panel.q?.('.pdf-name');
    if (!button) continue;
    const name = panel.path ? faceOf(pdfTabId(panel.path)).name : '';
    const label = t('pdf.view.swap', {name});
    if (button.getAttribute('aria-label') === label) continue;
    button.querySelector('span').textContent = name;
    button.setAttribute('aria-label', label);
    button.title = name;
  }
}

/** "Lado a lado" mora na barra de cada PDF, sempre antes do ⋯. Com a folha dividida,
 * o mesmo botão fica aceso e deixa só o PDF em que ele está. */
function paintBesideButtons() {
  const two = beside(), hidden = !two && (!roomForTwo() || pdfPaths().length < 2);
  const label = t(two ? 'tabs.onlyThis' : 'tabs.beside');
  for (const panel of S.panels ?? []) {
    const button = panel.q?.('.beside');
    if (!button) continue;
    button.hidden = hidden;
    if (button.getAttribute('aria-label') === label && button.dataset.two === String(two)) continue;
    button.dataset.two = String(two);
    button.setAttribute('aria-label', label);
    button.title = label;
  }
}

/** Repinta a tira; sem mudança, não troca nó nenhum (o foco e o hover ficam). */
export function paintTabs() {
  const list = $('#tabs-list');
  if (!list) return;
  paintSheetNames();
  const active = activeTab();
  const tool = host.activeTool();
  const inSheet = beside() && !tool ? S.panels.map((panel) => panel.path).filter(Boolean) : [];
  const shown = (/** @type {string} */ id) => inSheet.includes(tabPdfPath(id));
  const next = JSON.stringify([active, inSheet, strip.order.map((id) => [id, faceOf(id).name, closable(id)])]);
  if (next !== painted) {
    painted = next;
    const focused = document.activeElement instanceof HTMLElement && list.contains(document.activeElement);
    list.replaceChildren(...strip.order.map((id) => tabNode(id, id === active, shown(id))));
    if (!list.querySelector('[tabindex="0"]')) list.querySelector('.tab-open')?.setAttribute('tabindex', '0');
    const current = list.querySelector('.tab.on');
    if (focused) (current ?? list).querySelector('.tab-open')?.focus();
    window.dispatchEvent(new Event('desk-tabs-painted'));
  }
  paintBesideButtons();
  fitTabs();
}

/* ---------- abas que não cabem ---------- */

/** Mede a tira e manda para o menu "mais abas" as que não cabem nem encolhidas. */
/* A última conta: larguras dos nomes, espaço e o que ficou de fora. */
/** @type {{boxes: HTMLElement[], sizes: Array<{width: number, keep: boolean, min: number}>, room: number, cost: number, gap: number, hidden: string} | null} */
let fitted = null;
const seenWidth = new Map();

/* Ao arrastar o divisor só muda o espaço da barra, e não os nomes. Medir de novo
   mostra e esconde cada guia e refaz o layout da janela a cada quadro: basta
   refazer a conta, e mexer na barra quando a resposta muda. */
/** @param {ResizeObserverEntry[]} entries */
function refitTabs(entries) {
  let room = fitted?.room ?? 0;
  /* Escondida (tutor em tela cheia), a barra não tem medida: na volta, mede de novo. */
  if (entries.some(({target, contentRect: {width}}) => target === $('#tabs') && width <= 0)) fitted = null;
  for (const {target, contentRect: {width}} of entries) {
    const grown = width - (seenWidth.get(target) ?? NaN);
    seenWidth.set(target, width);
    room += target === $('#tabs') ? grown : -grown;
  }
  const boxes = [...$('#tabs-list').children];
  const same = fitted && Number.isFinite(room) && boxes.length === fitted.boxes.length && boxes.every((box, index) => box === fitted?.boxes[index]);
  if (!fitted || !same || overflowTabs(fitted.sizes, room, fitted.cost, fitted.gap).join() !== fitted.hidden || fitted.hidden) return fitTabs();
  fitted.room = room;
}

function fitTabs() {
  const list = $('#tabs-list'), more = $('#tabs-more');
  if (!list || !more || !list.getClientRects().length) return;
  const boxes = /** @type {HTMLElement[]} */ ([...list.children]);
  for (const box of boxes) box.hidden = false;
  more.hidden = false;
  list.classList.add('measuring');
  const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
  const cost = more.offsetWidth + (Number.parseFloat(getComputedStyle($('#tabs')).columnGap) || 0);
  /* A ferramenta aberta tem nome curto: ele aparece inteiro. */
  const sizes = boxes.map((box) => {
    const width = Math.ceil(box.getBoundingClientRect().width);
    return {width, keep: box.matches('.on,.shown'), min: box.matches('.on.tab-tool') ? width : TAB_MIN};
  });
  const room = list.clientWidth + cost;
  const hidden = overflowTabs(sizes, room, cost, gap);
  fitted = {boxes, sizes, room, cost, gap, hidden: hidden.join()};
  list.classList.remove('measuring');
  boxes.forEach((box, index) => { box.style.minWidth = `${Math.min(sizes[index].width, sizes[index].min)}px`; });
  for (const index of hidden) boxes[index].hidden = true;
  more.hidden = !hidden.length;
  if (!hidden.length) return setMoreMenu(false);
  /* Folha tão estreita que só cabe a aberta: ela encolhe além do mínimo. */
  if (list.scrollWidth > list.clientWidth) for (const box of boxes) box.style.minWidth = '0';
  more.querySelector('span').textContent = String(hidden.length);
  const label = t(hidden.length === 1 ? 'tabs.more.one' : 'tabs.more.other', {count: hidden.length});
  more.title = label;
  more.setAttribute('aria-label', label);
}

/** O menu abre sob o botão sem passar da borda nem do pé da folha. @param {HTMLElement} pop @param {HTMLElement} button */
function placeUnder(pop, button) {
  const bar = $('#tabs').getBoundingClientRect(), at = button.getBoundingClientRect();
  pop.style.left = `${Math.max(0, Math.min(at.left - bar.left, bar.width - pop.offsetWidth - 8))}px`;
  pop.style.maxHeight = `${Math.max(120, Math.min(480, Math.floor($('#references').getBoundingClientRect().bottom - pop.getBoundingClientRect().top - 8)))}px`;
}

/** @param {boolean} open @param {{focus?: boolean}} [options] */
function setMoreMenu(open, {focus = false} = {}) {
  const pop = $('#tabs-more-pop'), button = $('#tabs-more');
  if (!pop || !button || pop.hidden === !open) return;
  if (open) {
    paintMoreMenu(pop);
  }
  pop.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  if (open) {
    placeUnder(pop, button);
    joinMenu(button, pop);
  }
  if (!focus) return;
  if (open) menuButtons(pop)[0]?.focus();
  else button.focus();
}

/** Cada aba que não coube tem o próprio ×, e fechar uma não fecha o menu. @param {HTMLElement} pop */
function paintMoreMenu(pop) {
  const boxes = /** @type {HTMLElement[]} */ ([...$('#tabs-list').children]);
  const rows = boxes.filter((box) => box.hidden).map((box) => {
    const id = String(box.dataset.tab), face = faceOf(id);
    const row = document.createElement('div');
    row.className = 'more-row';
    row.setAttribute('role', 'presentation');
    const open = menuItem(face.name, face.icon || 'file', () => {
      setMoreMenu(false);
      activateTab(id);
      $('#tabs-list .tab.on .tab-open')?.focus();
    });
    open.title = face.name;
    row.append(open);
    if (!closable(id)) return row;
    const close = closeButton(face.name);
    /** @param {Event} event */
    const shut = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const at = menuButtons(pop).indexOf(open);
      void closeTab(id).then(() => {
        if (pop.hidden) return;
        paintMoreMenu(pop);
        const items = menuButtons(pop);
        (items[Math.min(at, items.length - 1)] ?? $('#tabs-more')).focus();
      });
    };
    close.addEventListener('click', shut);
    open.addEventListener('keydown', (event) => {
      if (event.key === 'Delete' || event.key === 'Backspace') shut(event);
    });
    row.append(close);
    return row;
  });
  if (strip.order.filter(closable).length > 2) {
    rows.push(/** @type {any} */ (document.createElement('hr')), /** @type {any} */ (menuItem(t('tabs.closeOthers'), 'close', () => {
      setMoreMenu(false);
      void closeHiddenTabs();
    })));
  }
  pop.replaceChildren(...rows);
}

function wireMoreMenu() {
  const pop = $('#tabs-more-pop'), button = $('#tabs-more');
  button.innerHTML = `<span></span>${icon('chevronDown')}`;
  button.addEventListener('click', () => setMoreMenu(pop.hidden, {focus: true}));
  wireMenuKeys(pop, () => setMoreMenu(false));
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && !event.target.closest('#tabs-more,#tabs-more-pop')) setMoreMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !pop.hidden) setMoreMenu(false, {focus: true});
  });
}

/* ---------- menu + ---------- */

/** @param {string} label @param {string} name @param {() => void} run @returns {HTMLButtonElement} */
function menuItem(label, name, run) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('role', 'menuitem');
  button.innerHTML = icon(name);
  const text = document.createElement('span');
  text.textContent = label;
  button.append(text);
  button.addEventListener('click', run);
  return button;
}

/** As ferramentas que ainda não têm aba, no fim do menu. */
function paintAddTools() {
  const pop = $('#tabs-add-pop');
  if (!pop) return;
  let box = $('#tabs-add-tools');
  if (!box) {
    box = Object.assign(document.createElement('div'), {id: 'tabs-add-tools'});
    pop.append(box);
  }
  const items = ['review', 'geogebra', '/livros', 'plan'].filter((id) => !strip.order.includes(id) && host.canOpen(id))
    .map((id) => { const {name, icon: mark} = faceOf(id); return menuItem(name, mark, () => host.open(id)); });
  box.hidden = !items.length;
  box.replaceChildren(...(items.length ? [document.createElement('hr'), ...items] : []));
}

function paintAddMenu() {
  paintAddTools();
  const box = $('#tabs-add-course');
  if (!box) return;
  box.hidden = S.workspace?.kind === 'free';
  if (box.hidden) {
    box.replaceChildren();
    return;
  }
  const opened = new Set(pdfPaths());
  const others = S.library.filter((item) => item.path && !opened.has(item.path));
  const nodes = [];
  const last = lastClosed();
  if (last) {
    const again = menuItem(t('tabs.reopen', {name: faceOf(last.id).name}), 'undo', reopenTab);
    again.title = platformKeyText(t('tabs.reopen.key'));
    again.dataset.keyAction = 'reopen-tab';
    nodes.push(again, document.createElement('hr'));
  }
  if (others.length) {
    const title = document.createElement('p');
    title.className = 'menu-title';
    title.textContent = t('tabs.add.of', {course: String(S.activeCourseName || '')});
    nodes.push(title);
  }
  for (const item of others.slice(0, ADD_MENU_PDFS)) nodes.push(menuItem(item.name.replace(/\.pdf$/i, ''), 'file', () => showPdf(item.path)));
  if (others.length > ADD_MENU_PDFS) nodes.push(menuItem(t('tabs.add.all'), 'search', () => picker?.open()));
  if (nodes.length) nodes.push(document.createElement('hr'));
  nodes.push(menuItem(t('tabs.add.computer'), 'upload', () => {
    host.leaveTool();
    focusedReader()?.openFile().catch((error) => toast(error.message));
  }));
  if (xournalMenuAvailable(S.appConfig)) nodes.push(menuItem(t('tabs.xournal'), 'external', () => void window.desk.openXournal().catch((error) => toast(error.message))));
  box.replaceChildren(...nodes);
}

/** @param {boolean} open @param {{focus?: boolean, mouse?: boolean}} [options] com o mouse o foco vai ao menu, sem contorno no primeiro item */
function setAddMenu(open, {focus = false, mouse = false} = {}) {
  const pop = $('#tabs-add-pop'), button = $('#tabs-add');
  if (!pop || !button || pop.hidden === !open) return;
  if (open) paintAddMenu();
  pop.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  if (open) {
    placeUnder(pop, button);
    joinMenu(button, pop);
  }
  if (!focus) return;
  if (open) (mouse ? pop : menuButtons(pop)[0])?.focus();
  else button.focus();
}

/** @param {HTMLElement} pop @returns {HTMLButtonElement[]} */
function menuButtons(pop) {
  return /** @type {HTMLButtonElement[]} */ ([...pop.querySelectorAll('button[role=menuitem]')]).filter((item) => !item.disabled && item.getClientRects().length);
}

/** Setas, Home e End andam no menu; Tab o fecha. @param {HTMLElement} pop @param {() => void} close */
function wireMenuKeys(pop, close) {
  pop.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') return close();
    const items = menuButtons(pop);
    const next = menuStep(event.key, items.indexOf(/** @type {any} */ (document.activeElement)), items.length);
    if (next === null) return;
    event.preventDefault();
    items[next].focus();
  });
}

function wireAddMenu() {
  const pop = $('#tabs-add-pop'), button = $('#tabs-add');
  button.innerHTML = icon('plus');
  pop.tabIndex = -1;
  button.addEventListener('click', (event) => setAddMenu(pop.hidden, {focus: true, mouse: event.detail > 0}));
  /* Em captura: o menu fecha antes de o item agir, e o diálogo que ele abrir
     devolve o foco ao +. */
  pop.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('button')) setAddMenu(false, {focus: true});
  }, true);
  wireMenuKeys(pop, () => setAddMenu(false));
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && !event.target.closest('#tabs-add,#tabs-add-pop')) setAddMenu(false);
    if (clickOutsideMenu(event, pop)) picker?.closeOutside(event.target);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !pop.hidden) setAddMenu(false, {focus: true});
  });
  const select = document.createElement('select');
  select.hidden = true;
  $('#tabs').append(select);
  picker = createMaterialPicker({
    select, trigger: button, container: $('#tabs'),
    library: () => S.library,
    panelLabel: () => String(S.activeCourseName || ''),
    onPick: (path) => showPdf(path),
    onOpenFile: () => focusedReader()?.openFile(),
    onFoldersChanged: () => save(),
  });
}

/* ---------- ligação ---------- */

/** @param {KeyboardEvent} event */
function onStripKey(event) {
  const list = /** @type {HTMLElement} */ (event.currentTarget);
  const tabs = /** @type {HTMLElement[]} */ ([...list.querySelectorAll('.tab-open')]);
  const at = tabs.indexOf(/** @type {HTMLElement} */ (document.activeElement));
  if (at < 0) return;
  const id = strip.order[at];
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    void closeTab(id);
    return;
  }
  const next = {Home: 0, End: tabs.length - 1, ArrowLeft: (at + tabs.length - 1) % tabs.length, ArrowRight: (at + 1) % tabs.length}[event.key];
  if (next === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  tabs[next].focus();
  activateTab(strip.order[next]);
}

/**
 * Liga a tira às ferramentas e aos avisos de troca. Uma vez, no boot.
 * @param {typeof host} actions
 * @returns {void}
 * @example connectTabs({open: selectTab, leaveTool, activeTool, closeSettings})
 */
export function connectTabs(actions) {
  Object.assign(host, actions);
  const list = $('#tabs-list');
  if (!list) return;
  const tabOf = (/** @type {Event} */ event) => (event.target instanceof Element ? /** @type {HTMLElement|null} */ (event.target.closest('[data-tab]')) : null);
  list.addEventListener('click', (event) => {
    const id = tabOf(event)?.dataset.tab;
    if (!id) return;
    if (/** @type {Element} */ (event.target).closest('.tab-close')) void closeTab(id);
    else activateTab(id);
  });
  list.addEventListener('auxclick', (event) => {
    const id = tabOf(event)?.dataset.tab;
    if (event.button === 1 && id) void closeTab(id);
  });
  list.addEventListener('keydown', onStripKey);
  bindTabDrag(list, {
    canDrag: canDrop,
    area: () => $('#stage'),
    face: (id, side) => t(side === 'left' ? 'tabs.drop.left' : 'tabs.drop.right', {name: faceOf(id).name}),
    drop: (id, side) => dropBeside(id, side),
  });
  if (typeof ResizeObserver === 'function') {
    /* A folha muda de largura, ou a barra das matérias entra nela: refaz a conta. */
    const resized = new ResizeObserver(refitTabs);
    for (const box of [$('#tabs'), $('#tabs-nav')]) if (box) resized.observe(box);
  }
  /* Folha estreita: as ferramentas de trás ficam só com o ícone, e o tamanho delas muda. */
  const sheet = $('#references');
  if (sheet && typeof MutationObserver === 'function') new MutationObserver(fitTabs).observe(sheet, {attributes: true, attributeFilter: ['data-upto']});
  /* A letra do app chega depois da primeira pintura e muda a largura dos nomes. */
  void document.fonts?.ready?.then(fitTabs);
  window.addEventListener('desk-beside', (event) => toggleBeside(/** @type {CustomEvent<{panel: PdfPanel}>} */ (event).detail?.panel));
  wireAddMenu();
  wireMoreMenu();
  window.addEventListener('desk-tab-marked', (event) => {
    const {id} = /** @type {CustomEvent<{id: string}>} */ (event).detail ?? {id: ''};
    if (isToolTab(id)) keepTab(id);
    paintTabs();
  });
  window.addEventListener('desk-support-changed', paintTabs);
  window.addEventListener(LANGUAGE_EVENT, () => {
    painted = '';
    paintTabs();
  });
}
