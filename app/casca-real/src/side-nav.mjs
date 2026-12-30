// @ts-check
/* A lateral e o Minimal (redesenho, fatia 5). As matérias e as ferramentas da
   lateral são do `header-tabs.mjs`; aqui ficam as sessões, o ⌘., a barra do
   Minimal e as duas opções das Configurações. */
import {$, S} from './state.mjs';
import {icon} from '../icons.mjs';
import {t, LANGUAGE_EVENT} from './ui-text.mjs';
import {platformKeyText} from './platform-key-text.mjs';
import {railShown, readNavState, toggleOf, writeNavState} from './side-nav-state.mjs';
import {subjectMark} from './subject.mjs';
import {sessionNameOf} from './session-labels.mjs';
import {createPeek} from './side-peek.mjs';
import {initSideScroll, revealCurrent} from './side-scroll.mjs';
import {beginSlide} from './side-motion.mjs';
import {effortKeyTarget} from './effort-strip.mjs';

/** Quantas sessões a lateral mostra; todas ficam no título da sessão. */
const SIDE_SESSIONS = 12;
const LAYOUTS = /** @type {const} */ (['side', 'compact', 'minimal']);
/** @param {'open'|'shrink'|'hide'|'keep'} act */
const toggleLabel = (act) => platformKeyText(t({open: 'nav.open', shrink: 'nav.shrink', hide: 'nav.hide', keep: 'nav.keep'}[act]));

/** @typedef {{id?: string, name?: string, kind?: string, color?: string, figure?: string}} Course */
/** @type {{courses: () => Course[], selectCourse: (id: string) => void, openSession: (path: string) => unknown, newSession: () => unknown, openSettings: () => void, openHelp: () => void}} */
const host = {courses: () => [], selectCourse: () => {}, openSession: () => {}, newSession: () => {}, openSettings: () => {}, openHelp: () => {}};
let state = readNavState();

/** @returns {boolean} */
export const isMinimal = () => state.layout === 'minimal';

/** @param {string} label @param {string} html @returns {HTMLButtonElement} */
function iconButton(label, html) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-btn';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML = html;
  return button;
}

/** @param {Course|undefined} course @returns {Element} a figura, o lápis da Livre ou a inicial */
export const courseMark = (course) => subjectMark(course);

/* ---------- Minimal ---------- */

function paintMinimalBar() {
  const box = $('#tabs-nav');
  if (!box) return;
  box.hidden = !isMinimal();
  const mark = $('#tabs-nav-mark');
  if (box.hidden) {
    mark.replaceChildren();
    return;
  }
  const courses = host.courses();
  const show = iconButton(platformKeyText(t('nav.show')), '');
  show.id = 'side-show';
  /* Sem dica: a lateral que aparece embaixo já mostra o que ele faz. */
  show.removeAttribute('title');
  show.addEventListener('click', () => setLayout('side'));
  show.innerHTML = icon('sidebar');
  mark.replaceChildren(show);
  if (!state.all) return;
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', t('chrome.courses'));
  for (const course of courses) {
    if (!course?.id) continue;
    const button = iconButton(String(course.name || course.id), '');
    button.append(courseMark(course));
    if (course.id === S.currentCourseId) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => host.selectCourse(String(course.id)));
    nav.append(button);
  }
  const line = document.createElement('span');
  line.className = 'tabs-nav-line';
  mark.append(nav, line);
}

const sideNav = () => /** @type {HTMLElement} */ (document.querySelector('body>header'));
/** Quem tinha o foco quando a lateral apareceu. @type {Element|null} */
let focusBefore = null;
/** Um botão do mouse desceu na lateral e ainda não subiu. */
let dragging = false;

const peek = createPeek({
  show(open) {
    if (open) focusBefore = document.activeElement;
    document.body.classList.toggle('nav-peek', open);
    if (open) revealCurrent();
  },
  held: () => dragging || !!sideNav().querySelector(':focus-visible,[aria-expanded=true]') || !!document.querySelector('#update-panel:popover-open'),
});

/** @param {EventTarget|null} target @returns {import('./side-peek.mjs').PeekZone} */
function peekZone(target) {
  if (!isMinimal() || !(target instanceof Element)) return '';
  if (target.closest('body>header')) return 'bar';
  return target.closest('#side-show,#side-edge') ? 'trigger' : '';
}

function wirePeek() {
  const nav = sideNav();
  /* No documento: a barra das abas se repinta, e o botão novo não avisa que o
     mouse já estava nele. Toque não espia. */
  document.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'mouse') peek.enter(peekZone(event.target));
  });
  document.documentElement.addEventListener('pointerleave', () => peek.enter(''));
  nav.addEventListener('pointerdown', () => { dragging = true; });
  for (const name of ['pointerup', 'dragend', 'blur']) window.addEventListener(name, () => { dragging = false; });
  /* Esc fecha a lateral espiada antes de qualquer outra camada, menos o menu dela. */
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !peek.isOpen() || nav.querySelector('[aria-expanded=true]') || document.querySelector('#update-panel:popover-open')) return;
    event.stopPropagation();
    event.preventDefault();
    const inside = nav.contains(document.activeElement);
    peek.dismiss();
    if (inside) /** @type {HTMLElement|null} */ (focusBefore?.isConnected && focusBefore !== document.body ? focusBefore : $('#side-show'))?.focus();
  }, true);
}

/* O ≡ do Windows e do Linux fica no pé, com as Configurações e o Guia: o alto é da busca. */
function placeAppMenu() {
  const button = $('#app-menu-button'), place = $('.side-foot');
  if (!button || !place || button.parentElement === place) return;
  button.classList.add('icon-btn');
  place.append(button);
}

let rail = false;
/** A classe também vai no `html`, onde moram as larguras (`--side-w`, `--chat`). */
function paintRail() {
  rail = railShown(state, window.innerWidth);
  for (const root of [document.documentElement, document.body]) root.classList.toggle('nav-rail', rail);
}

function paint() {
  document.body.classList.toggle('nav-minimal', isMinimal());
  paintRail();
  const toggle = $('#side-toggle');
  if (toggle) {
    if (!toggle.firstChild) toggle.innerHTML = icon('sidebar');
    const label = toggleLabel(toggleOf(state, window.innerWidth).act);
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
  }
  placeAppMenu();
  paintMinimalBar();
  paintSettings();
  window.dispatchEvent(new CustomEvent('desk-nav-changed', {detail: {minimal: isMinimal()}}));
}

/** @param {Partial<import('./side-nav-state.mjs').NavState>} patch @returns {void} */
function change(patch) {
  const slide = beginSlide();
  state = writeNavState(patch);
  peek.dismiss();
  paint();
  window.dispatchEvent(new Event('resize'));
  slide();
}

/** @param {'side'|'compact'|'minimal'} layout @returns {void} */
export function setLayout(layout) {
  change({layout});
}

/** ⌘.: abre, encolhe ou esconde a lateral, conforme a janela. @returns {void} */
export function toggleSideNav() {
  change(toggleOf(state, window.innerWidth).patch);
}

/* ---------- sessões ---------- */

function paintSessions() {
  const list = $('#side-sessions');
  if (!list) return;
  const rows = S.sessions.slice(0, SIDE_SESSIONS);
  const current = S.sessions.find((session) => session.path === S.currentSession);
  if (current && !rows.includes(current)) rows.splice(-1, 1, current);
  const focused = list.contains(document.activeElement) ? /** @type {HTMLElement} */ (document.activeElement).dataset.path : '';
  list.replaceChildren(...rows.map((session) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'side-row side-session';
    button.dataset.path = session.path;
    const name = document.createElement('span');
    name.textContent = sessionNameOf(session);
    button.title = name.textContent;
    if (session.path === S.currentSession) button.setAttribute('aria-current', 'true');
    button.append(name);
    return button;
  }));
  if (focused) /** @type {HTMLElement|null} */ (list.querySelector(`[data-path="${CSS.escape(focused)}"]`))?.focus();
  $('#side-sessions-head').hidden = false;
}

/* ---------- Configurações ---------- */

/* As miniaturas são do protótipo: a folha, a lateral e onde fica o tutor. */
const BUBBLES = '<rect x="119" y="72" width="34" height="14" rx="7" class="a"/><rect x="127" y="24" width="26" height="8" rx="4" class="a"/>';
const LAYOUT_ART = {
  side: `<rect width="44" height="96" class="a"/><circle cx="12" cy="38" r="4" class="k1"/><circle cx="12" cy="51" r="4" class="k2"/><circle cx="12" cy="64" r="4" class="k3"/><rect x="20" y="36" width="16" height="4" rx="2" class="b"/><rect x="20" y="49" width="14" height="4" rx="2" class="c"/><rect x="20" y="62" width="16" height="4" rx="2" class="c"/><rect x="50" y="17" width="62" height="73" rx="5" class="f"/><rect x="54" y="8" width="20" height="12" rx="4" class="f"/><rect x="58" y="11" width="12" height="4" rx="2" class="b"/><rect x="80" y="11" width="14" height="4" rx="2" class="c"/>${BUBBLES}`,
  compact: `<rect width="18" height="96" class="a"/><circle cx="9" cy="38" r="4" class="k1"/><circle cx="9" cy="51" r="4" class="k2"/><circle cx="9" cy="64" r="4" class="k3"/><rect x="24" y="17" width="92" height="73" rx="5" class="f"/><rect x="28" y="8" width="20" height="12" rx="4" class="f"/><rect x="32" y="11" width="12" height="4" rx="2" class="b"/><rect x="54" y="11" width="14" height="4" rx="2" class="c"/><rect x="123" y="72" width="30" height="14" rx="7" class="a"/><rect x="129" y="24" width="24" height="8" rx="4" class="a"/>`,
  minimal: `<rect x="6" y="6" width="106" height="84" rx="6" class="f"/><circle cx="18" cy="17" r="4" class="k1"/><rect x="56" y="15" width="14" height="4" rx="2" class="b"/><rect x="76" y="15" width="14" height="4" rx="2" class="c"/>${BUBBLES}`,
};

function paintSettings() {
  const box = $('#nav-mode');
  if (box) {
    box.replaceChildren(...LAYOUTS.map((layout) => {
      const button = document.createElement('button');
      const on = layout === state.layout;
      button.type = 'button';
      button.dataset.level = layout;
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', String(on));
      button.tabIndex = on ? 0 : -1;
      const name = document.createElement('span');
      name.textContent = t(`nav.layout.${layout}`);
      button.innerHTML = `<svg viewBox="0 0 160 96" aria-hidden="true">${LAYOUT_ART[layout]}</svg>`;
      button.append(name);
      return button;
    }));
  }
  const auto = /** @type {HTMLInputElement|null} */ ($('#nav-auto'));
  if (auto) {
    auto.checked = state.auto;
    /** @type {HTMLElement} */ (auto.closest('label')).hidden = state.layout !== 'side';
  }
  const all = /** @type {HTMLInputElement|null} */ ($('#nav-all'));
  if (!all) return;
  all.checked = state.all;
  /** @type {HTMLElement} */ (all.closest('label')).hidden = !isMinimal();
}

function wireSettings() {
  const box = $('#nav-mode');
  box?.addEventListener('click', (event) => {
    const layout = event.target instanceof Element && /** @type {HTMLElement|null} */ (event.target.closest('[data-level]'))?.dataset.level;
    if (layout === 'side' || layout === 'compact' || layout === 'minimal') setLayout(layout);
  });
  box?.addEventListener('keydown', (event) => {
    const target = effortKeyTarget(event.key, LAYOUTS.length, LAYOUTS.indexOf(state.layout));
    if (target < 0) return;
    event.preventDefault();
    setLayout(LAYOUTS[target]);
    /** @type {HTMLElement|null} */ (box.querySelector('[aria-checked=true]'))?.focus();
  });
  $('#nav-auto')?.addEventListener('change', (event) => change({auto: /** @type {HTMLInputElement} */ (event.target).checked}));
  $('#nav-all')?.addEventListener('change', (event) => {
    state = writeNavState({all: /** @type {HTMLInputElement} */ (event.target).checked});
    paint();
  });
}

/**
 * Liga a lateral uma vez, no boot.
 * @param {typeof host} actions
 * @returns {void}
 * @example initSideNav({courses, selectCourse: selectTab, openSession: openConversation, newSession, openSettings, openHelp})
 */
export function initSideNav(actions) {
  Object.assign(host, actions);
  const settings = $('#settings-trigger'), help = $('#side-help'), fresh = $('#side-new-session');
  settings.insertAdjacentHTML('afterbegin', icon('settings'));
  settings.addEventListener('click', () => host.openSettings());
  help.innerHTML = icon('help');
  help.addEventListener('click', () => host.openHelp());
  fresh.innerHTML = icon('squarePen');
  fresh.addEventListener('click', () => host.newSession());
  $('#side-toggle').addEventListener('click', toggleSideNav);
  $('#side-sessions').addEventListener('click', (event) => {
    const path = event.target instanceof Element && /** @type {HTMLElement|null} */ (event.target.closest('[data-path]'))?.dataset.path;
    if (path && path !== S.currentSession) void host.openSession(path);
  });
  wirePeek();
  initSideScroll();
  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key !== '.') return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    toggleSideNav();
  });
  wireSettings();
  window.addEventListener('resize', () => {
    if (rail !== railShown(state, window.innerWidth)) paint();
  });
  window.addEventListener('desk-sessions-painted', paintSessions);
  window.addEventListener('desk-tab-marked', paintMinimalBar);
  window.addEventListener('desk-courses-painted', paintMinimalBar);
  window.addEventListener(LANGUAGE_EVENT, () => {
    paint();
    paintSessions();
  });
  paint();
  paintSessions();
}
