// @ts-check
/* Pintura da primeira abertura: a barra da janela, a tela descrita em
   `setup-screens.mjs`, o desenho atrás e o idioma no alto. A tela só é refeita quando muda de verdade; o que varia
   enquanto a pessoa digita ou a instalação anda é atualizado no lugar, para o
   campo não perder o foco. */

import {t} from '../ui-text.mjs';
import {FIGURE_IDS, subjectFigure} from '../subject.mjs';
import {thinkingMarkMarkup} from '../thinking-mark.mjs';
import {icon} from '../../icons.mjs';
import {buildScene, paintScene} from './setup-scene.mjs';

/** @typedef {import('./setup-screens.mjs').Screen} Screen */
/** @typedef {import('./setup-screens.mjs').Button} Button */

/** O desenho preso às bordas da janela, o mesmo em todos os passos. @type {SVGElement|null} */
let scene = null;

const byId = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @param {string} tag @param {Record<string, string>} [attrs] @param {...(Node|string)} kids @returns {HTMLElement} */
function make(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...kids);
  return node;
}

/** O miolo do `#setup`, montado antes do primeiro desenho. @example mountSetupMarkup(); */
export function mountSetupMarkup() {
  const root = byId('setup');
  if (!root || root.childElementCount) return;
  root.innerHTML = '<header class="setup-bar"></header><div class="setup-top"><div id="first-run-language" class="effort-strip setup-segmented" role="radiogroup" aria-label="Idioma / Language"></div></div>'
    + '<div class="setup-card" id="setup-card" role="main"></div>';
  scene = buildScene();
  root.prepend(scene);
  addEventListener('resize', () => drawScene());
}

/** @param {Button|undefined} button @param {string} id @param {string} cls */
function actionButton(button, id, cls) {
  if (!button) return [];
  return [make('button', {type: 'button', id, class: cls, 'data-action': button.action, ...(button.title ? {title: button.title} : {})}, button.label)];
}

/** @param {{title: string, note: string}} text */
const pair = ({title, note}) => [make('strong', {}, title), make('span', {}, note)];

/** O nome e a figura. @param {{name: string, figure: string}} live */
function courseFields(live) {
  const input = /** @type {HTMLInputElement} */ (make('input', {id: 'first-run-name', type: 'text', maxlength: '80', autocomplete: 'off', spellcheck: 'false', placeholder: t('setup.course.example')}));
  input.value = live.name;
  const figures = FIGURE_IDS.map((figure) => {
    const label = t(`newCourse.figure.${figure}`);
    const button = make('button', {type: 'button', role: 'radio', 'data-action': 'figure', 'data-arg': figure, 'aria-label': label, title: label});
    const drawing = subjectFigure({figure});
    if (drawing) button.append(drawing);
    return button;
  });
  return [
    make('label', {class: 'setup-field'}, make('span', {}, t('setup.course.name')), input),
    make('div', {class: 'setup-field'}, make('span', {id: 'setup-figure-label'}, t('setup.course.figure')), make('div', {class: 'figure-choices', id: 'setup-figures', role: 'radiogroup', 'aria-labelledby': 'setup-figure-label'}, ...figures)),
  ];
}

/** @param {Screen} screen @param {{name: string, figure: string}} live @returns {Node[]} */
function blocks(screen, live) {
  /** @type {Node[]} */
  const out = [];
  if (screen.course) out.push(...courseFields(live));
  if (screen.drop) out.push(make('button', {type: 'button', id: 'first-run-pick', class: `setup-drop${screen.drop.active ? ' over' : ''}`, 'data-action': 'pickFolder'}, ...pair(screen.drop)));
  if (screen.folder) {
    out.push(make('div', {class: 'setup-folder', id: 'setup-chosen'},
      make('div', {}, make('strong', {title: screen.folder.full}, screen.folder.path), make('button', {type: 'button', id: 'first-run-pick', class: 'setup-link', 'data-action': 'pickFolder', 'aria-label': t('setup.folder.change')}, t('setup.change'))),
      ...(screen.folder.names.length ? [make('ul', {}, ...screen.folder.names.map((name) => make('li', {}, name)))] : [])));
  }
  if (screen.notice) out.push(make('div', {class: 'setup-notice', role: screen.notice.alert ? 'alert' : 'status'}, ...pair(screen.notice)));
  if (screen.choices) {
    out.push(make('div', {class: 'setup-choices'}, ...screen.choices.map((choice) => {
      const button = make('button', {type: 'button', 'data-action': choice.action, ...(choice.arg ? {'data-arg': choice.arg} : {})}, make('span', {}, ...pair(choice)));
      button.insertAdjacentHTML('beforeend', icon('chevronRight'));
      return button;
    })));
  }
  if (screen.catalog) {
    out.push(make('div', {class: 'setup-choices setup-catalog'}, ...screen.catalog.map(({id, name}) => {
      const button = make('button', {type: 'button', 'data-action': 'account', 'data-arg': id, 'data-name': name}, make('span', {}, make('strong', {}, name)));
      button.insertAdjacentHTML('beforeend', icon('chevronRight'));
      return button;
    })));
  }
  if (screen.progress) {
    out.push(make('div', {class: 'setup-progress', id: 'setup-install', role: 'progressbar', 'aria-label': t('setup.install.aria'), 'aria-valuemin': '0', 'aria-valuemax': '100'},
      make('div', {}, make('span', {id: 'setup-phase'}), make('span', {id: 'setup-percent'}))));
  }
  if (screen.copy) out.push(make('div', {class: 'setup-copy'}, make('span', {title: screen.copy}, screen.copy), make('button', {type: 'button', id: 'setup-copy', 'data-action': 'copy', 'data-arg': screen.copy}, t('setup.copy'))));
  if (screen.field) {
    out.push(
      make('label', {class: 'setup-field'}, make('span', {}, screen.field.label), make('input', {id: 'setup-secret', type: screen.field.secret ? 'password' : 'text', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', placeholder: screen.field.placeholder, 'aria-describedby': 'setup-error'})),
      make('p', {class: 'setup-error', id: 'setup-error', role: 'alert'}));
  }
  const wait = make('div', {class: 'setup-wait', id: 'setup-wait', role: 'status'});
  wait.innerHTML = `<span data-lamp="thinking">${thinkingMarkMarkup()}</span>`;
  wait.append(make('span', {}));
  out.push(wait);
  if (screen.rows) {
    out.push(make('dl', {class: 'setup-rows', id: 'setup-summary'}, ...screen.rows.map((row) => make('div', {'data-row': row.id},
      make('dt', {}, row.label),
      make('dd', {...(row.title ? {title: row.title} : {}), ...(row.id === 'notes' ? {id: 'setup-data-path'} : {})}, row.value, ...(row.note ? [make('span', {}, row.note)] : [])),
      make('span', {class: 'setup-row-actions'}, ...[{action: row.action, label: row.button, arg: row.arg}, ...(row.extra ? [{...row.extra, arg: ''}] : [])].map((button) =>
        make('button', {type: 'button', class: 'setup-link', 'data-action': button.action, ...(button.arg ? {'data-arg': button.arg} : {}), 'aria-label': `${button.label}: ${row.label}`}, button.label)))))));
  }
  return out;
}

/** @param {Screen} screen @param {{name: string, figure: string}} live */
function paintLive(screen, live) {
  const primary = /** @type {HTMLButtonElement|null} */ (byId('setup-next'));
  if (primary) primary.disabled = screen.blocked;
  const buttons = /** @type {HTMLElement[]} */ ([...(byId('setup-figures')?.children ?? [])]);
  buttons.forEach((button, index) => {
    const on = button.dataset.arg === live.figure;
    button.setAttribute('aria-checked', String(on));
    button.tabIndex = on || (!live.figure && !index) ? 0 : -1;
  });
  const bar = byId('setup-install');
  if (bar && screen.progress) {
    const {phase, percent} = screen.progress;
    const known = percent >= 0;
    byId('setup-phase').textContent = phase;
    byId('setup-percent').textContent = known ? `${Math.round(percent)}%` : '';
    if (known) bar.setAttribute('aria-valuenow', String(Math.round(percent)));
    else bar.removeAttribute('aria-valuenow');
    bar.setAttribute('aria-valuetext', phase);
  }
  const wait = byId('setup-wait');
  if (wait) {
    wait.hidden = !screen.wait;
    const label = /** @type {HTMLElement} */ (wait.lastElementChild);
    if (label.textContent !== (screen.wait ?? '')) label.textContent = screen.wait ?? '';
  }
  const secret = byId('setup-secret');
  if (secret) {
    secret.setAttribute('aria-invalid', String(!!screen.error));
    const error = byId('setup-error');
    error.hidden = !screen.error;
    error.textContent = screen.error ?? '';
  }
}

/** @type {{step: number, percent?: number}} */
let shown = {step: 0};

/** O desenho acompanha a janela; a medida do texto vale para o passo todo. */
function drawScene() {
  const root = byId('setup'), card = byId('setup-card');
  if (!scene || !card || !root.clientWidth) return;
  const text = card.offsetLeft + card.offsetWidth + 24;
  const layout = paintScene(scene, {width: root.clientWidth, height: root.clientHeight, text, ...shown});
  card.style.marginBottom = `${Math.round(layout.low)}px`;
}

let painted = '';

/**
 * Pinta a tela de agora. Devolve `true` quando a tela foi refeita.
 * @param {Screen} screen
 * @param {{name: string, figure: string}} live o nome digitado e a figura que vale
 * @param {string} language
 * @returns {boolean}
 */
export function paintScreen(screen, live, language) {
  const card = byId('setup-card');
  const {blocked, progress, wait, error, ...fixed} = screen;
  const key = JSON.stringify([fixed, !!progress, language]);
  const fresh = key !== painted;
  if (fresh) {
    painted = key;
    const active = card.contains(document.activeElement) ? document.activeElement : null;
    const focused = active?.id;
    const ring = !!active?.matches(':focus-visible');
    const typed = /** @type {HTMLInputElement|null} */ (byId('setup-secret'))?.value ?? '';
    const same = card.dataset.step === screen.id;
    card.dataset.step = screen.id;
    card.replaceChildren(
      ...(screen.step ? [make('p', {class: 'setup-count', id: 'setup-count'}, t('setup.count', {step: screen.step}))] : []),
      make('h1', {id: 'setup-title', tabindex: '-1'}, screen.title),
      ...(screen.body ? [make('p', {class: 'setup-lead'}, screen.body)] : []),
      ...blocks(screen, live),
      make('div', {class: 'setup-actions'},
        ...actionButton(screen.primary, 'setup-next', 'setup-main'),
        ...actionButton(screen.secondary, 'setup-back', 'setup-second'),
        ...actionButton(screen.link, screen.link?.action === 'free' ? 'setup-free' : 'setup-link', 'setup-link')));
    if (!same) card.scrollTop = 0;
    const secret = /** @type {HTMLInputElement|null} */ (byId('setup-secret'));
    if (same && secret) secret.value = typed;
    if (same && focused) byId(focused)?.focus(/** @type {FocusOptions} */ ({preventScroll: true, focusVisible: ring}));
    byId('setup').setAttribute('aria-labelledby', 'setup-title');
  }
  paintLive(screen, live);
  byId('setup').dataset.step = String(screen.step);
  shown = {step: screen.step, percent: progress?.reached};
  drawScene();
  return fresh;
}

/** O campo da tela, o botão principal livre ou o título. @returns {HTMLElement|null} */
export function focusTarget() {
  const next = /** @type {HTMLButtonElement|null} */ (byId('setup-next'));
  return byId('first-run-name') ?? byId('setup-secret') ?? (next && !next.disabled ? next : byId('setup-title'));
}
