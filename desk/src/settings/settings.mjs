// @ts-check
import settingsCore from '../generated/settingsview.core.js';
import {appendCourseRow, renderPiDialog} from '../dialogs.mjs';
import {build, childrenOf, preserveFocus, renderChildren, renderInto} from '../view-host.mjs';
import {LANGUAGE_EVENT, t} from '../ui-text.mjs';
import {mountSettingsChrome} from './settings-chrome.mjs';
import {initPathFields, paintPathFields, pathFieldValue} from './path-fields.mjs';
import {clearSettingsFilter, filterSettingsSection, matchingSettingsSections} from './settings-search.mjs';

/* Aplicador das Configurações com seções na lateral (ticket #20). O núcleo é
   `core/settingsview.bend`: quais são as seções, a árvore da navegação, a
   validação das matérias e o aviso de erro. Aqui só se cola no DOM: mostrar a
   seção certa, entregar as linhas lidas como fatos, pôr o aviso ao lado do
   campo e levar o foco até ele. Ler/gravar o `config.json` continua no main. */

const $ = (selector) => document.querySelector(selector);
const bendList = (xs) => xs.reduceRight((tail, head) => ({$: 'Con', head, tail}), {$: 'Nil'});

let current = settingsCore.firstSection();
/* Fatos do rodapé (#42): o tutor está respondendo e há mudança pendente. O
   texto e a trava do Salvar são do núcleo (`footerHintFor`/`saveBlocked`). */
let footer = {busy: false, dirty: false};
/* Fonte viva do dirty (o main a registra): mutador por programa grava o campo
   sem evento nenhum — o `BrowseCourse`, o `#cfg-vault-browse` — e o cache de
   `footer.dirty` ficaria velho até o próximo input/clique (#624 revisão).
   Cada pintura relê a fonte, então nenhum mutador futuro precisa lembrar de
   sincronizar o rodapé. */
/** @type {(() => boolean) | null} */
let dirtyNow = null;

const HANDLERS = {
  SelectSection: (event) => showSection(event.currentTarget?.dataset?.sec, {focus: true}),
};

function renderNav(focus) {
  const tabs = $('#settings-tabs');
  if (!tabs) return;
  preserveFocus(tabs, () => renderChildren(tabs, settingsCore.navChildren(current), HANDLERS));
  if (focus) tabs.querySelector('[aria-current="page"]')?.focus();
}

/* Mostra uma seção e esconde as outras. Seção desconhecida cai em Matérias
   (decisão do núcleo). Trocar de seção nunca salva nem descarta nada: os campos
   das seções escondidas continuam no DOM com o que foi digitado. */
/** @param {any} id @param {{focus?: boolean}} [options] */
export function showSection(id, {focus = false} = {}) {
  current = settingsCore.activeSection(String(id ?? ''));
  const body = $('#settings-body');
  if (body) {
    for (const pane of body.querySelectorAll(':scope > [data-sec]')) {
      pane.hidden = pane.dataset.sec !== current;
    }
    body.scrollTop = 0;
    /* A seção recém-visível tem largura de novo: repinta os caminhos nela
       (encurtado quando não cabe) já no tamanho certo. */
    paintPathFields(body);
  }
  renderNav(focus);
  paintFooter();
  paintSearch();
  return current;
}

/* ---------- busca ---------- */

/* A busca da lateral filtra as linhas da seção aberta; se o termo só casa
   noutra seção, a Mesa troca para a primeira que tem resultado. A pintura é
   feita de novo a cada `showSection` porque a lateral é re-renderizada pelo
   núcleo, e com ela os botões escondidos. */
function paintSearch() {
  const body = $('#settings-body');
  const input = $('#settings-search');
  if (!body || !input) return;
  const query = input.value.trim();
  const buttons = [...document.querySelectorAll('#settings-tabs [data-sec]')];
  const empty = $('#settings-search-empty');
  if (!query) {
    for (const section of body.querySelectorAll(':scope > [data-sec]')) {
      clearSettingsFilter(section);
      section.hidden = section.dataset.sec !== current;
    }
    for (const button of buttons) button.hidden = false;
    if (empty) empty.hidden = true;
    return;
  }
  const matches = new Set(matchingSettingsSections(body, query));
  for (const button of buttons) button.hidden = !matches.has(button.dataset.sec ?? '');
  if (empty) empty.hidden = matches.size > 0;
  if (!matches.size) {
    for (const section of body.querySelectorAll(':scope > [data-sec]')) section.hidden = true;
    return;
  }
  if (!matches.has(current)) {
    showSection([...matches][0]);
    return;
  }
  for (const section of body.querySelectorAll(':scope > [data-sec]')) {
    section.hidden = section.dataset.sec !== current;
    if (section.dataset.sec === current) filterSettingsSection(section, query);
    else clearSettingsFilter(section);
  }
}

function resetSearch() {
  const input = $('#settings-search');
  if (input) input.value = '';
  paintSearch();
}

/** A pendência viva, quando o main registrou a fonte; senão, o último fato. */
function currentDirty() {
  return dirtyNow ? !!dirtyNow() : footer.dirty;
}

function paintFooter() {
  const dirty = currentDirty();
  const hint = $('#settings-hint');
  if (hint) renderInto(hint, settingsCore.footerHintForNode(current, footer.busy, dirty));
  const blocked = settingsCore.saveBlocked(footer.busy, dirty);
  hint?.classList.toggle('waiting', blocked);
  const save = $('#settings-save');
  if (save) save.disabled = blocked;
  /* Seção ao vivo sem mudança pendente (#624): Salvar/Cancelar somem — o
     núcleo decide (`showsSaveActions`); com mudança pendente o par volta. */
  const showActions = settingsCore.showsSaveActions(current, dirty);
  const cancel = $('#settings-dialog .settings-actions button[value="cancel"]');
  if (cancel) cancel.hidden = !showActions;
  if (save) save.hidden = !showActions;
}

/* O host avisa quando o tutor começa/termina a resposta e quando a pessoa
   mexe num campo; o rodapé e o Salvar acompanham na hora. */
/** @param {{busy?: any, dirty?: any}} [options] */
export function setSettingsFooter({busy = footer.busy, dirty = footer.dirty} = {}) {
  footer = {busy: !!busy, dirty: !!dirty};
  paintFooter();
}

export function saveBlockedNow() {
  return settingsCore.saveBlocked(footer.busy, currentDirty());
}

/* O main registra como reler a pendência viva na hora (comparar o formulário
   com a base da abertura). Sem fonte, vale o último fato do `setSettingsFooter`. */
/** @param {() => boolean} fn */
export function setSettingsDirtyNow(fn) {
  dirtyNow = typeof fn === 'function' ? fn : null;
}

/* Erro de salvar (o main recusou) aparece DENTRO do diálogo, ao lado do Salvar
   — nunca num aviso que ficaria atrás do modal. */
export function showSaveError(message) {
  const box = $('#settings-error');
  if (!box) return;
  box.textContent = String(message || '');
  box.hidden = !message;
  const hint = $('#settings-hint');
  if (hint) hint.hidden = !!message;
}

/* Abertura do diálogo: sempre em Matérias (ou na seção pedida) e sem avisos
   de uma tentativa anterior. */
/** @param {{section?: string}} [options] */
export function prepareSettings({section = ''} = {}) {
  clearErrors();
  showSaveError('');
  resetSearch();
  showSection(section || settingsCore.firstSection());
}

/* ---------- validação das matérias ---------- */

function courseRows() {
  return [...document.querySelectorAll('#cfg-courses .cfg-course')];
}

function rowFacts(rows) {
  return bendList(rows.map((row) => ({
    $: 'SettingsRow',
    id: String(row.dataset.id ?? ''),
    name: row.querySelector('.cfg-name')?.value ?? '',
    /* O campo pode estar mostrando o meio cortado: os fatos são o caminho
       inteiro (`pathFieldValue`), senão a validação julga as reticências. */
    path: pathFieldValue(/** @type {HTMLInputElement|null} */ (row.querySelector('.cfg-path'))),
  })));
}

/* Tira o aviso de uma linha (o parágrafo logo abaixo e as marcas do campo). */
function clearRowError(row) {
  const note = row.nextElementSibling;
  if (note?.classList.contains('cfg-error')) note.remove();
  row.classList.remove('has-error');
  for (const field of row.querySelectorAll('[aria-invalid]')) {
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
  }
}

export function clearErrors() {
  for (const row of courseRows()) clearRowError(row);
  for (const note of document.querySelectorAll('#cfg-courses .cfg-error')) note.remove();
}

/* `true` = pode salvar. Com erro: o aviso aparece ao lado do campo, a seção do
   primeiro erro abre e o foco vai para o campo. */
export function validateSettings() {
  clearErrors();
  resetSearch();
  const rows = courseRows();
  const facts = rowFacts(rows);
  const list = settingsCore.settingsIssues(facts);
  const issues = childrenOf(list);
  if (!issues.length) return true;
  /** @type {HTMLElement | null} */
  let first = null;
  for (const issue of issues) {
    const row = rows[Number(issue.row)];
    if (!row) continue;
    const field = row.querySelector(issue.field === 'name' ? '.cfg-name' : '.cfg-path');
    const id = `course-${Number(issue.row)}`;
    row.classList.add('has-error');
    if (field instanceof HTMLElement) {
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', settingsCore.errorId(id));
      first ||= field;
    }
    row.after(build(settingsCore.errorNode(id, String(issue.message))));
  }
  showSection(settingsCore.issueSection(list));
  first?.focus();
  return false;
}

/* ---------- ligação ---------- */

export function initSettings() {
  initPathFields();
  mountSettingsChrome(document);
  $('#settings-search')?.addEventListener('input', paintSearch);
  $('#cfg-add-course')?.addEventListener('click', () => {
    resetSearch();
    appendCourseRow()?.querySelector('.cfg-name')?.focus();
  });
  /* Enter na busca não é Salvar: o form fecharia como cancelar (ou o main
     salvaria o campo), então a tecla para aqui. */
  $('#settings-search')?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
  });
  /* Densidade e avisos redesenham as próprias linhas ao mudar; re-vestir
     mantém o interruptor e a descrição no formato do r2 depois do render.
     O `wrapSelects` do re-vestir move o select focado para dentro da casca e
     o blur perdia o foco (hunt-shell); o `preserveFocus` devolve pelo id. */
  const form = $('#settings-form');
  const refreshChrome = () => {
    if (form) preserveFocus(form, () => mountSettingsChrome(document));
  };
  form?.addEventListener('change', () => {
    refreshChrome();
    paintSearch();
  });
  /* A Densidade redesenha o próprio `label` quando o diálogo abre; vestir de
     novo aqui garante que a linha e o seletor continuem no formato do r2. */
  $('#settings-dialog')?.addEventListener('toggle', (event) => {
    if (/** @type {HTMLDialogElement} */ (event.target).open) {
      mountSettingsChrome(document);
      /* Abrir dá largura aos campos: repinta os caminhos no tamanho real. */
      paintPathFields(document);
    }
  });
  const tabs = $('#settings-tabs');
  tabs?.addEventListener('keydown', (event) => {
    const visible = [...tabs.querySelectorAll('button[data-sec]:not([hidden])')];
    const index = visible.findIndex((button) => button === event.target);
    if (index < 0) return;
    const next = visible[(index + 1) % visible.length];
    const previous = visible[(index + visible.length - 1) % visible.length];
    const target = {
      ArrowDown: next,
      ArrowRight: next,
      ArrowUp: previous,
      ArrowLeft: previous,
      Home: visible[0],
      End: visible.at(-1),
    }[event.key];
    if (!(target instanceof HTMLButtonElement)) return;
    event.preventDefault();
    showSection(target.dataset.sec, {focus: true});
  });
  const courses = $('#cfg-courses');
  /* Corrigir o campo tira o aviso; remover/escolher pasta numa linha também
     (o clique em botão, não o clique para posicionar o cursor). */
  courses?.addEventListener('input', (event) => {
    const row = event.target?.closest?.('.cfg-course');
    if (row) clearRowError(row);
    const pathInput = /** @type {HTMLInputElement|null} */ (event.target?.closest?.('.cfg-path'));
    if (pathInput) pathInput.title = pathFieldValue(pathInput);
  });
  courses?.addEventListener('click', (event) => {
    if (event.target?.closest?.('button')) clearErrors();
  });
  $('#settings-dialog')?.addEventListener('close', clearErrors);
  /* #667: Esc (o evento `cancel` do <dialog>) com mudança pendente pergunta
     antes de descartar, no `#pi-dialog` que o app já usa para perguntar ao
     aluno (`chat-dialogs.mjs`) — nenhum controle novo. Com um pedido do tutor
     já aberto nele, a pergunta sai de cena e o Esc só segura a tela (nada se
     perde). Recusada a pergunta, o diálogo segue aberto com a edição; sem
     pendência, o Esc fecha como sempre. O Cancelar do rodapé continua sendo
     a saída explícita. */
  const settingsDialog = /** @type {HTMLDialogElement | null} */ ($('#settings-dialog'));
  let discardAskOpen = false;
  function askDiscardChanges() {
    const dialog = /** @type {HTMLDialogElement | null} */ ($('#pi-dialog'));
    if (!dialog || dialog.open || discardAskOpen) return Promise.resolve(false);
    renderPiDialog({title: t('settings.discardConfirm'), message: t('settings.discardBody')});
    const okButton = /** @type {HTMLButtonElement | null} */ (dialog.querySelector('#dialog-ok'));
    if (okButton) okButton.textContent = t('settings.discard');
    dialog.returnValue = '';
    discardAskOpen = true;
    const asked = new Promise((resolve) => {
      /* O `close` vai para a fila: se outro diálogo reabrir este elemento
         antes dele, `returnValue` já é o do próximo — que lê como recusa,
         o lado seguro (a tela não fecha sem resposta desta pergunta). */
      const onClose = () => {
        dialog.removeEventListener('close', onClose);
        discardAskOpen = false;
        resolve(dialog.returnValue === 'ok');
      };
      dialog.addEventListener('close', onClose);
    });
    dialog.showModal();
    /* O foco cai em Cancelar: um Enter de reflexo não descarta a edição. */
    dialog.querySelector('button[value="cancel"]')?.focus();
    return asked;
  }
  settingsDialog?.addEventListener('cancel', (event) => {
    if (!currentDirty()) return;
    event.preventDefault();
    askDiscardChanges().then((discard) => {
      if (discard) settingsDialog?.close('cancel');
    });
  });
  // A navegação e o rodapé são árvores do núcleo: trocar o idioma as refaz na hora (#41).
  window.addEventListener(LANGUAGE_EVENT, () => {
    refreshChrome();
    renderNav(false);
    paintFooter();
    paintSearch();
  });
}
