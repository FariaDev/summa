// @ts-check
/* A figura e a cor da matéria. A figura vem do campo `figure` do config.json
   ou é sugerida pelo nome; a cor vem do campo `color` ou da figura. Aqui só se
   decide qual é: os tons moram em `style.css` (`--sub-*`) e entram por
   `data-subject`. Nada daqui grava no config. */

/** O desenho pequeno (até 30 px) de cada figura, num quadro de 48.
 * @type {Record<string, string>} */
const FIGURES = {
  /* a curva e as barras da soma */
  calc: `<rect class='c barra' style='--n:0' x='7' y='29' width='10' height='13'/><rect class='c barra' style='--n:1' x='19' y='14' width='10' height='28'/><rect class='c barra' style='--n:2' x='31' y='25' width='10' height='17'/><path class='risca' pathLength='1' d='M5 32C14 30 15 9 23 9S33 23 43 23'/>`,
  /* o pêndulo */
  fis: `<g transform='translate(4.6 0)'><path d='M12 7H36'/><g class='pend'><circle class='c' cx='26' cy='37' r='9'/><path d='M24 7V26'/><circle cx='24' cy='35' r='9'/></g></g>`,
  /* o paralelogramo dos vetores */
  alg: `<g transform='translate(-1.6 -1)'><g class='cis'><path class='c' d='M12 41L20 14H44L36 41Z'/><path d='M9 39L17 11M9 39H34'/></g></g>`,
  /* o triângulo no círculo */
  geo: `<circle cx='24' cy='24' r='17'/><path class='c gira' d='M25 9L39 33H11Z'/>`,
  /* os pontos e a reta */
  est: `<circle class='c' cx='13' cy='25' r='5.500'/><circle class='c' cx='29' cy='34' r='5.500'/><circle class='c' cx='33' cy='11' r='5.500'/><path class='reta' d='M7 40L41 10'/>`,
  /* a árvore */
  comp: `<path d='M24 12L12 36M24 12L36 36'/><circle class='c no' style='--n:0' cx='24' cy='12' r='8'/><circle class='c no' style='--n:1' cx='12' cy='36' r='8'/><circle cx='36' cy='36' r='7' style='fill: var(--bg)'/>`,
  /* a molécula em anel */
  qui: `<g transform='translate(0 1.4)'><path class='c' d='M26 9L40 17V33L26 41L12 33V17Z'/><path d='M24 6L38 14V30L24 38L10 30V14ZM24 13L32 17.500M32 26.500L24 31M16 17.500V26.500'/></g>`,
};

/* A Livre e a matéria sem figura, no mesmo traço; não se escolhem na lista. O lápis
   tem cor só dele. A letra fica sobre o fundo da página, para se ler com qualquer cor. */
const FREE = `<g transform='rotate(45 24 24)'><path class='c' d='M21 7H33V35L27 45L21 35Z'/><path d='M17 4H29V32L23 43L17 32ZM17 12H29'/></g>`;
const LETTER = `<rect class='c' x='13' y='13' width='31' height='31' rx='8'/><rect x='5' y='5' width='32' height='32' rx='8' style='fill:var(--bg)'/><text x='21' y='29' text-anchor='middle' font-size='22' font-weight='700'></text>`;

/** As figuras que existem, na ordem do design. */
export const FIGURE_IDS = Object.freeze(Object.keys(FIGURES));

/* Pedaços do nome, sem acento e em minúsculas, em português e inglês. A ordem
   decide os nomes que casam com dois ("Geometria Analítica"). */
const HINTS = /** @type {const} */ ([
  ['geo', /\bgeom/],
  ['calc', /\bcalc|\banal[iy]/],
  ['fis', /\bfisic|\bphysic|\bmecan|\bmechan/],
  ['alg', /\blinear|\balgeb|\bvet(or|or)|\bvector/],
  ['est', /\bestat|\bstatist|\bprob/],
  ['comp', /\bcomput|\balgorit|\bdados\b|\bdata\b|\bprogra/],
  ['qui', /quimic|chemi/],
]);

/**
 * A figura sugerida pelo nome da matéria; '' quando nenhuma combina.
 * @param {unknown} name
 * @returns {string}
 * @example suggestFigure('Cálculo I') // 'calc'
 */
export function suggestFigure(name) {
  const plain = String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return HINTS.find(([, hint]) => hint.test(plain))?.[0] ?? '';
}

/** @param {number} channel canal sRGB de 0 a 1 */
const toLinear = (channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
/** @param {number} channel canal linear */
const toSrgb = (channel) => (channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055);

/** @param {string} hex @returns {[number, number, number]} OKLab */
function hexToLab(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => toLinear(parseInt(hex.slice(at, at + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** @param {[number, number, number]} lab @returns {[number, number, number]} RGB linear, pode sair de 0 a 1 */
function labToLinear([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Mesmo tom e outra luminosidade; o que não cabe em sRGB perde croma, não o tom.
 * @param {[number, number, number]} lab @param {number} lightness @returns {string} */
function withLightness([, a, b], lightness) {
  let chroma = 1;
  let rgb = labToLinear([lightness, a, b]);
  while (chroma > 0 && rgb.some((channel) => channel < -0.0005 || channel > 1.0005)) {
    chroma = Math.max(0, chroma - 0.02);
    rgb = labToLinear([lightness, a * chroma, b * chroma]);
  }
  return `#${rgb.map((channel) => Math.round(Math.min(1, Math.max(0, toSrgb(Math.max(0, channel)))) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** @param {string} hex @returns {number} luminância relativa (WCAG) */
export function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => toLinear(parseInt(hex.slice(at, at + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/* Faixas de luminância. No claro, o texto #161616 pede 5:1 sobre a cor e a cor
   pede 3:1 sobre a lateral #f5f5f5; no escuro, basta ficar clara como as
   figuras (o texto passa de 6,7:1). */
const LIGHT_RANGE = [0.243, 0.269];
const DARK_RANGE = [0.34, 0.62];
/* O botão principal leva letra branca: 4,8:1 ou mais, nos dois temas. */
const FILL_RANGE = [0.09, 0.168];

/** @param {string} hex @param {number[]} range @returns {string} */
function fit(hex, [low, high]) {
  const start = luminance(hex);
  if (start >= low && start <= high) return hex;
  const lab = hexToLab(hex);
  let from = 0;
  let to = 1;
  let out = hex;
  for (let step = 0; step < 24; step++) {
    const middle = (from + to) / 2;
    out = withLightness(lab, middle);
    const now = luminance(out);
    if (now < low) from = middle;
    else if (now > high) to = middle;
    else break;
  }
  return out;
}

/**
 * Os tons claro e escuro de uma cor livre. Só a luminosidade muda, e só quando
 * falta contraste; o valor original continua no config.json.
 * @param {unknown} color `#rrggbb`
 * @returns {{light: string, dark: string, fill: string} | null} null quando não é `#rrggbb`
 * @example subjectTones('#ffff00') // {light: '#8e8e05', dark: '#b5b511', fill: '#68680a'}
 */
export function subjectTones(color) {
  const hex = typeof color === 'string' ? color.trim().toLowerCase() : '';
  if (!/^#[0-9a-f]{6}$/.test(hex)) return null;
  return {light: fit(hex, LIGHT_RANGE), dark: fit(hex, DARK_RANGE), fill: fit(hex, FILL_RANGE)};
}

/**
 * Figura e cor de uma matéria. A Livre não tem nenhuma das duas.
 * @param {{name?: unknown, kind?: unknown, color?: unknown, figure?: unknown} | null | undefined} course
 * @returns {{figure: string, tones: {light: string, dark: string, fill: string} | null}}
 * @example subjectOf({name: 'Física I'}) // {figure: 'fis', tones: null}
 */
export function subjectOf(course) {
  if (!course || course.kind === 'free') return {figure: '', tones: null};
  const chosen = String(course.figure ?? '');
  return {
    figure: FIGURE_IDS.includes(chosen) ? chosen : suggestFigure(course.name),
    tones: subjectTones(course.color),
  };
}

/**
 * Põe a cor da matéria num elemento (`<html>` ou a própria figura).
 * @param {HTMLElement | SVGElement} el
 * @param {Parameters<typeof subjectOf>[0]} course
 * @example paintSubject(document.documentElement, course)
 */
export function paintSubject(el, course) {
  const {figure, tones} = subjectOf(course);
  const id = tones ? 'own' : figure;
  if (id) el.dataset.subject = id;
  else delete el.dataset.subject;
  if (tones) el.style.setProperty('--sub-own', `light-dark(${tones.light},${tones.dark})`);
  else el.style.removeProperty('--sub-own');
  if (tones) el.style.setProperty('--sub-own-fill', tones.fill);
  else el.style.removeProperty('--sub-own-fill');
}

/**
 * A figura da matéria pronta para entrar na página, ou null se ela não tem.
 * @param {Parameters<typeof subjectOf>[0]} course
 * @param {Document} [doc]
 * @returns {SVGElement | null}
 * @example button.prepend(subjectFigure(course))
 */
export function subjectFigure(course, doc = document) {
  const {figure} = subjectOf(course);
  if (!figure) return null;
  const svg = drawn(FIGURES[figure], doc);
  paintSubject(svg, course);
  return svg;
}

/** @param {string} drawing @param {Document} doc @returns {SVGElement} */
function drawn(drawing, doc) {
  const box = doc.createElement('template');
  box.innerHTML = `<svg class="subject-fig" viewBox="0 0 48 48" aria-hidden="true">${drawing}</svg>`;
  return /** @type {SVGElement} */ (box.content.firstElementChild);
}

/**
 * O desenho de qualquer matéria: a figura, o lápis da Livre ou a inicial num cartão.
 * @param {Parameters<typeof subjectOf>[0]} course
 * @param {Document} [doc]
 * @returns {SVGElement}
 * @example row.prepend(subjectMark({name: 'História'}))
 */
export function subjectMark(course, doc = document) {
  const figure = subjectFigure(course, doc);
  if (figure) return figure;
  const free = course?.kind === 'free';
  const svg = drawn(free ? FREE : LETTER, doc);
  paintSubject(svg, course);
  svg.dataset.subject ||= free ? 'free' : 'letter';
  const letter = svg.querySelector('text');
  if (letter) letter.textContent = String(course?.name || '').trim().slice(0, 1).toUpperCase() || '·';
  return svg;
}
