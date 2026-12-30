/* Gera `casca-real/src/thinking-mark.css`: os quadros dos seis desenhos do
   "Pensando…". As alturas das barras e as inclinações saem das mesmas curvas
   que `thinking-mark.mjs` desenha. Uso: node scripts/gerar-marca-pensando.mjs */
import fs from 'node:fs';
import {AREA, TANGENT_CURVE} from '../casca-real/src/thinking-mark.mjs';

const n = (v, d = 2) => String(+v.toFixed(d));
const pct = (v) => `${n(v)}%`;
const frames = (name, list) => `@keyframes ${name}{${list.map(([at, css]) => `${at}{${css}}`).join('')}}`;

/* ---------- soma: oito barras que nascem juntas em duas e se dividem ---------- */
const pts = [...AREA.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);
const LEFT = -27.5, WIDTH = 84.5, BASE = 50, BARS = 8, GAP = {2: 4, 4: 3.4, 8: 2.6};
const top = (x) => {
  const i = pts.findIndex((p, k) => k > 0 && p[0] >= x), [a, b] = pts[i - 1], [c, d] = pts[i];
  return b + (d - b) * (x - a) / (c - a);
};
/** A barra `i` quando a soma tem `count` barras; vizinhas do mesmo grupo se encostam. */
const bar = (i, count, tall = 1) => {
  const per = BARS / count, group = Math.floor(i / per), cell = WIDTH / BARS;
  const from = LEFT + i * cell + (i % per ? -.4 : group ? GAP[count] / 2 : 0);
  const to = LEFT + (i + 1) * cell - (i % per === per - 1 && group < count - 1 ? GAP[count] / 2 : 0);
  return `transform:translate(${n(from)}px,${BASE}px) scale(${n(to - from)},${n((BASE - top(LEFT + (group + .5) * WIDTH / count)) * tall)})`;
};
const sum = Array.from({length: BARS}, (_, i) => {
  const late = i < 4 ? 0 : 2.8, step = i * .45;
  return frames(`think-bar-${i + 1}`, [
    [`0%,${pct(1 + late)}`, bar(i, 2, 0)], [`${pct(8 + late)},${pct(18 + step)}`, bar(i, 2)],
    [`${pct(24 + step)},${pct(35 + step)}`, bar(i, 4)], [`${pct(41 + step)},58%`, bar(i, 8)], ['63%,100%', bar(i, 8, 0)]]);
});
const at = (y) => `transform:translate(0,${BASE}px) scaleY(${y})`;
sum.push(frames('think-area', [['0%,50%', `opacity:0;${at(1)}`], ['57%,84%', `opacity:1;${at(1)}`], ['93%', `opacity:1;${at(0)}`], ['93.1%,100%', `opacity:0;${at(0)}`]]));

/* ---------- tangente: a reta segue a derivada ---------- */
const {x0, period, mid, height} = TANGENT_CURVE, turn = 2 * Math.PI;
const touch = (x) => `transform:translate(${n(x)}px,${n(mid - height * Math.sin(turn * (x - x0) / period))}px) rotate(${n(Math.atan(-height * turn / period * Math.cos(turn * (x - x0) / period)) * 360 / turn, 1)}deg)`;
const tangent = frames('think-tangent', Array.from({length: 21}, (_, k) => [`${k * 5}%`, touch(x0 + 2.5 + (period - 5) * (1 - Math.cos(Math.PI * k / 20)) / 2)]));

/* ---------- ângulo inscrito: o vértice corre, as pontas ficam ---------- */
const C = [14, 12.5], R = 10, ends = [150, 30].map((deg) => [C[0] + R * Math.cos(deg * turn / 360), C[1] + R * Math.sin(deg * turn / 360)]);
const vertex = (k) => { const a = (205 + 130 * (1 - Math.cos(Math.PI * k / 20)) / 2) * turn / 360; return [C[0] + R * Math.cos(a), C[1] + R * Math.sin(a)]; };
const side = (end, k) => { const [x, y] = vertex(k); return `transform:translate(${n(end[0])}px,${n(end[1])}px) rotate(${n(Math.atan2(y - end[1], x - end[0]) * 360 / turn, 1)}deg) scaleX(${n(Math.hypot(x - end[0], y - end[1]))})`; };
const dot = (k) => { const [x, y] = vertex(k); return `transform:translate(${n(x)}px,${n(y)}px)`; };
const steps = Array.from({length: 21}, (_, k) => k);
const angle = [frames('think-side-1', steps.map((k) => [`${k * 5}%`, side(ends[0], k)])), frames('think-side-2', steps.map((k) => [`${k * 5}%`, side(ends[1], k)])), frames('think-vertex', steps.map((k) => [`${k * 5}%`, dot(k)]))];

/* Todo ciclo (ida e volta) divide `FIRST_MS`, 6 s: a troca pega o desenho no começo. */
const moving = '[data-lamp="thinking"] ';
const css = `/* Gerado por scripts/gerar-marca-pensando.mjs: mude lá e rode de novo.
   Os seis desenhos do "Pensando…" (\`thinking-mark.mjs\`). Todos ocupam a mesma
   caixa, 28 × 24 px, e só se mexem dentro de \`[data-lamp=thinking]\`; fora
   dela, ou com movimento reduzido, ficam na pose de descanso. */
.thinking-mark{display:block;flex:none;width:auto;height:24px;overflow:visible}
.thinking-mark :is(.tm-line,.tm-ring){fill:none;stroke:var(--fg);stroke-width:2;stroke-linecap:round}
.thinking-mark .tm-ink{fill:none;stroke:var(--subject);stroke-width:2.2;stroke-linecap:round}
.thinking-mark .tm-fill{fill:var(--subject);stroke:none}
.thinking-mark .tm-dot{fill:var(--fg)}
.thinking-mark-integral{fill:var(--fg);stroke:var(--mark-ground,var(--bg));paint-order:stroke}
.tm-bar{transform:scale(0)}
.tm-area{transform:translate(0,${BASE}px)}
.tm-tangent{${touch(x0 + period / 4)}}
.tm-rod{transform:translate(14px,3px) rotate(24deg)}
.tm-fit{transform:translate(14.2px,12px) rotate(-31deg)}
.tm-side-1{${side(ends[0], 7)}}
.tm-side-2{${side(ends[1], 7)}}
.tm-vertex{${dot(7)}}
.thinking-mark :is(.tm-side-1,.tm-side-2){stroke-linecap:butt;vector-effect:non-scaling-stroke}

${moving}.tm-bar{animation:6s var(--ease-move) infinite}
${Array.from({length: BARS}, (_, i) => `${moving}.tm-bar:nth-of-type(${i + 1}){animation-name:think-bar-${i + 1}}`).join('\n')}
${moving}.tm-area{animation:think-area 6s var(--ease-move) infinite}
${moving}.tm-tangent{animation:think-tangent 3s linear infinite alternate}
${moving}.tm-rod{animation:think-rod 1.5s ease-in-out infinite alternate}
${moving}.tm-spin{animation:think-spin 3s linear infinite}
${moving}.tm-wave{animation:think-wave 3s linear infinite}
${moving}.tm-fit{animation:think-fit 6s var(--ease-move) infinite}
${moving}.tm-side-1{animation:think-side-1 3s linear infinite alternate}
${moving}.tm-side-2{animation:think-side-2 3s linear infinite alternate}
${moving}.tm-vertex{animation:think-vertex 3s linear infinite alternate}

/* A luz que passa pela frase: do \`--muted\` ao \`--fg\`, os dois legíveis. */
.thinking-text{
 color:transparent;-webkit-background-clip:text;background-clip:text;background-repeat:no-repeat;
 background-image:linear-gradient(90deg,transparent,var(--fg) 50%,transparent),linear-gradient(var(--muted),var(--muted));
 background-size:90px 100%,100% 100%;background-position:-90px 0,0 0;
 animation:think-light 3s linear infinite;
}
@keyframes think-light{0%{background-position:-90px 0,0 0}70%,100%{background-position:300px 0,0 0}}

${[...sum, tangent, ...angle].join('\n')}
@keyframes think-rod{from{transform:translate(14px,3px) rotate(32deg)}to{transform:translate(14px,3px) rotate(-32deg)}}
@keyframes think-spin{to{transform:rotate(-360deg)}}
@keyframes think-wave{to{transform:translate(15px,0)}}
@keyframes think-fit{0%,100%{transform:translate(14.2px,12px) rotate(34deg)}28%{transform:translate(14.2px,12px) rotate(-44deg)}44%{transform:translate(14.2px,12px) rotate(-25deg)}56%,84%{transform:translate(14.2px,12px) rotate(-31deg)}}

@media (prefers-reduced-motion:reduce){
 .thinking-mark *{animation:none!important}
 .thinking-text{color:var(--muted);background:none;animation:none}
}
:root[data-motion=reduce] .thinking-mark *{animation:none!important}
:root[data-motion=reduce] .thinking-text{color:var(--muted);background:none;animation:none}
@media (forced-colors:active){.thinking-text{color:CanvasText;background:none;animation:none}}
`;
fs.writeFileSync(new URL('../casca-real/src/thinking-mark.css', import.meta.url), css);
