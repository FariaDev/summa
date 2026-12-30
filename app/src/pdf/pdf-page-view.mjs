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
     section.pdf-panel > .pdf-title (strong, select.pdf-select, .back,
     .pager, .page-number, .find-toggle, .more) + .pdf-stage (.pdf-viewport)
     + form.pdf-find + .pdf-more-pop (.page-shot, .more-zoom, .invert,
     .rotate, .nav, .collapse) + button.pdf-restore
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
const itemAttrs = (cls, iconName, aria) => [classAttr(`${cls} more-item`), ariaAttr('label', aria), dataAttr('icon', iconName)];

/* ---------- rótulos (mensagem do catálogo, no fio do núcleo) ----------
   Cada export devolve a mensagem no fio (`message()`), para o `build`
   traduzir na hora e a troca de idioma repintar sem remontar o leitor. */

/** @param {string} label nome acessível do `<select>` do material. @example documentAria('Enunciado') */
export const documentAria = (label) => message('pdf.view.docAria', {label});
/** @param {string} label nome acessível da busca do leitor (botão e campo). @example findAria('Enunciado') */
export const findAria = (label) => message('pdf.view.findAria', {label});
/** @param {string} label nome acessível do botão e do menu "Mais opções". @example moreAria('Enunciado') */
export const moreAria = (label) => message('pdf.view.moreAria', {label});
/** @param {string} label nome acessível da faixa do leitor recolhido. @example restoreAria('Enunciado') */
export const restoreAria = (label) => message('pdf.view.restoreAria', {label});
/** Posição real do pager e do campo de página, nunca só o rótulo (#90).
 * @param {number} page @param {number} total @example pageAria(2, 5) // Página 2 de 5 */
export const pageAria = (page, total) => message('pdf.view.pageAria', {page: String(page), total: String(total)});
/** @example findButtonLabel() // Buscar */
export const findButtonLabel = () => message('common.search');
/** @param {string} label @param {number} rotation orientação corrente do leitor. @example rotateAria('Enunciado', 90) */
export const rotateAria = (label, rotation) => message('pdf.view.rotateAria', {label, deg: String(rotation)});
/** @param {number} rotation orientação nova, para o aviso do giro. @example rotateToast(180) // Orientação: 180° */
export const rotateToast = (rotation) => message('pdf.view.rotateToast', {deg: String(rotation)});
/* Rótulos do Voltar e do Sumário: as chaves são as do `core/pdfnav.bend`,
   mas por `message()` direto — importar o artefato do pdfnav puxaria o
   grafo de navegação para a partida (`measure-boot.test.mjs`). */
/** @param {string} label nome acessível do botão Voltar. @example navBackAria('Enunciado') */
export const navBackAria = (label) => message('pdf.nav.backAria', {label});
/** @param {string} label nome acessível do item Sumário e favoritos. @example navAria('Enunciado') */
export const navAria = (label) => message('pdf.nav.ariaOf', {label});
const navBackTitle = () => message('pdf.nav.backTitle');
const navButtonTitle = () => message('pdf.nav.button');
/** @example emptyOptionLabel() // Nenhum material */
export const emptyOptionLabel = () => message('pdf.view.empty');
const openOptionLabel = () => message('pdf.view.open');
const findPlaceholder = () => message('pdf.view.findPlaceholder');
const findTitle = () => message('common.search');
const shotTitle = () => message('pdf.view.shot');
const outAria = () => message('pdf.view.zoomOut');
const inAria = () => message('pdf.view.zoomIn');
const fitTitle = () => message('pdf.view.fit');
const fitShortLabel = () => message('pdf.view.fitShort');
const invertTitle = () => message('pdf.view.invertTitle');
const invertAria = () => message('pdf.view.invert');
const dividerAria = () => message('pdf.view.divider');
const moreTitle = () => message('pdf.view.more');
const zoomRowLabel = () => message('pdf.view.zoom');
const shotMenuLabel = () => message('pdf.view.shotMenu');
const invertMenuLabel = () => message('pdf.view.invert');
const bookmarksLabel = () => message('pdf.view.bookmarks');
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
  classAttr('pdf-select'), ariaAttr('label', documentAria(label)), onAttr('change', 'OpenDoc'),
], optionNodes(options, path));

/* ---------- barra única do leitor (botões de ícone com andaime `data-icon`) ---------- */

const iconBtn = (cls, iconName, aria, handler) => viewEl('button', [
  ...iconBtnAttrs(cls, iconName, aria), onAttr('click', handler),
], []);

const findToggleBtn = (label, open) => viewEl('button', [
  ...iconBtnAttrs('find-toggle', 'search', findAria(label)),
  attr('title', findTitle()), boolAttr('aria-pressed', open), onAttr('click', 'ToggleFind'),
], []);

const shotBtn = () => viewEl('button', [
  ...itemAttrs('page-shot', 'camera', shotTitle()),
  attr('title', shotTitle()), onAttr('click', 'PageShot'),
], [viewText(shotMenuLabel())]);

/** Botão de colapsar do menu "Mais opções" (o host o troca ao minimizar).
 * @param {boolean} minimized
 * @example collapseBtnNode(false) */
export function collapseBtnNode(minimized) {
  const title = pdfView.collapseTitle(!!minimized);
  return viewEl('button', [
    ...itemAttrs('collapse', minimized ? 'chevronUp' : 'chevronDown', title),
    attr('title', title), boolAttr('aria-pressed', !!minimized), onAttr('click', 'ToggleCollapse'),
  ], [viewText(title)]);
}

const navBtn = (label) => viewEl('button', [
  ...itemAttrs('nav', 'bookmark', navAria(label)),
  attr('title', navButtonTitle()), attr('aria-expanded', 'false'), onAttr('click', 'ToggleNav'),
], [viewText(bookmarksLabel())]);

const backBtn = (label) => viewEl('button', [
  ...iconBtnAttrs('back', 'chevronLeft', navBackAria(label)),
  attr('title', navBackTitle()), onAttr('click', 'NavBack'), attr('hidden', ''),
], []);

const moreBtn = (label) => viewEl('button', [
  ...iconBtnAttrs('more', 'more', moreAria(label)),
  attr('title', moreTitle()), attr('aria-expanded', 'false'), onAttr('click', 'ToggleMore'),
], []);

/** Botão de girar 90° (o host o troca a cada giro, para não perder o foco).
 * @param {string} label @param {number} rotation
 * @example rotateBtnNode('Enunciado', 90) */
export const rotateBtnNode = (label, rotation) => viewEl('button', [
  ...itemAttrs('rotate', 'rotateCw', rotateAria(label, rotation)),
  attr('title', rotateTitle(rotation)), onAttr('click', 'Rotate'),
], [viewText(message('pdf.view.rotate'))]);

const pageInput = () => viewEl('input', [
  classAttr('page-number'), attr('type', 'number'), attr('min', '1'), attr('value', '1'),
  ariaAttr('label', pageAria(1, 1)), onAttr('change', 'GotoPage'), attr('hidden', ''),
], []);

const pagerBtn = () => viewEl('button', [
  attr('type', 'button'), classAttr('pager'), ariaAttr('label', pageAria(1, 1)), onAttr('click', 'OpenPager'),
], [
  viewEl('span', [classAttr('pager-current')], []),
  viewEl('span', [classAttr('page-total')], []),
]);

const titleBar = ({label, options, path, findOpen}) => viewEl('div', [classAttr('pdf-title')], [
  viewEl('strong', [], [viewText(label)]),
  selectNode(label, options, path),
  backBtn(label),
  pagerBtn(),
  pageInput(),
  findToggleBtn(label, findOpen),
  moreBtn(label),
]);

/* ---------- menu "Mais opções" ---------- */

const fitBtn = () => viewEl('button', [
  attr('type', 'button'), classAttr('fit more-zoom-fit'), ariaAttr('label', fitTitle()),
  attr('title', fitTitle()), onAttr('click', 'Fit'),
], [viewText(fitShortLabel())]);

const invertBtn = () => viewEl('button', [
  ...itemAttrs('invert', 'contrast', invertAria()),
  attr('title', invertTitle()), onAttr('click', 'ToggleInvert'),
], [viewText(invertMenuLabel())]);

const zoomRow = () => viewEl('div', [classAttr('more-zoom')], [
  viewEl('span', [classAttr('more-zoom-title')], [viewText(zoomRowLabel())]),
  viewEl('span', [classAttr('more-zoom-ctl')], [
    iconBtn('out', 'minus', outAria(), 'ZoomOut'),
    viewEl('span', [classAttr('zoom-label')], []),
    iconBtn('in', 'plus', inAria(), 'ZoomIn'),
    fitBtn(),
  ]),
]);

const moreMenu = (label, rotation, minimized) => viewEl('div', [
  classAttr('pdf-more-pop'), attr('role', 'group'), ariaAttr('label', moreAria(label)), attr('hidden', ''),
], [
  shotBtn(),
  zoomRow(),
  invertBtn(),
  rotateBtnNode(label, rotation),
  navBtn(label),
  collapseBtnNode(minimized),
]);

const restoreBtn = (label) => viewEl('button', [
  classAttr('pdf-restore'), ariaAttr('label', restoreAria(label)), attr('title', restoreAria(label)),
  onAttr('click', 'ToggleCollapse'),
], [
  viewEl('span', [classAttr('pdf-restore-icon'), dataAttr('icon', 'chevronLeft')], []),
  viewEl('span', [classAttr('pdf-restore-label')], [viewText(label)]),
]);

/* ---------- palco, busca, painel e divisor ---------- */

const stage = () => viewEl('div', [classAttr('pdf-stage')], [
  viewEl('div', [classAttr('pdf-viewport')], []),
]);

const findForm = (label) => viewEl('form', [
  classAttr('pdf-find'), onAttr('submit', 'Find'), attr('hidden', ''),
], [
  viewEl('input', [attr('placeholder', findPlaceholder()), ariaAttr('label', findAria(label))], []),
  viewEl('span', [classAttr('find-count'), attr('hidden', '')], []),
  viewEl('button', [], [viewText(findButtonLabel())]),
]);

/** O painel inteiro do leitor (a `section`), montado uma vez por matéria.
 * @param {{label: string, options: {name: string, path: string}[], path: string, minimized: boolean, findOpen: boolean, rotation: number}} facts
 * @example panelShellNode({label: 'Enunciado', options: [], path: '', minimized: false, findOpen: false, rotation: 0}) */
export function panelShellNode(facts) {
  const {label, minimized, rotation} = facts;
  return viewEl('section', [
    pdfView.panelClass(!!minimized, false), ariaAttr('label', label), attr('tabindex', '0'),
  ], [
    titleBar(facts),
    stage(),
    findForm(label),
    moreMenu(label, rotation, minimized),
    restoreBtn(label),
  ]);
}

/** Divisor entre os dois leitores (`role="separator"`, foco por teclado).
 * @example dividerNode() */
export const dividerNode = () => viewEl('div', [
  classAttr('pdf-divider'), attr('tabindex', '0'), attr('role', 'separator'), ariaAttr('label', dividerAria()),
], []);

/* ---------- miolo do leitor por estado (a caixa de cada página é do host) ---------- */

const pageNode = (box) => viewEl('div', [
  classAttr('pdf-page'), dataAttr('page', String(box.n)),
  attr('style', `width:${box.width};height:${box.height}`),
], []);

const failPanelNode = (reason) => viewEl('div', [
  classAttr('pdf-failed'), attr('role', 'alert'),
], [
  viewEl('p', [classAttr('pdf-failed-text')], [viewText(failText(reason))]),
  viewEl('button', [
    attr('type', 'button'), classAttr('pdf-failed-open'), ariaAttr('label', failOpenAria()), onAttr('click', 'OpenFile'),
  ], [viewText(failOpenText())]),
]);

/** O que o miolo do leitor mostra para cada estado; `null` em carregando (o
 * documento anterior fica até o novo render, como no Electron).
 * @param {{$: string, course?: string, reason?: string}} state
 * @param {{n: number, width: string, height: string}[]} [boxes]
 * @example viewportNode({$: 'PdfReady'}, [{n: 1, width: '612px', height: '792px'}]) */
export function viewportNode(state, boxes = []) {
  switch (state?.$) {
    case 'PdfEmpty': return pdfView.placeholder();
    case 'PdfSheet': return readerSheet.sheet(String(state.course ?? ''));
    case 'PdfReady': return viewEl('div', [classAttr('pdf-document')], (boxes ?? []).map(pageNode));
    case 'PdfFailed': return failPanelNode(String(state.reason ?? ''));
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
  attr('min', '-1000000'), attr('max', '1000000'), attr('inputmode', 'numeric'),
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
    classAttr('pdf-printed'), onAttr('submit', 'GoPrinted'), ariaAttr('label', printedToggleAria(label)),
    ...(open ? [] : [attr('hidden', '')]),
  ], [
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
