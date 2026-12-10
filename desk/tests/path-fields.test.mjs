// Caminhos das Configurações cortados pelo meio (achado 7 da rodada 3):
// sem foco o campo mostra começo…fim que cabem na largura; o valor de
// verdade (`pathFieldValue`) é o caminho completo, e uma escrita por
// programa por fora do helper vale como valor novo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fitPathDisplay, pathFieldValue} from '../src/settings/path-fields.mjs';

const porChar = (s) => s.length * 10;
const LONGO = '/Users/ana/uma-pasta-muito-longa-para-cortar/outra-pasta-tambem-longa/curso';

test('cabe: o caminho volta inteiro', () => {
  assert.equal(fitPathDisplay('/Users/ana/curso', porChar, 1000), '/Users/ana/curso');
  assert.equal(fitPathDisplay('', porChar, 100), '');
  assert.equal(fitPathDisplay(LONGO, porChar, 0), LONGO, 'sem largura medida, nada de cortar');
});

test('não cabe: sai o meio, ficam começo e fim, e cabe na largura', () => {
  const shown = fitPathDisplay(LONGO, porChar, 300);
  assert.ok(shown.includes('…'), `tem reticências: ${shown}`);
  assert.ok(shown.startsWith('/Users/ana/'), `começo visível: ${shown}`);
  assert.ok(/(^|[/…])curso$/.test(shown), `último segmento começa numa fronteira: ${shown}`);
  assert.ok(shown.endsWith('curso'), `fim visível: ${shown}`);
  assert.ok(porChar(shown) <= 300, `cabe na largura: ${shown}`);
  assert.ok(shown.length < LONGO.length, 'encurtou de verdade');
});

test('largura média usa primeiro o corte do diálogo de link (shortenPath)', () => {
  const shown = fitPathDisplay(LONGO, porChar, 560);
  assert.equal(shown, `${LONGO.slice(0, 36)}…${LONGO.slice(-18)}`);
});

test('pathFieldValue: com o encurtado na tela, vale o completo guardado', () => {
  const input = {dataset: {fullPath: LONGO, shownPath: '/Users/ana/um…/curso'}, value: '/Users/ana/um…/curso'};
  assert.equal(pathFieldValue(/** @type {any} */ (input)), LONGO);
});

test('pathFieldValue: escrita por programa por fora vence o guardado', () => {
  const input = {dataset: {fullPath: LONGO, shownPath: '/Users/ana/um…/curso'}, value: '/outra/pasta'};
  assert.equal(pathFieldValue(/** @type {any} */ (input)), '/outra/pasta');
});

test('pathFieldValue: sem encurtado, vale o value; campo ausente vale vazio', () => {
  assert.equal(pathFieldValue(/** @type {any} */ ({dataset: {}, value: '/x/y'})), '/x/y');
  assert.equal(pathFieldValue(null), '');
  assert.equal(pathFieldValue(undefined), '');
});
