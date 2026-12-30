// @ts-check
/* Desenhos à mão que marcam um acerto e o fim da revisão. O estado de repouso é
   o desenho pronto, e a pilha é só ele. No visto, `since` é a hora do acerto, e
   o traço só corre nessa janela. As telas se redesenham inteiras logo depois
   de uma resposta: contar da hora do acerto, e não do nó, faz o movimento
   continuar de onde estava em vez de recomeçar. */
import {reducedMotion} from './settings/accessibility-preferences.mjs';

export const CHECK_MS = 240;
/** Entre um visto e o seguinte na correção do simulado, até `CHECK_STEPS`. */
export const CHECK_STEP = 60;
const CHECK_STEPS = 5;

/** @param {SVGElement} svg @param {number} since @param {number} total @param {number} delay @param {Document} doc */
function play(svg, since, total, delay, doc) {
  const spent = Date.now() - since;
  if (!since || spent < 0 || spent >= total + delay || reducedMotion(doc)) return svg;
  svg.classList.add('drawing');
  svg.style.setProperty('--from', `${delay - spent}ms`);
  return svg;
}

/** @param {Document} doc @param {string} tag @param {Record<string, string>} attrs @param {Element[]} kids */
function shape(doc, tag, attrs, ...kids) {
  const el = /** @type {SVGElement} */ (doc.createElementNS('http://www.w3.org/2000/svg', tag));
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.append(...kids);
  return el;
}

/**
 * O visto à caneta, na cor da matéria. Quem lê em voz alta recebe o texto ao lado.
 * @param {{since?: number, order?: number, doc?: Document}} [options] `since`: quando acertou; `order`: a posição entre os acertos
 * @returns {SVGElement}
 * @example mark.append(penCheck({since: Date.now()}))
 */
export function penCheck({since = 0, order = 0, doc = document} = {}) {
  const svg = shape(doc, 'svg', {class: 'pen-check', viewBox: '0 0 30 26', 'aria-hidden': 'true'},
    shape(doc, 'path', {pathLength: '1', d: 'M4 14.5C6.6 16.4 8.9 19 10.6 22.4C13.6 14.6 18.6 8 26 3.2'}));
  return play(svg, since, CHECK_MS, Math.min(order, CHECK_STEPS) * CHECK_STEP, doc);
}

/** Onde cada carta descansa e o que traz desenhado. @type {Array<[string, string[]]>} */
const CARDS = [
  ['translate(-4 9) rotate(-5)', []],
  ['translate(5 4) rotate(4)', []],
  ['translate(0 -4) rotate(-1)', ['M-26 20C-12 20 -10 -14 3 -14C16 -14 17 20 31 20Z', 'M-30 16C-15 16 -13 -18 0 -18C13 -18 15 16 30 16']],
];

/**
 * As cartas revisadas numa pilha, para quem acabou de revisar.
 * @param {Document} [doc]
 * @returns {SVGElement}
 * @example done.prepend(cardPile())
 */
export function cardPile(doc = document) {
  const cards = CARDS.map(([rest, art]) => shape(doc, 'g', {transform: rest},
    shape(doc, 'rect', {x: '-47', y: '-33', width: '94', height: '66', rx: '8'}),
    ...art.map((d, line) => shape(doc, 'path', line ? {d} : {class: 'fill', d}))));
  return shape(doc, 'svg', {class: 'card-pile', viewBox: '-110 -62 220 124', 'aria-hidden': 'true'}, ...cards);
}
