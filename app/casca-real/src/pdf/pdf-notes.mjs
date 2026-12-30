// @ts-check
import notesCore from '../generated/studyannotations.core.js';
import {showUndoNotice, cancelUndoNotice} from '../undo-deletion.mjs';
import {t, text, LANGUAGE_EVENT} from '../ui-text.mjs';
import {toNat, wholeNat} from '../bend-nat.mjs';
import {icon} from '../../icons.mjs';
import {readerSelectionSnapshot} from './reader-selection.mjs';
import {hasMod} from '../shortcut-mod.mjs';

/* ---------------------------------------------------------------------------
   Anotações de página (Mesa): guarda trecho/observação/dúvida de um PDF, por
   página, sem tocar no arquivo original.

   O módulo NÃO fala com o disco: pede ao host por `window.desk.studyNotesRead`
   / `window.desk.studyNotesSave` (IPC proposta). A forma, os tetos, os rótulos
   e a identidade estável vêm do núcleo (`core/studyannotations.bend` →
   `src/generated/studyannotations.core.js`); aqui entram DOM, seleção do
   leitor e o estado do diálogo.

   Integração (o pai liga no shell):
     - `initPdfNotes({host})` uma vez depois do boot;
     - a barra de ferramentas chama pelo id `#study-notes-open` (criado pelo
       `core/studytoolsview.bend`) — o clique é delegado no documento, então a
       ordem do boot não importa; atalho Ctrl/Cmd+Shift+N;
     - `openPdfNotes({page, quote, path, name})` abre já preenchido (o
       `study-search.mjs` emite `mesa-study-annotate` para um resultado de PDF;
       quem escuta é este módulo);
     - a seleção do leitor é lida do próprio DOM (`.textLayer` + `.pdf-select`),
       o mesmo gesto que já alimenta a citação do chat.

   IPC esperada (host injeta o escopo corrente e valida o caminho contra a
   biblioteca autorizada; o renderer nunca autoriza leitura sozinho):
     - `study-notes-read` {} → {items, scope:{courseId?, free?, name?}}
     - `study-notes-save` {mode:'add'|'edit'|'remove', id?, item?} → {items, scope}
   --------------------------------------------------------------------------- */

const STYLE_ID = 'study-notes-style';
const state = {
  initialized: false,
  open: false,
  items: [],
  scope: null,
  pageFilter: 0,
  materialFilter: '',
  selection: null,
  editing: '',
  /* O que estava sendo escrito quando a pessoa foi editar outra nota; volta no fim da edição. */
  draft: null,
  /* O formulário só aparece para anotar (Nova anotação, Editar, trecho
     selecionado ou lista vazia): aberto, o painel mostra primeiro o que já
     foi guardado (pedido do Lucas, 2026-12-04). */
  composing: false,
  error: '',
};

let deps = {};
/** @type {{dialog: HTMLDialogElement, form: HTMLFormElement, quote: HTMLTextAreaElement,
 * note: HTMLTextAreaElement, kind: HTMLSelectElement, page: HTMLInputElement,
 * status: HTMLParagraphElement, list: HTMLOListElement, target: HTMLSpanElement,
 * cancelEdit: HTMLButtonElement, pageFilter: HTMLSelectElement, materialFilter: HTMLSelectElement,
 * compose: HTMLDivElement, composeTitle: HTMLHeadingElement, newNote: HTMLButtonElement, undo: HTMLDivElement} | null} */
let refs = null;

const element = (tag, props = {}, children = []) => {
  const el = deps.document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key === 'icon') el.innerHTML = icon(value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined || child === false) continue;
    el.append(typeof child === 'string' ? deps.document.createTextNode(child) : child);
  }
  return el;
};

const CSS = `
.study-notes-dialog .study-notes-field{width:100%}
#study-notes-dialog.study-notes-dialog{width:min(660px,calc(100vw - 32px));max-width:none}
.study-notes-list{list-style:none;margin:var(--space-4) -12px 0;padding:0;max-height:min(52vh,460px);overflow:auto}
/* Cada linha é o que a pessoa escreveu; clicar leva à página. */
.study-note-card{position:relative;display:flex;align-items:flex-start;border-radius:var(--r-sm)}
.study-note-card+.study-note-card::before{content:'';position:absolute;top:0;left:12px;right:12px;height:1px;background:var(--row-line)}
/* O foco contorna a linha inteira, sem cortar o número da página. */
.study-notes-list button.study-note-open:focus-visible{outline:0;box-shadow:none}
.study-note-card:has(.study-note-open:focus-visible){outline:2px solid var(--fg);outline-offset:-2px}
.study-note-card:has(.study-note-open:focus-visible)::before{display:none}
.study-note-card:is(:hover,:focus-within,.found){background:var(--hover)}
.study-note-open{flex:1;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;justify-content:stretch;gap:4px var(--space-5);height:auto;min-height:0;padding:14px 0 14px 12px;border:0;border-radius:var(--r-sm);background:none;box-shadow:none;text-align:left;white-space:normal}
button.study-note-open:is(:hover,:active){background:none}
.study-note-open>.study-note-meta{grid-column:2;grid-row:1;color:var(--muted);font-size:var(--fs-sm);white-space:nowrap}
.study-note-quote,.study-note-body{grid-column:1;white-space:pre-wrap;overflow-wrap:anywhere}
.study-note-body{font-size:var(--fs-lg)}
.study-note-quote{color:var(--muted);font-family:var(--serif);font-size:var(--fs-md)}
.study-note-quote:first-child{color:var(--fg);font-size:var(--fs-lg)}
.study-note-actions{display:flex;gap:2px;padding:10px 6px 0 var(--space-2)}
.study-note-actions button{display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;background:none;box-shadow:none;color:var(--faint)}
.study-note-card:is(:hover,:focus-within) .study-note-actions button{color:var(--muted)}
.study-note-card .study-note-actions button:hover{background:var(--selected);color:var(--fg)}
.study-note-actions .icon{width:15px;height:15px}
/* Com mouse, os botões só aparecem na linha em uso; no toque ficam sempre. */
@media(hover:hover){
  .study-note-card:not(:hover,:focus-within) .study-note-actions{opacity:0}
  .study-note-card:not(:hover,:focus-within) .study-note-meta{transform:translateX(62px)}
}
/* Escrevendo, a lista encolhe para o formulário caber. */
.study-notes-dialog:has(.study-notes-compose:not([hidden])) .study-notes-list{max-height:26vh}
.study-notes-form .study-row label{display:flex;flex-direction:column;gap:var(--space-2)}
.study-notes-form #study-note-page{width:88px}
.study-notes-status{min-height:20px;color:var(--muted);margin:var(--space-4) 0 0}
.study-notes-status.error{color:var(--danger-text)}
.study-notes-empty{color:var(--muted);padding:12px 2px}
.study-notes-compose{margin-top:var(--space-5);padding-top:var(--space-5);border-top:1px solid var(--border)}
.study-notes-compose[hidden]{display:none}
.study-notes-compose>h3{margin:0 0 var(--space-3);font-size:var(--fs-md);font-weight:600}
.study-notes-target{color:var(--muted);font-size:var(--fs-sm)}
/* Rodada 4 (pedido do Lucas, 2026-12-05): menos caixa e menos rótulo. O
   trecho é citação (serifa, fio à esquerda) e só aparece com conteúdo; a
   observação é o campo principal; tipo e botões dividem a última linha. */
.study-notes-bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-3);margin-top:var(--space-4)}
.study-notes-bar .study-notes-status{margin:0;min-height:0;flex:1 1 90px}
.study-notes-bar .study-notes-status:not(.error){overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.study-notes-dialog .study-notes-bar label{display:flex;flex-direction:row;align-items:center;gap:var(--space-2);margin:0;font-size:var(--fs-sm)}
.study-notes-bar label[hidden]{display:none}
#study-notes-dialog .study-notes-bar select{height:36px;min-height:36px;padding-block:0;border-radius:var(--r-round);font-size:var(--fs-md)}
#study-notes-dialog #study-notes-material-filter{max-width:170px;text-overflow:ellipsis}
/* Filtro e botão com a mesma altura; o peso é o de todo botão secundário. */
.study-notes-bar #study-note-new{height:36px;font-size:var(--fs-md)}
.study-notes-dialog .study-notes-ref{display:flex;align-items:center;gap:var(--space-2);margin:0 0 var(--space-3);font-size:var(--fs-sm);color:var(--muted)}
.study-notes-form #study-note-page{width:64px}
.study-notes-dialog .study-notes-ref .study-notes-page-label{display:inline;margin:0}
.study-notes-ref #study-note-use-selection{margin-left:auto;height:26px;border:0;box-shadow:none;background:transparent;color:var(--accent-text);padding:0 var(--space-2)}
.study-notes-ref #study-note-use-selection:hover{background:var(--hover)}
#study-notes-dialog #study-note-save{font-weight:600}
.study-notes-dialog #study-note-quote{border:0;border-left:2px solid var(--border-strong);border-radius:0;background:transparent;padding:2px var(--space-4);margin:0 0 var(--space-3);font-family:var(--serif);font-size:var(--fs-md);resize:vertical;min-height:0}
.study-notes-dialog #study-note-quote[hidden]{display:none}
.study-notes-dialog #study-note-note{min-height:84px}
.study-notes-dialog .study-notes-compose .study-footer{display:flex;align-items:center;gap:var(--space-3);margin-top:var(--space-4)}
.study-notes-compose .study-footer #study-note-kind{margin-right:auto;width:auto}
`;

function injectStyle() {
  if (deps.document.getElementById(STYLE_ID)) return;
  deps.document.head.append(element('style', {id: STYLE_ID, text: CSS}));
}

function host() {
  return deps.host || deps.window?.desk || deps.document.defaultView?.desk || null;
}

/* ---------- seleção e página do leitor (o gesto já existe no PDF) ---------- */

/* O mesmo trecho do ouvinte da partida, cortado no tamanho que o núcleo guarda. */
function selectionInfo() {
  const info = readerSelectionSnapshot(deps.document);
  return info && {...info, quote: info.quote.slice(0, Number(notesCore.maxQuote()))};
}

function currentReader() {
  const panel = deps.document.querySelector('.pdf-panel:not(.minimized)') || deps.document.querySelector('.pdf-panel');
  if (!panel) return null;
  const path = panel.querySelector?.('.pdf-select')?.value || '';
  const page = Number(panel.querySelector?.('.page-number')?.value) || 0;
  return {page, path, name: path.split(/[/\\]/).at(-1) || ''};
}

/* ---------- desenho ---------- */

function renderStatus() {
  if (!refs) return;
  refs.status.classList.toggle('error', !!state.error);
  const total = visibleItems().length;
  refs.status.textContent = text(state.error) || (state.editing ? '' : total ? countLine(total) : text(notesCore.emptyText()));
}

/* Com um PDF só, o nome dele fica aqui, uma vez. */
function countLine(total) {
  const names = [...new Set(state.items.map((item) => item.ref.name))];
  return [text(notesCore.countText(toNat(total))), names.length === 1 ? pdfLabel(names[0]) : ''].filter(Boolean).join(' · ');
}

const pdfLabel = (/** @type {string} */ name) => String(name || '').replace(/\.pdf$/i, '');

function renderFilters() {
  const materials = [...new Set(state.items.map((item) => item.ref.name).filter(Boolean))];
  /* Filtro sem opção (a última nota da página saiu, ou outra matéria) escondia a
     lista inteira com o seletor mostrando outra coisa; volta a Todas. */
  if (!materials.includes(state.materialFilter)) state.materialFilter = '';
  /* Página só diz algo dentro de um PDF: com vários, primeiro se escolhe qual. */
  const pages = materials.length > 1 && !state.materialFilter ? [] : [...new Set(state.items
    .filter((item) => !state.materialFilter || item.ref.name === state.materialFilter)
    .map((item) => item.ref.page))].sort((a, b) => a - b);
  if (!pages.includes(state.pageFilter)) state.pageFilter = 0;
  refs.pageFilter.replaceChildren(
    element('option', {value: '', text: t('annot.allPages'), selected: state.pageFilter === 0}),
    ...pages.map((page) => element('option', {value: String(page), text: text(notesCore.pageLabel(wholeNat(page))), selected: state.pageFilter === page}))
  );
  /* Filtro de uma opção só não filtra nada: sai da vista. */
  hideLabel(refs.pageFilter, pages.length < 2);
  hideLabel(refs.materialFilter, materials.length < 2);
  refs.materialFilter.replaceChildren(
    element('option', {value: '', text: t('annot.allPdfs'), selected: state.materialFilter === ''}),
    ...materials.map((name) => element('option', {value: name, text: pdfLabel(name), selected: state.materialFilter === name}))
  );
}

/** @param {HTMLElement} field @param {boolean} hidden */
function hideLabel(field, hidden) {
  const label = /** @type {HTMLElement|null} */ (field.closest('label'));
  if (label) label.hidden = hidden;
}

function visibleItems() {
  return state.items.filter((item) => (state.pageFilter === 0 || item.ref.page === state.pageFilter) && (!state.materialFilter || item.ref.name === state.materialFilter));
}

function renderList() {
  const list = refs.list;
  list.replaceChildren();
  const items = visibleItems();
  /* Sem nenhuma anotação o status já diz; a linha vazia é só para filtro sem resultado. */
  if (!items.length) {
    if (state.items.length) list.append(element('li', {class: 'study-notes-empty', text: text(notesCore.emptyText())}));
    return;
  }
  const materials = new Set(items.map((item) => item.ref.name)).size;
  for (const item of items) {
    /* O PDF só se repete quando há mais de um à vista; a observação é o comum, e só a dúvida se anuncia. */
    const meta = [
      item.kind === 'duvida' ? text(notesCore.kindLabel({$: 'NoteDoubt'})) : '',
      materials > 1 ? pdfLabel(item.ref.name) : '',
      `${t('annot.pageShort')} ${item.ref.page}`,
    ].filter(Boolean).join(' · ');
    const goes = !!(item.ref.path && deps.openRef);
    const row = element(goes ? 'button' : 'div', {type: goes ? 'button' : null, class: 'study-note-open', title: goes ? t('annot.openPage') : null, onclick: () => { if (goes) openItem(item); }}, [
      item.note ? element('span', {class: 'study-note-body', text: item.note}) : null,
      item.quote ? element('span', {class: 'study-note-quote', text: item.quote}) : null,
      element('span', {class: 'study-note-meta', text: meta}),
    ]);
    const card = element('li', {class: 'study-note-card', 'data-note-id': item.id}, [
      row,
      element('div', {class: 'study-note-actions'}, [
        element('button', {type: 'button', class: 'study-note-edit', 'data-note-id': item.id, title: t('annot.edit'), 'aria-label': t('annot.edit'), icon: 'pencil', onclick: () => editItem(item)}),
        element('button', {type: 'button', class: 'study-note-remove', 'data-note-id': item.id, title: text(notesCore.removeTitle()), 'aria-label': text(notesCore.removeTitle()), icon: 'close', onclick: () => removeItem(item)}),
      ]),
    ]);
    list.append(card);
  }
}

/* A anotação leva à página dela: fecha a lista e abre o PDF ali. */
function openItem(item) {
  closePdfNotes();
  deps.openRef?.(item.ref.name, item.ref.page, item.ref.path);
}

function renderTarget() {
  const reader = currentReader();
  const selection = state.selection || selectionInfo();
  const ui = /** @type {any} */ (refs);
  const name = ui.quote.dataset.name || selection?.name || reader?.name || '';
  /* A página tem campo próprio ao lado; o alvo diz só o material. */
  ui.target.textContent = name ? `${name} ·` : '';
}

function render() {
  if (!refs) return;
  renderTarget();
  renderFilters();
  renderList();
  renderStatus();
  const composing = state.composing || !!state.editing;
  refs.compose.hidden = !composing;
  refs.newNote.hidden = composing;
  refs.composeTitle.textContent = t(state.editing ? 'annot.edit' : 'annot.new');
  refs.quote.hidden = !refs.quote.value.trim();/* trecho só com conteúdo */
}

/* Abre o formulário e leva o foco para ele. */
function startNote() {
  state.composing = true;
  render();
  refs?.note.focus();
}

/* Cancelar (nova ou edição) fecha o formulário e devolve o foco a Nova anotação. */
function stopNote() {
  if (!refs) return;
  const draft = state.editing ? state.draft : null;
  state.editing = '';
  state.draft = null;
  if (draft) {
    fillFields(draft);
    startNote();
    return;
  }
  state.composing = false;
  refs.quote.value = '';
  refs.note.value = '';
  render();
  refs.newNote.focus();
}

/* ---------- leitura/gravação ---------- */

async function readNotes() {
  const api = host();
  if (!api || typeof api.studyNotesRead !== 'function') {
    state.error = t('annot.error.unavailable');
    state.items = [];
    render();
    return;
  }
  try {
    const result = await Promise.resolve(api.studyNotesRead({}));
    state.items = Array.isArray(result?.items) ? result.items : [];
    state.scope = result?.scope || null;
    state.error = '';
  } catch (error) {
    state.error = error?.message || t('annot.error.read');
    state.items = [];
  }
  render();
}

async function save(payload) {
  const api = host();
  if (!api || typeof api.studyNotesSave !== 'function') {
    state.error = t('annot.error.unavailable');
    renderStatus();
    return false;
  }
  try {
    const result = await Promise.resolve(api.studyNotesSave(payload));
    state.items = Array.isArray(result?.items) ? result.items : state.items;
    state.scope = result?.scope || state.scope;
    state.error = '';
    /* Remoção com Desfazer: o host emite o token (o renderer nunca o inventa) e
       o aviso independe do toast. O host continua sendo a autoridade no undo. */
    if (payload?.mode === 'remove' && typeof result?.undoToken === 'string' && result.undoToken) {
      showUndoNotice({
        kind: 'note',
        container: /** @type {any} */ (refs)?.undo,
        token: result.undoToken,
        expiresAt: result.undoExpiresAt,
        scopeKey: String(state.scope || ''),
        scopeNow: () => String(state.scope || ''),
        onUndone: (restored) => {
          if (Array.isArray(restored?.items)) state.items = restored.items;
          state.error = '';
          renderFilters();
          renderList();
          renderStatus();
        },
      }).catch((error) => console.error('Desfazer das anotações:', error?.message || error));
    }
    return true;
  } catch (error) {
    state.error = error?.message || t('annot.error.save');
    return false;
  } finally {
    renderFilters();
    renderList();
    renderStatus();
  }
}

function draftFromFields() {
  const quote = String(refs.quote.value || '').trim();
  const note = String(refs.note.value || '').trim();
  const page = Math.max(1, Math.trunc(Number(refs.page.value) || 1));
  const kind = refs.kind.value === 'duvida' ? 'duvida' : 'nota';
  const path = refs.quote.dataset.path || '';
  const name = refs.quote.dataset.name || '';
  const rel = refs.quote.dataset.rel || '';
  return {kind, quote, note, ref: {name, rel, path, page}};
}

async function submit() {
  const item = draftFromFields();
  if (!item.quote && !item.note) {
    state.error = t('annot.error.needText');
    renderStatus();
    return;
  }
  const mode = state.editing ? 'edit' : 'add';
  const payload = mode === 'edit' ? {mode, id: state.editing, item} : {mode: 'add', item};
  if (await save(payload)) {
    revealSaved(item.ref);
    stopNote();
  }
}

/* A nota recém-salva fica à vista: um filtro de outra página ou material a
   escondia, e parecia que o salvar não tinha funcionado. */
function revealSaved(ref) {
  if (state.pageFilter && state.pageFilter !== ref.page) state.pageFilter = 0;
  if (state.materialFilter && state.materialFilter !== ref.name) state.materialFilter = '';
}

/** @param {{kind: string, quote: string, note: string, ref: any}} item */
function fillFields(item) {
  refs.quote.value = item.quote || '';
  refs.note.value = item.note || '';
  refs.kind.value = item.kind === 'duvida' ? 'duvida' : 'nota';
  refs.page.value = String(item.ref.page || 1);
  refs.quote.dataset.path = item.ref.path || '';
  refs.quote.dataset.name = item.ref.name || '';
  refs.quote.dataset.rel = item.ref.rel || '';
}

function editItem(item) {
  const typed = draftFromFields();
  if (state.editing) {
    const before = state.items.find((entry) => entry.id === state.editing);
    const same = before && typed.quote === String(before.quote || '').trim() && typed.note === String(before.note || '').trim();
    if (state.editing === item.id || (before && !same && !deps.document.defaultView.confirm(t('notebook.discardEdit')))) {
      refs.note.focus();
      return;
    }
  } else if (typed.quote || typed.note) state.draft = typed;
  state.editing = item.id;
  fillFields(item);
  render();
  refs.note.focus();
}

/* Sem pergunta antes, como no Caderno: o aviso já oferece Desfazer. */
async function removeItem(item) {
  if (await save({mode: 'remove', id: item.id}) && state.editing === item.id) stopNote();
  else render();
}

/* ---------- abrir/fechar ---------- */

function useSelection() {
  /* A seleção pode ter sido colapsada pelo clique no botão; vale a última
   * seleção no leitor (o `selectionchange` guarda). */
  const info = state.selection || selectionInfo();
  if (!info) {
    state.error = t('pdfnotes.selectFirst');
    renderStatus();
    return;
  }
  refs.quote.value = info.quote;
  refs.quote.dataset.path = info.path;
  refs.quote.dataset.name = info.name;
  refs.page.value = String(info.page || refs.page.value || 1);
  render();
  refs.note.focus();
}

function ensureDialog() {
  if (refs) return refs;
  injectStyle();
  const quote = element('textarea', {id: 'study-note-quote', rows: '3', class: 'study-notes-field', 'aria-label': text(notesCore.quoteLabel())});
  const note = element('textarea', {id: 'study-note-note', rows: '3', class: 'study-notes-field', 'aria-label': text(notesCore.noteLabel()), placeholder: t('annot.notePlaceholder')});
  const kind = element('select', {id: 'study-note-kind', 'aria-label': text(notesCore.kindLabelText())}, [
    element('option', {value: 'nota', text: text(notesCore.kindLabel({$: 'NoteNote'}))}),
    element('option', {value: 'duvida', text: text(notesCore.kindLabel({$: 'NoteDoubt'}))}),
  ]);
  const page = element('input', {id: 'study-note-page', type: 'number', min: '1', step: '1', value: '1', 'aria-label': text(notesCore.pageFieldLabel())});
  const status = element('p', {id: 'study-notes-status', class: 'study-notes-status', role: 'status', 'aria-live': 'polite'});
  const list = element('ol', {id: 'study-notes-list', class: 'study-notes-list'});
  const target = element('span', {class: 'study-notes-target'});
  const newNote = element('button', {type: 'button', id: 'study-note-new', text: t('annot.new'), onclick: startNote});
  const composeTitle = element('h3', {id: 'study-note-compose-title'});
  /* Formulário embaixo da lista, só ao anotar: a Página dele é a da nota; a
     do filtro, acima, só escolhe o que a lista mostra. */
  const compose = element('div', {class: 'study-notes-compose', role: 'group', 'aria-labelledby': 'study-note-compose-title', hidden: true}, [
    composeTitle,
    element('div', {class: 'study-notes-ref'}, [
      target,
      element('label', {for: 'study-note-page', class: 'study-notes-page-label', text: t('annot.pageShort')}),
      page,
      element('button', {type: 'button', id: 'study-note-use-selection', text: text(notesCore.useQuoteLabel()), title: text(notesCore.useQuoteTitle()), onclick: useSelection}),
    ]),
    quote,
    note,
    element('div', {class: 'study-footer'}, [
      kind,
      element('button', {type: 'submit', id: 'study-note-save', class: 'primary', text: text(notesCore.saveLabel())}),
      element('button', {type: 'button', id: 'study-note-cancel-edit', text: text(notesCore.cancelLabel()), onclick: stopNote}),
    ]),
  ]);
  const undo = element('div', {class: 'study-notes-undo'});
  const form = element('form', {class: 'study-notes-form', novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    submit();
  }}, [
    element('div', {class: 'study-head'}, [
      element('h2', {id: 'study-notes-title', text: text(notesCore.panelTitle())}),
      element('button', {type: 'button', id: 'study-notes-close', class: 'icon-btn dialog-close', title: text(notesCore.closeLabel()), 'aria-label': text(notesCore.closeLabel()), icon: 'close', onclick: () => closePdfNotes()}),
    ]),
    element('div', {class: 'study-notes-bar'}, [
      status,
      element('label', {for: 'study-notes-material-filter'}, [element('span', {class: 'sr-only', text: t('annot.material')}), element('select', {id: 'study-notes-material-filter', onchange: () => {
        state.materialFilter = refs.materialFilter.value || '';
        render();
      }})]),
      element('label', {for: 'study-notes-page-filter'}, [element('span', {class: 'sr-only', text: text(notesCore.filterPageLabel())}), element('select', {id: 'study-notes-page-filter', onchange: () => {
        state.pageFilter = Number(refs.pageFilter.value) || 0;
        render();
      }})]),
      newNote,
    ]),
    undo,
    list,
    compose,
  ]);
  const dialog = element('dialog', {class: 'study-dialog study-notes-dialog', id: 'study-notes-dialog', 'aria-labelledby': 'study-notes-title', 'aria-modal': 'true'}, [form]);
  dialog.addEventListener('close', () => {
    state.open = false;
    /* Fechar a janela não tira o Desfazer: o aviso continua na tela. */
    const notice = refs?.undo.firstElementChild;
    if (notice) deps.document.body.append(notice);
  });
  deps.document.body.append(dialog);
  refs = {
    dialog,
    undo,
    form,
    quote,
    note,
    kind,
    page,
    status,
    list,
    target,
    cancelEdit: form.querySelector('#study-note-cancel-edit'),
    compose,
    composeTitle,
    newNote,
    pageFilter: form.querySelector('#study-notes-page-filter'),
    materialFilter: form.querySelector('#study-notes-material-filter'),
  };
  return refs;
}

export function openPdfNotes(preset = {}) {
  const ui = ensureDialog();
  /* Clique na barra pode chegar duas vezes (núcleo + delegado): a segunda
   * chamada só reaplica os campos. */
  const already = state.open && ui.dialog.open;
  state.open = true;
  state.error = '';
  const reader = currentReader();
  const selection = selectionInfo();
  if (!state.editing && typeof preset.quote === 'string') refs.quote.value = preset.quote;
  else if (!state.editing && selection) refs.quote.value = selection.quote;
  /* Abrir com um trecho (seleção no leitor ou resultado da busca) é para anotar. */
  if (refs.quote.value.trim() || refs.note.value.trim() || (preset.page && !preset.find)) state.composing = true;
  const targetPath = preset.path || selection?.path || reader?.path || '';
  const targetName = preset.name || selection?.name || reader?.name || '';
  const page = Number(preset.page) || selection?.page || reader?.page || 1;
  const target = notesCore.reopenRef(!!state.editing,
    {$: 'NoteRef', ...draftFromFields().ref, page: wholeNat(Number(refs.page.value) || 1)},
    {$: 'NoteRef', path: targetPath, name: targetName, rel: targetName, page: wholeNat(page)});
  refs.quote.dataset.path = target.path;
  refs.quote.dataset.name = target.name;
  refs.quote.dataset.rel = target.rel;
  refs.page.value = String(target.page);
  if (already) {
    render();
    return true;
  }
  if (!ui.dialog.open) ui.dialog.showModal();
  render();
  readNotes().then(() => {
    if (!state.open) return;
    /* Sem nenhuma anotação, a lista vazia não ajuda: o formulário já vem aberto. */
    if (!state.items.length && !state.error) state.composing = true;
    /* Veio da busca: a lista abre na anotação achada, sem formulário por cima. */
    const found = preset.find && state.items.some((item) => item.id === preset.find) ? preset.find : '';
    if (found) {
      state.pageFilter = 0;
      state.materialFilter = '';
    }
    render();
    const card = found ? [...refs.list.children].find((one) => one.dataset.noteId === found) : null;
    if (card) {
      card.classList.add('found');
      card.scrollIntoView?.({block: 'center'});
      (card.querySelector('.study-note-open') || refs.newNote).focus({preventScroll: true});
      return;
    }
    (state.composing || state.editing ? refs.note : refs.newNote).focus();
  });
  return true;
}

/* O diálogo é montado uma vez; trocar o idioma o refaz, levando o rascunho. */
function rebuildForLanguage() {
  if (!refs) return;
  const {dialog} = refs;
  const wasOpen = dialog.open;
  const draft = {...draftFromFields(), quote: refs.quote.value, note: refs.note.value, page: refs.page.value};
  dialog.remove();
  refs = null;
  fallbackButton?.remove();
  fallbackButton = null;
  state.open = false;
  const ui = ensureDialog();
  ui.quote.value = draft.quote;
  ui.note.value = draft.note;
  ui.kind.value = draft.kind;
  ui.page.value = draft.page;
  const {path, name, rel} = draft.ref;
  Object.assign(ui.quote.dataset, {path, name, rel});
  if (wasOpen) openPdfNotes({quote: draft.quote, ...draft.ref});
}

export function closePdfNotes() {
  if (refs?.dialog?.open) refs.dialog.close();
  state.open = false;
}

/* ---------- teclado, barra e o resultado da busca ---------- */

function onKeydown(event) {
  if (event.defaultPrevented) return;
  const combo = hasMod(event) && event.shiftKey && String(event.key || '').toLowerCase() === 'n';
  if (!combo) return;
  event.preventDefault();
  if (state.open) closePdfNotes();
  else openPdfNotes({});
}

function onDocumentClick(event) {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  const button = path.find((node) => node?.id === 'study-notes-open' || node?.dataset?.studyAction === 'study-notes');
  if (!button) return;
  event.preventDefault();
  if (state.open) closePdfNotes();
  else openPdfNotes({});
}

/* Botão próprio na barra quando o shell ainda não montou o núcleo; sai quando
 * a barra de verdade aparecer. */
let fallbackButton = null;
function ensureTrigger() {
  const bar = deps.document.getElementById('study-tools-bar');
  if (!bar) return;
  if (deps.document.getElementById('study-notes-open') || bar.querySelector('.study-tool')) {
    fallbackButton?.remove();
    fallbackButton = null;
    return;
  }
  if (fallbackButton?.isConnected) return;
  bar.hidden = false;
  deps.document.body.classList.add('study-tools-ready');
  fallbackButton = element('button', {type: 'button', id: 'study-notes-fallback', class: 'study-tool', text: t('search.title.notes'), onclick: () => openPdfNotes({})});
  bar.append(fallbackButton);
}

function watchTrigger() {
  let tries = 0;
  const tick = () => {
    try {
      ensureTrigger();
    } catch { /* sem barra: o atalho continua */ }
    if (++tries < 20) setTimeout(tick, 500);
  };
  tick();
}

async function onAnnotateEvent(event) {
  const hit = event?.detail?.hit;
  if (!hit) return;
  let destination = null;
  const api = host();
  if (api && typeof api.studySearchResolve === 'function') {
    try {
      destination = await Promise.resolve(api.studySearchResolve({id: hit.id}));
    } catch { /* abre sem caminho; o host decide na gravação */ }
  }
  openPdfNotes({
    page: destination?.page || hit.page || 1,
    path: destination?.path || '',
    name: destination?.name || hit.fileName || '',
  });
}

function onSelectionChange() {
  const info = selectionInfo();
  if (info) state.selection = info;
}

/* ---------- init ---------- */

export function initPdfNotes(options = {}) {
  deps = {
    document: options.document || globalThis.document,
    window: options.window || globalThis.window,
    host: options.host || null,
    openRef: options.openRef || null,
  };
  if (!deps.document) throw new Error('initPdfNotes precisa de um document.');
  if (state.initialized) return {open: openPdfNotes, close: closePdfNotes};
  /* A seleção feita antes do primeiro uso vem do rastreador da partida
     (`pdf-notes-loader.mjs`): o `selectionchange` abaixo só existe a partir
     daqui (#desempenho). */
  const seed = typeof options.selection === 'function' ? options.selection() : options.selection;
  const seedQuote = String(seed?.quote || '').trim();
  if (seedQuote) state.selection = {...seed, quote: seedQuote.slice(0, Number(notesCore.maxQuote()))};
  state.initialized = true;
  deps.document.addEventListener('keydown', onKeydown, true);
  deps.document.addEventListener('click', onDocumentClick);
  deps.window?.addEventListener?.(LANGUAGE_EVENT, rebuildForLanguage);
  deps.document.addEventListener('selectionchange', onSelectionChange);
  deps.document.addEventListener('mesa-study-annotate', onAnnotateEvent);
  /* Trocar de matéria/conversa desativa o aviso de Desfazer: o token vale no
     escopo de onde a anotação saiu (o host também recusa escopo trocado). */
  deps.window?.addEventListener?.('desk-conversation-changed', () => cancelUndoNotice());
  watchTrigger();
  return {open: openPdfNotes, close: closePdfNotes};
}
