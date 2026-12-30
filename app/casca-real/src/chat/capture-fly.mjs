// @ts-check
/* A captura do Conferir encolhe da tela até a miniatura onde ela fica na
   mensagem: um movimento só, de transform e opacity. É enfeite sobre um anexo
   que já está na bandeja, então qualquer outra ação o apaga na hora. */
import {reducedMotion} from '../settings/accessibility-preferences.mjs';

export const FLY_MS = 300;
const EASE = 'cubic-bezier(.2,0,.1,1)';
/** Quanto da janela a imagem ocupa na partida: maior que isto, o papel branco vira um clarão no tema escuro. */
const START = 0.45;
/** O que interrompe: a pessoa agindo, a conversa mudando ou a janela mudando. */
const STOPPERS = ['pointerdown', 'keydown', 'wheel', 'resize', 'desk-conversation-changed', 'desk-busy'];

let stop = () => {};

/** O retângulo de uma imagem `ratio` (largura/altura) inteira e centrada na caixa. */
function contain(box, ratio) {
  const width = Math.min(box.width, box.height * ratio);
  const height = width / ratio;
  return {left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height};
}

/**
 * @param {{width: number, height: number}} view a janela
 * @param {{left: number, top: number, width: number, height: number}} thumb a miniatura
 * @param {number} ratio largura sobre altura da captura
 * @returns {{from: {left: number, top: number, width: number, height: number}, end: string}}
 *   a caixa de partida e o `transform` que a leva até a miniatura
 * @example flightPath({width: 1000, height: 800}, {left: 700, top: 700, width: 54, height: 54}, 1.5)
 */
export function flightPath(view, thumb, ratio) {
  const from = contain({left: view.width * (1 - START) / 2, top: view.height * (1 - START) / 2, width: view.width * START, height: view.height * START}, ratio);
  const to = contain(thumb, ratio);
  return {from, end: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`};
}

/**
 * Anima a última imagem de `tray` chegando. Com movimento reduzido ou sem
 * miniatura à vista não faz nada: a bandeja já está no estado final.
 * @param {{tray: string, src?: string, doc?: Document, win?: Window}} options
 * @returns {Promise<void>}
 * @example void flyCapture({tray: '#attachments', src: S.attachments.at(-1)?.dataUrl})
 */
export async function flyCapture({tray, src, doc = document, win = window}) {
  stop();
  if (reducedMotion(doc)) return;
  const images = /** @type {HTMLImageElement[]} */ ([...(doc.querySelector(tray)?.querySelectorAll('img') || [])]);
  const thumb = images.findLast((image) => image.src === src) ?? images.at(-1);
  if (!thumb) return;
  /* O cartão inteiro espera: o × sozinho no lugar vazio pareceria defeito. */
  const slot = /** @type {HTMLElement} */ (thumb.closest('.attachment') || thumb);
  let done = false;
  let ghost = /** @type {HTMLImageElement|null} */ (null);
  let motion = /** @type {Animation|null} */ (null);
  const end = () => {
    if (done) return;
    done = true;
    for (const type of STOPPERS) win.removeEventListener(type, end, true);
    motion?.cancel();
    ghost?.remove();
    slot.style.visibility = '';
  };
  stop = end;
  for (const type of STOPPERS) win.addEventListener(type, end, true);
  /* Sem as medidas naturais não há proporção. */
  try { await thumb.decode(); } catch { end(); }
  if (done) return;
  const box = thumb.getBoundingClientRect();
  if (!thumb.isConnected || !box.width || !thumb.naturalHeight) { end(); return; }
  const {from, end: arrival} = flightPath({width: win.innerWidth, height: win.innerHeight}, box, thumb.naturalWidth / thumb.naturalHeight);
  ghost = doc.createElement('img');
  ghost.src = thumb.src;
  ghost.alt = '';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.className = 'capture-fly';
  for (const [key, value] of Object.entries(from)) ghost.style[/** @type {'left'} */ (key)] = `${value}px`;
  doc.body.append(ghost);
  slot.style.visibility = 'hidden';
  motion = ghost.animate([{transform: 'none', opacity: 0}, {opacity: 1, offset: 0.4}, {transform: arrival, opacity: 1}], {duration: FLY_MS, easing: EASE, fill: 'forwards'});
  motion.onfinish = end;
}
