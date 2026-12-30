// @ts-check
/* Espiar a página: parar o mouse (ou o foco do teclado) numa citação
   (`button.pdf-ref`) mostra a página citada numa prévia, sem trocar o que está
   aberto. Aqui ficam o lugar na janela, o tempo de espera, o cache do desenho e
   os gestos; quem abre o arquivo entra por parâmetro (`load`). */
import {pageCanvas} from './page-canvas.mjs';
import {acquirePageLease, cleanupPageIfIdle} from './pdf-page-cleanup.mjs';

export const PEEK_DELAY = 300;
export const PEEK_WIDTH = 300;
const GAP = 8;
const EDGE = 8;
const BESIDE_MIN = 180;
const CACHE = 8;
const REF = 'button.pdf-ref';

/**
 * Onde a prévia cabe: acima, abaixo ou ao lado da citação (o lado que a deixar
 * maior), inteira dentro da janela e sem cobrir a citação. Se nesse lugar ela
 * tapar a resposta, vai para fora dela, do lado do PDF, quando couber legível.
 * @param {{left: number, right: number, top: number, bottom: number}} at a citação
 * @param {{width: number, height: number}} view a janela
 * @param {number} aspect altura sobre largura da página
 * @param {{left: number, right: number, top: number, bottom: number}|null} [answer] a resposta que tem a citação
 * @returns {{left: number, top: number, width: number, height: number}|null} null = não cabe
 * @example placePeek({left: 0, right: 60, top: 700, bottom: 718}, {width: 1024, height: 768}, 1.41)
 */
export function placePeek(at, view, aspect, answer = null) {
  const tall = view.height - 2 * EDGE;
  const wide = view.width - 2 * EDGE;
  const clamp = (value, max) => Math.max(EDGE, Math.min(value, max));
  const sides = [
    ['above', Math.min(wide, (at.top - GAP - EDGE) / aspect)],
    ['below', Math.min(wide, (view.height - at.bottom - GAP - EDGE) / aspect)],
    ['left', Math.min(at.left - GAP - EDGE, tall / aspect)],
    ['right', Math.min(view.width - at.right - GAP - EDGE, tall / aspect)],
  ].map(([side, width]) => ({side, width: Math.floor(Math.min(PEEK_WIDTH, Number(width)))}));
  /* Empate fica na ordem da lista: acima primeiro. */
  const best = sides.reduce((a, b) => (b.width > a.width ? b : a));
  const {width, side} = best;
  if (width < 80) return null;
  const height = Math.floor(width * aspect);
  const vertical = side === 'above' || side === 'below';
  const left = vertical ? clamp((at.left + at.right - width) / 2, view.width - EDGE - width)
    : side === 'left' ? at.left - GAP - width : at.right + GAP;
  const top = !vertical ? clamp((at.top + at.bottom - height) / 2, view.height - EDGE - height)
    : side === 'above' ? at.top - GAP - height : at.bottom + GAP;
  const near = {left: Math.round(left), top: Math.round(top), width, height};
  if (!answer || near.left >= answer.right || near.left + width <= answer.left || near.top >= answer.bottom || near.top + height <= answer.top) return near;
  const fit = (room) => Math.floor(Math.min(PEEK_WIDTH, room - GAP - EDGE, tall / aspect));
  const before = fit(answer.left);
  const after = fit(view.width - answer.right);
  const beside = Math.max(before, after);
  if (beside < BESIDE_MIN) return near;
  const besideHeight = Math.floor(beside * aspect);
  return {
    left: Math.round(before >= after ? answer.left - GAP - beside : answer.right + GAP),
    top: Math.round(clamp((at.top + at.bottom - besideHeight) / 2, view.height - EDGE - besideHeight)),
    width: beside, height: besideHeight,
  };
}

/**
 * Desenha a página `number` na largura da prévia. Página que o arquivo não tem
 * não vira prévia: mostrar a última no lugar enganaria.
 * @param {any} doc documento do pdf.js @param {number} number 1-based
 * @param {number} rotation giro escolhido no leitor @param {number} dpr
 * @returns {Promise<{canvas: HTMLCanvasElement, aspect: number}|null>}
 * @example await renderPeekPage(doc, 15, 0, devicePixelRatio)
 */
export async function renderPeekPage(doc, number, rotation, dpr) {
  if (number > doc.numPages) return null;
  const releaseLease = acquirePageLease(doc, number);
  let page = null;
  try {
    page = await doc.getPage(number);
    const turned = ((page.rotate || 0) + rotation) % 360;
    const base = page.getViewport({scale: 1, rotation: turned});
    const viewport = page.getViewport({scale: PEEK_WIDTH / base.width, rotation: turned});
    const {canvas, transform} = pageCanvas(viewport, Math.min(2, dpr || 1));
    await page.render({canvas, viewport, transform}).promise;
    canvas.style.width = '';
    canvas.style.height = '';
    return {canvas, aspect: viewport.height / viewport.width};
  } finally {
    releaseLease();
    if (page) cleanupPageIfIdle(doc, number, page);
  }
}

/**
 * Liga a prévia às citações da janela.
 * @param {{
 *  doc: Document, win: Window,
 *  resolve: (ref: HTMLElement) => ({path: string, page: number, key: string, dark: boolean, label: string}|null),
 *  load: (target: {path: string, page: number}) => Promise<{canvas: HTMLCanvasElement, aspect: number}|null>,
 * }} deps
 * @returns {{hide: () => boolean}}
 * @example bindCitePeek({doc: document, win: window, resolve, load})
 */
export function bindCitePeek({doc, win, resolve, load}) {
  /** @type {Map<string, Promise<{canvas: HTMLCanvasElement, aspect: number}|null>>} */
  const drawn = new Map();
  let anchor = /** @type {any} */ (null);
  let box = /** @type {any} */ (null);
  let aspect = 0;
  let timer = 0;
  const gone = win.MutationObserver ? new win.MutationObserver(() => { if (anchor && !anchor.isConnected) hide(); }) : null;

  function hide() {
    const shown = !!box;
    win.clearTimeout(timer);
    gone?.disconnect();
    anchor?.removeAttribute('aria-describedby');
    box?.remove();
    anchor = box = null;
    return shown;
  }

  function drawing(target) {
    let job = drawn.get(target.key);
    if (job) drawn.delete(target.key);
    else job = load(target).catch(() => null).then((shot) => { if (!shot) drawn.delete(target.key); return shot; });
    drawn.set(target.key, job);
    if (drawn.size > CACHE) {
      const [oldest, dropped] = drawn.entries().next().value;
      drawn.delete(oldest);
      dropped.then(erase);
    }
    return job;
  }

  /* Zerar solta a memória do desenho agora, não na coleta de lixo. */
  function erase(shot) {
    if (shot) shot.canvas.width = shot.canvas.height = 0;
  }

  function place() {
    const at = anchor.getBoundingClientRect();
    const view = {width: win.innerWidth, height: win.innerHeight};
    const spot = at.bottom > 0 && at.top < view.height ? placePeek(at, view, aspect, anchor.closest('.body')?.getBoundingClientRect()) : null;
    if (!spot) return false;
    for (const [key, value] of Object.entries(spot)) box.style[key] = `${value}px`;
    return true;
  }

  async function show(ref) {
    const target = resolve(ref);
    if (!target) return;
    const job = drawing(target);
    const shot = await job;
    /* Desenho que já saiu do cache foi zerado: quem voltou à citação pediu outro. */
    /* Sair e voltar antes de carregar chama isto duas vezes: uma caixa só. */
    if (box || !shot || drawn.get(target.key) !== job || anchor !== ref || !ref.isConnected) return;
    aspect = shot.aspect;
    box = doc.createElement('div');
    box.className = `cite-peek${target.dark ? ' inverted' : ''}`;
    box.id = 'cite-peek';
    box.setAttribute('role', 'tooltip');
    shot.canvas.setAttribute('role', 'img');
    shot.canvas.setAttribute('aria-label', target.label);
    box.append(shot.canvas);
    /* Com diálogo aberto, só o que está dentro dele fica por cima. */
    const dialogs = doc.querySelectorAll('dialog[open]');
    (dialogs.length ? dialogs[dialogs.length - 1] : doc.body).append(box);
    if (!place()) { hide(); return; }
    ref.setAttribute('aria-describedby', 'cite-peek');
    gone?.observe(doc.body, {childList: true, subtree: true});
  }

  function enter(ref) {
    if (ref === anchor) return;
    hide();
    anchor = ref;
    timer = win.setTimeout(() => show(ref), PEEK_DELAY);
  }

  const refOf = (event) => /** @type {any} */ (event.target)?.closest?.(REF) || null;
  /* A prévia já diz o que o balão do `title` diria, e os dois se cobririam.
     Em captura na janela para chegar antes do `tooltip.mjs`. */
  const quiet = (ref) => { ref.setAttribute('data-no-tip', ''); ref.removeAttribute('title'); };
  win.addEventListener('pointerover', (event) => {
    const ref = refOf(event);
    if (!ref || /** @type {PointerEvent} */ (event).pointerType === 'touch') return;
    quiet(ref);
    enter(ref);
  }, true);
  win.addEventListener('pointerout', (event) => {
    const ref = refOf(event);
    if (ref && ref === anchor && !ref.contains(/** @type {any} */ (event).relatedTarget)) hide();
  }, true);
  win.addEventListener('focusin', (event) => {
    const ref = refOf(event);
    /* Foco de clique não abre prévia: clicar já abre a página. */
    if (!ref || !ref.matches(':focus-visible')) return;
    quiet(ref);
    enter(ref);
  }, true);
  win.addEventListener('focusout', (event) => { if (anchor && refOf(event) === anchor) hide(); }, true);
  win.addEventListener('pointerdown', () => { hide(); }, true);
  win.addEventListener('click', () => { hide(); }, true);
  /* O Esc que fecha a prévia para nela: não fecha camada de baixo nem o turno. */
  win.addEventListener('keydown', (event) => {
    if (/** @type {KeyboardEvent} */ (event).key !== 'Escape' || !hide()) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  /* Rolar o que leva a citação (inclusive o Tab que a traz à vista) a acompanha. */
  win.addEventListener('scroll', (event) => {
    if (box && /** @type {any} */ (event.target)?.contains?.(anchor) && !place()) hide();
  }, true);
  win.addEventListener('resize', () => { hide(); });
  win.addEventListener('blur', () => { hide(); });
  win.addEventListener('desk-conversation-changed', () => { hide(); });
  return {hide};
}
