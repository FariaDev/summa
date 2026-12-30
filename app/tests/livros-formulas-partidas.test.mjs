// @ts-check
// Fórmula em destaque que o PDF entrega em pedaços vira um bloco e um trecho só;
// sem pedir, o índice sai com a numeração de sempre (os livros já na estante
// guardam marcas, tentativas e conversas pelo número do trecho).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {extrairLinhas} from '../casca-real/src/livros/indice-linhas.mjs';
import {agruparParagrafos} from '../casca-real/src/livros/indice-paragrafos.mjs';
import {atribuirPassos} from '../casca-real/src/livros/indice-passos.mjs';
import {montarIndice} from '../casca-real/src/livros/indice-livro.mjs';
import {semTracos} from '../casca-real/src/livros/indice-formulas.mjs';
import {ajustarBlocos, linhaDoCorte} from '../casca-real/src/livros/blocos-ajustes.mjs';
import {pareceFormula} from '../casca-real/src/livros/leitura-texto.mjs';

const viewport = {height: 800, width: 480, scale: 1, convertToViewportPoint: (/** @type {number} */ x, /** @type {number} */ y) => [x, 800 - y]};
/** Trecho do pdf.js: texto, x, distância da base ao topo da página, corpo. */
const t = (/** @type {string} */ str, /** @type {number} */ x, /** @type {number} */ base, corpo = 11, larg = corpo * 0.45) =>
  ({str, width: [...str].length * larg, fontName: 'f', transform: [corpo, 0, 0, corpo, x, 800 - base]});
/** @param {any[]} items */
const blocosDe = (items, /** @type {boolean | 2} */ formulas = 2) => atribuirPassos(
  /** @type {any} */ (agruparParagrafos(extrairLinhas({items, styles: {}}, /** @type {any} */ (viewport)).linhas, {formulas})), 1);

const prosa = (/** @type {number} */ base, texto = 'Quando o número de retângulos cresce, a soma se aproxima da área', x = 60) => t(texto, x, base);
/** S_n = Σ_{i=1}^n f(x_i)(b−a)/n, com a soma na base dada e nas medidas do Typst. */
const riemann = (/** @type {number} */ base, x = 192) => [
  t('n', x + 32, base - 13, 8),
  t('b − a', x + 71, base - 8), t('n', x + 80, base + 7),
  t('S', x, base), t('n', x + 6, base + 2, 8), t('=', x + 14, base), t('∑', x + 28, base), t('f(x', x + 44, base), t('i', x + 60, base + 2, 8), t(')', x + 64, base),
  t('i=1', x + 28, base + 13, 8),
];
/** @param {any} fora @param {number[]} dentro */
const cobre = ([x, y, w, h], [a, b, c, d]) => a >= x - .01 && b >= y - .01 && a + c <= x + w + .01 && b + d <= y + h + .01;

test('a soma de Riemann com fração é um bloco e um trecho só, com a caixa de todos os pedaços', () => {
  const itens = [prosa(150), ...riemann(200), prosa(250)];
  assert.ok(blocosDe(itens, false).length > 4, 'o defeito: sem reunir, a fórmula vira vários trechos');
  const blocos = blocosDe(itens);
  assert.deepEqual(blocos.map((b) => b.passo), [1, 2, 3]);
  const formula = /** @type {any} */ (blocos[1]);
  assert.equal(formula.tipo, 'texto');
  assert.equal(formula.formula, true);
  assert.equal(formula.incerta, true);
  assert.match(formula.texto, /^S_n = ∑/, 'começa pela igualdade, não pelo limite de cima');
  assert.ok(pareceFormula(formula.texto), 'no modo texto sai como recorte');
  const pedacos = extrairLinhas({items: riemann(200), styles: {}}, /** @type {any} */ (viewport)).linhas;
  for (const pedaco of pedacos) assert.ok(cobre(formula.caixa, pedaco.caixa), `a caixa cobre "${pedaco.texto}"`);
});

test('integral como limite: tudo na mesma fórmula', () => {
  const x = 160, base = 200;
  const blocos = blocosDe([prosa(150),
    t('b', x + 11, base - 13, 8), t('∫', x, base), t('f(x) dx = lim', x + 16, base), t('∑', x + 96, base), t('f(x', x + 108, base), t('i', x + 124, base + 2, 8), t(')', x + 128, base),
    t('a', x + 6, base + 13, 8), t('n→∞', x + 67, base + 9, 8), t('i=1', x + 92, base + 13, 8), t('n', x + 96, base - 13, 8),
    t('b − a', x + 135, base - 8), t('n', x + 144, base + 7), prosa(250)]);
  assert.equal(blocos.length, 3);
  assert.match(blocos[1].texto, /^∫ f\(x\) dx = lim/);
});

test('duas fórmulas com um parágrafo no meio continuam separadas', () => {
  const blocos = blocosDe([prosa(150), ...riemann(200), prosa(235, 'Um parágrafo curto separa.'), ...riemann(270), prosa(310)]);
  assert.deepEqual(blocos.map((b) => Boolean(/** @type {any} */ (b).formula)), [false, true, false, true, false]);
});

test('duas fórmulas simples, uma embaixo da outra e com espaço, não se juntam', () => {
  const blocos = blocosDe([prosa(150), t('x = 1', 227, 180), t('y = 2', 227, 201), prosa(230)]);
  assert.deepEqual(blocos.map((b) => b.texto).slice(1, 3), ['x = 1', 'y = 2']);
});

test('nota de rodapé, legenda e número de página ficam de fora', () => {
  const blocos = blocosDe([prosa(150), ...riemann(200), t('Figura 1: Área sob a curva.', 190, 232), prosa(260),
    ...riemann(660), t('1 Ver a página 3 do livro.', 69, 690, 8), t('12', 238, 710)]);
  assert.equal(blocos.filter((b) => /** @type {any} */ (b).formula).length, 2);
  for (const solto of ['Figura 1: Área sob a curva.', '1 Ver a página 3 do livro.', '12']) {
    assert.ok(blocos.some((b) => b.texto === solto), `"${solto}" continua um bloco próprio`);
  }
});

test('conta no meio do parágrafo, lista e tabela saem como antes', () => {
  const casos = [
    [prosa(150), prosa(164, 'e a soma de todos os termos da lista ∑ i também'), t('n', 246, 152, 8), t('i=1', 242, 176, 8), prosa(179, 'segue no texto')],
    [prosa(150, 'o valor procurado para a soma das partes do intervalo é'), t('x = 2 + 3.', 60, 164), prosa(200)],
    [t('a) x = 4', 60, 150), t('b) x = 9', 60, 166), t('1. x + 1 = 2', 60, 200), t('2. y + 1 = 3', 60, 214)],
    [t('x', 65, 150), t('1', 105, 150), t('2', 145, 150), t('f(x)', 65, 167), t('4', 105, 167), t('5', 145, 167)],
  ];
  for (const itens of casos) assert.deepEqual(blocosDe(itens), blocosDe(itens, false));
});

test('o número da equação, na margem, entra na fórmula dele', () => {
  const blocos = blocosDe([prosa(150), ...riemann(200), t('(3.2)', 400, 200), prosa(250)]);
  assert.equal(blocos.length, 3);
  assert.match(blocos[1].texto, /\(3\.2\)$/);
});

test('em duas colunas, fórmulas na mesma altura não atravessam o corredor', () => {
  const coluna = (/** @type {number} */ x) => [120, 134, 148, 240, 254].map((base) => prosa(base, 'texto corrido desta coluna do artigo', x));
  const blocos = blocosDe([...coluna(40), ...coluna(260), ...riemann(200, 142), t('x = y + 1', 262, 200)]);
  const formulas = blocos.filter((b) => /** @type {any} */ (b).formula);
  assert.equal(formulas.length, 1);
  assert.ok(formulas[0].caixa[0] + formulas[0].caixa[2] < 250);
});

const textos = (/** @type {any[]} */ itens) => blocosDe([prosa(100), ...itens, prosa(300)]).slice(1, -1);
const umaFormula = (/** @type {any[]} */ itens, /** @type {string} */ texto) => {
  const blocos = textos(itens);
  assert.deepEqual(blocos.map((b) => [Boolean(/** @type {any} */ (b).formula), b.texto]), [[true, texto]]);
};

test('valor negativo em tabela ou eixo não faz uma fórmula', () => {
  const eixo = ['2', '1', '0', '−1', '−2'].map((s, i) => t(s, 200, 175 + 13 * i, 9.5));
  const tabela = [['x', '−2', '−1', '0'], ['f(x)', '4', '−1', '0'], ['g(x)', '−4', '−2', '0']]
    .flatMap((l, i) => l.map((s, k) => t(s, 80 + 35 * k, 150 + 15 * i)));
  for (const itens of [eixo, tabela]) assert.ok(textos(itens).every((b) => !(/** @type {any} */ (b).formula)));
});

test('fração sai de cima para baixo, mesmo com o denominador mais largo', () => {
  umaFormula([t('z =', 170, 150), t('x', 200, 142), t('y', 200, 157)], 'z = x y');
  umaFormula([t('y =', 170, 150), t('1', 215, 142), t('b − a', 200, 157)], 'y = 1 b − a');
});

test('número com ponto no numerador é conta; lista com marcador ou número de três dígitos não é fórmula', () => {
  umaFormula([t('a =', 170, 150), t('9.8 − 0.5', 200, 142), t('2.5', 212, 157)], 'a = 9.8 − 0.5 2.5');
  assert.equal(textos([t('• x = 1', 70, 130), t('• y = 2', 70, 144), t('• z = 3', 70, 158)]).some((b) => /** @type {any} */ (b).formula), false);
  assert.equal(textos([t('100. x + 1 = 2', 60, 130), t('101. y + 2 = 3', 60, 144)]).some((b) => /** @type {any} */ (b).formula), false);
});

test('definição por casos fica inteira, com a condição sem conta', () => {
  for (const [se, senao] of [['se x < 0', 'caso contrário'], ['if x < 0', 'otherwise'], ['when x < 0', 'otherwise']]) {
    const blocos = textos([t('f(x) =', 140, 157), t('−x', 180, 150), t(se, 198, 150), t('x', 180, 165), t(senao, 198, 165)]);
    assert.equal(blocos.length, 1, se);
    assert.equal(/** @type {any} */ (blocos[0]).formula, true);
    assert.ok(blocos[0].texto.includes(senao));
  }
});

test('unidade entra na conta; frase curta e código ficam de fora', () => {
  umaFormula([t('n =', 170, 150), t('25 g', 200, 142), t('18 g/mol', 194, 157)], 'n = 25 g 18 g/mol');
  for (const frase of ['Se x = 0,', 'if x < 0:', 'Para todo x > 0:']) {
    const blocos = blocosDe([prosa(150), ...riemann(200), t(frase, 200, 226), prosa(260)]);
    assert.ok(blocos.some((b) => b.texto === frase), frase);
  }
});

test('o número da equação é de uma fórmula só, a mais próxima à esquerda', () => {
  const fracao = (/** @type {number} */ x) => [t('a =', x, 180), t('x + 1', x + 25, 172), t('y', x + 34, 187)];
  const blocos = blocosDe([...fracao(60), t('(1)', 215, 180), ...fracao(270)]);
  assert.deepEqual(blocos.map((b) => b.texto.includes('(1)')), [true, false]);
});

test('figura entre a fórmula e o número dela continua no índice', () => {
  const formula = {caixa: [100, 163, 340, 30], formula: true, linhas: [{caixa: [100, 163, 60, 30], texto: 'F = G'}, {caixa: [420, 170, 20, 12], texto: '(2.1)'}]};
  assert.equal(semTracos([{caixa: [260, 165, 80, 25]}], [formula]).length, 1);
  assert.equal(semTracos([{caixa: [120, 176, 30, 4]}], [formula]).length, 0);
});

test('linha separada à mão da fórmula volta a ser texto', () => {
  const linhas = [{caixa: [100, 100, 60, 10], texto: 'S = ∑ x'}, {caixa: [100, 112, 20, 8], texto: 'i=1'}, {caixa: [100, 126, 90, 10], texto: 'Logo vale.'}];
  const bloco = /** @type {any} */ ({pagina: 1, passo: 1, tipo: 'texto', caixa: [100, 100, 90, 36], texto: 'S = ∑ x i=1 Logo vale.', exercicio: null, formula: true, linhas});
  const saida = /** @type {any[]} */ (ajustarBlocos([bloco], /** @type {any} */ ({pagina: 1, tipo: 'separar', alvos: [{tipo: 'texto', caixa: bloco.caixa}], linha: linhaDoCorte(bloco, 131)})));
  assert.deepEqual(saida.map((b) => [Boolean(b.formula), b.texto]), [[true, 'S = ∑ x i=1'], [false, 'Logo vale.']]);
});

/** "c) ∫ x dx" com os dois limites, em linhas de base próprias. */
const integral = (/** @type {string} */ marca, /** @type {number} */ x, /** @type {number} */ base) => [
  t('1', x + 22, base - 9, 8), t(`${marca} ∫ x dx`, x, base), t('0', x + 18, base + 6, 8)];
/** @param {any[]} blocos */
const resumo = (blocos) => blocos.map((b) => [Boolean(b.formula), b.texto]);

test('a fórmula na linha do item é um trecho só, com os limites e a fração dela', () => {
  const itens = [...integral('c)', 60, 150), t('d)', 60, 180), t('x + 1', 76, 172), t('x − 1', 76, 188),
    t('e) lim', 60, 212), t('x→0', 74, 221, 8), t('sen x', 92, 204), t('x', 102, 220)];
  assert.deepEqual(resumo(textos(itens)), [[true, 'c) ∫ x dx 0 1'], [true, 'd) x + 1 x − 1'], /* "x→0" e o denominador têm a mesma base: o PDF os entrega numa linha só. */
    [true, 'e) lim x→0 x sen x']]);
  for (const bloco of textos(itens)) assert.ok(bloco.caixa[3] > 15, 'a caixa cobre os pedaços');
});

test('itens colados: cada limite fica com o item mais perto', () => {
  const blocos = textos([...integral('a)', 60, 150), ...integral('b)', 60, 170), ...integral('c)', 60, 190)]);
  assert.deepEqual(resumo(blocos), ['a)', 'b)', 'c)'].map((m) => [true, `${m} ∫ x dx 0 1`]));
});

test('itens lado a lado não trocam pedaços', () => {
  const blocos = textos([...integral('a)', 60, 150), ...integral('b)', 160, 150)]);
  assert.deepEqual(resumo(blocos), [[true, 'a) ∫ x dx 0 1'], [true, 'b) ∫ x dx 0 1']]);
});

test('item com texto antes e depois da conta fica inteiro, e o número do exercício continua no começo', () => {
  const [bloco] = textos([t('1.3 Calcule ∫', 60, 150), t('x + 1', 128, 142), t('x − 1', 128, 158), t('dx e simplifique.', 156, 150)]);
  assert.deepEqual(resumo([bloco]), [[true, '1.3 Calcule ∫ x + 1 x − 1 dx e simplifique.']]);
});

test('item sem pedaço solto, tabela numerada e texto comum saem como antes', () => {
  const casos = [
    [t('a) x = 4', 60, 150), t('b) x = 9', 60, 166), t('c) Um item de texto', 60, 182)],
    [t('1.2', 60, 150), t('3.4', 80, 150), t('5', 104, 150), t('2.2', 60, 165), t('4.4', 80, 165), t('6', 104, 165)],
    [t('a) Um item qualquer', 60, 150), ...riemann(200)],
  ];
  for (const itens of casos) assert.deepEqual(textos(itens), blocosDe([prosa(100), ...itens, prosa(300)], true).slice(1, -1));
});

/** Documento de uma página: a fórmula e o traço da fração desenhado. */
function documento() {
  const items = [prosa(150), ...riemann(200), prosa(250), t('Fim.', 60, 300)];
  const page = {getViewport: () => viewport, getTextContent: async () => ({items, styles: {}}), cleanup() {}};
  const doc = {numPages: 1, getPage: async () => page, getOutline: async () => null};
  const width = 360, height = 600, data = new Uint8ClampedArray(width * height * 4).fill(255);
  const y = Math.round(195 * .75);
  for (let x = Math.round(262 * .75); x < Math.round(288 * .75); x++) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  for (let l = 400; l < 440; l++) for (let x = 100; x < 160; x++) data.fill(0, (l * width + x) * 4, (l * width + x) * 4 + 3);
  return {doc: /** @type {any} */ (doc), rasterizar: async () => ({imagem: {width, height, data}, capa: ''})};
}

test('no índice, o traço da fração não vira trecho; a figura de verdade fica', async () => {
  const {doc, rasterizar} = documento();
  const {indice} = await montarIndice(doc, {rasterizar, formulas: 2});
  assert.equal(indice.blocos.filter((b) => /** @type {any} */ (b).formula).length, 1);
  assert.equal(indice.figuras, 1);
  assert.deepEqual(indice.blocos.map((b) => b.passo), [1, 2, 3, 4, 5]);
  assert.equal(/** @type {any} */ (indice).formulas, 2, 'o índice lembra como foi numerado');
});

test('sem pedir, a numeração é a dos livros que já estão na estante', async () => {
  const {doc, rasterizar} = documento();
  const {indice} = await montarIndice(doc, {rasterizar});
  assert.equal('formulas' in indice, false);
  assert.ok(indice.blocos.every((b) => !('formula' in b)));
  assert.ok(indice.blocos.some((b) => b.tipo === 'nota' && b.texto === 'n'));
});
