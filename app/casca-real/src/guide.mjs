// @ts-check
import {paintNavIcons} from './settings/nav-icons.mjs';
import guideCore from './generated/guideview.core.js';
import {focusWithRing, fromKeyboard} from './focus-ring.mjs';
import {applyIcons, renderChildren} from './view-host.mjs';
import {icon} from '../icons.mjs';
import {t, text} from './ui-text.mjs';

/* Guia (`#help-dialog`): uma aba da folha, com a mesma lateral das
   Configurações. A ordem das seções é do núcleo `core/guideview.bend`; o corpo
   mora no HTML. Aqui se mostra uma seção por vez e se acha o que casa com a
   busca (texto do DOM, sem acento), numa lista só, cada tópico com a seção de
   onde veio. Atalhos leva às Configurações, onde eles se trocam. */

const $ = (/** @type {string} */ selector) => /** @type {any} */ (document.querySelector(selector));
const bendList = (/** @type {string[]} */ xs) => xs.reduceRight((/** @type {any} */ tail, head) => ({$: 'Con', head, tail}), {$: 'Nil'});

/* Sem acento e sem caixa: "calculo" acha "Cálculo". */
const fold = (/** @type {unknown} */ value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const state = {section: 'comecar', query: '', bound: false};

const root = () => /** @type {HTMLElement|null} */ ($('#help-dialog'));
const sections = () => /** @type {HTMLElement[]} */ ([.../** @type {HTMLElement} */ (root()).querySelectorAll('section[data-section]')]);
const visibleUnits = (/** @type {HTMLElement} */ section) => /** @type {HTMLElement[]} */ ([...section.querySelectorAll('[data-search]')]).filter((unit) => !unit.hidden);

/* O que casa com a busca, na ordem do guia. Seção cujo nome, título ou frase
   de abertura casa entra inteira; senão só as unidades que casam. */
function hitsOf(/** @type {string} */ query) {
  const hits = [];
  for (const section of sections()) {
    const id = section.dataset.section || '';
    const own = fold([guideCore.guideLabel(id), guideCore.guideTitle(id), guideCore.guideLead(id)].map(text).join(' '));
    const units = visibleUnits(section);
    const matching = own.includes(query) ? units : units.filter((unit) => fold(unit.textContent).includes(query));
    for (const unit of matching) hits.push({id, unit});
  }
  return hits;
}

/** Tópico ou linha de atalho viram a mesma linha da lista.
 * @param {{id: string, unit: HTMLElement}} hit */
function hitRow({id, unit}) {
  const topic = unit.matches('.guide-topic');
  const title = unit.querySelector(topic ? 'dt' : 'span[data-i18n]');
  const body = unit.querySelector(topic ? 'dd' : '.guide-combo');
  const row = document.createElement('div');
  row.className = 'guide-topic guide-hit';
  const heading = document.createElement('dt');
  const from = document.createElement('button');
  from.type = 'button';
  from.className = 'guide-hit-section';
  from.textContent = text(guideCore.guideLabel(id));
  from.addEventListener('click', (event) => pick(id, fromKeyboard(event)));
  heading.append(title?.textContent?.trim() || '', from);
  const copy = document.createElement('dd');
  if (body) copy.append(...body.cloneNode(true).childNodes);
  for (const el of copy.querySelectorAll('[id]')) el.removeAttribute('id');
  row.append(heading, copy);
  return row;
}

function paintGuide() {
  if (!root()) return;
  const query = fold(state.query);
  const all = guideCore.guideVisible(bendList(sections().map((section) => section.dataset.section || '')));
  const current = guideCore.guideCurrent(all, state.section);
  state.section = current;
  const hits = query ? hitsOf(query) : [];
  renderChildren($('#guide-nav'), guideCore.guideNavNodes(all, query ? '' : current), {
    GuidePick: (/** @type {any} */ event) => pick(event.currentTarget?.dataset?.section, fromKeyboard(event)),
  });
  paintNavIcons($('#guide-nav'), 'section');
  for (const section of sections()) section.hidden = !!query || section.dataset.section !== current;
  $('#guide-section-title').textContent = query ? t('guide.searchTitle', {query: state.query.trim()}) : text(guideCore.guideTitle(current));
  $('#guide-lead').textContent = !query ? text(guideCore.guideLead(current)) : hits.length ? t('guide.hits', {count: hits.length}) : '';
  $('#guide-lead').hidden = !$('#guide-lead').textContent;
  $('#guide-results').replaceChildren(...hits.map(hitRow));
  $('#guide-results').hidden = !hits.length;
  $('#guide-empty').hidden = !query || hits.length > 0;
}

/* Vai para uma seção: o foco segue o título (leitor de tela e teclado
   continuam de onde a leitura começa) e a página volta ao topo. O contorno só
   aparece para quem veio pelo teclado (`ring`). */
function pick(/** @type {string} */ id, ring = true) {
  if (!id) return;
  if (id === 'atalhos') {
    window.dispatchEvent(new CustomEvent('desk-open-settings', {detail: {section: 'atalhos'}}));
    return;
  }
  state.query = '';
  $('#guide-search').value = '';
  state.section = id;
  paintGuide();
  $('#guide-scroll').scrollTop = 0;
  focusWithRing($('#guide-section-title'), ring, {preventScroll: true});
}

function bind() {
  if (state.bound) return;
  state.bound = true;
  applyIcons(/** @type {HTMLElement} */ (root()), icon);
  $('#guide-search').addEventListener('input', (/** @type {any} */ event) => {
    state.query = event.target.value;
    paintGuide();
    $('#guide-scroll').scrollTop = 0;
  });
}

/* A abertura limpa a busca e vai para a seção pedida (ou mantém a última).
   Seção desconhecida cai na primeira pelo `guideCurrent` do núcleo. */
export function openGuide(section = '') {
  if (!root()) return;
  bind();
  state.query = '';
  if (section) state.section = String(section);
  $('#guide-search').value = '';
  paintGuide();
}

/* Troca de idioma (#41): o corpo do guia é refeito pelo `data-i18n`; a lateral, o título e a busca são daqui. */
export function relabelGuide() {
  if (root()) paintGuide();
}
