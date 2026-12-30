// @ts-check
/* As peças de movimento das cenas. Com menos movimento, nada se anima e cada
   cena mostra logo o fim. */
import {reducedMotion} from '../settings/accessibility-preferences.mjs';

export const CURVA = 'cubic-bezier(.2,0,.1,1)';

/** @param {Element|null|undefined} el @param {Keyframe[]} quadros @param {number} ms @param {KeyframeAnimationOptions} [mais] @returns {Promise<unknown>} */
export function anima(el, quadros, ms, mais) {
  if (!el || reducedMotion()) return Promise.resolve();
  return el.animate(quadros, {duration: ms, easing: CURVA, fill: 'backwards', ...mais}).finished.catch(() => {});
}

/** Aparece, com ou sem um pequeno deslocamento. @param {Element|null|undefined} el @param {number} [ms] @param {number} [y] @param {number} [delay] */
export const surge = (el, ms = 200, y = 0, delay = 0) => anima(el, [
  {opacity: 0, transform: y ? `translateY(${y}px)` : 'none'}, {opacity: 1, transform: 'none'}], ms, {delay});

/** Escreve os traços um depois do outro, cada um no tempo do seu comprimento.
 * @param {SVGGraphicsElement[]} tracos @param {number} ms */
export function risca(tracos, ms) {
  const comprimentos = tracos.map((traco) => {
    const caixa = traco.getBBox(), escala = /scale\(([\d.]+)/.exec(traco.getAttribute('transform') || '');
    return 5 + (caixa.width + caixa.height) * (escala ? Number(escala[1]) : 1);
  });
  const soma = comprimentos.reduce((a, b) => a + b, 0);
  let inicio = 0;
  return Promise.all(tracos.map((traco, i) => {
    const dura = comprimentos[i] / soma * ms;
    const fim = anima(traco, [{strokeDashoffset: 1, opacity: 0}, {opacity: 1, offset: 0.02}, {strokeDashoffset: 0, opacity: 1}], dura * 0.86, {delay: inicio, easing: 'cubic-bezier(.4,.1,.6,1)'});
    inicio += dura;
    return fim;
  }));
}

/** Onde o elemento está dentro da cena, sem a escala dela. @param {Element} el @param {HTMLElement} cena */
export function caixaEm(el, cena) {
  const a = el.getBoundingClientRect(), b = cena.getBoundingClientRect(), z = b.width / cena.offsetWidth;
  return {x: (a.left - b.left) / z, y: (a.top - b.top) / z, w: a.width / z, h: a.height / z};
}

/** @typedef {[number, number]} Canto */
/** A `matrix3d` que leva quatro cantos a outros quatro. @param {Canto[]} de @param {Canto[]} para @returns {string} */
export function perspectiva(de, para) {
  /** @type {number[][]} */
  const linhas = [];
  de.forEach(([x, y], i) => {
    const [u, w] = para[i];
    linhas.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -w * x, -w * y, w]);
  });
  for (let i = 0; i < 8; i += 1) {
    let maior = i;
    for (let r = i; r < 8; r += 1) if (Math.abs(linhas[r][i]) > Math.abs(linhas[maior][i])) maior = r;
    [linhas[i], linhas[maior]] = [linhas[maior], linhas[i]];
    for (let r = 0; r < 8; r += 1) {
      if (r === i) continue;
      const fator = linhas[r][i] / linhas[i][i];
      for (let c = i; c < 9; c += 1) linhas[r][c] -= fator * linhas[i][c];
    }
  }
  const h = linhas.map((linha, i) => linha[8] / linha[i]);
  return `matrix3d(${[h[0], h[3], 0, h[6], h[1], h[4], 0, h[7], 0, 0, 1, 0, h[2], h[5], 0, 1].map((n) => +n.toFixed(7)).join()})`;
}

/** Endireita a folha fotografada torta. @param {HTMLElement} el @param {Canto[]} de @param {Canto[]} para @param {number} ms @returns {Promise<void>} */
export function endireita(el, de, para, ms) {
  const passo = (/** @type {number} */ k) => {
    const e = k < 0.5 ? 4 * k ** 3 : 1 - ((2 - 2 * k) ** 3) / 2;
    el.style.transform = perspectiva(de, de.map(([x, y], i) => [x + (para[i][0] - x) * e, y + (para[i][1] - y) * e]));
  };
  return new Promise((pronto) => {
    const comeco = performance.now();
    const quadro = () => {
      const k = Math.min(1, (performance.now() - comeco) / ms);
      passo(k);
      if (k < 1 && el.isConnected) requestAnimationFrame(quadro);
      else pronto();
    };
    quadro();
  });
}
