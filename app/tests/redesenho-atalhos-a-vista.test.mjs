// @ts-check
/* Segurar ⌘ mostra os atalhos: quando aparece, quando some, onde cabe cada
   etiqueta e que o texto segue o atalho que a pessoa trocou. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as modelo from '../casca-real/src/key-hints-model.mjs';

function gesto(isMac = true) {
  const visto = [];
  /** @type {(() => void)|null} */
  let pendente = null;
  const hold = modelo.createHold({
    isMac, show: () => visto.push('mostra'), hide: () => visto.push('some'),
    wait: /** @type {any} */ ((/** @type {() => void} */ run, /** @type {number} */ ms) => { assert.equal(ms, 700); pendente = run; return 1; }),
    cancel: /** @type {any} */ (() => { pendente = null; }),
  });
  return {hold, visto, passa: () => { const run = pendente; pendente = null; run?.(); }};
}

test('a tecla sozinha, segurada, mostra; soltar some', () => {
  const {hold, visto, passa} = gesto();
  hold.keydown({key: 'Meta', metaKey: true});
  passa();
  hold.keydown({key: 'Meta', metaKey: true, repeat: true});
  hold.keyup({key: 'Meta'});
  assert.deepEqual(visto, ['mostra', 'some']);
});

test('⌘C, ⌘⇧ e soltar antes não mostram nada', () => {
  const {hold, visto, passa} = gesto();
  hold.keydown({key: 'Meta', metaKey: true});
  hold.keydown({key: 'c', metaKey: true});
  passa();
  hold.keydown({key: 'Meta', metaKey: true});
  hold.keydown({key: 'Shift', metaKey: true, shiftKey: true});
  passa();
  hold.keydown({key: 'Meta', metaKey: true});
  hold.keyup({key: 'Meta'});
  passa();
  assert.deepEqual(visto, []);
});

test('clique ou janela sem foco (stop) tira na hora e não volta sozinho', () => {
  const {hold, visto, passa} = gesto();
  hold.keydown({key: 'Meta', metaKey: true});
  passa();
  hold.stop();
  hold.keydown({key: 'Meta', metaKey: true, repeat: true});
  passa();
  assert.deepEqual(visto, ['mostra', 'some']);
});

test('fora do Mac é o Ctrl, e a tecla Windows não serve', () => {
  const {hold, visto, passa} = gesto(false);
  hold.keydown({key: 'Meta', metaKey: true});
  passa();
  hold.keydown({key: 'Control', ctrlKey: true});
  passa();
  assert.deepEqual(visto, ['mostra']);
});

const bate = (/** @type {any} */ a, /** @type {any} */ b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('a etiqueta não cai sobre o vizinho; sem lugar, fica de fora', () => {
  const tela = {width: 400, height: 300}, size = {width: 40, height: 20};
  const alvo = {left: 100, top: 100, right: 130, bottom: 130};
  const embaixo = {left: 90, top: 131, right: 150, bottom: 170};
  const lugar = modelo.placeHint(alvo, size, [embaixo], tela);
  assert.ok(lugar);
  assert.equal(bate({...lugar, right: lugar.left + 40, bottom: lugar.top + 20}, embaixo), false);
  assert.equal(modelo.placeHint(alvo, size, [{left: 0, top: 0, right: 400, bottom: 300}], tela), null);
  const largo = modelo.placeHint({left: 0, top: 0, right: 240, bottom: 36}, size, [], tela);
  assert.deepEqual(largo, {left: 192, top: 8}, 'na linha larga, no fim dela');
  const noTopo = {left: 200, top: 6, right: 228, bottom: 34};
  const vizinho = {left: 0, top: 40, right: 400, bottom: 70};
  const etiqueta = modelo.placeHint(noTopo, size, [vizinho], tela);
  assert.ok(etiqueta && !bate({...etiqueta, right: etiqueta.left + 40, bottom: etiqueta.top + 20}, noTopo), 'encostada na borda da janela, não cobre o próprio botão');
});

test('o texto segue o atalho trocado, e ação sem atalho não ganha etiqueta', () => {
  const fonte = readFileSync(new URL('../casca-real/src/key-hints.mjs', import.meta.url), 'utf8')
    .replace(/^import [^\n]*\n/gm, '').replaceAll(/^export /gm, '');
  const botao = (/** @type {string} */ id) => ({id, getBoundingClientRect: () => ({left: 0, top: 0, width: 20, height: 20}), contains: () => false});
  const tela = new Map([['#palette-field', botao('palette')], ['#side-help', botao('help')]]);
  const document = {querySelectorAll: (/** @type {string} */ s) => (tela.has(s) ? [tela.get(s)] : []), elementFromPoint: () => null, activeElement: null};
  /* `elementFromPoint` devolve o próprio botão pesquisado: nada por cima. */
  const vistos = [...tela.values()];
  let n = 0;
  document.elementFromPoint = /** @type {any} */ (() => vistos[n++]);
  const effective = (/** @type {string} */ id) => ({'command-palette': 'Mod+J'}[id] ?? null);
  const targets = new Function('effective', 'format', 'createHold', 'placeHint', 'document', `${fonte}\nreturn targets;`)(effective, (/** @type {string} */ a) => a, null, null, document);
  assert.deepEqual(targets().map((/** @type {any} */ t) => [t.el.id, t.text]), [['palette', 'Mod+J']]);
});
