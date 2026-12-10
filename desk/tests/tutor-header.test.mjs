/* Onde o popover de modelo nasce (#868, rodada 3): com pelo menos 400px
   entre o pé do cabeçalho e a caixa, nasce acima da caixa e nunca cobre o
   Enviar; sem esse espaço, nasce acima da fileira da caixa (ou do indicador).
   O fonte roda em VM com fakes de geometria (como `study-plan-view.test.mjs`);
   a janela real é `model-picker-narrow-ui.mjs`.
   Rodar: node --test tests/tutor-header.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function fakeRectEl({top = 0, bottom = 0, left = 0, right = 0, width = 800} = {}) {
  return {
    style: {},
    offsetWidth: 300,
    offsetParent: null,
    parentElement: null,
    getBoundingClientRect: () => ({top, bottom, left, right, width, height: bottom - top}),
    querySelector: () => null,
    closest: () => null,
  };
}

function harness({fieldTop = null, ceilingBottom = 100, rowTop = 700, triggerTop = 750} = {}) {
  const host = fakeRectEl({top: 0, bottom: 900, left: 0, right: 800, width: 800});
  const head = fakeRectEl({top: 0, bottom: ceilingBottom});
  const row = fakeRectEl({top: rowTop});
  const field = fakeRectEl({top: fieldTop ?? 0});
  field.querySelector = (sel) => (sel === '.composer-actions' ? row : null);
  const trigger = fakeRectEl({top: triggerTop, bottom: triggerTop + 30, left: 500, right: 800});
  trigger.closest = (sel) => (sel === '#composer-foot' && fieldTop !== null ? {} : null);
  const pop = fakeRectEl({});
  pop.offsetParent = host;
  const source = fs.readFileSync(new URL('../src/tutor/tutor-header.mjs', import.meta.url), 'utf8')
    .replace(/^import .*;?\n/gm, '')
    .replace(/^export function/gm, 'function');
  const context = vm.createContext({
    console,
    $: (sel) => (sel === '#composer-box' ? field : sel === '#chat .chat-head' ? head : null),
    S: {},
  });
  vm.runInContext(`${source}\n;globalThis.__anchorPop = anchorPop;`, context);
  return {anchorPop: context.__anchorPop, pop, trigger, field, row, host};
}

test('indicador fora do Campo: o popover nasce sobre o indicador', () => {
  const {anchorPop, pop, trigger} = harness({});
  anchorPop(pop, trigger);
  assert.equal(pop.style.bottom, '154px', '900 - 750 + 4');
});

test('no Campo com 400px ou mais acima da caixa: nasce acima da caixa', () => {
  const {anchorPop, pop, trigger} = harness({fieldTop: 512});
  anchorPop(pop, trigger);
  assert.equal(pop.style.bottom, '392px', '900 - 512 + 4: pelo menos 400px (512-100-12) libera a caixa');
});

test('no Campo com menos de 400px: nasce acima da fileira, sem cobrir o Enviar', () => {
  const {anchorPop, pop, trigger} = harness({fieldTop: 511, rowTop: 700});
  anchorPop(pop, trigger);
  assert.equal(pop.style.bottom, '204px', '900 - 700 + 4: 399px não libera a caixa, vale a fileira');
});

test('sem a fileira, o pouco espaço cai para o indicador', () => {
  const h = harness({fieldTop: 300});
  h.field.querySelector = () => null;
  h.anchorPop(h.pop, h.trigger);
  assert.equal(h.pop.style.bottom, '154px', '900 - 750 + 4');
});

test('sem hospedeiro ou sem gatilho, nada é posicionado', () => {
  const {anchorPop, pop, trigger} = harness({});
  pop.offsetParent = null;
  pop.parentElement = null;
  anchorPop(pop, trigger);
  assert.equal(pop.style.bottom, undefined);
  const h2 = harness({});
  h2.anchorPop(h2.pop, null);
  assert.equal(h2.pop.style.bottom, undefined);
});
