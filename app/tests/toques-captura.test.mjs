// @ts-check
/* A captura do Conferir chegando na mensagem (`chat/capture-fly.mjs`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {flightPath, flyCapture, FLY_MS} from '../casca-real/src/chat/capture-fly.mjs';

function mount({reduce = false} = {}) {
  const listeners = new Map(), ghosts = /** @type {any[]} */ ([]), runs = /** @type {any[]} */ ([]);
  const thumb = {src: 'data:image/png;base64,AA', style: {visibility: ''}, isConnected: true, naturalWidth: 1600, naturalHeight: 1000,
    decode: async () => {}, closest: () => null, getBoundingClientRect: () => ({left: 900, top: 700, width: 54, height: 54})};
  const win = {innerWidth: 1000, innerHeight: 800,
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: (type) => listeners.delete(type)};
  const doc = {
    documentElement: {dataset: reduce ? {motion: 'reduce'} : {}},
    querySelector: () => ({querySelectorAll: () => [thumb]}),
    createElement: () => ({style: {}, setAttribute() {}, remove() { ghosts.splice(ghosts.indexOf(this), 1); },
      animate(frames, options) { const run = {frames, options, cancelled: false, cancel() { this.cancelled = true; }, onfinish: null}; runs.push(run); return run; }}),
    body: {append: (node) => ghosts.push(node)},
  };
  return {thumb, ghosts, runs, listeners, start: () => flyCapture({tray: '#attachments', doc: /** @type {any} */ (doc), win: /** @type {any} */ (win)})};
}

test('parte dentro da janela e chega na miniatura', () => {
  const {from, end} = flightPath({width: 1000, height: 800}, {left: 900, top: 700, width: 54, height: 54}, 1.6);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} != ${b}`);
  near(from.left, 275); near(from.width, 450); near(from.height, 281.25);
  const [x, y, scale] = /** @type {RegExpMatchArray} */ (end.match(/-?[\d.]+/g)).map(Number);
  near(from.left + x, 900);
  near(from.top + y, 700 + (54 - 54 / 1.6) / 2);
  near(from.width * scale, 54);
});

test('um movimento de até 300 ms só em transform e opacity, sem rastro no fim', async () => {
  const {thumb, ghosts, runs, listeners, start} = mount();
  await start();
  assert.equal(runs.length, 1);
  assert.ok(runs[0].options.duration === FLY_MS && FLY_MS <= 300);
  for (const frame of runs[0].frames) assert.ok(Object.keys(frame).every((key) => ['transform', 'opacity', 'offset'].includes(key)));
  assert.equal(thumb.style.visibility, 'hidden');
  runs[0].onfinish();
  assert.deepEqual([ghosts.length, thumb.style.visibility, listeners.size], [0, '', 0]);
});

test('mandar outra coisa ou trocar de conversa apaga a animação', async () => {
  for (const type of ['keydown', 'pointerdown', 'desk-conversation-changed']) {
    const {thumb, ghosts, runs, listeners, start} = mount();
    await start();
    listeners.get(type)();
    assert.deepEqual([ghosts.length, thumb.style.visibility, listeners.size, runs[0].cancelled], [0, '', 0, true], type);
  }
});

test('interrompida antes de a imagem decodificar, não chega a aparecer', async () => {
  const {ghosts, listeners, start} = mount();
  const running = start();
  listeners.get('desk-conversation-changed')();
  await running;
  assert.equal(ghosts.length, 0);
});

test('com movimento reduzido a miniatura já está no lugar', async () => {
  const {thumb, ghosts, start} = mount({reduce: true});
  await start();
  assert.deepEqual([ghosts.length, thumb.style.visibility], [0, '']);
});
