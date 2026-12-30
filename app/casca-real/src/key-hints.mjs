// @ts-check
/* As etiquetas de atalho junto dos botões à vista, enquanto a pessoa segura ⌘.
   Ficam numa camada solta, sem clique e fora do leitor de tela: nada se move.
   O texto é o do `keys.mjs`, com o atalho que a pessoa trocou. */
import {effective, format} from './keys.mjs';
import {createHold, placeHint} from './key-hints-model.mjs';

const STORE = 'mesa.keyHints';

/** Botão, ação do catálogo; `combo` para o que o catálogo não tem. `one` põe só
 * no leitor em foco, que é onde o atalho age.
 * @type {{selector: string, action?: string, combo?: string, one?: boolean}[]} */
const TARGETS = [
  {selector: '#side-toggle', action: 'side-nav'},
  {selector: '#palette-field', action: 'command-palette'},
  {selector: '#new-tab', action: 'new-course'},
  {selector: '#settings-trigger', action: 'settings'},
  {selector: '#side-help', action: 'help'},
  {selector: '#chat-collapse', action: 'chat-toggle'},
  {selector: '#chat-restore', action: 'chat-toggle'},
  {selector: '#check', action: 'check'},
  {selector: '#attach', combo: 'Mod+V'},
  {selector: '.pdf-panel .find-toggle', action: 'pdf-find', one: true},
  {selector: '.pdf-panel .invert', action: 'invert', one: true},
  {selector: '[data-key-action="reopen-tab"]', action: 'reopen-tab'},
];

/** A escolha da pessoa; ligado de fábrica. @returns {boolean} @example keyHintsOn() */
export function keyHintsOn() {
  try { return localStorage.getItem(STORE) !== '0'; } catch { return true; }
}

/** @param {boolean} on @returns {void} @example setKeyHints(false) */
export function setKeyHints(on) {
  try {
    if (on) localStorage.removeItem(STORE);
    else localStorage.setItem(STORE, '0');
  } catch {}
}

/** À vista de verdade: desenhado e sem nada por cima. @param {Element} el */
function seen(el) {
  const box = el.getBoundingClientRect();
  if (!box.width || !box.height) return false;
  if (el.checkVisibility && !el.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})) return false;
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return !!hit && (el === hit || el.contains(hit));
}

/** @returns {{el: Element, text: string}[]} */
function targets() {
  const found = [];
  for (const {selector, action, combo, one} of TARGETS) {
    const accel = action ? effective(action) : combo;
    if (!accel) continue;
    let nodes = [...document.querySelectorAll(selector)].filter(seen);
    if (one) nodes = [nodes.find((el) => el.closest('.pdf-panel')?.contains(document.activeElement)) ?? nodes[0]].filter(Boolean);
    for (const el of nodes) found.push({el, text: format(accel)});
  }
  /* ⌘1…⌘9 vão às matérias, na ordem da lista (a Livre fica de fora). */
  const courses = [...document.querySelectorAll('#course-tabs button[role="tab"][data-id]')]
    .filter((el) => !['mesa-free', 'review', 'plan', 'geogebra', '/livros'].includes(el.getAttribute('data-id') ?? ''));
  courses.slice(0, 9).forEach((el, index) => { if (seen(el)) found.push({el, text: format(`Mod+${index + 1}`)}); });
  return found;
}

/** O texto do próprio botão: num nome comprido, o fim da linha não está livre.
 * @param {Element} el @returns {DOMRect[]} */
function words(el) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const boxes = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    /* O que o botão corta com reticências não conta além da borda dele. */
    const own = el.getBoundingClientRect();
    for (const box of range.getClientRects()) boxes.push(new DOMRect(box.x, box.y, Math.max(0, Math.min(box.right, own.right) - box.x), box.height));
  }
  return boxes;
}

/** @type {HTMLElement|null} */
let layer = null;

function hide() {
  layer?.remove();
  layer = null;
}

function show() {
  hide();
  /* Com diálogo modal ou gravando um atalho, os atalhos não valem. */
  if (!keyHintsOn() || document.querySelector('dialog:modal, .keys-row.recording')) return;
  const list = targets();
  if (!list.length) return;
  layer = document.createElement('div');
  layer.className = 'key-hints';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  const neighbors = [...document.querySelectorAll('button, [role="tab"], input, summa-composer')]
    .filter((el) => seen(el)).map((el) => ({el, box: el.getBoundingClientRect()}));
  /** @type {import('./key-hints-model.mjs').Box[]} */
  const placed = [];
  const view = {width: window.innerWidth, height: window.innerHeight};
  for (const {el, text} of list) {
    const hint = document.createElement('kbd');
    hint.textContent = text;
    layer.append(hint);
    const size = {width: hint.offsetWidth, height: hint.offsetHeight};
    const taken = neighbors.filter((other) => other.el !== el && !other.el.contains(el) && !el.contains(other.el)).map((other) => other.box);
    const spot = placeHint(el.getBoundingClientRect(), size, [...taken, ...words(el), ...placed], view);
    if (!spot) { hint.remove(); continue; }
    hint.style.left = `${spot.left}px`;
    hint.style.top = `${spot.top}px`;
    placed.push({left: spot.left, top: spot.top, right: spot.left + size.width, bottom: spot.top + size.height});
  }
}

/** Liga o gesto e a caixa das Configurações. Uma vez, no boot.
 * @returns {void} @example initKeyHints() */
export function initKeyHints() {
  const hold = createHold({isMac: navigator.userAgent.includes('Mac'), show, hide});
  window.addEventListener('keydown', hold.keydown, true);
  window.addEventListener('keyup', hold.keyup, true);
  for (const type of ['pointerdown', 'wheel', 'blur', 'resize', 'compositionstart']) {
    window.addEventListener(type, (event) => {
      /* `blur` de um campo sobe na captura; só a janela perdendo o foco conta. */
      if (type !== 'blur' || event.target === window) hold.stop();
    }, {capture: true, passive: true});
  }
  document.addEventListener('visibilitychange', hold.stop);
  const box = /** @type {HTMLInputElement|null} */ (document.getElementById('key-hints'));
  if (!box) return;
  box.checked = keyHintsOn();
  box.addEventListener('change', () => setKeyHints(box.checked));
}
