// @ts-check
import {markup, ensureMath, hydrateMathIn} from './markdown.mjs';
import {installMessageLinks} from './chat/message-links.mjs';
import {composerField} from './composer/composer-field.mjs';
import {formatDate, t, LANGUAGE_EVENT} from './ui-text.mjs';
import stateCore from './generated/state.core.js';

const STORE = 'mesa.notebookView';
/** Preenche a caixa de mensagem sem enviar. @param {string} text
 * @example draftNoteQuestion('Help with induction');
 */
export function draftNoteQuestion(text) {
 const prompt = composerField();
 if (!prompt) return;
 prompt.value = text;
 prompt.dispatchEvent(new Event('input', {bubbles:true}));
 prompt.focus();
}
const node = (tag, cls, text = '') => Object.assign(document.createElement(tag), {className:cls, textContent:text});
const button = (cls, text, action) => {
 const el = node('button', cls, text);
 el.type = 'button';
 el.addEventListener('click', action);
 return el;
};

/** @param {string} text */
const foldNoteSearch = text => text.normalize('NFD').toLocaleLowerCase().replace(/[\u0300-\u036f]/g, '');

/** Filtra as notas pelo título. @template {{title:string}} Note
 * @param {Note[]} entries @param {string} search
 * @example filterNotebookNotes([{title:'Funções'}], 'funções')
 */
export function filterNotebookNotes(entries, search) {
 const query = foldNoteSearch(search).trim();
 return entries.filter(row => foldNoteSearch(row.title).includes(query));
}

/** O rótulo de abrir a nota segue o app que a abre (#584).
 * @param {boolean} obsidianInstalled
 * @returns {string}
 * @example noteOpenLabelKey(false) // 'notebook.open'
 */
export function noteOpenLabelKey(obsidianInstalled) {
 return obsidianInstalled ? 'notebook.obsidian' : 'notebook.open';
}

/** Cria a vista de notas e mantém as leituras ligadas à abertura e à matéria correntes.
 * @param {{course:()=>string, api:any, ask:(text:string)=>void, review:(note:any)=>void, error:(text:string)=>void}} deps
 * @example const notebook = createNotebookNotes(deps); notebook.open();
 */
/** Onde pôr o cursor: o começo do trecho clicado no Markdown, ou o fim.
 * @param {string} source @param {string} clicked @returns {number}
 * @example caretFor('# T\n\nAbc def', 'Abc def') // → 5
 */
export function caretFor(source, clicked) {
 /* O texto lido perde a marcação (*itálico*, $x$): tenta um pedaço cada vez menor. */
 const text = clicked.trim();
 for (const size of [24, 12, 6]) {
  const probe = text.slice(0, size);
  const at = probe.length >= Math.min(size, 3) ? source.indexOf(probe) : -1;
  if (at >= 0) return at;
 }
 return source.length;
}

export function createNotebookNotes({course, api, ask, review, error}) {
 const view = document.createElement('div');
 const reviewView = /** @type {HTMLElement} */ (document.querySelector('#review-view'));
 view.id = 'notebook-notes';
 view.hidden = true;
 reviewView.after(view);
 const list = node('div', 'notebook-notes-list');
 const search = node('input', 'notebook-notes-search');
 const rows = node('div', 'notebook-notes-rows');
 const reader = node('div', 'notebook-notes-reader');
 const segment = node('div', 'notebook-segment');
 const reviewButton = button('', '', () => switchView(false));
 const notesButton = button('', '', () => switchView(true));
 const reviewCount = node('span', 'notebook-count');
 const notesCount = node('span', 'notebook-count');
 const empty = node('p', 'notebook-notes-empty');
 const labels = [document.createTextNode(''), document.createTextNode('')];
 let active = false, notes = false, opening = 0, reading = 0, selected = '', due = 0, openedCourse = '';
 let obsidianInstalled = false;
 /** @type {{rel:string,title:string,mtime:number}[]} */
 let entries = [];
 /** @type {{title:string,rel:string,content:string,displayPath:string,mtime?:number,revision:string}|null} */
 let documentNote = null;
 /* Editar no Caderno (pedido do Lucas, 2026-12-04): o texto da nota vira um
    campo de Markdown; Salvar regrava o arquivo (o host confere que ele não
    mudou fora desde a leitura). O Obsidian continua a um clique. */
 let editing = false, saving = false, caret = 0;
 /** @type {HTMLTextAreaElement|null} */
 let editor = null;
 const dirty = () => editing && !!editor && editor.value !== documentNote?.content;
 const leaveEdit = () => !dirty() || window.confirm(t('notebook.discardEdit'));
 search.type = 'search';
 reviewButton.append(labels[0], reviewCount);
 notesButton.append(labels[1], notesCount);
 segment.append(reviewButton, notesButton);
 list.append(search, rows);
 view.append(list, reader, empty);
 search.addEventListener('input', paintRows);
 window.addEventListener(LANGUAGE_EVENT, () => { paintTabs(); paintRows(); paintReader(); });
 window.addEventListener('desk-workspace', () => {
  if (active && openedCourse !== course()) open();
 });

 function paintTabs() {
  labels[0].data = t('notebook.review');
  labels[1].data = t('notebook.notes');
  reviewCount.textContent = String(due);
  notesCount.textContent = String(entries.length);
  reviewButton.setAttribute('aria-pressed', String(!notes));
  notesButton.setAttribute('aria-pressed', String(notes));
  search.placeholder = t('notebook.search');
  search.setAttribute('aria-label', search.placeholder);
  empty.textContent = t('notebook.empty');
  segment.hidden = !course();
  const heading = segment.parentElement?.querySelector('h2');
  if (heading) heading.textContent = t(notes ? 'tabs.review' : 'review.title');
 }

 function paintRows() {
  const result = filterNotebookNotes(entries, search.value);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  let group = '';
  rows.replaceChildren();
  for (const row of result) {
   const category = row.mtime >= +start ? 'notebook.thisWeek' : 'notebook.earlier';
   if (category !== group) rows.append(node('p', 'notebook-notes-group', t(group = category)));
   const item = button('notebook-notes-row', '', () => void select(row.rel, true));
   item.dataset.rel = row.rel;
   item.setAttribute('aria-current', String(row.rel === selected));
   item.append(node('span', 'notebook-note-label', row.title), node('span', 'notebook-note-date', formatDate(row.mtime, {dateStyle:'medium'})));
   rows.append(item);
  }
  if (!result.length && entries.length) rows.append(node('p', 'notebook-notes-group', t('notebook.noMatch')));
 }

 /* #584: a presença do Obsidian vem do host a cada abertura/seleção; sem ele o
    botão diz "Abrir" e o host usa o app padrão. */
 function refreshObsidian() {
  const check = api.courseNotesObsidian;
  if (typeof check !== 'function') return;
  Promise.resolve(check()).then((installed) => {
   if (Boolean(installed) === obsidianInstalled) return;
   obsidianInstalled = Boolean(installed);
   paintReader();
  }).catch(() => {});
 }

 function paintReader() {
  reader.replaceChildren();
  const note = documentNote;
  if (!note) return;
  const request = {courseId:openedCourse, rel:note.rel};
  const inScope = action => () => {
   if (active && notes && request.courseId === course() && note === documentNote) action();
  };
  if (editing) { paintEditor(note, request); return; }
  const actions = node('div', 'notebook-note-actions');
  actions.append(
   button('notebook-note-edit', t('notebook.edit'), inScope(() => { caret = note.content.length; editing = true; paintReader(); })),
   button('', t(noteOpenLabelKey(obsidianInstalled)), () => api.openExternal({kind:'course-note', ...request}).catch(report)),
   button('', t('notebook.ask'), inScope(() => ask(t('notebook.askPrompt', {title:note.title, content:note.content})
    .slice(0, stateCore.maxDraftChars())))),
   button('', t('notebook.makeReview'), inScope(() => review(note))));
  const source = button('notebook-note-path', note.displayPath, () => api.courseNotesReveal(request).catch(report));
  source.title = t('notebook.reveal');
  const article = node('article', 'notebook-note-document');
  const body = node('div', 'notebook-note-markdown');
  body.innerHTML = markup(note.content, false);
  installMessageLinks(body);
  /* Como no Obsidian (rodada 4): clicar no texto abre a edição ali mesmo,
     com o cursor perto do trecho clicado. Link e seleção de texto não contam. */
  body.title = t('notebook.clickToEdit');
  body.addEventListener('click', event => {
   const target = /** @type {HTMLElement} */ (event.target);
   if (target.closest('a,button') || String(window.getSelection() || '')) return;
   inScope(() => { caret = caretFor(note.content, target.closest('p,li,h1,h2,h3,h4,blockquote,td')?.textContent || ''); editing = true; paintReader(); })();
  });
  article.append(node('h3', 'notebook-note-title', note.title), body);
  reader.append(actions, source, article);
  reader.scrollTop = 0;
  void ensureMath().then(() => hydrateMathIn(body));
 }

 /** @param {{title:string,rel:string,content:string,displayPath:string,mtime?:number}} note @param {{courseId:string,rel:string}} request */
 function paintEditor(note, request) {
  /* Sem caixa (rodada 4): o Markdown fica onde estava o texto, na mesma
     coluna e na mesma letra, e o campo cresce com a nota em vez de rolar. */
  const field = /** @type {HTMLTextAreaElement} */ (node('textarea', 'notebook-note-editor'));
  field.value = editor && editor.dataset.rel === note.rel ? editor.value : note.content;
  field.dataset.rel = note.rel;
  field.spellcheck = true;
  field.rows = 1;
  field.setAttribute('aria-label', t('notebook.editLabel', {title:note.title}));
  field.setAttribute('aria-describedby', 'notebook-note-edit-hint');
  editor = field;
  const grow = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight + 2}px`; };
  field.addEventListener('input', grow);
  const hint = node('span', 'notebook-note-edit-hint', t('notebook.editHint'));
  hint.id = 'notebook-note-edit-hint';
  const done = button('notebook-note-done', t('notebook.save'), () => void saveEdit(request));
  field.addEventListener('keydown', event => {
   if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void saveEdit(request); }
   else if (event.key === 'Escape' && !event.isComposing) { event.preventDefault(); event.stopPropagation(); void saveEdit(request, true); }
  });
  const actions = node('div', 'notebook-note-actions');
  actions.append(done, hint);
  const article = node('article', 'notebook-note-document is-editing');
  article.append(node('h3', 'notebook-note-title', note.title), field);
  reader.append(actions, article);
  grow();
  field.focus();
  const at = Math.min(caret, field.value.length);
  field.setSelectionRange(at, at);
  caret = field.value.length;
 }

 function stopEdit() {
  editing = false;
  editor = null;
  paintReader();
  /** @type {HTMLElement|null} */ (reader.querySelector('.notebook-note-edit'))?.focus();
 }

 /** Esc e Salvar salvam e voltam à leitura, como no Obsidian; se gravar
     falhar (a nota mudou fora), o Esc pergunta se descarta. @param {{courseId:string,rel:string}} request @param {boolean} [leaving] */
 async function saveEdit(request, leaving = false) {
  const note = documentNote, content = editor?.value ?? '';
  if (saving || !note || request.courseId !== course() || note !== documentNote) return;
  if (content === note.content) { stopEdit(); return; }
  saving = true;
  try {
   const saved = await api.courseNotesWrite({...request, content, mtime:note.mtime, revision:note.revision});
   if (note !== documentNote) return;
   documentNote = {...note, content, mtime:saved.mtime, revision:saved.revision};
   const row = entries.find(entry => entry.rel === note.rel);
   if (row) row.mtime = saved.mtime;
   entries.sort((a, b) => b.mtime - a.mtime || a.title.localeCompare(b.title));
   paintRows();
   stopEdit();
  } catch (reason) {
   report(reason);
   if (leaving && window.confirm(t('notebook.discardEdit'))) stopEdit();
  }
  finally { saving = false; }
 }

 function report(reason) { error(String(reason?.message || reason)); }

 async function select(rel, focus = false, reopening = false) {
  if (reopening || rel !== selected) {
   if (!leaveEdit()) {
    paintRows();
    if (reopening) editor?.focus();
    return;
   }
   editing = false;
   editor = null;
  } else if (editing) {
   paintRows();
   return;
  }
  refreshObsidian();
  const id = ++reading, courseId = course();
  selected = rel;
  documentNote = null;
  paintRows();
  if (focus) Array.from(rows.querySelectorAll('button')).find(row => row.dataset.rel === rel)?.focus({preventScroll:true});
  paintReader();
  if (!rel) return;
  try {
   const note = await api.courseNotesRead({courseId, rel});
   if (id !== reading || courseId !== course() || !active || !notes) return;
   documentNote = note;
   paintReader();
  } catch (reason) { if (id === reading && active && notes) report(reason); }
 }

 function sync() {
  view.hidden = !active || !notes;
  reviewView.hidden = !active || notes;
  view.classList.toggle('is-empty', !entries.length);
  paintTabs();
 }

 async function reload(preferred = '', reopening = false) {
  const id = ++opening, courseId = course();
  const draftNote = reopening ? documentNote : null;
  if (!courseId) return;
  try {
   const result = await api.courseNotesList(courseId);
   if (id !== opening || courseId !== course() || !active) return;
   entries = result.sort((a, b) => b.mtime - a.mtime || a.title.localeCompare(b.title));
   sync();
   if (notes) await select(entries.find(row => row.rel === (preferred || selected))?.rel || entries[0]?.rel || '', false,
    draftNote !== null && draftNote === documentNote);
  } catch (reason) { if (id === opening && active && notes) report(reason); }
 }

 function switchView(value, preferred = '') {
  notes = value && Boolean(course());
  localStorage.setItem(STORE, notes ? 'notes' : 'review');
  reading++;
  if (preferred) search.value = '';
  sync();
  if (notes) void reload(preferred);
 }

 function open(preferred = '') {
  active = true;
  refreshObsidian();
  const courseId = course();
  const reopening = openedCourse === courseId && documentNote !== null && dirty();
  openedCourse = courseId;
  opening++;
  reading++;
  entries = [];
  if (!reopening) {
   selected = '';
   documentNote = null;
   paintReader();
  }
  search.value = '';
  paintRows();
  notes = Boolean(openedCourse) && Boolean(preferred || localStorage.getItem(STORE) === 'notes');
  if (preferred && notes) localStorage.setItem(STORE, 'notes');
  sync();
  void reload(preferred, reopening);
 }

 return {
  attach(head, count) {
   due = count;
   const focused = segment.contains(document.activeElement) ? document.activeElement : null;
   const close = head?.querySelector('.review-close');
   if (close) {
    head.insertBefore(segment, close);
    if (focused instanceof HTMLElement) focused.focus({preventScroll:true});
   }
   paintTabs();
  },
  open,
  close() { active = false; opening++; reading++; sync(); },
  showNote: (rel) => switchView(true, rel),
  showReview: () => switchView(false),
 };
}
