// @ts-check
// A curva com barras do topo e a do rodapé. O build usa as mesmas contas para gravar o
// primeiro desenho no HTML; no navegador, a do topo vira outra quando a matéria muda.

/** @typedef {'calc'|'fis'|'alg'} Materia */
/** @typedef {{W: number, H: number, base: number, alt: number, cx: number, s: number, inc: number, passo: number, vao: number}} Medidas */

/** @type {Medidas} */
export const LARGA = {W: 1440, H: 1180, base: 770, alt: 640, cx: 1150, s: 185, inc: 60, passo: 20, vao: 2};
/** @type {Medidas} */
export const ESTREITA = {W: 390, H: 940, base: 690, alt: 190, cx: 318, s: 62, inc: 24, passo: 13, vao: 1.5};

/**
 * A altura relativa (0 a 1) de cada matéria: sino no Cálculo, onda na Física, triângulo na Álgebra.
 * @param {Materia} materia @param {number} x @param {Medidas} m
 */
function forma(materia, x, {cx, s}) {
  if (materia === 'alg') return Math.max(0, 1 - Math.abs(x - cx) / (s * 1.75));
  const sino = Math.exp(-((x - cx) ** 2) / (2 * s * s));
  return materia === 'fis' ? sino * (0.62 + 0.38 * Math.cos((x - cx) / (s * 0.155))) : sino;
}

/**
 * Os dois traçados da curva, no meio do caminho entre duas matérias quando `k` < 1.
 * @param {Medidas} m @param {Materia} [para] @param {Materia} [de] @param {number} [k]
 * @returns {{barras: string, linha: string}}
 * @example curva(LARGA, 'fis', 'calc', 0.5).linha // 'M0.0 770.0L…'
 */
export function curva(m, para = 'calc', de = para, k = 1) {
  const {W, H, base, alt, inc, passo, vao} = m;
  const y = (/** @type {number} */ x) => (base - alt * (forma(de, x, m) * (1 - k) + forma(para, x, m) * k) - (inc * x) / W).toFixed(1);
  let barras = `M0 ${base + 10}H${W}V${H}H0z`, linha = '';
  for (let x = 0; x < W; x += passo) barras += `M${x + vao / 2} ${H}V${y(x + passo / 2)}h${passo - vao}V${H}z`;
  for (let i = 0; i <= 240; i++) linha += `${i ? 'L' : 'M'}${((i * W) / 240).toFixed(1)} ${y((i * W) / 240)}`;
  return {barras, linha};
}

/** A soma que cresce no rodapé. @returns {{barras: string, linha: string}} */
export function curvaDoRodape() {
  const W = 1440, H = 110, y = (/** @type {number} */ x) => (H - 14 - (H - 34) * (x / W) ** 2.2).toFixed(1);
  let barras = '', linha = '';
  for (let x = 0; x < W; x += 20) barras += `M${x + 1} ${H}V${y(x + 10)}h18V${H}z`;
  for (let x = 0; x <= W; x += 20) linha += `${x ? 'L' : 'M'}${x} ${y(x)}`;
  return {barras, linha};
}

/** O gráfico de g(x) = eˣ cos x na aba Gráfico. x de −4 a 2,2. */
export const g = (/** @type {number} */ x) => Math.exp(x) * Math.cos(x);
export const inclinacao = (/** @type {number} */ x) => Math.exp(x) * (Math.cos(x) - Math.sin(x));
export const naTela = (/** @type {number} */ x, /** @type {number} */ y) => [266 + 64 * x, 150 - 44 * y];
export function graficoDeG() {
  let d = '';
  for (let i = 0; i <= 124; i++) { const x = -4 + i * 0.05; d += `${i ? 'L' : 'M'}${naTela(x, g(x)).map((v) => v.toFixed(1)).join(' ')}`; }
  return d;
}
