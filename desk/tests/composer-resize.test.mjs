/* Altura do campo do tutor (#546): o fio anuncia os limites ao leitor de
   tela, as setas andam uma linha, o arrasto desenha e a janela que encolhe
   recolhe o campo ao teto. Rodar:
   node --test --test-force-exit tests/composer-resize.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

const {window} = installDom();
const {composerHeightFacts, applyComposerHeight, initComposerResize} = await import('../src/composer/composer-resize.mjs');

let lineHeightCss = '24px';
globalThis.getComputedStyle = () => ({lineHeight: lineHeightCss});

function fakeField(initialHeight = 72) {
  const field = {
    style: {
      height: `${initialHeight}px`,
      removed: [],
      removeProperty(name) { this.removed.push(name); delete this.height; },
      setProperty() {},
      getPropertyValue() { return ''; },
    },
    getBoundingClientRect() { return {height: Number.parseFloat(this.style.height) || 0}; },
  };
  return field;
}

function fakeGrip() {
  const grip = new EventTarget();
  grip.attrs = new Map();
  grip.setAttribute = (name, value) => { grip.attrs.set(name, String(value)); };
  grip.getAttribute = (name) => grip.attrs.get(name) ?? null;
  grip.ownerDocument = {defaultView: window, addEventListener() {}, hidden: false};
  grip.setPointerCapture = () => {};
  grip.releasePointerCapture = () => {};
  grip.hasPointerCapture = () => true;
  return grip;
}

function fakeColumn(clientHeight = 600) {
  return {clientHeight};
}

function keyEvent(key) {
  const event = new Event('keydown', {cancelable: true});
  event.key = key;
  return event;
}

function pointerEvent(type, init) {
  const event = new Event(type, {cancelable: true});
  Object.assign(event, init);
  return event;
}

test('os fatos leem a linha e a coluna; linha ilegível vale zero', () => {
  lineHeightCss = '24px';
  assert.deepEqual(composerHeightFacts(fakeField(), fakeColumn()), {lineHeight: 24, columnHeight: 600});
  lineHeightCss = '20.5px';
  assert.equal(composerHeightFacts(fakeField(), fakeColumn()).lineHeight, 20.5);
  for (const bad of ['normal', '0px', '-2px', '']) {
    lineHeightCss = bad;
    assert.equal(composerHeightFacts(fakeField(), fakeColumn()).lineHeight, 0, JSON.stringify(bad));
  }
  lineHeightCss = '24px';
  assert.equal(composerHeightFacts(fakeField(), null).columnHeight, 0, 'sem coluna');
  assert.equal(composerHeightFacts(fakeField(), {}).columnHeight, 0, 'sem altura medida');
  assert.equal(composerHeightFacts(fakeField(), {clientHeight: 'abc'}).columnHeight, 0, 'altura não numérica');
});

test('altura lembrada inválida volta ao padrão de três linhas e limpa o campo', () => {
  lineHeightCss = '24px';
  for (const bad of [undefined, null, Number.NaN, 0, -10, 'abc']) {
    const field = fakeField(150);
    assert.equal(applyComposerHeight(field, fakeColumn(), bad), 72, String(bad));
    assert.deepEqual(field.style.removed, ['height'], 'o estilo inline sai para valer o padrão');
  }
});

test('altura lembrada é presa entre o piso e o teto e escrita no campo', () => {
  lineHeightCss = '24px';
  const field = fakeField();
  assert.equal(applyComposerHeight(field, fakeColumn(), 96), 96);
  assert.equal(field.style.height, '96px');
  assert.equal(applyComposerHeight(field, fakeColumn(), 900), 300, 'teto de meia coluna');
  assert.equal(field.style.height, '300px');
  assert.equal(applyComposerHeight(field, fakeColumn(), 10), 48, 'piso de duas linhas');
  assert.equal(applyComposerHeight(null, fakeColumn(), 96), 0, 'sem campo nada acontece');
});

test('o aperto anuncia mínimo, máximo e valor corrente ao leitor de tela', () => {
  lineHeightCss = '24px';
  const grip = fakeGrip();
  const api = initComposerResize({field: fakeField(72), grip, column: fakeColumn(), save: () => {}});
  assert.equal(grip.getAttribute('aria-valuemin'), '48');
  assert.equal(grip.getAttribute('aria-valuemax'), '300');
  assert.equal(grip.getAttribute('aria-valuenow'), '72');
  assert.equal(api.set(96), 96);
  assert.equal(grip.getAttribute('aria-valuenow'), '96', 'o valor anunciado acompanha a altura');
});

test('sem linha legível o teto infinito não é anunciado', () => {
  lineHeightCss = 'normal';
  const grip = fakeGrip();
  initComposerResize({field: fakeField(72), grip, column: fakeColumn(), save: () => {}});
  assert.equal(grip.getAttribute('aria-valuemin'), '0');
  assert.equal(grip.getAttribute('aria-valuemax'), null, 'Infinity não vira aria-valuemax');
});

test('sem campo, aperto ou coluna a API é vazia e segura', () => {
  const api = initComposerResize({field: null, grip: fakeGrip(), column: fakeColumn(), save: () => { assert.fail('não salva'); }});
  assert.equal(api.set(96), 0);
  api.reset();
  const noGrip = initComposerResize({field: fakeField(), grip: null, column: fakeColumn(), save: () => {}});
  assert.equal(noGrip.set(96), 0);
  const noColumn = initComposerResize({field: fakeField(), grip: fakeGrip(), column: null, save: () => {}});
  assert.equal(noColumn.set(96), 0);
});

test('as setas andam uma linha, salvam e nenhuma outra tecla se mexe', () => {
  lineHeightCss = '24px';
  const field = fakeField(72);
  const grip = fakeGrip();
  let saves = 0;
  initComposerResize({field, grip, column: fakeColumn(), save: () => { saves += 1; }});
  const up = keyEvent('ArrowUp');
  grip.dispatchEvent(up);
  assert.equal(up.defaultPrevented, true);
  assert.equal(field.style.height, '96px', '↑ sobe uma linha');
  assert.equal(saves, 1);
  grip.dispatchEvent(keyEvent('ArrowDown'));
  assert.equal(field.style.height, '72px', '↓ desce uma linha');
  assert.equal(saves, 2);
  const other = keyEvent('a');
  grip.dispatchEvent(other);
  assert.equal(other.defaultPrevented, false, 'tecla comum segue para o campo');
  assert.equal(saves, 2, 'tecla comum não salva altura');
});

test('o arrasto desenha a partir do ponto inicial e salva ao soltar', () => {
  lineHeightCss = '24px';
  const field = fakeField(72);
  const grip = fakeGrip();
  let saves = 0;
  initComposerResize({field, grip, column: fakeColumn(), save: () => { saves += 1; }});
  grip.dispatchEvent(pointerEvent('pointerdown', {clientY: 200, button: 0, isPrimary: true, pointerId: 1}));
  grip.dispatchEvent(pointerEvent('pointermove', {clientY: 176, buttons: 1, pointerId: 1}));
  assert.equal(field.style.height, '96px', 'arrastar 24px para cima soma uma linha');
  grip.dispatchEvent(pointerEvent('pointerup', {pointerId: 1}));
  assert.equal(saves, 1, 'soltar salva a altura');
});

test('o duplo clique volta às três linhas e salva', () => {
  lineHeightCss = '24px';
  const field = fakeField(150);
  const grip = fakeGrip();
  let saves = 0;
  const api = initComposerResize({field, grip, column: fakeColumn(), save: () => { saves += 1; }});
  grip.dispatchEvent(new Event('dblclick'));
  assert.equal(field.style.height, '72px');
  assert.equal(saves, 1);
  field.style.height = '150px';
  api.reset();
  assert.equal(field.style.height, '72px', 'reset público faz o mesmo');
  assert.equal(saves, 2);
  assert.equal(grip.getAttribute('aria-valuenow'), '72', 'o valor anunciado volta ao padrão junto');
});

test('coluna que encolhe recolhe o campo ao teto, com folga de meio pixel', () => {
  lineHeightCss = '24px';
  const callbacks = [];
  const RealObserver = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(callback) { callbacks.push(callback); }
    observe() {}
  };
  try {
    const field = fakeField(400);
    const grip = fakeGrip();
    initComposerResize({field, grip, column: fakeColumn(), save: () => {}});
    assert.equal(callbacks.length, 1);
    callbacks[0]();
    assert.equal(field.style.height, '300px', 'acima do teto volta ao teto');
    field.style.height = '300.4px';
    callbacks[0]();
    assert.equal(field.style.height, '300.4px', 'dentro da folga nada muda');
    field.style.height = '300.6px';
    callbacks[0]();
    assert.equal(field.style.height, '300px', 'passou da folga, recolhe');
    field.style.height = '300.5px';
    callbacks[0]();
    assert.equal(field.style.height, '300.5px', 'exatamente na borda do teto nada muda');
    field.style.height = '47.6px';
    callbacks[0]();
    assert.equal(field.style.height, '47.6px', 'dentro da folga do piso nada muda');
    field.style.height = '47.5px';
    callbacks[0]();
    assert.equal(field.style.height, '47.5px', 'exatamente na borda do piso nada muda');
    field.style.height = '10px';
    callbacks[0]();
    assert.equal(field.style.height, '48px', 'abaixo do piso volta ao piso');
  } finally {
    globalThis.ResizeObserver = RealObserver;
  }
});

test('sem ResizeObserver o aperto continua valendo', () => {
  lineHeightCss = '24px';
  const RealObserver = globalThis.ResizeObserver;
  globalThis.ResizeObserver = undefined;
  try {
    const field = fakeField(72);
    const grip = fakeGrip();
    const api = initComposerResize({field, grip, column: fakeColumn(), save: () => {}});
    assert.equal(api.set(96), 96, 'a API não depende do observador');
    assert.equal(field.style.height, '96px');
  } finally {
    globalThis.ResizeObserver = RealObserver;
  }
});

test('movimento sem pointerdown não desenha', () => {
  lineHeightCss = '24px';
  const field = fakeField(72);
  const grip = fakeGrip();
  initComposerResize({field, grip, column: fakeColumn(), save: () => {}});
  grip.dispatchEvent(pointerEvent('pointermove', {clientY: 100, buttons: 1, pointerId: 1}));
  assert.equal(field.style.height, '72px', 'sem pointerdown o movimento não desenha');
});
