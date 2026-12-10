// @ts-check
import dialogsCore from './generated/dialogsview.core.js';
import {icon} from '../icons.mjs';
import {applyIcons, build, htmlNode, renderChildren, renderInto} from './view-host.mjs';
import {paintPathField, paintPathFields, pathFieldValue, setPathFieldValue} from './settings/path-fields.mjs';

/* Aplicadores dos diálogos da Mesa (o núcleo é `core/dialogsview.bend`).
   O casco estático (`<dialog>`/`<form method=dialog>`, inputs de caminho,
   seções de aparência/avisos, corpo da ajuda) continua no `index.html`; aqui
   só se troca o que é dinâmico: linhas de matéria, o formulário do Encerrar,
   a versão da ajuda e os fatos de flag que escondem itens.

   Convenções do aplicador: ids/classes/aria/valores preservados; `on:<evento>`
   cai em `dialogsHandlers` (ou na tabela de quem chama); o IPC continua com
   quem abre/fecha o diálogo (`main.mjs`, `chat.mjs`). */

const $ = (selector) => document.querySelector(selector);
const Nil = {$: 'Nil'};
const bendList = (xs) => xs.reduceRight((tail, head) => ({$: 'Con', head, tail}), Nil);
const courseFacts = (course = {}) => ({
  $: 'SettingsCourse',
  id: String(course.id ?? ''),
  name: String(course.name ?? ''),
  path: String(course.path ?? ''),
});

/* Handlers das linhas de matéria: a pasta sai do diálogo do sistema e a
   remoção tira a linha do DOM (o `readSettingsForm` do main lê o resto). */
export const dialogsHandlers = {
  BrowseCourse: async (event) => {
    const row = event.currentTarget?.closest?.('.cfg-course');
    if (!row) return;
    const folder = await window.desk.pickFolder();
    if (folder) {
      const input = /** @type {HTMLInputElement|null} */ (row.querySelector('.cfg-path'));
      if (input) setPathFieldValue(input, folder);
    }
  },
  RemoveCourse: (event) => {
    event.currentTarget?.closest?.('.cfg-course')?.remove();
  },
};

/* ---------- end-day-dialog (main.mjs) ---------- */

/* Filhos do `#end-day-form`: rótulos, textareas (com o valor digitado) e ações.
   O `<form>` e o listener de submit são do main — re-renderizar o miolo não
   derruba nenhum dos dois. */
export function renderEndDay(where = '', next = '') {
  const form = $('#end-day-form');
  if (!form) return;
  renderChildren(form, dialogsCore.endDayChildren(String(where), String(next)), dialogsHandlers);
}

/* Depois de salvar: o formulário volta vazio (como o `value=''` antigo). */
export function clearEndDay() {
  renderEndDay('', '');
}

/* ---------- bookmark-dialog (nav.mjs) ---------- */

/* Filhos do `#bookmark-form`: título, dica (documento + página), campo do nome
   já preenchido e ações. O `<form>` e o submit são do main; o nav.mjs só abre o
   diálogo com o nome sugerido e lê o campo depois. */
export function renderBookmark(name = '', hint = '') {
  const form = $('#bookmark-form');
  if (!form) return;
  renderChildren(form, dialogsCore.bookmarkChildren(String(name), String(hint)), dialogsHandlers);
}

/* O miolo do `#review-dialog` mudou para o `review-dialog.mjs` (#desempenho):
   só o caderno o usa, e ele agora carrega sob demanda, levando junto o
   `review.core.js` (85 KiB) que estava preso à partida por este módulo. */

/* ---------- settings-dialog (main.mjs) ---------- */

/* Linhas de matéria: lista vazia vira uma linha em branco (decisão do núcleo). */
export function renderCourseRows(courses) {
  const box = $('#cfg-courses');
  if (!box) return;
  const list = bendList((Array.isArray(courses) ? courses : []).map(courseFacts));
  renderChildren(box, dialogsCore.courseList(list), dialogsHandlers);
  /* Caminho longo no campo (#753, rodada 3): sem foco, o meio cortado na
     largura do campo; o completo no title e no nome acessível, e inteiro
     de volta quando o campo ganha o foco (`settings/path-fields.mjs`). */
  paintPathFields(box);
}

/* Trocar o idioma com as Configurações abertas refaz as linhas (rótulos e
   botões vêm do núcleo) com o que já foi digitado: nada se perde. */
export function relabelCourseRows() {
  const rows = [...document.querySelectorAll('#cfg-courses .cfg-course')];
  if (!rows.length) return;
  renderCourseRows(rows.map((row) => ({
    id: row.dataset.id,
    name: /** @type {HTMLInputElement|null} */ (row.querySelector('.cfg-name'))?.value,
    /* O campo pode estar mostrando o meio cortado: a linha nova nasce do
       caminho inteiro, senão o Save grava as reticências como pasta. */
    path: pathFieldValue(/** @type {HTMLInputElement|null} */ (row.querySelector('.cfg-path'))),
  })));
}

/* O "+" de Adicionar matéria acrescenta uma linha em branco. */
export function appendCourseRow() {
  const box = $('#cfg-courses');
  if (!box) return;
  const row = build(dialogsCore.courseRow(dialogsCore.emptyCourse()), dialogsHandlers);
  box.append(row);
  const input = /** @type {HTMLInputElement|null} */ (row.querySelector('.cfg-path'));
  if (input) paintPathField(input);
  return row;
}

/* ---------- help-dialog / about-dialog (main.mjs) ---------- */

/* A versão que o aluno vê é só o número da Summa: o rótulo completo traz o
   sufixo de build (`git describe`), que fica no uso interno (backup, estado),
   nunca na tela. */
const summaVersionOf = (version) => String(version ?? '').trim().split(/\s+/)[0] || '';

/* `#help-version`: "Mesa de Estudos X.Y.Z" ou vazio. */
export function renderHelpVersion(version) {
  const el = $('#help-version');
  if (!el) return;
  renderInto(el, dialogsCore.helpVersionNode(summaVersionOf(version)));
}

/* Fatos de flag (do `desk` normalizado): esconde os itens do texto da ajuda.
   A decisão vem do núcleo (`helpChrome`); aqui só se aplica `hidden`. */
export function applyHelpFlags(flags = {}) {
  const chrome = dialogsCore.helpChrome(
    '',
    dialogsCore.helpFlags(!!flags.studyContext, !!flags.endDay, !!flags.refsToggle, flags.conferir !== false)
  );
  const hide = (selector, hidden) => {
    const el = $(selector);
    if (el) el.hidden = hidden;
  };
  hide('#help-study-li', chrome.studyHidden);
  hide('#help-endday-li', chrome.endDayHidden);
  hide('#help-refs-li', chrome.refsHidden);
  /* Conferir Xournal++: some a linha de atalho e as duas menções quando o
     a flag `conferir` desliga o recurso em qualquer plataforma. */
  hide('#help-check-row', chrome.conferirHidden);
  hide('#help-conferir-step', chrome.conferirHidden);
  hide('#help-conferir-li', chrome.conferirHidden);
}

/* Origem das atualizações (#109): fatos do host (`update-origin`) viram a
   variante do núcleo. Rodando do código (`source`) a linha não aparece, como
   antes do ticket. */
const aboutOriginFacts = (origin = {}) => {
  const kind = String(origin.kind ?? 'source');
  if (kind === 'development') return {$: 'OriginDev', worktree: !!origin.worktree, path: String(origin.path ?? '')};
  if (kind === 'unavailable') return {$: 'OriginUnavailable', path: String(origin.path ?? '')};
  if (kind === 'normal') return {$: 'OriginNormal'};
  return {$: 'OriginSource'};
};
let lastAboutOrigin = aboutOriginFacts();
function paintAboutOrigin() {
  const el = $('#about-origin');
  if (!el) return;
  el.hidden = !dialogsCore.originShown(lastAboutOrigin);
  renderChildren(el, dialogsCore.originChildren(lastAboutOrigin), dialogsHandlers);
}

/* O host manda `{kind, path, worktree}`; o núcleo decide rótulo e caminho. */
export function renderAboutOrigin(origin) {
  lastAboutOrigin = aboutOriginFacts(origin);
  paintAboutOrigin();
}

/* O lead do Sobre carrega a versão; sem versão o texto estático fica. */
export function renderAboutLead(version) {
  /* O primeiro `.help-lead` do corpo é o da versão (o outro é o do link). */
  const el = $('#about-lead');
  /* A versão chega como rótulo completo ("0.5.0 v0.5.0-63-g9dca5d3"); a linha
     mostra só o número da Summa — build é detalhe de diagnóstico, não texto
     para o aluno. */
  const text = summaVersionOf(version);
  const lead = dialogsCore.aboutLead(text);
  if (el && lead) renderInto(el, dialogsCore.aboutLeadNode(text));
  /* Troca de idioma: o main chama de novo, e a origem guardada acompanha. */
  paintAboutOrigin();
}

/* ---------- about: linha de atualização + painel de componentes ---------- */

/* A linha do updater vem do núcleo (`aboutUpdateChildren`): o estado é uma
   variante de `UpdateState` (o main.mjs mapeia o IPC) e os cliques
   (CheckUpdate / OpenLink / ApplyUpdate) caem na tabela de handlers do host. */
export function renderAboutUpdate(state, handlers = {}) {
  const box = $('#about-update');
  if (!box) return;
  delete box.dataset.updatePhase;
  renderChildren(box, dialogsCore.aboutUpdateChildren(state || {$: 'UpdateIdle'}), handlers);
  /* O selo "ok" vem do núcleo como andaime `data-icon`; aqui vira o SVG de check do app. */
  if (box.querySelector('[data-icon]')) applyIcons(box, icon);
  box.querySelector('#update-cancel')?.classList.add('btn-layer');
}

/* A ação da linha é decisão do host + núcleo: Claude Code = "Atualizar" (com
   confirmação); instalação que a Mesa não reconhece = só o comando com
   "Copiar". Com o tutor respondendo a ação fica desligada (`ToolWait`). */
function toolActionFacts(row = {}, busy = false) {
  const command = String(row.command ?? '');
  if (row.state !== 'outdated' || !command) return {$: 'ToolNone'};
  if (busy) return {$: 'ToolWait', command};
  return row.copyOnly ? {$: 'ToolCopy', command} : {$: 'ToolAsk', command};
}

/* Fatos de uma linha de componente: o estado vira a variante de
   `ComponentState`, a ação a de `ToolAction`, a execução a de `ToolRun` e os
   opcionais (dica/link) entram crus. */
const componentFacts = (row = {}, context = {}) => ({
  $: 'ComponentRow',
  id: String(row.id ?? ''),
  label: String(row.label ?? ''),
  version: String(row.version ?? ''),
  state: componentStateFacts(row),
  hint: String(row.hint ?? ''),
  link: String(row.link ?? ''),
  linkLabel: String(row.linkLabel ?? ''),
  action: toolActionFacts(row, !!context.busy),
  ahead: !!row.ahead,
  run: context.runs?.get?.(String(row.id ?? '')) ?? {$: 'RunNone'},
});
function componentStateFacts(row = {}) {
  if (row.state === 'outdated') return {$: 'CompOutdated', latest: String(row.latest ?? '')};
  if (row.state === 'warn') return {$: 'CompWarn', note: String(row.note ?? '')};
  if (row.state === 'ok') return {$: 'CompOk'};
  if (row.state === 'checking') return {$: 'CompChecking'};
  if (row.state === 'offline') return {$: 'CompOffline'};
  return {$: 'CompUnknown'};
}

/**
 * C3: painel aberto ≠ carregando vazio — as linhas nascem imediatamente com
 * "Verificando…" e a checagem real substitui no mesmo lugar. Sem `systemNode`
 * (instalador .exe, AppImage, DMG; #148) a linha do Node não nasce.
 * @param {{systemNode?: boolean}} [facts]
 * @example renderComponentChecking({systemNode: false}) // só Xournal++
 */
export function renderComponentChecking({systemNode = true} = {}) {
  renderComponentRows([
    {id: 'opencode', label: 'OpenCode', version: '', state: 'checking'},
    ...(systemNode ? [{id: 'node', label: 'Node (sistema)', version: '', state: 'checking'}] : []),
    {id: 'xournal', label: 'Xournal++', version: '', state: 'checking'},
  ]);
}

/* Painel "Componentes": OpenCode, Node e Xournal++ (a ordem é do núcleo). `context` traz o que não vem do host de arquivos: tutor ocupado. */
export function renderComponentRows(rows, handlers = {}, context = {}) {
  const box = $('#component-rows');
  if (!box) return;
  const list = bendList((Array.isArray(rows) ? rows : []).map((row) => componentFacts(row, context)));
  renderChildren(box, dialogsCore.componentRows(list), handlers);
}

/* ---------- pi-dialog / image-dialog (onda da Conversa) ---------- */

/* `#pi-dialog`: título/mensagem entram crus e o `inline` de quem chama resolve
   markdown/KaTeX (`markupInline` do chat); os campos vêm do núcleo. */
export function renderPiDialog({title = '', message = '', field = null} = {}, {inline = (s) => s, handlers = {}} = {}) {
  const titleEl = $('#dialog-title');
  const messageEl = $('#dialog-message');
  const box = $('#dialog-fields');
  if (titleEl) renderInto(titleEl, htmlNode(inline(dialogsCore.piTitle(String(title ?? '')))));
  if (messageEl) renderInto(messageEl, htmlNode(inline(dialogsCore.piMessage(String(message ?? '')))));
  if (box) renderChildren(box, dialogsCore.piFields(bendList(field ? [field] : [])), handlers);
}

/* `#image-dialog`: título pelo nome do arquivo, ações e o caminho no `dataset`
   (o mesmo `#image-dialog` + `#image-preview.src` do chat). Copiar/abrir
   continuam handlers de quem chama (clipboard/Preview são do host). */
/** @param {{file?: string, hasFile?: boolean}} [chrome] @param {Record<string, Function>} [handlers] @param {HTMLDialogElement|null} [dialog] */
export function renderImageChrome({file = '', hasFile} = {}, handlers = {}, dialog = /** @type {HTMLDialogElement|null} */ ($('#image-dialog'))) {
  const title = dialog?.querySelector('#image-title');
  const actions = dialog?.querySelector('.dialog-actions');
  const path = String(file ?? '');
  if (title) renderInto(title, dialogsCore.imageTitleNode(path));
  if (actions) renderChildren(actions, dialogsCore.imageActions(hasFile ?? !!path), handlers);
  if (dialog) dialog.dataset.path = path;
}
