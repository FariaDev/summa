// @ts-check
import {markup, ensureMath, hydrateMathIn} from './markdown.mjs';
import {installMessageLinks} from './chat/message-links.mjs';
import {addComposerText, composerField} from './composer/composer-field.mjs';
import {formatDate, t, LANGUAGE_EVENT} from './ui-text.mjs';
import stateCore from './generated/state.core.js';
import {hasMod} from './shortcut-mod.mjs';
import {platformKeyText} from './platform-key-text.mjs';
import {icon} from '../icons.mjs';

const STORE = 'mesa.notebookView';
/** Preenche a caixa de mensagem sem enviar. @param {string} text
 * @example draftNoteQuestion('Help with induction');
 */
export function draftNoteQuestion(text) {
 const prompt = composerField();
 if (!prompt) return;
 addComposerText(text);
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
 * @param {{course:()=>string, api:any, ask:(text:string)=>void, review:(note:any)=>void, error:(text:string)=>void, shown:()=>void}} deps `shown`: o item do dia, a lista inteira ou os erros entraram na tela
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

export function createNotebookNotes({course, api, ask, review, error, shown}) {
 const view = document.createElement('div');
 const reviewView = /** @type {HTMLElement} */ (document.querySelector('#review-view'));
 view.id = 'notebook-notes';
 view.hidden = true;
 reviewView.after(view);
 const list = node('div', 'notebook-notes-list');
 const search = node('input', 'notebook-notes-search');
 const rows = node('div', 'notebook-notes-rows');
 const fresh = button('notebook-note-new', '', () => startNew());
 const freshEmpty = button('notebook-note-new', '', () => startNew());
 /** O nome da nota que ainda não existe. */
 const naming = node('input', 'notebook-note-name');
 naming.hidden = true;
 const reader = node('div', 'notebook-notes-reader');
 const segment = node('div', 'notebook-segment');
 /** As vistas do Caderno: o item do dia, a lista inteira, os erros e as notas. */
 const VIEWS = ['review', 'all', 'errors', 'notes'];
 const tabs = VIEWS.map((id) => Object.assign(button('', '', () => switchView(id)), {role:'tab'}));
 const empty = node('p', 'notebook-notes-empty');
 let active = false, notes = false, all = false, errors = false, opening = 0, reading = 0, selected = '', openedCourse = '';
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
 /** Texto que não deu para gravar, por matéria e nota. @type {Map<string, string>} */
 const kept = new Map();
 const dirty = () => editing && !!editor && editor.value !== documentNote?.content;
 const leaveEdit = () => !dirty() || window.confirm(t('notebook.discardEdit'));
 search.type = 'search';
 segment.setAttribute('role', 'tablist');
 segment.append(...tabs);
 segment.addEventListener('keydown', event => {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  const at = tabs.findIndex(tab => tab === event.target);
  if (!step || at < 0) return;
  event.preventDefault();
  const next = tabs[(at + step + tabs.length) % tabs.length];
  next.click();
  next.focus();
 });
 document.querySelector('#review-bar')?.prepend(segment);
 list.append(search, fresh, naming, rows);
 /* A medida é a da folha, não a da janela: `view` é o contêiner, `body` a grade. */
 const body = node('div', 'notebook-notes-body');
 body.append(list, reader);
 view.append(body, empty);
 search.addEventListener('input', paintRows);
 naming.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.key === 'Enter') { event.preventDefault(); void createNote(); }
  else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); endNew(); (entries.length ? fresh : freshEmpty).focus(); }
 });
 naming.addEventListener('blur', () => { if (!naming.value.trim()) endNew(); });
 window.addEventListener(LANGUAGE_EVENT, () => { paintTabs(); paintRows(); paintReader(); });
 window.addEventListener('desk-workspace', () => {
  if (openedCourse === course()) return;
  void keepEdit();
  if (active) open();
 });
 api.onSaveFlush?.(keepEdit);

 const shownView = () => (notes ? 'notes' : all ? 'all' : errors ? 'errors' : 'review');

 function paintTabs() {
  const here = shownView();
  segment.setAttribute('aria-label', t('tabs.review'));
  tabs.forEach((tab, at) => {
   tab.textContent = tab.dataset.label = t(`notebook.${VIEWS[at]}`);
   tab.setAttribute('aria-selected', String(VIEWS[at] === here));
   tab.tabIndex = VIEWS[at] === here ? 0 : -1;
  });
  search.placeholder = t('notebook.search');
  search.setAttribute('aria-label', search.placeholder);
  for (const el of [fresh, freshEmpty]) {
   el.innerHTML = icon('plus');
   el.append(t('notebook.new'));
  }
  naming.placeholder = t('notebook.newName');
  naming.setAttribute('aria-label', naming.placeholder);
  empty.replaceChildren(Object.assign(document.createElement('strong'), {textContent: t('notebook.emptyTitle')}), t('notebook.empty'), freshEmpty);
  /* Livre não tem matéria: nem notas, nem erros. */
  tabs[2].hidden = tabs[3].hidden = !course();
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
   item.append(node('span', 'notebook-note-label', row.title), node('span', 'notebook-note-date', formatDate(row.mtime, {day:'numeric', month:'short', ...(new Date(row.mtime).getFullYear() === start.getFullYear() ? {} : {year:'numeric'})})));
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
  /* A nota costuma começar pelo próprio título, que já está em cima. */
  const first = body.firstElementChild;
  if (first?.tagName === 'H1' && foldNoteSearch(first.textContent || '').trim() === foldNoteSearch(note.title).trim()) first.remove();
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
  const hint = node('span', 'notebook-note-edit-hint', platformKeyText(t('notebook.editHint')));
  hint.id = 'notebook-note-edit-hint';
  const done = button('notebook-note-done', t('notebook.save'), () => void saveEdit(request));
  field.addEventListener('keydown', event => {
   if (hasMod(event) && event.key.toLowerCase() === 's') { event.preventDefault(); void saveEdit(request); }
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

 /** Trocar de matéria ou fechar a janela grava a edição em curso, como o Esc.
     Se a nota mudou fora, o texto fica guardado e volta quando ela for aberta. */
 async function keepEdit() {
  const note = documentNote, content = editor?.value ?? '';
  if (saving || !note || !dirty()) return;
  const request = {courseId:openedCourse, rel:note.rel}, key = `${openedCourse}\n${note.rel}`;
  kept.set(key, content);
  saving = true;
  try {
   const saved = await api.courseNotesWrite({...request, content, mtime:note.mtime, revision:note.revision});
   kept.delete(key);
   if (note === documentNote) documentNote = {...note, content, mtime:saved.mtime, revision:saved.revision};
  } catch (reason) { report(reason); }
  finally { saving = false; }
 }

 function report(reason) { error(String(reason?.message || reason)); }

 async function select(rel, focus = false, reopening = false) {
  /* Voltar ao Caderno com a mesma nota em edição não pergunta nada: ela continua aberta. */
  if (rel !== selected) {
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
   const key = `${courseId}\n${rel}`, draft = kept.get(key);
   kept.delete(key);
   if (draft !== undefined && draft !== note.content) { caret = draft.length; editing = true; }
   paintReader();
   if (editing && editor && draft !== undefined) { editor.value = draft; editor.dispatchEvent(new Event('input')); }
  } catch (reason) { if (id === reading && active && notes) report(reason); }
 }

 function startNew() {
  if (!leaveEdit()) return;
  naming.hidden = false;
  fresh.hidden = true;
  view.classList.remove('is-empty');
  naming.focus();
 }

 function endNew() {
  naming.hidden = true;
  naming.value = '';
  fresh.hidden = false;
  view.classList.toggle('is-empty', !entries.length);
 }

 /** Cria o arquivo já com o nome e abre a nota para escrever. */
 async function createNote() {
  const title = naming.value.trim(), courseId = course();
  if (!title || saving) return;
  saving = true;
  try {
   const {rel} = await api.courseNotesCreate({courseId, title});
   if (courseId !== course() || !active || !notes) return;
   /* O que estava em edição já teve a pergunta no `startNew`. */
   editing = false;
   editor = null;
   endNew();
   search.value = '';
   await reload(rel);
   const note = documentNote;
   if (!note || note.rel !== rel) return;
   caret = note.content.length;
   editing = true;
   paintReader();
  } catch (reason) { report(reason); }
  finally { saving = false; }
 }

 function sync() {
  view.hidden = !active || !notes;
  reviewView.hidden = !active || notes;
  view.classList.toggle('is-empty', !entries.length && naming.hidden);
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

 /** @param {string} view @param {string} [preferred] a nota a abrir */
 function switchView(view, preferred = '') {
  notes = view === 'notes' && Boolean(course());
  all = view === 'all';
  errors = view === 'errors' && Boolean(course());
  localStorage.setItem(STORE, notes ? 'notes' : 'review');
  reading++;
  if (preferred) search.value = '';
  sync();
  if (notes) void reload(preferred);
  else shown();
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
   editing = false;
   editor = null;
   documentNote = null;
   paintReader();
  }
  search.value = '';
  endNew();
  paintRows();
  all = errors = false;
  notes = Boolean(openedCourse) && Boolean(preferred || localStorage.getItem(STORE) === 'notes');
  if (preferred && notes) localStorage.setItem(STORE, 'notes');
  sync();
  void reload(preferred, reopening);
 }

 return {
  open,
  close() { active = false; opening++; reading++; sync(); },
  showNote: (rel) => switchView('notes', rel),
  showReview: () => switchView('review'),
  showAll: () => switchView('all'),
  showErrors: () => switchView('errors'),
  all: () => all,
  shownView,
 };
}
