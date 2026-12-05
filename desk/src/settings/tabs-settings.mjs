// @ts-check
/* Seção "Abas" das Configurações (#326): um interruptor por aba (Caderno,
   GeoGebra, Livros, Livre e o botão Plano) e, acima deles, a barra de cima em
   tamanho real, que mostra o efeito antes do Salvar. Tem seção própria porque,
   como grupo dentro de Recursos da mesa, ficava perdida entre os interruptores
   e reabria o rótulo de grupo que aquela seção tirou (settings-fullscreen-ui).
   A marcação mora aqui, e não no index.html, porque o index.html tem teto de
   linhas que só cai (tests/file-size.test.mjs). A lateral e a ordem das seções
   são do `core/settingsview.bend`; ler e gravar as flags é do `DESK_SETTINGS`
   do main, pelos ids `cfg-desk-*Tab`; quem decide a barra de verdade é o
   `core/tabsview.bend`, com o `desk` salvo. */

import {t} from '../ui-text.mjs';
import {S} from '../state.mjs';
import {icon} from '../../icons.mjs';
import {getTabsCourses} from '../header-tabs.mjs';
import {courseTabsOnly} from '../tab-choice.mjs';

const TABS_SECTION_MARKUP = `
  <div class="set-head"><h3 id="set-abas" data-i18n="settings.sec.tabs">Abas</h3></div>
  <div id="cfg-tabs-preview" class="cfg-tabs-preview" aria-hidden="true"></div>
  <div class="set-group">
    <label class="set-check" title="Notas e revisão de cada matéria" data-i18n-attr="title=setup.tools.notebook"><input type="checkbox" id="cfg-desk-notebookTab"><span data-i18n="tabs.review">Caderno</span></label>
    <label class="set-check" title="Desligado, os gráficos continuam saindo no Quadro ou em SVG na resposta." data-i18n-attr="title=settings.tabs.geogebraNote"><input type="checkbox" id="cfg-desk-geogebraTab"><span>GeoGebra</span></label>
    <label class="set-check" title="Ler livros com o tutor" data-i18n-attr="title=setup.tools.books"><input type="checkbox" id="cfg-desk-booksTab"><span data-i18n="tabs.livros">Livros</span></label>
    <label class="set-check" title="Estudar com o tutor fora das matérias" data-i18n-attr="title=setup.tools.free"><input type="checkbox" id="cfg-desk-freeTab"><span data-i18n="free.tab">Livre</span></label>
    <label class="set-check" title="Plano de estudo da matéria, logo depois das abas" data-i18n-attr="title=settings.tabs.planNote"><input type="checkbox" id="cfg-desk-planTab"><span data-i18n="plan.trigger">Plano</span></label>
  </div>
`;

/** Interruptor, rótulo e ícone de cada ferramenta da prévia, na ordem da barra.
 * A Livre não entra aqui: ela abre a fileira das matérias, sem ícone. */
const PREVIEW_TABS = [
  {input: 'cfg-desk-notebookTab', label: () => t('tabs.review'), icon: ''},
  {input: 'cfg-desk-geogebraTab', label: () => 'GeoGebra', icon: 'graph'},
  {input: 'cfg-desk-booksTab', label: () => t('tabs.livros'), icon: 'bookshelf'},
];

/**
 * @param {string} className
 * @param {string} text
 * @param {string} [iconName] ícone da barra de cima, antes do texto
 * @returns {HTMLSpanElement}
 */
function previewPiece(className, text, iconName = '') {
  const span = document.createElement('span');
  span.className = className;
  if (iconName) span.innerHTML = icon(iconName);
  span.append(text);
  return span;
}

/** @param {string} id @returns {boolean} */
function switchOn(id) {
  const input = /** @type {HTMLInputElement|null} */ (document.getElementById(id));
  return input ? input.checked : true;
}

/* A matéria que a barra mostra à esquerda: a atual, senão a primeira. */
function previewCourseName() {
  const courses = courseTabsOnly(getTabsCourses());
  const course = courses.find((c) => c.id === S.currentCourseId) || courses[0];
  return String(course?.name || t('tabs.course'));
}

/**
 * Redesenha a barra da prévia com os interruptores de agora.
 * @returns {void}
 * @example paintTabsPreview();
 */
export function paintTabsPreview() {
  const box = document.getElementById('cfg-tabs-preview');
  if (!box) return;
  const tabs = PREVIEW_TABS.filter((item) => switchOn(item.input)).map((item) => previewPiece('cfg-tabs-preview-tab', item.label(), item.icon));
  const free = switchOn('cfg-desk-freeTab') ? [previewPiece('cfg-tabs-preview-free', t('free.tab'))] : [];
  const pieces = [...free, previewPiece('cfg-tabs-preview-course', previewCourseName()), previewPiece('cfg-tabs-preview-sep', ''), ...tabs];
  if (switchOn('cfg-desk-planTab')) pieces.push(previewPiece('cfg-tabs-preview-plan', t('plan.trigger')));
  box.replaceChildren(...pieces);
}

/**
 * Põe a seção Abas antes de Recursos da mesa e liga a prévia. Idempotente.
 * @param {Document} [doc]
 * @returns {void}
 * @example mountTabsSettings(); // #settings-sec-abas antes de #settings-sec-mesa
 */
export function mountTabsSettings(doc = document) {
  const features = doc.getElementById('settings-sec-mesa');
  if (!features || doc.getElementById('settings-sec-abas')) return;
  const section = doc.createElement('section');
  section.className = 'set-sec';
  section.id = 'settings-sec-abas';
  section.dataset.sec = 'abas';
  section.setAttribute('aria-labelledby', 'set-abas');
  section.hidden = true;
  section.innerHTML = TABS_SECTION_MARKUP;
  section.addEventListener('change', paintTabsPreview);
  features.before(section);
}
