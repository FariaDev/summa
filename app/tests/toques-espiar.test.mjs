// @ts-check
/* Espiar a página pela citação (`pdf/cite-peek.mjs`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {bindCitePeek, placePeek, renderPeekPage, PEEK_DELAY} from '../casca-real/src/pdf/cite-peek.mjs';

test('a prévia cabe na janela em qualquer canto e não cobre a citação', () => {
  for (const view of [{width: 1440, height: 900}, {width: 1024, height: 768}, {width: 720, height: 500}]) {
    for (const aspect of [1.414, 0.7]) {
      for (const x of [0, view.width / 2 - 40, view.width - 80]) {
        for (const y of [0, view.height / 2 - 9, view.height - 18]) {
          const at = {left: x, right: x + 80, top: y, bottom: y + 18};
          const box = placePeek(at, view, aspect);
          assert.ok(box, `sem lugar em ${x},${y} de ${view.width}`);
          assert.ok(box.left >= 8 && box.top >= 8 && box.left + box.width <= view.width - 8 && box.top + box.height <= view.height - 8, JSON.stringify({view, at, box}));
          const apart = box.left >= at.right || box.left + box.width <= at.left || box.top >= at.bottom || box.top + box.height <= at.top;
          assert.ok(apart, 'cobriu a citação: ' + JSON.stringify({at, box}));
        }
      }
    }
  }
  assert.equal(placePeek({left: 40, right: 60, top: 40, bottom: 58}, {width: 100, height: 100}, 1.4), null);
});

test('a prévia que taparia a resposta vai para o lado do PDF; sem espaço ali, fica onde estava', () => {
  const view = {width: 1440, height: 900}, at = {left: 1100, right: 1180, top: 500, bottom: 518};
  const near = placePeek(at, view, 1.414);
  const answer = {left: 1020, right: 1420, top: 100, bottom: 700};
  const box = placePeek(at, view, 1.414, answer);
  assert.ok(box && box.left >= 8 && box.left + box.width <= answer.left, JSON.stringify(box));
  assert.equal(box.width, 300);
  assert.deepEqual(placePeek(at, view, 1.414, {left: 1020, right: 1420, top: 499, bottom: 519}), near, 'resposta curta não é tapada');
  assert.deepEqual(placePeek(at, view, 1.414, {left: 120, right: 1400, top: 100, bottom: 700}), near, 'tutor na tela inteira');
});

test('página que o arquivo não tem não vira prévia', async () => {
  assert.equal(await renderPeekPage({numPages: 3, getPage: () => assert.fail('pediu a página')}, 4, 0, 1), null);
});

function fakeElement() {
  const attrs = new Map();
  return {
    attrs, style: {}, children: /** @type {any[]} */ ([]), isConnected: true, className: '', id: '',
    setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k), getAttribute: (k) => attrs.get(k) ?? null,
    append(child) { this.children.push(child); child.parent = this; },
    remove() { const list = this.parent?.children; if (list) list.splice(list.indexOf(this), 1); },
    contains(other) { return other === this; },
    closest() { return this; },
    matches: () => true,
    getBoundingClientRect: () => ({left: 900, right: 980, top: 500, bottom: 518}),
  };
}

function mount() {
  const listeners = new Map(), timers = new Map();
  let id = 0;
  const win = {
    innerWidth: 1024, innerHeight: 768,
    addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) || []), fn]),
    setTimeout: (fn, ms) => { timers.set(++id, {fn, ms}); return id; },
    clearTimeout: (n) => timers.delete(n),
  };
  const body = fakeElement();
  const doc = {body, createElement: () => fakeElement(), querySelectorAll: () => []};
  const loads = [];
  bindCitePeek({
    doc: /** @type {any} */ (doc), win: /** @type {any} */ (win),
    resolve: (ref) => ({path: '/m/A.pdf', page: Number(ref.getAttribute('data-page')), key: ref.getAttribute('data-page'), dark: false, label: 'p'}),
    load: async (target) => { loads.push(target.page); return {canvas: /** @type {any} */ (fakeElement()), aspect: 1.414}; },
  });
  const fire = (type, target, extra = {}) => {
    const event = {type, target, relatedTarget: null, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra};
    for (const fn of listeners.get(type) || []) fn(event);
    return event;
  };
  const wait = async () => {
    for (const [n, timer] of [...timers]) { timers.delete(n); assert.equal(timer.ms, PEEK_DELAY); timer.fn(); }
    for (let i = 0; i < 5; i++) await null;
  };
  const ref = (page) => { const el = fakeElement(); el.setAttribute('data-page', page); el.setAttribute('title', 'Abrir'); return el; };
  return {body, loads, fire, wait, ref};
}

test('aparece depois da espera, some ao sair e não desenha de novo', async () => {
  const {body, loads, fire, wait, ref} = mount();
  const a = ref(15);
  fire('pointerover', a);
  assert.equal(body.children.length, 0, 'antes dos 300 ms não há prévia');
  assert.equal(a.getAttribute('title'), null, 'o balão do title não disputa com a prévia');
  await wait();
  assert.equal(body.children.length, 1);
  assert.equal(a.getAttribute('aria-describedby'), 'cite-peek');
  fire('pointerout', a);
  assert.equal(body.children.length, 0);
  assert.equal(a.getAttribute('aria-describedby'), null);
  fire('pointerover', a);
  await wait();
  assert.deepEqual(loads, [15]);
});

test('sair antes da espera não desenha; o foco do teclado abre', async () => {
  const {body, loads, fire, wait, ref} = mount();
  const a = ref(2);
  fire('pointerover', a);
  fire('pointerout', a);
  await wait();
  assert.deepEqual(loads, []);
  fire('focusin', a);
  await wait();
  assert.equal(body.children.length, 1);
  fire('focusout', a);
  assert.equal(body.children.length, 0);
});

test('Esc fecha só a prévia; sem prévia o Esc segue o caminho dele', async () => {
  const {body, fire, wait, ref} = mount();
  const a = ref(3);
  const free = fire('keydown', a, {key: 'Escape'});
  assert.equal(free.prevented, false);
  fire('pointerover', a);
  await wait();
  const closing = fire('keydown', a, {key: 'Escape'});
  assert.equal(body.children.length, 0);
  assert.ok(closing.prevented && closing.stopped);
});

test('clicar ou trocar de conversa tira a prévia', async () => {
  const {body, fire, wait, ref} = mount();
  for (const type of ['click', 'desk-conversation-changed']) {
    const a = ref(4);
    fire('pointerover', a);
    await wait();
    assert.equal(body.children.length, 1);
    fire(type, a);
    assert.equal(body.children.length, 0, type);
  }
});
