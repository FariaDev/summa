// @ts-check
import paletteCore from './generated/mesaqolpalette.core.js';
import {foldSearch} from './pdf/pdf-find.mjs';
import {icon} from '../icons.mjs';
import {build, htmlNode, preserveScroll, renderChildren} from './view-host.mjs';
import {t} from './ui-text.mjs';

/* ---------------------------------------------------------------------------
   Busca única da Summa (⌘K, ⌘⇧F, campo Buscar da lateral e menu nativo).

   A árvore, o casamento e o ranque são do núcleo
   (`mesaqolpalette.bend` → `mesaqolpalette.core.js`); aqui ficam a dobra sem
   acento, o foco, o scroll e a execução. O que existe para achar vem do host
   (`main.mjs`), já com matéria, flags e turno resolvidos:

     - `actions()` devolve as linhas locais:
       {id, label, kbd?, check?, when?, section?, search?, recent?, disabled?,
        reason?, run()}. Sem texto digitado aparecem as ações e as `recent`;
     - `studies` (`palette-studies.mjs`) procura em sessões, conversas à parte,
       Caderno, anotações e materiais, e, a pedido, dentro dos PDFs de uma
       matéria.

   Com um `<dialog open>` a busca não abre (mesma guarda dos outros atalhos).
   --------------------------------------------------------------------------- */

const NIL = {$: 'Nil'};
/* Ids das seções, na ordem em que aparecem; o título vem do catálogo (`palette.section.<id>`). */
const SECTION_ORDER = ['pdfs', 'sessions', 'notes', 'courses', 'commands', 'layouts'];
/* Sem nada digitado, matérias ficam de fora: já estão na lateral. */
const ALWAYS_SHOWN = ['commands', 'layouts'];
const GROUP_ROWS = 6;
const ITEM_HANDLERS = {
  hold: (event) => event.preventDefault(),
  pick: (event) => execute(entries.find((item) => item.id === event.currentTarget?.id)),
  note: (event) => {
    event.stopPropagation();
    annotate(entries.find((item) => item.id === event.currentTarget?.closest?.('.palette-item')?.id));
  },
};

/** @typedef {{backdrop: HTMLElement, input: HTMLInputElement, list: HTMLElement, status: HTMLElement}} PaletteView */
/** @typedef {import('./palette-studies.mjs').PaletteStudies} PaletteStudies */
/** @typedef {{studies?: PaletteStudies|null, actions?: () => unknown, canOpen?: () => boolean, onOpen?: () => void, onError?: (error: any) => void, fallbackFocus?: string}} PaletteOptions */
/** @type {PaletteView|null} */
let view = null;
let open = false;
/** @type {HTMLElement|null} */
let prevFocus = null;
/* `catalog` guarda todas as ações da abertura; `entries` é o recorte visível
   (filtrado e ordenado) — refiltrar parte sempre do catálogo, senão apagar ou
   trocar o texto da busca só encontraria o que já tinha sobrado. */
let catalog = [];
let entries = [];
let sections = [];
let active = -1;
/** @type {PaletteOptions|null} */
let deps = null;
/* Grupo aberto por "Ver mais": só ele aparece, inteiro. */
let onlySection = '';
/* A pessoa já escolheu uma linha com as setas: achado que chega depois não a troca. */
let moved = false;

const listToCore = (items, convert = (value) => value) => {
  const source = Array.isArray(items) ? items : [];
  let out = NIL;
  for (let i = source.length - 1; i >= 0; i--) out = {$: 'Con', head: convert(source[i]), tail: out};
  return out;
};

/* Dobra sem acento do leitor/busca (`pdf-find.mjs#foldSearch` preserva o
   comprimento, então o índice dobrado vale no texto original). */
function tokensOf(value) {
  return foldSearch(value).split(/\s+/).filter(Boolean);
}

function segmentsOf(text, tokens) {
  const value = String(text ?? '');
  const folded = foldSearch(value);
  const spans = [];
  for (const token of tokens) {
    let from = 0;
    let at;
    while ((at = folded.indexOf(token, from)) !== -1) {
      spans.push([at, at + token.length]);
      from = at + token.length;
    }
  }
  if (!spans.length) return [{$: 'PaletteSegment', text: value, matched: false}];
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push([...span]);
  }
  const pieces = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) pieces.push({$: 'PaletteSegment', text: value.slice(cursor, start), matched: false});
    pieces.push({$: 'PaletteSegment', text: value.slice(start, end), matched: true});
    cursor = end;
  }
  if (cursor < value.length) pieces.push({$: 'PaletteSegment', text: value.slice(cursor), matched: false});
  return pieces;
}

function attrValue(node, name) {
  for (let attrs = node?.attrs; attrs?.$ === 'Con'; attrs = attrs.tail) {
    if (attrs.head?.name === name) return attrs.head.value;
  }
  return '';
}

/* SVG continua HTML do host: o Bend fornece o slot e o nome; esta ponte troca
   só o filho textual do slot por `Html` (extensão do view-host). */
function materializeIcons(node) {
  if (!node || node.$ !== 'ViewEl') return node;
  const cls = attrValue(node, 'class').split(/\s+/);
  if (cls.includes('palette-item-icon') || cls.includes('palette-check')) {
    const name = node.kids?.$ === 'Con' ? String(node.kids.head?.text || '') : '';
    return {...node, kids: listToCore([htmlNode(icon(name))])};
  }
  const kids = [];
  for (let current = node.kids; current?.$ === 'Con'; current = current.tail) kids.push(materializeIcons(current.head));
  return {...node, kids: listToCore(kids)};
}

function normalizeActions(source) {
  const out = [];
  for (const raw of Array.isArray(source) ? source : []) {
    if (!raw || typeof raw !== 'object' || typeof raw.run !== 'function') continue;
    const follows = raw.follows === true;
    const label = follows ? '' : String(raw.label || raw.id || '');
    if (!label && !follows) continue;
    out.push({
      key: String(raw.id || label),
      icon: String(raw.icon || ''),
      label,
      sub: String(raw.sub || ''),
      kbd: String(raw.kbd || ''),
      check: raw.check === true,
      when: String(raw.when || ''),
      section: SECTION_ORDER.includes(raw.section) ? raw.section : raw.section === '' ? '' : 'commands',
      search: String(raw.search || label),
      recent: raw.recent === true,
      disabled: raw.disabled === true,
      reason: String(raw.reason || ''),
      stay: raw.stay === true,
      session: String(raw.session || ''),
      named: raw.named === true,
      annotate: typeof raw.annotate === 'function' ? raw.annotate : null,
      run: raw.run,
    });
  }
  return out;
}

function sectionFacts(tokens) {
  return listToCore(sections, (section) => ({
    $: 'PaletteSection',
    title: section.title,
    items: listToCore(section.items, (item) => ({
      $: 'PaletteItem',
      id: item.id,
      icon: item.icon,
      segments: listToCore(segmentsOf(item.label, item.icon ? [] : tokens)),
      sub: listToCore(item.sub ? segmentsOf(item.sub, tokens) : []),
      kbd: item.disabled ? '' : item.kbd,
      check: item.check,
      when: item.disabled ? item.reason : item.when,
      note: item.annotate && !item.disabled ? t('search.note') : '',
      disabled: item.disabled,
    })),
  }));
}

/** @param {PaletteView} palette */
function paint({input, list}, tokens) {
  const activeId = entries[active]?.id || '';
  preserveScroll(list, () => renderChildren(list, materializeSections(paletteCore.listKids(sectionFacts(tokens), activeId, emptyText())), ITEM_HANDLERS));
  if (activeId) input.setAttribute('aria-activedescendant', activeId);
  else input.removeAttribute('aria-activedescendant');
}

function materializeSections(nodes) {
  const out = [];
  for (let current = nodes; current?.$ === 'Con'; current = current.tail) out.push(materializeIcons(current.head));
  return out;
}

/* A frase do vazio só aparece quando não há mesmo nada a esperar. */
function emptyText() {
  const query = view?.input.value.trim() || '';
  if (!query || sections.some((section) => section.title)) return '';
  if (deps?.studies?.busy()) return '';
  const course = deps?.studies?.pdfCourse();
  return course ? t('palette.empty.pdfs', {course: course.name}) : t('palette.empty');
}

function rank(source, tokens) {
  return source
    .map((entry) => ({entry, score: Number(paletteCore.score(foldSearch(entry.search), listToCore(tokens)))}))
    .filter((hit) => !Number.isNaN(hit.score) && hit.score < 2)
    .sort((a, b) => a.score - b.score)
    .map((hit) => hit.entry);
}

/** O que cada seção mostra agora: linhas locais ranqueadas, depois os achados do disco. */
function rowsBySection(tokens) {
  const query = view?.input.value.trim() || '';
  const inside = !!deps?.studies?.pdfCourse();
  const found = normalizeActions(deps?.studies?.rows(query));
  const local = inside ? [] : rank(catalog, tokens).filter((entry) => tokens.length || entry.recent || ALWAYS_SHOWN.includes(entry.section));
  /* A sessão que a lista local já mostra vem do disco com os trechos: o grupo
     inteiro entra no lugar dela, um por um, sem esconder outra de mesmo nome. */
  const used = new Set();
  const rows = local.flatMap((entry) => {
    const same = found.filter((one) => one.section === entry.section && !used.has(one.session || one.key) && foldSearch(one.label) === foldSearch(entry.label));
    if (entry.section !== 'sessions') { same.forEach((one) => used.add(one.key)); return [entry]; }
    const twin = same.find((one) => one.named);
    if (!twin) return [entry];
    used.add(twin.session);
    return found.filter((one) => one.session === twin.session);
  });
  rows.push(...found.filter((one) => !used.has(one.session || one.key)));
  return new Map(SECTION_ORDER.map((id) => [id, rows.filter((entry) => entry.section === id)]));
}

function sectionTitle(id) {
  const course = deps?.studies?.pdfCourse();
  return course ? t('palette.section.inside', {course: course.name}) : t(`palette.section.${id}`);
}

function scopeRows() {
  const query = view?.input.value.trim() || '';
  if (onlySection) return normalizeActions([{id: 'scope-back', icon: 'chevronLeft', label: t('palette.scope.back'), section: '', run: () => { onlySection = ''; deps?.studies?.only(''); render(); }}]).map((row) => ({...row, stay: true}));
  return normalizeActions(deps?.studies?.scopeRows(query)).map((row) => ({...row, stay: true}));
}

/** @param {{keep?: boolean}} [options] `keep`: um achado chegou, a pessoa não digitou. */
function render({keep = false} = {}) {
  if (!view) return;
  const {input, list, status} = view;
  const tokens = tokensOf(input.value);
  if (!keep) moved = false;
  const chosen = moved ? entries[active]?.key : '';
  sections = [];
  for (const [id, rows] of rowsBySection(tokens)) {
    if (!rows.length || (onlySection && id !== onlySection)) continue;
    const cut = tokens.length > 0 && !onlySection && !deps?.studies?.pdfCourse() && rows.length > GROUP_ROWS + 1;
    const items = cut ? rows.slice(0, GROUP_ROWS) : rows;
    if (cut) items.push(...normalizeActions([{id: `more-${id}`, icon: 'chevronDown', label: t('palette.more', {count: rows.length - GROUP_ROWS}), section: id, stay: true, run: () => { onlySection = id; deps?.studies?.only(id); render(); }}]));
    sections.push({title: sectionTitle(id), items});
  }
  const scope = scopeRows();
  if (scope.length) sections.push({title: '', items: scope});
  entries = sections.flatMap((section) => section.items);
  entries.forEach((item, index) => { item.id = `command-palette-item-${index + 1}`; });
  const kept = chosen ? entries.findIndex((entry) => entry.key === chosen && !entry.disabled) : -1;
  /* Nasce na primeira linha. Enquanto a resposta não chega, a de procurar nos
     PDFs não se oferece ao Enter no lugar do achado que está vindo. */
  const waiting = deps?.studies?.busy() && entries.length === scope.length;
  active = kept >= 0 ? kept : waiting ? -1 : entries.findIndex((entry) => !entry.disabled);
  const note = deps?.studies?.status() || {text: '', error: false};
  status.textContent = note.text;
  status.classList.toggle('error', note.error);
  paint(view, tokens);
  if (!keep) list.scrollTop = 0;
}

function setActive(index) {
  if (!view) return;
  const {input, list} = view;
  if (!entries.length) {
    active = -1;
    paint(view, tokensOf(input.value));
    return;
  }
  const count = entries.length;
  const forward = index >= active;
  let next = ((index % count) + count) % count;
  active = -1;
  for (let step = 0; step < count; step++) {
    if (!entries[next].disabled) {active = next; break;}
    next = (next + (forward ? 1 : -1) + count) % count;
  }
  paint(view, tokensOf(input.value));
  list.querySelector('.palette-item.active')?.scrollIntoView({block: 'nearest'});
}

function report(run) {
  try {
    const result = run?.();
    if (result && typeof result.then === 'function') result.catch((error) => deps?.onError?.(error));
  } catch (error) {
    deps?.onError?.(error);
  }
}

function execute(item) {
  if (!item || item.disabled) return;
  if (item.stay) {
    report(item.run);
    view?.input.focus();
    return;
  }
  closeCommandPalette();
  report(item.run);
}

function annotate(item) {
  if (!item?.annotate || item.disabled) return;
  closeCommandPalette();
  report(item.annotate);
}

/* Esc sai do alcance (PDFs de uma matéria, grupo aberto) antes de fechar. */
function leaveScope() {
  if (onlySection) {
    onlySection = '';
    deps?.studies?.only('');
    render();
    return true;
  }
  if (!deps?.studies?.pdfCourse()) return false;
  deps.studies.leavePdfs();
  return true;
}

function buildPalette() {
  if (view) return view;
  const shell = paletteCore.paletteView(NIL, '', '');
  const backdrop = build(materializeIcons(shell), {
    filter: () => onFilter(),
    key: (event) => onInputKey(event),
    dim: (event) => {if (event.target === backdrop) closeCommandPalette();},
  });
  if (!(backdrop instanceof HTMLElement)) return null;
  const input = backdrop.querySelector('.palette-input');
  const list = backdrop.querySelector('#command-palette-list');
  const status = backdrop.querySelector('.palette-status');
  if (!(input instanceof HTMLInputElement) || !(list instanceof HTMLElement) || !(status instanceof HTMLElement)) return null;
  document.body.append(backdrop);
  view = {backdrop, input, list, status};
  return view;
}

function onFilter() {
  onlySection = '';
  deps?.studies?.query(view?.input.value.trim() || '');
  render();
}

function onInputKey(event) {
  if (event.isComposing) return;
  if (event.key === 'ArrowDown') {event.preventDefault(); moved = true; setActive(active + 1); return;}
  if (event.key === 'ArrowUp') {event.preventDefault(); moved = true; setActive(active - 1); return;}
  if (event.key === 'Enter') {event.preventDefault(); if ((event.metaKey || event.ctrlKey) && entries[active]?.annotate) annotate(entries[active]); else execute(entries[active]); return;}
  if (event.key === 'Tab') event.preventDefault();
}

function restoreFocus() {
  const back = prevFocus;
  prevFocus = null;
  if (back?.isConnected && typeof back.focus === 'function' && back !== document.body) {
    back.focus();
    return;
  }
  const fallback = document.querySelector(String(deps?.fallbackFocus || '#prompt'));
  if (fallback instanceof HTMLElement) fallback.focus();
}

export function isCommandPaletteOpen() {
  return open;
}

/** @param {string} [typed] o que a pessoa já tinha digitado @returns {boolean} @example openCommandPalette('deriv') */
export function openCommandPalette(typed = '') {
  if (open) return true;
  if (!deps) return false;
  if (deps.canOpen && !deps.canOpen()) return false;
  const palette = buildPalette();
  if (!palette) return false;
  const {backdrop, input} = palette;
  const current = document.activeElement;
  prevFocus = current instanceof HTMLElement && current !== input && !backdrop.contains(current) ? current : null;
  catalog = normalizeActions(deps.actions?.());
  entries = [];
  onlySection = '';
  deps.studies?.start(() => { if (open) render({keep: true}); });
  open = true;
  backdrop.hidden = false;
  input.value = typed;
  if (typed.trim()) deps.studies?.query(typed.trim());
  render();
  input.focus();
  deps.onOpen?.();
  return true;
}

export function closeCommandPalette() {
  if (!open || !view) return;
  const {backdrop, input, list} = view;
  open = false;
  backdrop.hidden = true;
  input.value = '';
  catalog = [];
  entries = [];
  sections = [];
  active = -1;
  deps?.studies?.stop();
  list.replaceChildren();
  input.removeAttribute('aria-activedescendant');
  restoreFocus();
}

export function toggleCommandPalette() {
  if (open) {closeCommandPalette(); return true;}
  return openCommandPalette();
}

/** ⌘K, ou ⌘⇧F, que abria a busca de estudos. @param {KeyboardEvent} event @returns {boolean} @example isSearchKey(event) */
export function isSearchKey(event) {
  return String(event.key || '').toLowerCase() === (event.shiftKey ? 'f' : 'k');
}

/* Handler dos atalhos: ⌘/Ctrl+K (a ação também é remapeável no keys.mjs — o
   preload reenvia o combo atual como tecla sintética e este listener o trata). */
function onWindowKey(event) {
  if (event.defaultPrevented) return;
  const mod = event.metaKey || event.ctrlKey;
  if (open && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    if (!leaveScope()) closeCommandPalette();
    return;
  }
  if (!mod || event.altKey || event.repeat) return;
  if (!isSearchKey(event)) return;
  if (!open && deps?.canOpen && !deps.canOpen()) return;
  event.preventDefault();
  event.stopPropagation();
  toggleCommandPalette();
}

/** Configura a paleta e registra seu atalho.
 * @param {PaletteOptions} [options]
 * @example initCommandPalette({actions: () => []});
 */
export function initCommandPalette(options = {}) {
  deps = {
    actions: options.actions || (() => []),
    studies: options.studies || null,
    canOpen: options.canOpen || (() => !document.querySelector('dialog[open]')),
    onOpen: options.onOpen,
    onError: options.onError,
    fallbackFocus: options.fallbackFocus || '#prompt',
  };
  window.addEventListener('keydown', onWindowKey, true);
  return {open: openCommandPalette, close: closeCommandPalette, toggle: toggleCommandPalette, isOpen: isCommandPaletteOpen};
}
