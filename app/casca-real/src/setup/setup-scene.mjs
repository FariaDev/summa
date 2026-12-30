// @ts-check
/* O desenho grande da primeira abertura e das Novidades: a integral sai do pé da janela,
   e as barras à direita dela vão até a borda. Medidas em pixels a cada tamanho. As barras
   afinam a cada passo e, na instalação, são o andamento: uma por vez, só para cima. */

import {reducedMotion} from '../settings/accessibility-preferences.mjs';
import {GAPS, GRAIN, INTEGRAL, LEFT, TOPS, WIDTH, loadingScales, svg} from './setup-art.mjs';

/** @typedef {{unit: number, x: number, floor: number, low: number}} Layout */
/** @typedef {{x: number, width: number, height: number, scale: number}} Bar `scale` é quanto da altura aparece */

const CEILING = -35.3;
/** O pé da janela corta a integral aqui, em unidades do desenho: só a haste sai dele. */
const FLOOR = 20.5;
/** O que o desenho ocupa à esquerda e à direita da origem. */
const REACH = 20, RIGHT = 43;
/** O toco de onde cada barra parte na instalação. */
const STUB = 1.3;
const TALL = FLOOR - CEILING + 5;

/**
 * Onde o desenho fica numa janela de `width` por `height`, com o texto acabando em `text`.
 * Sem largura ao lado do texto, ele encolhe para o canto de baixo; se nem assim couber ao lado,
 * `low` é a altura a deixar livre.
 * @param {number} width @param {number} height @param {number} text
 * @returns {Layout}
 * @example sceneLayout(1440, 900, 600).low // 0
 */
export function sceneLayout(width, height, text) {
  const side = (width - text) / (REACH + RIGHT);
  if (side < 3.2) {
    const corner = (height * (height < 560 ? 0.16 : 0.24)) / TALL;
    const beside = side >= corner * 0.6, unit = beside ? Math.min(side, corner) : corner;
    return {unit, x: width - RIGHT * unit, floor: FLOOR, low: beside ? 0 : TALL * unit};
  }
  const unit = Math.min(side, (height * 0.84) / TALL);
  return {unit, x: Math.max(text + REACH * unit, width * 0.6), floor: FLOOR, low: 0};
}

/**
 * As barras do passo, da integral à borda direita. Com `percent`, são o andamento da instalação.
 * @param {Layout} layout @param {number} width @param {number} step @param {number} [percent]
 * @returns {Bar[]}
 * @example sceneBars(sceneLayout(1440, 900, 600), 1440, 3, 100)[0].scale // 1
 */
export function sceneBars({unit, x, floor}, width, step, percent) {
  const grain = GRAIN[Math.max(0, Math.min(GRAIN.length - 1, step))];
  const size = grain * WIDTH * unit, origin = x + LEFT * unit;
  const bars = Array.from({length: Math.ceil((width - origin) / size)}, (_, k) => (
    {x: origin + k * size, width: size, height: (floor - (TOPS[grain][k] ?? CEILING)) * unit, scale: 1})).filter((bar) => bar.height > 0);
  if (percent === undefined) return bars;
  /* A lasca que a borda da janela corta não tem vez própria: sobe com a última que se vê. */
  const seen = bars.filter((bar) => width - bar.x > size * 0.3);
  const scales = loadingScales(seen.map((bar) => bar.height), STUB * unit, percent);
  return bars.map((bar, i) => ({...bar, scale: scales[i] ?? loadingScales([...seen.slice(0, -1), bar].map((one) => one.height), STUB * unit, percent)[i - 1]}));
}

/** O vão entre as barras, em pixels. @param {Layout} layout @param {number} step */
export const sceneGap = (layout, step) => (GAPS[GRAIN[Math.max(0, Math.min(GRAIN.length - 1, step))]] ?? (step < 5 ? 0.8 : 0)) * layout.unit;

/** O que cada desenho mostrava por último. @type {WeakMap<Element, {width: number, height: number, bars: Bar[]}>} */
const last = new WeakMap();

/** Cada barra parte da altura que havia no lugar dela; na primeira vez, do chão.
 * @param {SVGElement[]} rects @param {Bar[]} bars @param {Bar[]} before */
function grow(rects, bars, before) {
  rects.forEach((rect, i) => {
    const middle = bars[i].x + bars[i].width / 2;
    const old = before.find((bar) => middle < bar.x + bar.width);
    const from = old && bars[i].height ? (old.height * old.scale) / bars[i].height : 0;
    if (from !== 1) rect.animate?.([{transform: `scaleY(${from.toFixed(4)})`}, {transform: 'scaleY(1)'}], {duration: 300, easing: 'cubic-bezier(.2,0,.1,1)'});
  });
}

/** @returns {SVGElement} @example root.prepend(buildScene()) */
export function buildScene() {
  const scene = svg('svg', {class: 'setup-scene', 'aria-hidden': 'true'});
  scene.append(svg('g', {class: 'setup-scene-bars'}), svg('path', {class: 'setup-integral', d: INTEGRAL}));
  return scene;
}

/**
 * Desenha o passo. As barras são colunas de altura cheia, encolhidas: subir é só `transform`.
 * @param {SVGElement} scene
 * @param {{width: number, height: number, text: number, step: number, percent?: number}} now
 * @returns {Layout}
 */
export function paintScene(scene, {width, height, text, step, percent}) {
  const layout = sceneLayout(width, height, text);
  const loading = percent !== undefined;
  const bars = sceneBars(layout, width, step, percent), gap = sceneGap(layout, step);
  const group = /** @type {SVGGElement} */ (scene.querySelector('.setup-scene-bars'));
  const key = [width, height, step, loading].join();
  if (scene.dataset.key !== key) {
    const before = last.get(scene), resized = !!before && (before.width !== width || before.height !== height);
    scene.dataset.key = key;
    scene.toggleAttribute('data-loading', loading);
    group.replaceChildren(...bars.map((bar) => {
      const rect = svg('rect', {class: 'setup-scene-bar', 'shape-rendering': 'crispEdges', x: (bar.x + gap / 2).toFixed(2), y: (height - bar.height).toFixed(2), width: (bar.width - gap + (gap ? 0 : 0.6)).toFixed(2), height: bar.height.toFixed(2)});
      rect.style.transformOrigin = `0 ${height}px`;
      return rect;
    }));
    if (!loading && !resized && !reducedMotion()) grow(/** @type {SVGElement[]} */ ([...group.children]), bars, before?.bars ?? []);
    scene.querySelector('.setup-integral')?.setAttribute('transform', `translate(${layout.x.toFixed(2)} ${(height - layout.floor * layout.unit).toFixed(2)}) scale(${layout.unit.toFixed(4)}) translate(-5.5 0) scale(.93)`);
  }
  if (loading) [...group.children].forEach((rect, i) => { /** @type {SVGElement} */ (rect).style.transform = `scaleY(${bars[i].scale.toFixed(4)})`; });
  last.set(scene, {width, height, bars});
  return layout;
}
