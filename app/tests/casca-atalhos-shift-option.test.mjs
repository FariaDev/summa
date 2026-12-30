// @ts-check
/* #1177: prova unitária dedicada do transdutor de `atalhos-shim.mjs` para
   combos gestuados com Shift/Option. A representação `Mod` do renderer vira
   `metaKey` no macOS e `ctrlKey` no Windows/Linux antes de chegar ao shim;
   nos dois casos o combo físico (`code`) precisa vencer mesmo quando Option
   muda `event.key`, como na captura fiel (`desk/src/keys.mjs:188-220`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {decidirTecla, mesmoInitTecla, normalizarEntradaTecla} from '../casca-real/atalhos-shim.mjs';

/**
 * @typedef {{
 *   key: string, code: string,
 *   metaKey: boolean, ctrlKey: boolean, altKey: boolean, shiftKey: boolean,
 * }} InitTeclaTeste
 */

/**
 * Cria um init completo de tecla com os modificadores booleanos do DOM.
 * @param {string} key
 * @param {string} code
 * @param {{metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean, shiftKey?: boolean}} [mods]
 * @returns {InitTeclaTeste}
 * @example initTecla('y', 'KeyY', {metaKey: true, shiftKey: true})
 */
function initTecla(key, code, mods = {}) {
  return {
    key,
    code,
    metaKey: mods.metaKey === true,
    ctrlKey: mods.ctrlKey === true,
    altKey: mods.altKey === true,
    shiftKey: mods.shiftKey === true,
  };
}

/**
 * @param {InitTeclaTeste} current combo remapeado atual
 * @param {InitTeclaTeste} padrao combo padrão que deve ser re-disparado
 * @param {boolean} [loose]
 */
function entradaRemap(current, padrao, loose = false) {
  const entrada = normalizarEntradaTecla({id: 'acao-teste', current, defaults: [padrao], loose});
  assert.ok(entrada, 'o combo gestuado sobrevive à normalização do mapa');
  return entrada;
}

/**
 * Prova as duas metades do transdutor: o combo atual remapeado re-dispara o
 * padrão e o padrão solto é engolido para não disparar duas vezes.
 * @param {InitTeclaTeste} combo
 * @param {InitTeclaTeste} padrao
 */
function provarTransducao(combo, padrao) {
  const entrada = entradaRemap(combo, padrao);
  assert.deepEqual(decidirTecla(combo, [entrada], false), {replay: padrao});
  assert.deepEqual(decidirTecla(padrao, [entrada], false), {replay: null});
}

test('atalhos-shim: Mod+Shift+Y remapeia e engole o padrão (metaKey ou ctrlKey)', () => {
  for (const mod of [{metaKey: true}, {ctrlKey: true}]) {
    const combo = initTecla('y', 'KeyY', {...mod, shiftKey: true});
    const padrao = initTecla('k', 'KeyK', {...mod, shiftKey: true});
    provarTransducao(combo, padrao);
  }
});

test('atalhos-shim: Mod+Alt+Y remapeia e engole o padrão (metaKey ou ctrlKey)', () => {
  for (const mod of [{metaKey: true}, {ctrlKey: true}]) {
    const combo = initTecla('y', 'KeyY', {...mod, altKey: true});
    const padrao = initTecla('k', 'KeyK', {...mod, altKey: true});
    provarTransducao(combo, padrao);
  }
});

test('atalhos-shim: Alt+Shift+Y é aceito e remapeia para o padrão', () => {
  const combo = initTecla('y', 'KeyY', {altKey: true, shiftKey: true});
  const padrao = initTecla('k', 'KeyK', {altKey: true, shiftKey: true});
  provarTransducao(combo, padrao);
});

test('atalhos-shim: Option alterando event.key preserva o code físico KeyY', () => {
  const configurado = initTecla('y', 'KeyY', {metaKey: true, altKey: true});
  const digitadoPeloSO = initTecla('¥', 'KeyY', {metaKey: true, altKey: true});
  const padrao = initTecla('k', 'KeyK', {metaKey: true});
  assert.notEqual(digitadoPeloSO.key, configurado.key, 'Option realmente alterou event.key no macOS');
  assert.deepEqual(decidirTecla(digitadoPeloSO, [entradaRemap(configurado, padrao)], false), {replay: padrao});
});

test('atalhos-shim: a comparação loose usada pelo RESERVED ignora Shift', () => {
  const reservadoSemShift = initTecla('q', 'KeyQ', {metaKey: true});
  const reservadoComShift = initTecla('q', 'KeyQ', {metaKey: true, shiftKey: true});
  assert.equal(mesmoInitTecla(reservadoComShift, reservadoSemShift, true), true, 'loose ignora Shift');
  assert.equal(mesmoInitTecla(reservadoComShift, reservadoSemShift, false), false, 'sem loose o Shift continua significativo');

  const raizTauri = join(dirname(fileURLToPath(import.meta.url)), '..');
  const keysMjs = readFileSync(join(raizTauri, 'casca-real/src/keys.mjs'), 'utf8');
  assert.match(
    keysMjs,
    /function reservedHit\(accel\)\{\r?\n return RESERVED\.find\(item=>same\(\{loose:true\},item\.combo,accel\)\)\|\|null;\r?\n\}/,
    'a cópia fiel continua comparando RESERVED com loose:true (CRLF/LF)',
  );
});
