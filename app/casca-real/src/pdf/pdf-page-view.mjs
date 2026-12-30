// @ts-check
/* Moldura do leitor de PDF em JS (#720, ADR 0003): elemento, classe, role,
   tabindex, aria-label, ordem de nós e texto de rótulo moram aqui, com a
   mesma árvore que o núcleo Bend montava (pinada por
   `desk/tests/pdfpageview-caracterizacao.test.mjs`). No Bend
   (`core/pdfpageview.bend`) ficam só as regras que custariam algo ao aluno:
   rotação, numeração impressa e os segmentos de destaque como dado.
   Os rótulos saem como mensagem do catálogo (`i18n.mjs#message`, mesmo fio
   do `core/msg.bend`): o `build` do view-host traduz e guarda a origem para
   a troca de idioma, como antes.
   Contrato do smoke (tags/classes/attrs 1:1 com o Electron):
     section.pdf-panel > .pdf-title (select.pdf-select escondido, .pdf-name, .back, .prev,
     .pager, .next, .find-toggle, .marks, .more) + .pdf-stage (.pdf-viewport)
     + form.pdf-find + .pdf-nav-pop (.page-number, .pdf-outline)
     + .pdf-marks-pop + .pdf-more-pop
     .pdf-viewport > .pdf-document > .pdf-page[data-page][style]
     span > i.pdf-hl (destaque da busca) */
import pdfView from '../generated/pdfview.core.js';
import readerSheet from '../generated/readersheet.core.js';
import {message, parseMessage} from '../i18n.mjs';
import {childrenOf} from '../view-host.mjs';

/* ---------- nós crus no formato do view-host (`build`/`renderChildren`) ---------- */

const listOf = (items) => items.reduceRight((tail, head) => ({$: 'Con', head, tail}), {$: 'Nil'});
const viewText = (text) => ({$: 'ViewText', text: String(text ?? '')});
const viewEl = (tag, attrs, kids) => ({$: 'ViewEl', tag, attrs: listOf(attrs), kids: listOf(kids)});
const attr = (name, value) => ({$: 'ViewAttr', name, value: String(value ?? '')});
const classAttr = (value) => attr('class', value);
const ariaAttr = (name, value) => attr(`aria-${name}`, value);
const dataAttr = (name, value) => attr(`data-${name}`, value);
const boolAttr = (name, on) => attr(name, on ? 'true' : 'false');
const onAttr = (event, handler) => attr(`on:${event}`, handler);
const iconBtnAttrs = (cls, iconName, aria) => [classAttr(`${cls} icon-btn`), ariaAttr('label', aria), dataAttr('icon', iconName)];

/* ---------- rótulos (mensagem do catálogo, no fio do núcleo) ----------
   Cada export devolve a mensagem no fio (`message()`), para o `build`
   traduzir na hora e a troca de idioma repintar sem remontar o leitor. */

/** @param {string} label nome acessível do `<select>` do material. @example documentAria('Enunciado') */
export const documentAria = (label) => message('pdf.view.docAria', {label});
/** @param {string} label nome acessível da busca do leitor (botão e campo). @example findAria('Enunciado') */
export const findAria = (label) => message('pdf.view.findAria', {label});
/** @param {string} label nome acessível do botão e do menu "Mais opções". @example moreAria('Enunciado') */
export const moreAria = (label) => message('pdf.view.moreAria', {label});
/** Nome acessível do menu que troca o PDF da folha. @example filesAria() // PDFs abertos */
export const filesAria = () => message('pdf.view.filesAria');
/** Posição real do pager e do campo de página, nunca só o rótulo (#90).
 * @param {number} page @param {number} total @example pageAria(2, 5) // Página 2 de 5 */
export const pageAria = (page, total) => message('pdf.view.pageAria', {page: String(page), total: String(total)});
/** @param {string} label @param {number} rotation orientação corrente do leitor. @example rotateAria('Enunciado', 90) */
export const rotateAria = (label, rotation) => message('pdf.view.rotateAria', {label, deg: String(rotation)});
/** @param {number} rotation orientação nova, para o aviso do giro. @example rotateToast(180) // Orientação: 180° */
export const rotateToast = (rotation) => message('pdf.view.rotateToast', {deg: String(rotation)});
/* Rótulos do Voltar e do Sumário: as chaves são as do `core/pdfnav.bend`,
   mas por `message()` direto — importar o artefato do pdfnav puxaria o
   grafo de navegação para a partida (`measure-boot.test.mjs`). */
/** @param {string} label nome acessível do botão Voltar. @example navBackAria('Enunciado') */
export const navBackAria = (label) => message('pdf.nav.backAria', {label});
/** @param {string} label nome acessível do menu de página e sumário. @example navAria('Enunciado') */
export const navAria = (label) => message('pdf.nav.ariaOf', {label});
/** @param {string} label nome acessível do menu de marcas. @example marksAria('Enunciado') */
export const marksAria = (label) => message('pdf.marks.ariaOf', {label});
/** @param {string} label nome acessível do grupo de controles da folha. @example controlsAria('Enunciado') */
export const controlsAria = (label) => message('pdf.view.controls', {label});
/** @param {number} page @param {boolean} marked o item que marca a página. @example markText(3, true) */
export const markText = (page, marked) => message(marked ? 'pdf.marks.marked' : 'pdf.marks.mark', {page: String(page)});
const navBackTitle = () => message('pdf.nav.backTitle');
/** @example emptyOptionLabel() // Nenhum material */
export const emptyOptionLabel = () => message('pdf.view.empty');
const openOptionLabel = () => message('pdf.view.open');
const findPlaceholder = () => message('pdf.view.findPlaceholder');
const findTitle = () => message('pdf.view.findTitle');
const shotTitle = () => message('pdf.view.shot');
const outAria = () => message('pdf.view.zoomOut');
const inAria = () => message('pdf.view.zoomIn');
const fitTitle = () => message('pdf.view.fit');
const invertTitle = () => message('pdf.view.invertTitle');
const dividerAria = () => message('pdf.view.divider');
const moreTitle = () => message('pdf.view.more');
const zoomRowLabel = () => message('pdf.view.zoom');
const shotMenuLabel = () => message('pdf.view.shotMenu');
const invertMenuLabel = () => message('pdf.view.invert');
const rotateTitle = (rotation) => message('pdf.view.rotateTitle', {deg: String(rotation)});

/** Motivo do erro de abertura, trimado e cortado a 56 caracteres (#90).
 * @param {string} reason
 * @example failReason('  Invalid PDF structure.  ') // 'Invalid PDF structure.' */
export function failReason(reason) {
  return [...String(reason ?? '').trim()].slice(0, 56).join('');
}

/** Frase do erro de abertura com o motivo curto (cabe em 80 caracteres).
 * Motivo já classificado (mensagem do catálogo) passa adiante como está;
 * texto comum segue o embrulho antigo.
 * @param {string} reason */
export const failText = (reason) => (parseMessage(String(reason ?? '')) ? reason : message('pdf.view.failed', {reason: failReason(reason)}));

/** Classe da falha de abertura pelo nome/mensagem do erro (#falhas, cenário 4):
 * senha, arquivo que sumiu (ENOENT do IPC de leitura), PDF inválido ou vazio
 * do pdf.js, ou o resto. O cru nunca é a classe: ele vai para o log.
 * @param {unknown} error
 * @returns {'password' | 'missing' | 'invalid' | 'unknown'}
 * @example pdfFailKind(new Error("ENOENT: … stat '/x/a.pdf'")) // 'missing' */
export function pdfFailKind(error) {
  const name = String(/** @type {{name?: unknown}} */ (error)?.name ?? '');
  const msg = error instanceof Error ? error.message : String(error ?? '');
  if (name === 'PasswordException' || /password/i.test(msg)) return 'password';
  if (/ENOENT|no such file/i.test(msg)) return 'missing';
  if (/InvalidPDF|MissingPDF/i.test(name) || /invalid pdf|pdf header/i.test(msg)) return 'invalid';
  return 'unknown';
}

const FAIL_KIND_KEY = {password: 'pdf.view.failedPassword', missing: 'pdf.view.failedMissing', invalid: 'pdf.view.failedInvalid', unknown: 'pdf.view.failedGeneric'};

/** Frase do catálogo para a falha de abertura: o que aconteceu e o que fazer
 * (abrir outro material), sem o erro cru do pdf.js/Node na tela.
 * @param {unknown} error
 * @example ptText(pdfFailText(new Error('No password given'))) // 'PDF protegido por senha. …' */
export function pdfFailText(error) {
  return message(FAIL_KIND_KEY[pdfFailKind(error)]);
}

/** Renderização cancelada (página trocada, zoom) não é erro: segue muda.
 * @param {unknown} error */
function isRenderCancelled(error) {
  return String(/** @type {{name?: unknown}} */ (error)?.name ?? '') === 'RenderingCancelledException';
}

/** Frase do catálogo para a falha ao preparar o documento (#falhas item 3):
 * a saída sem o erro cru; `null` quando a renderização foi cancelada.
 * @param {unknown} error
 * @example ptText(prepareFailText(new Error('Page dictionary…'))) // 'Não consegui preparar…' */
export function prepareFailText(error) {
  return isRenderCancelled(error) ? null : message('pdf.err.prepare');
}

/** Frase do catálogo para a falha ao renderizar uma página (#falhas item 3).
 * @param {unknown} error
 * @param {number} page página 1-based que quebrou
 * @example ptText(renderFailText(new Error('boom'), 12)) // 'Não consegui mostrar a página 12…' */
export function renderFailText(error, page) {
  return isRenderCancelled(error) ? null : message('pdf.err.render', {page: String(page)});
}
const failOpenText = () => message('pdf.view.failedOpen');
const failOpenAria = () => message('pdf.view.failedOpenAria');

/* ---------- numeração impressa: rótulos do controle ----------
   O modo (automático, ajuste assinado ou rótulos do próprio PDF) e o
   rótulo da página atual são cada um uma mensagem; o host os traduz e
   junta com " · " (um núcleo não concatena mensagens, #41). O offset
   chega no formato do artefato (`OffsetAuto`/`OffsetValue`), o mesmo
   fato que alimenta `printedLabel`/`resolvePrinted` no núcleo. */

const printedInputPlaceholder = () => message('pdf.printed.placeholder');
export const printedInputAria = (label) => message('pdf.printed.inputAria', {label});
const printedGoLabel = () => message('pdf.printed.go');
export const printedToggleAria = (label) => message('pdf.printed.toggleAria', {label});
const printedOffsetFieldLabel = () => message('pdf.printed.offset');
export const printedOffsetTitle = () => message('pdf.printed.offsetTitle');
export const printedOffsetInputAria = (label) => message('pdf.printed.offsetAria', {label});
const printedOffsetSaveLabel = () => message('pdf.printed.save');
const printedOffsetAutoLabel = () => message('pdf.printed.auto');
const printedAutoLabel = () => message('pdf.printed.noAdjust');
export const printedOwnHint = () => message('pdf.printed.ownHint');
export const printedNoApiHint = () => message('pdf.printed.noApi');
export const printedInvalidText = () => message('pdf.printed.invalid');
export const printedNotFoundText = () => message('pdf.printed.notFound');
export const printedBadOffsetText = () => message('pdf.printed.badOffset');
export const printedFoundText = (text, page) => message('pdf.printed.found', {text, page: String(page)});

/** Modo do ajuste como frase: rótulos do PDF vencem; senão o sinal do offset.
 * @param {boolean} own @param {{$: string, negative?: boolean, magnitude?: number}} offset
 * @example printedStatusText(false, {$: 'OffsetValue', negative: true, magnitude: 3}) */
export function printedStatusText(own, offset) {
  if (own) return message('pdf.printed.own');
  if (offset?.$ !== 'OffsetValue') return printedAutoLabel();
  return offset.negative
    ? message('pdf.printed.minus', {n: String(offset.magnitude)})
    : message('pdf.printed.plus', {n: String(offset.magnitude)});
}

/** @param {string} label rótulo impresso da página atual ("" = sem número visível) */
export const printedCurrentText = (label) => (label
  ? message('pdf.printed.current', {label})
  : message('pdf.printed.noLabel'));

/** @param {{$: string, negative?: boolean, magnitude?: number}} offset */
export function printedSavedOffsetText(offset) {
  if (offset?.$ !== 'OffsetValue') return message('pdf.printed.savedAuto');
  return offset.negative
    ? message('pdf.printed.savedMinus', {n: String(offset.magnitude)})
    : message('pdf.printed.savedPlus', {n: String(offset.magnitude)});
}

export const dropHintText = (label) => message('pdf.drop.hint', {label});
export const dropOpeningText = () => message('pdf.drop.opening');
export const dropOpenedText = (name, label) => message('pdf.drop.opened', {name, label});
export const dropUnavailableText = () => message('pdf.drop.unavailable');
export const dropInvalidText = () => message('pdf.drop.invalid');

/* ---------- select da biblioteca ---------- */

const optionNode = (option, path) => viewEl('option', [
  attr('value', option.path),
  ...(String(option.path) === String(path) ? [attr('selected', '')] : []),
], [viewText(option.name)]);

/** Opções do `<select>` do leitor: vazia, a biblioteca e "Abrir PDF…" no fim.
 * @param {{name: string, path: string}[]} options @param {string} path
 * @example optionNodes([{name: 'Limites.pdf', path: '/x/Limites.pdf'}], '/x/Limites.pdf') */
export function optionNodes(options, path) {
  return [
    viewEl('option', [attr('value', '')], [viewText(emptyOptionLabel())]),
    ...(options ?? []).map((option) => optionNode(option, path)),
    viewEl('option', [attr('value', '__open__')], [viewText(openOptionLabel())]),
  ];
}

const selectNode = (label, options, path) => viewEl('select', [
  classAttr('pdf-select'), ariaAttr('label', documentAria(label)), onAttr('change', 'OpenDoc'), attr('hidden', ''),
], optionNodes(options, path));

/* ---------- controles da folha: a barra do alto e os três menus ---------- */

const iconBtn = (cls, iconName, aria, handler, more = []) => viewEl('button', [
  attr('type', 'button'), ...iconBtnAttrs(cls, iconName, aria), attr('title', aria), onAttr('click', handler), ...more,
], []);
const menuBtnAttrs = [attr('aria-haspopup', 'true'), attr('aria-expanded', 'false')];

/** Item de menu: ícone e texto; o nome acessível é o próprio texto. */
const itemNode = (cls, iconName, text, handler, more = []) => viewEl('button', [
  attr('type', 'button'), attr('role', 'menuitem'), classAttr(cls), dataAttr('icon', iconName), onAttr('click', handler), ...more,
], [viewText(text)]);
const lineNode = () => viewEl('hr', [], []);

/* O nome do PDF, à vista só com duas folhas. O texto e o rótulo são da tira de
   abas (`tabs.mjs`), que usa o mesmo nome. */
const nameBtn = () => viewEl('button', [
  attr('type', 'button'), classAttr('pdf-name'), ...menuBtnAttrs, onAttr('click', 'ToggleFiles'),
], [viewEl('span', [], [])]);

const pagerBtn = () => viewEl('button', [
  attr('type', 'button'), classAttr('pager'), ariaAttr('label', pageAria(1, 1)), attr('title', message('pdf.nav.button')),
  ...menuBtnAttrs, onAttr('click', 'TogglePages'),
], []);

const titleBar = ({label, options, path, findOpen}) => viewEl('div', [
  classAttr('pdf-title'), attr('role', 'group'), ariaAttr('label', controlsAria(label)),
], [
  selectNode(label, options, path),
  nameBtn(),
  viewEl('span', [classAttr('back-slot'), attr('hidden', '')], [
    viewEl('button', [attr('type', 'button'), classAttr('back'), ariaAttr('label', navBackAria(label)), onAttr('click', 'NavBack')], [
      viewEl('i', [ariaAttr('hidden', 'true'), dataAttr('icon', 'undo')], []),
      viewEl('span', [classAttr('back-full')], []),
      viewEl('span', [classAttr('back-short')], []),
    ]),
    iconBtn('back-dismiss', 'close', message('pdf.back.dismiss'), 'BackDismiss'),
  ]),
  iconBtn('prev', 'chevronLeft', message('pdf.view.prev'), 'Prev'),
  pagerBtn(),
  iconBtn('next', 'chevronRight', message('pdf.view.next'), 'Next'),
  viewEl('span', [classAttr('pdf-sep'), ariaAttr('hidden', 'true')], []),
  viewEl('button', [
    attr('type', 'button'), ...iconBtnAttrs('find-toggle', 'search', findAria(label)),
    attr('title', findTitle()), boolAttr('aria-pressed', findOpen), onAttr('click', 'ToggleFind'),
  ], []),
  iconBtn('marks', 'bookmark', marksAria(label), 'ToggleMarks', menuBtnAttrs),
  /* A tira de abas (`tabs.mjs`) diz quando aparece e troca o nome e o ícone. */
  iconBtn('beside', 'columns', message('tabs.beside'), 'ToggleBeside', [attr('hidden', '')]),
  iconBtn('more', 'more', moreAria(label), 'ToggleMore', menuBtnAttrs),
]);

const popNode = (cls, aria, kids) => viewEl('div', [
  classAttr(`${cls} pdf-pop chat-pop`), attr('role', 'group'), ariaAttr('label', aria), attr('hidden', ''),
], kids);

/* O sumário entra aqui pelo `nav.mjs`, na primeira vez que o menu abre. */
const pagesMenu = (label) => popNode('pdf-nav-pop', navAria(label), [
  viewEl('label', [classAttr('pdf-goto')], [
    viewEl('span', [], [viewText(message('pdf.nav.goToPage'))]),
    viewEl('input', [
      classAttr('page-number'), attr('type', 'text'), attr('inputmode', 'numeric'), attr('autocomplete', 'off'), attr('value', '1'),
    ], []),
  ]),
  lineNode(),
  viewEl('div', [classAttr('pdf-outline')], []),
]);

const marksMenu = (label) => popNode('pdf-marks-pop', marksAria(label), [
  viewEl('button', [
    attr('type', 'button'), attr('role', 'menuitemcheckbox'), attr('aria-checked', 'false'), classAttr('mark'),
    dataAttr('icon', 'bookmark'), onAttr('click', 'MarkPage'),
  ], [viewText(markText(1, false))]),
  itemNode('mark-named', 'pencil', message('pdf.marks.named'), 'MarkNamed'),
  itemNode('annotate', 'textQuote', message('pdf.marks.annotate'), 'Annotate'),
  viewEl('div', [classAttr('pdf-marks-list')], []),
]);

/** Botão de girar 90° (o host o troca a cada giro, para não perder o foco).
 * @param {string} label @param {number} rotation
 * @example rotateBtnNode('Enunciado', 90) */
export const rotateBtnNode = (label, rotation) => itemNode('rotate', 'rotateCw', message('pdf.view.rotate'), 'Rotate', [
  ariaAttr('label', rotateAria(label, rotation)), attr('title', rotateTitle(rotation)),
]);

const moreMenu = (label, rotation) => popNode('pdf-more-pop', moreAria(label), [
  viewEl('div', [classAttr('more-zoom')], [
    viewEl('span', [classAttr('more-zoom-title'), dataAttr('icon', 'zoomIn')], [viewText(zoomRowLabel())]),
    iconBtn('out', 'minus', outAria(), 'ZoomOut'),
    viewEl('span', [classAttr('zoom-label')], []),
    iconBtn('in', 'plus', inAria(), 'ZoomIn'),
  ]),
  itemNode('fit', 'fitWidth', fitTitle(), 'Fit'),
  viewEl('button', [
    attr('type', 'button'), attr('role', 'menuitemcheckbox'), attr('aria-checked', 'false'), classAttr('invert switch'),
    dataAttr('icon', 'darkPage'), attr('title', invertTitle()), onAttr('click', 'ToggleInvert'),
  ], [viewText(invertMenuLabel())]),
  rotateBtnNode(label, rotation),
  lineNode(),
  /* Só à vista na folha estreita, no lugar dos dois botões da barra (readers.css). */
  itemNode('narrow-only', 'search', findTitle(), 'ToggleFind'),
  itemNode('narrow-only', 'bookmark', message('pdf.marks.menu'), 'ToggleMarks'),
  itemNode('page-shot', 'pageImage', shotMenuLabel(), 'PageShot', [attr('title', shotTitle())]),
  itemNode('printed', 'printedNumber', message('pdf.printed.menu'), 'TogglePrinted'),
]);

/* ---------- palco, busca, painel e divisor ---------- */

const stage = () => viewEl('div', [classAttr('pdf-stage')], [
  viewEl('div', [classAttr('pdf-viewport')], []),
]);

/* A busca ocupa o lugar da barra enquanto está aberta. */
const findForm = (label) => viewEl('form', [
  classAttr('pdf-find'), attr('role', 'search'), onAttr('submit', 'Find'), attr('hidden', ''),
], [
  viewEl('div', [classAttr('find-box')], [
    viewEl('label', [classAttr('find-field')], [
      viewEl('i', [dataAttr('icon', 'search')], []),
      viewEl('input', [attr('placeholder', findPlaceholder()), ariaAttr('label', findAria(label))], []),
    ]),
    viewEl('span', [classAttr('find-count'), attr('role', 'status'), attr('hidden', '')], []),
    iconBtn('find-prev', 'chevronLeft', message('pdf.view.findPrev'), 'FindPrev'),
    viewEl('button', [
      attr('type', 'submit'), ...iconBtnAttrs('find-next', 'chevronRight', message('pdf.view.findNext')), attr('title', message('pdf.view.findNext')),
    ], []),
    iconBtn('find-close', 'close', message('pdf.view.findClose'), 'ToggleFind'),
  ]),
]);

/** O painel inteiro do leitor (a `section`), montado uma vez por matéria.
 * @param {{label: string, options: {name: string, path: string}[], path: string, findOpen: boolean, rotation: number}} facts
 * @example panelShellNode({label: 'Enunciado', options: [], path: '', findOpen: false, rotation: 0}) */
export function panelShellNode(facts) {
  const {label, rotation} = facts;
  return viewEl('section', [
    pdfView.panelClass(false, false), ariaAttr('label', label), attr('tabindex', '0'),
  ], [
    titleBar(facts),
    stage(),
    findForm(label),
    popNode('pdf-files-pop', filesAria(), []),
    pagesMenu(label),
    marksMenu(label),
    moreMenu(label, rotation),
  ]);
}

/** Divisor entre os dois leitores (`role="separator"`, foco por teclado).
 * @example dividerNode() */
export const dividerNode = () => viewEl('div', [
  classAttr('pdf-divider'), attr('tabindex', '0'), attr('role', 'separator'), ariaAttr('label', dividerAria()),
  ariaAttr('valuemin', '20'), ariaAttr('valuemax', '80'), ariaAttr('valuenow', '50'),
], []);

/* ---------- miolo do leitor por estado (a caixa de cada página é do host) ---------- */

const pageNode = (box) => viewEl('div', [
  classAttr('pdf-page'), dataAttr('page', String(box.n)),
  attr('style', `width:${box.width};height:${box.height}`),
], []);

/* O que aconteceu, com o nome do arquivo, e a saída. */
const failPanelNode = ({reason, name, missing}) => viewEl('div', [
  classAttr('pdf-failed'), attr('role', 'alert'),
], [
  ...(name ? [viewEl('h2', [], [viewText(message(missing ? 'pdf.view.missingTitle' : 'pdf.view.failedTitle', {name}))])] : []),
  viewEl('p', [classAttr('pdf-failed-text')], [viewText(name && missing ? message('pdf.view.missingHint') : failText(reason))]),
  viewEl('button', [
    attr('type', 'button'), classAttr('pdf-failed-open primary'), ariaAttr('label', failOpenAria()), onAttr('click', 'OpenFile'),
  ], [viewText(failOpenText())]),
]);

/** O que o miolo do leitor mostra para cada estado; `null` em carregando (o
 * documento anterior fica até o novo render, como no Electron).
 * @param {{$: string, course?: string, reason?: string, name?: string, missing?: boolean}} state
 * @param {{n: number, width: string, height: string}[]} [boxes]
 * @example viewportNode({$: 'PdfReady'}, [{n: 1, width: '612px', height: '792px'}]) */
export function viewportNode(state, boxes = []) {
  switch (state?.$) {
    case 'PdfEmpty': return pdfView.placeholder();
    case 'PdfSheet': return readerSheet.sheet(String(state.course ?? ''));
    case 'PdfReady': return viewEl('div', [classAttr('pdf-document')], (boxes ?? []).map(pageNode));
    case 'PdfFailed': return failPanelNode({reason: String(state.reason ?? ''), name: String(state.name ?? ''), missing: !!state.missing});
    default: return null;
  }
}

/* ---------- nós do controle de numeração impressa e da dica de soltura ---------- */

const printedInput = (label) => viewEl('input', [
  classAttr('printed-input'), attr('type', 'text'), attr('placeholder', printedInputPlaceholder()),
  attr('autocomplete', 'off'), ariaAttr('label', printedInputAria(label)),
], []);

const printedGoBtn = () => viewEl('button', [
  classAttr('printed-go'), attr('type', 'submit'),
], [viewText(printedGoLabel())]);

const printedStatusNode = () => viewEl('span', [
  classAttr('printed-status'), ariaAttr('live', 'polite'),
], [viewText(printedAutoLabel())]);

const printedOffsetInput = (label) => viewEl('input', [
  classAttr('printed-offset'), attr('type', 'number'), attr('step', '1'),
  attr('placeholder', '0'), attr('min', '-1000000'), attr('max', '1000000'), attr('inputmode', 'numeric'),
  ariaAttr('label', printedOffsetInputAria(label)),
], []);

const printedOffsetSaveBtn = () => viewEl('button', [
  classAttr('printed-offset-save'), attr('type', 'button'), onAttr('click', 'PrintedOffsetSave'),
], [viewText(printedOffsetSaveLabel())]);

const printedOffsetAutoBtn = () => viewEl('button', [
  classAttr('printed-offset-auto'), attr('type', 'button'), onAttr('click', 'PrintedOffsetAuto'),
], [viewText(printedOffsetAutoLabel())]);

const printedOffsetEditor = (label) => viewEl('span', [
  classAttr('printed-offset-editor'), attr('title', printedOffsetTitle()),
], [
  viewEl('label', [classAttr('printed-offset-label')], [
    viewText(printedOffsetFieldLabel()),
    printedOffsetInput(label),
  ]),
  printedOffsetSaveBtn(),
  printedOffsetAutoBtn(),
]);

/** Linha do controle de numeração impressa: entra escondida e o host alterna.
 * @param {string} label @param {boolean} open
 * @example printedRowNode('Enunciado', false) */
export function printedRowNode(label, open) {
  return viewEl('form', [
    classAttr('pdf-printed pdf-pop chat-pop'), onAttr('submit', 'GoPrinted'), ariaAttr('label', printedToggleAria(label)),
    ...(open ? [] : [attr('hidden', '')]),
  ], [
    viewEl('span', [classAttr('printed-title')], [viewText(message('pdf.printed.title'))]),
    printedInput(label),
    printedGoBtn(),
    printedStatusNode(),
    printedOffsetEditor(label),
  ]);
}

/** Área alvo do PDF solto: o host mostra por cima do palco durante o arrasto.
 * @param {string} label
 * @example dropHintNode('Enunciado') */
export const dropHintNode = (label) => viewEl('div', [
  classAttr('pdf-drop-hint'), attr('hidden', ''),
], [viewText(dropHintText(label))]);

/* ---------- destaques da busca: segmento (dado do núcleo) vira nó ---------- */

/** Um trecho do span do textLayer: hit vira `<i class="pdf-hl">`, o resto é texto.
 * @param {string} text @param {boolean} hit
 * @example highlightNode('çã', true) */
export const highlightNode = (text, hit) => (hit
  ? viewEl('i', [classAttr('pdf-hl')], [viewText(text)])
  : viewText(text));

const isHitSeg = (seg) => seg?.hit === true || seg?.hit?.$ === 'True';

/** Segmentos do núcleo (`PdfHlSeg` em lista Bend) como nós do span.
 * @param {unknown} segments lista `Con`/`Nil` do artefato
 * @example highlightSegmentNodes(pdfPage.hlSegments('abc', 'abc', 'ab')) */
export function highlightSegmentNodes(segments) {
  return childrenOf(segments).map((seg) => highlightNode(String(seg?.text ?? ''), isHitSeg(seg)));
}
