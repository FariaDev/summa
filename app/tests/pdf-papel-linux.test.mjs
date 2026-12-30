// @ts-check
/* Papel escuro no Linux: sem o `lighten`, o filtro sozinho tem de dar as cores
   que a mistura dá no Mac e no Windows: o branco do papel vira o fundo, o preto
   do texto vira o texto claro. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const ler = (/** @type {string} */ rel) => readFileSync(new URL(`../casca-real/${rel}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n').replace(/\/\*[\s\S]*?\*\//g, '');
const style = ler('style.css');

/** As variáveis que valem com estes atributos na raiz, pela ordem e pelo peso do seletor.
 * @param {Record<string, string>} atributos */
function variaveis(atributos) {
  /** @type {Record<string, {valor: string, peso: number}>} */
  const saida = {};
  for (const [, seletor, corpo] of style.matchAll(/(:root(?:\[[^\]]+\])*)\{([^{}]*)\}/g)) {
    const pedidos = [...seletor.matchAll(/\[([\w-]+)=([\w-]+)\]/g)];
    if (!pedidos.every(([, nome, valor]) => atributos[nome] === valor)) continue;
    for (const [, nome, valor] of corpo.matchAll(/(--[\w-]+):([^;]+)/g)) {
      if (!saida[nome] || pedidos.length >= saida[nome].peso) saida[nome] = {valor: valor.trim(), peso: pedidos.length};
    }
  }
  return (/** @type {string} */ nome) => {
    const valor = saida[nome]?.valor;
    return valor?.startsWith('var(') ? saida[valor.slice(4, -1)].valor : valor;
  };
}

/** Um cinza de 0 a 255 depois do filtro; girar a matiz não muda cinza. @param {string} filtro @param {number} cinza */
function filtrar(filtro, cinza) {
  let v = cinza / 255;
  for (const [, nome, n] of filtro.matchAll(/(invert|brightness)\(([\d.]+)\)/g)) {
    const q = Number(n);
    v = Math.min(1, nome === 'invert' ? v * (1 - q) + (1 - v) * q : v * q);
  }
  return Math.round(v * 255);
}

const cinza = (/** @type {string} */ hex) => parseInt(hex.slice(1, 3), 16);
const escuro = (/** @type {string} */ nome) => cinza(/** @type {string[]} */ (new RegExp(`--${nome}:light-dark\\(#\\w{6},(#\\w{6})\\)`).exec(style))[1]);

for (const modo of ['invert', 'soft']) test(`papel escuro no Linux dá as mesmas cores da mistura (${modo})`, () => {
  const linux = variaveis({'data-platform': 'linux', 'data-pdf-dark': modo});
  const outros = variaveis({'data-pdf-dark': modo});
  const filtro = outros('--pdf-dark-filter');
  const casos = /** @type {[string, string, number, string][]} */ ([
    ['página', '--pdf-dark-filter', cinza(outros('--pdf-dark-paper')), filtro],
    ['fórmula', '--formula-dark-filter', escuro('surface'), 'invert(1)'],
    ['exercício', '--exercise-dark-filter', escuro('raised'), filtro],
  ]);
  for (const [onde, nome, fundo, original] of casos) {
    assert.equal(outros(nome) ?? original, original, `${onde}: fora do Linux nada muda`);
    for (const tinta of [255, 0]) {
      const mistura = Math.max(fundo, filtrar(original, tinta));
      assert.ok(Math.abs(filtrar(linux(nome), tinta) - mistura) <= 1, `${onde}, tinta ${tinta}: ${filtrar(linux(nome), tinta)}, esperado ${mistura}`);
    }
  }
});
