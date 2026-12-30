// @ts-check
/* A faixa de esforço no rodapé do popover de modelo (acabamento da #59): os
   níveis que o motor oferece viram botões lado a lado (Desligado · Baixo ·
   Médio · Alto…), no lugar do `<select id="thinking-select">`. É um
   `role=radiogroup` com foco itinerante: Tab entra no nível marcado, ←→ (e ↑↓)
   andam com volta e já escolhem, Home e End vão às pontas, como um grupo de
   rádios nativo. Os caps são os de antes: quem decide se a faixa está à vista e
   travada é `state.mjs` (`#effort-field`, `capabilities().effort`).

   A faixa é uma instância desde a #548: o chat usa `#effort-strip` pelas
   funções de sempre; o tutor do livro monta a sua no popover do rodapé.

   Travada, a faixa usa `aria-disabled` e não `disabled`: o foco fica nela no
   meio de uma troca (o host trava enquanto o motor confirma o nível). */

import {icon} from '../icons.mjs';

const STRIP = '#effort-strip';

/** Até aqui os níveis cabem lado a lado; com mais, uma linha abre a lista. */
const SIDE_BY_SIDE = 4;

const EFFORT_LEVELS = ['default', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
/* O nível `default` deixa o MOTOR escolher; no OpenCode ele é "Automático" (#58: no
   OpenCode a faixa dizia "Padrão do Claude"). Motor sem nome próprio fica com
   o "Padrão" neutro. */
const DEFAULT_EFFORT_KEYS = {opencode: 'effort.defaultOpenCode'};

/**
 * Texto de um nível de esforço no idioma da tela; nível desconhecido volta cru.
 * `effortLevelText('default', 'opencode', t)` → "Automático"
 * @param {string} level @param {string} engine @param {(key: string) => string} t
 * @returns {string}
 */
export function effortLevelText(level, engine, t) {
  if (level === 'default') return t(Object.hasOwn(DEFAULT_EFFORT_KEYS, engine) ? DEFAULT_EFFORT_KEYS[engine] : 'effort.default');
  return EFFORT_LEVELS.includes(level) ? t(`effort.${level}`) : level;
}

/** @typedef {{levels: string[], value: string, label: (level: string) => string, title?: string, lone?: string}} EffortStripView */
/** @typedef {{levels: string[], value: string, disabled: boolean, onPick: null | ((level: string) => void)}} EffortStripState */

/**
 * Monta uma faixa de esforço sobre `box`, com o clique e o teclado ligados. O
 * `pick` recebe o nível escolhido; `render` pinta e `setDisabled` trava.
 * `const strip = createEffortStrip(document.querySelector('#effort-strip'), {pick: level => settings({level})})`
 * @param {HTMLElement | null} box
 * @param {{pick: (level: string) => void}} wiring
 * @returns {{render: (view: EffortStripView) => void, setDisabled: (disabled: boolean) => void}}
 */
export function createEffortStrip(box, {pick}) {
  /** @type {EffortStripState} */
  const strip = {levels: [], value: '', disabled: true, onPick: pick || null};
  if (!box) return {render() {}, setDisabled() {}};
  box.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[role="radio"][data-level]') : null;
    if (!button) return;
    choose(box, strip, /** @type {HTMLElement} */ (button).dataset.level || '');
    const field = /** @type {HTMLElement | null} */ (box.closest('.effort-field.open'));
    if (field) { openLevels(field, false); /** @type {HTMLElement | null} */ (field.querySelector('.effort-line'))?.focus(); }
  });
  box.addEventListener('keydown', (event) => onKeydown(box, strip, event));
  return {
    render(view) { renderStrip(box, strip, view); },
    setDisabled(disabled) { setStripDisabled(box, strip, disabled); },
  };
}

/** @type {null | ((level: string) => void)} */
let chatPick = null;
/** @type {ReturnType<typeof createEffortStrip> | null} */
let chatStrip = null;

/** @returns {ReturnType<typeof createEffortStrip> | null} */
function chatEffort() {
  if (chatStrip) return chatStrip;
  const box = document.querySelector(STRIP);
  if (!box) return null;
  chatStrip = createEffortStrip(box, {pick: (level) => chatPick?.(level)});
  return chatStrip;
}

/**
 * Liga o clique e o teclado da faixa do chat; `pick` recebe o nível escolhido.
 * @param {{pick: (level: string) => void}} wiring
 */
export function initEffortStrip({pick}) {
  chatPick = pick;
  chatEffort();
}

/**
 * Pinta os níveis do motor e marca o atual. `label` dá o texto de cada nível no
 * idioma da tela; `title` explica a faixa travada (Claude sem modelo explícito).
 * `renderEffortStrip({levels: ['off', 'low', 'high'], value: 'low', label: (l) => l})`
 * @param {EffortStripView} view
 */
export function renderEffortStrip(view) {
  chatEffort()?.render(view);
}

/**
 * Trava ou solta a faixa do chat (turno em andamento, motor sem esforço).
 * @param {boolean} disabled
 */
export function setEffortStripDisabled(disabled) {
  chatEffort()?.setDisabled(disabled);
}

/** @param {HTMLElement} box @param {EffortStripState} strip @param {EffortStripView} view */
function renderStrip(box, strip, {levels, value, label, title = '', lone = ''}) {
  strip.levels = [...levels];
  strip.value = value;
  box.title = title;
  paintLone(box, levels.length <= 1 ? lone : '');
  paintLine(box, levels.length > SIDE_BY_SIDE ? label(value) : '');
  const fresh = strip.levels.map((level) => radioOf(level, label(level)));
  /* Repintar a cada confirmação do host tirava o foco de quem anda com ←→:
     com os mesmos botões, só as marcas mudam; reconstruída, o foco volta. */
  if (!sameButtons(box, fresh)) {
    const hadFocus = box.contains(document.activeElement);
    box.replaceChildren(...fresh);
    paintChecked(box, strip);
    if (hadFocus) /** @type {HTMLElement | null} */ (box.querySelector('[tabindex="0"]'))?.focus();
  } else paintChecked(box, strip);
  setStripDisabled(box, strip, strip.disabled);
}

/* Um nível só não é escolha (rodada 3 de revisão, 2026-12-04): o
   "Automático" sozinho parecia um botão sem função. A faixa sai da vista e uma
   frase diz por quê: falta escolher um modelo, ou o modelo não tem níveis. */
/** @param {HTMLElement} box @param {string} text */
function paintLone(box, text) {
  box.hidden = !!text;
  /* Os testes de unidade usam um DOM de mentira, sem `after`: lá só a faixa conta. */
  if (typeof box.after !== 'function') return;
  let note = /** @type {HTMLElement | null} */ (box.parentElement?.querySelector?.('.effort-lone') || null);
  if (!note && text) {
    note = document.createElement('span');
    note.className = 'effort-lone';
    box.after(note);
  }
  if (note) { note.hidden = !text; note.textContent = text; }
}

/* Muitos níveis (o OpenCode chega a sete): "Esforço  Automático ⌄" abre os
   níveis no lugar da lista de modelos, um por linha. Só no seletor de modelo
   (`.effort-field`); as faixas das Configurações seguem lado a lado. */
/** @param {HTMLElement} box @param {string} text o nível em uso; vazio quando os níveis cabem na faixa */
function paintLine(box, text) {
  const field = /** @type {HTMLElement | null} */ (typeof box.closest === 'function' ? box.closest('.effort-field') : null);
  if (!field) return;
  let line = /** @type {HTMLButtonElement | null} */ (field.querySelector('.effort-line'));
  if (!line && text) {
    line = document.createElement('button');
    line.type = 'button';
    line.className = 'effort-line';
    line.setAttribute('aria-controls', box.id);
    line.innerHTML = `<span></span><b></b>${icon('chevronDown')}`;
    line.addEventListener('click', () => {
      openLevels(field, line?.getAttribute('aria-expanded') !== 'true');
      /** @type {HTMLElement | null} */ (box.querySelector('[tabindex="0"]'))?.focus();
    });
    box.before(line);
  }
  field.classList.toggle('many', !!text);
  if (!line) return;
  line.hidden = !text;
  if (!text) { openLevels(field, false); return; }
  const [label, level] = /** @type {NodeListOf<HTMLElement>} */ (line.querySelectorAll('span,b'));
  label.textContent = field.querySelector('.effort-label')?.textContent || '';
  level.textContent = text;
  if (!line.hasAttribute('aria-expanded')) line.setAttribute('aria-expanded', 'false');
}

/** @param {HTMLElement} field @param {boolean} open */
export function openLevels(field, open) {
  field.classList.toggle('open', open);
  field.querySelector('.effort-line')?.setAttribute('aria-expanded', String(open));
}

/** Os botões já na faixa são os mesmos (nível e texto) que os novos? @param {HTMLElement} box @param {HTMLElement[]} fresh */
function sameButtons(box, fresh) {
  const current = [...box.querySelectorAll('[role="radio"]')];
  return current.length === fresh.length && current.every((button, at) => /** @type {HTMLElement} */ (button).dataset.level === fresh[at].dataset.level && button.textContent === fresh[at].textContent);
}

/** @param {HTMLElement} box @param {EffortStripState} strip @param {boolean} disabled */
function setStripDisabled(box, strip, disabled) {
  strip.disabled = !!disabled;
  box.setAttribute('aria-disabled', String(strip.disabled));
  for (const button of box.querySelectorAll('[role="radio"]')) button.setAttribute('aria-disabled', String(strip.disabled));
}

/** @param {string} level @param {string} text */
function radioOf(level, text) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'effort-option';
  button.setAttribute('role', 'radio');
  button.dataset.level = level;
  button.textContent = text;
  return button;
}

/* Foco itinerante: só o nível marcado (ou o primeiro) entra na ordem do Tab. */
/** @param {HTMLElement} box @param {EffortStripState} strip */
function paintChecked(box, strip) {
  const buttons = [...box.querySelectorAll('[role="radio"]')];
  const at = Math.max(0, strip.levels.indexOf(strip.value));
  buttons.forEach((button, index) => {
    button.setAttribute('aria-checked', String(index === strip.levels.indexOf(strip.value)));
    button.setAttribute('tabindex', index === at ? '0' : '-1');
  });
}

/** @param {HTMLElement} box @param {EffortStripState} strip @param {string} level */
function choose(box, strip, level) {
  if (strip.disabled || !strip.levels.includes(level) || level === strip.value) return;
  strip.value = level;
  paintChecked(box, strip);
  strip.onPick?.(level);
}

/**
 * O índice de destino de uma tecla do grupo, com volta nas pontas; -1 se a
 * tecla não anda.
 * `effortKeyTarget('ArrowRight', 3, 2)` → `0`; `effortKeyTarget('Home', 3, 2)` → `0`
 * @param {string} key
 * @param {number} count quantos níveis há
 * @param {number} index o nível marcado
 * @returns {number}
 */
export function effortKeyTarget(key, count, index) {
  if (count <= 0) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0;
  if (!step) return -1;
  return (Math.max(0, index) + step + count) % count;
}

/** @param {HTMLElement} box @param {EffortStripState} strip @param {KeyboardEvent} event */
function onKeydown(box, strip, event) {
  const target = effortKeyTarget(event.key, strip.levels.length, strip.levels.indexOf(strip.value));
  if (target < 0) return;
  event.preventDefault();
  if (strip.disabled) return;
  choose(box, strip, strip.levels[target]);
  /** @type {HTMLElement | null | undefined} */ (box.querySelector(`[data-level="${CSS.escape(strip.levels[target])}"]`))?.focus();
}
