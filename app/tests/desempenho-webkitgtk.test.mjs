// @ts-check
/* O que deixava a Summa lenta no WebKitGTK: arrastar o divisor refazia a janela
   a cada pixel, e rolar o PDF varria todas as páginas. */
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import test from 'node:test';
import {bindPointerDrag} from '../casca-real/src/pointer-drag.mjs';
import {pagesInBand} from '../casca-real/src/pdf/pdf-scroll.mjs';
import {stepsFor, watchWidthSteps} from '../casca-real/src/width-steps.mjs';

/** Um divisor de mentira, com os quadros disparados à mão. */
function divisor() {
  /** @type {Map<number, () => void>} */
  const quadros = new Map();
  /** @type {boolean[]} */
  const avisos = [];
  let id = 0;
  const janela = Object.assign(new EventTarget(), {
    CustomEvent,
    requestAnimationFrame: (/** @type {() => void} */ fn) => { quadros.set(++id, fn); return id; },
    cancelAnimationFrame: (/** @type {number} */ n) => { quadros.delete(n); },
  });
  janela.addEventListener('desk-drag', (e) => avisos.push(/** @type {CustomEvent} */ (e).detail.active));
  const el = /** @type {any} */ (Object.assign(new EventTarget(), {
    ownerDocument: Object.assign(new EventTarget(), {defaultView: janela, hidden: false}),
    setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => true,
  }));
  const manda = (/** @type {string} */ tipo, clientX = 0) => el.dispatchEvent(Object.assign(new Event(tipo), {pointerId: 1, button: 0, buttons: 1, isPrimary: true, clientX}));
  const quadro = () => { const agora = [...quadros.values()]; quadros.clear(); for (const fn of agora) fn(); };
  return {el, manda, quadro, avisos};
}

test('vários movimentos do mouse no mesmo quadro viram um só, o último', () => {
  const {el, manda, quadro, avisos} = divisor();
  /** @type {(number | string)[]} */
  const feito = [];
  bindPointerDrag(el, (/** @type {any} */ e) => feito.push(e.clientX), () => feito.push('fim'));
  manda('pointerdown');
  for (const x of [10, 11, 12]) manda('pointermove', x);
  assert.deepEqual(feito, [], 'nada antes do quadro');
  quadro();
  assert.deepEqual(feito, [12]);
  manda('pointermove', 20);
  manda('pointerup', 20);
  assert.deepEqual(feito, [12, 20, 'fim'], 'o último movimento sai antes do fim');
  quadro();
  assert.equal(feito.length, 3, 'nenhum movimento depois de soltar');
  assert.deepEqual(avisos, [true, false]);
});

test('um arrasto que falha no fim ainda avisa que acabou', () => {
  const {el, manda, avisos} = divisor();
  /** @type {Record<string, (evento: any) => void>} */
  const ouvintes = {};
  const ouvir = el.addEventListener.bind(el);
  el.addEventListener = (/** @type {string} */ tipo, /** @type {any} */ fn) => { ouvintes[tipo] = fn; ouvir(tipo, fn); };
  bindPointerDrag(el, () => {}, () => { throw Error('falhou'); });
  manda('pointerdown');
  assert.throws(() => ouvintes.pointerup({pointerId: 1}), /falhou/);
  assert.deepEqual(avisos, [true, false]);
});

test('páginas da faixa: as mesmas da varredura inteira, lendo poucas', () => {
  let lidas = 0;
  const paginas = Array.from({length: 720}, (_, i) => ({get offsetTop() { lidas++; return 46 + i * 808; }, offsetHeight: i % 7 ? 800 : 600}));
  for (const [topo, base] of [[0, 900], [250000, 251500], [581000, 583000], [46 + 808 * 5 - 4, 46 + 808 * 5 - 2]]) {
    const varredura = paginas.flatMap((p, i) => (p.offsetTop + p.offsetHeight >= topo && p.offsetTop <= base ? [i] : []));
    lidas = 0;
    const [primeira, ultima] = pagesInBand(paginas, topo, base);
    assert.ok(lidas < 40, `${lidas} leituras`);
    assert.deepEqual(Array.from({length: Math.max(0, ultima - primeira + 1)}, (_, i) => primeira + i), varredura, `${topo}–${base}`);
  }
  assert.deepEqual(pagesInBand([], 0, 100), [0, -1]);
});

test('degraus de largura: valem até o limite, e a caixa só muda quando cruza um', () => {
  assert.equal(stepsFor(380, [520, 380, 240]), '520 380');
  assert.equal(stepsFor(380.5, [520, 380, 240]), '520');
  assert.equal(stepsFor(900, [520]), '');
  /** @type {any} */
  let avisar, solta;
  const antes = globalThis.ResizeObserver;
  globalThis.ResizeObserver = /** @type {any} */ (class { constructor(/** @type {any} */ fn) { avisar = fn; } observe() {} unobserve(/** @type {any} */ alvo) { solta = alvo; } });
  try {
    let escritas = 0, valor = /** @type {string | undefined} */ (undefined);
    const caixa = /** @type {any} */ ({dataset: {get upto() { return valor; }, set upto(v) { escritas++; valor = v; }}});
    const soltar = watchWidthSteps(caixa, [520, 380]);
    for (const width of [600, 560, 530, 519, 500, 381]) avisar([{target: caixa, contentRect: {width}}]);
    assert.equal(valor, '520');
    assert.equal(escritas, 2, 'uma ao nascer e uma ao cruzar 520');
    avisar([{target: caixa, contentRect: {width: 0}}]);
    assert.equal(escritas, 2, 'escondida, fica como estava');
    soltar();
    assert.equal(solta, caixa, 'quem sai da janela deixa de ser observado');
  } finally { globalThis.ResizeObserver = antes; }
});

test('todo degrau usado no CSS é observado por alguém', () => {
  const raiz = new URL('../casca-real/src/', import.meta.url);
  const arquivos = readdirSync(raiz, {recursive: true}).map(String);
  const ler = (/** @type {string} */ fim) => arquivos.filter((a) => a.endsWith(fim)).map((a) => readFileSync(new URL(a.replaceAll('\\', '/'), raiz), 'utf8')).join('\n');
  const usados = new Set([...ler('.css').matchAll(/data-upto~="(\d+)"/g)].map((m) => m[1]));
  const observados = new Set([...ler('.mjs').matchAll(/watchWidthSteps\([^[]*\[([\d,\s]+)\]/g)].flatMap((m) => m[1].split(',').map((n) => n.trim())));
  assert.ok(usados.size > 5);
  assert.deepEqual([...usados].filter((n) => !observados.has(n)), []);
});
