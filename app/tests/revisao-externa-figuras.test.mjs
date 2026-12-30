// @ts-check
/* Achados da revisão externa sobre gráficos, figuras e quiz dos Livros. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {parsePlot} from '../casca-real/src/figures/plot-spec.mjs';
import {renderPlotSvg} from '../casca-real/src/figures/plot-render.mjs';
import {installSvgGuard} from '../casca-real/src/figures/svg-guard.mjs';
import {RUNTIME_SCRIPT} from '../casca-real/activity-page-script.mjs';
import {normalizarRespostaDoQuiz} from '../casca-real/src/livros/quiz-resposta.mts';
import {semEscapeEmDobro} from '../src-tauri/src/mesa-guias.mjs';

/** @param {string} spec */
const trechos = (spec) => (/<path d="([^"]*)"/.exec(renderPlotSvg(parsePlot(spec)))?.[1].match(/M/g) || []).length;

test('o gráfico não liga os ramos de uma assíntota nem os degraus', () => {
  assert.equal(trechos('x: -10..10\ny: -20..20\nfuncao: tan(x)'), 7);
  assert.equal(trechos('x: -10..10\ny: -50..50\nfuncao: 1/(x - 0.13)'), 2);
  assert.equal(trechos('x: -3..3\nfuncao: abs(x - 0.13)/(x - 0.13)'), 2);
  assert.ok(trechos('x: -3..3\ny: -4..4\nfuncao: floor(x)') >= 6);
});

test('curva contínua, mesmo íngreme, segue inteira', () => {
  for (const funcao of ['x^2', 'x^3', 'exp(x)', 'sin(5*x)', 'atan(200*x)', 'abs(x)']) {
    assert.equal(trechos(`x: -6..6\nfuncao: ${funcao}`), 1, funcao);
  }
});

test('ponto fora da faixa pedida não cai sobre os eixos', () => {
  const faixa = 'x: -2..2\ny: -2..2\nfuncao: x\n';
  assert.doesNotMatch(renderPlotSvg(parsePlot(`${faixa}ponto: 5, 5 | rotulo=P`)), /<circle/);
  assert.match(renderPlotSvg(parsePlot(`${faixa}ponto: 1, 1 | rotulo=P`)), /<circle/);
});

test('cor escrita em style entra na paleta do tema, como a do atributo', () => {
  /** @type {Record<string, Function>} */
  const ganchos = {};
  installSvgGuard(/** @type {any} */ ({addHook: (/** @type {string} */ nome, /** @type {Function} */ fn) => { ganchos[nome] = fn; }}));
  const no = {namespaceURI: 'http://www.w3.org/2000/svg', localName: 'path', closest: () => null, parentNode: null};
  const dado = {attrName: 'style', attrValue: 'stroke:#000000;fill:#111111', keepAttr: true};
  ganchos.uponSanitizeAttribute(no, dado);
  assert.equal(dado.attrValue, 'stroke:currentColor;fill:currentColor');
});

test('o rótulo do link da atividade junta espaços, não a letra s', () => {
  assert.ok(RUNTIME_SCRIPT.includes("replace(/\\s+/g, ' ')"));
});

test('quiz dos Livros: letra de matemática fica no texto; numeração sai', () => {
  const ler = (/** @type {string[]} */ options, /** @type {string} */ correctAnswer) => normalizarRespostaDoQuiz({question: 'Q?', options, correctAnswer});
  const rotulos = (/** @type {any} */ quiz) => quiz.options.map((/** @type {any} */ option) => option.label);
  assert.deepEqual(rotulos(ler(['f: R -> R', 'g: Z -> Z'], 'f: R -> R')), ['f: R -> R', 'g: Z -> Z']);
  assert.deepEqual(rotulos(ler(['v: 10 m/s', 'v: 20 m/s'], 'v: 20 m/s')), ['v: 10 m/s', 'v: 20 m/s']);
  const numerado = ler(['A) um', 'B) dois'], 'A) um');
  assert.deepEqual([rotulos(numerado), numerado.correctAnswer], [['um', 'dois'], 'um']);
  assert.equal(ler(['1) um', '2) dois'], '2) dois').correctAnswer, 'dois');
});

test('a quebra de linha da matriz sobrevive ao conserto do escape em dobro', () => {
  assert.equal(semEscapeEmDobro(String.raw`Veja:\n\n$$\begin{pmatrix} a \\ b \end{pmatrix}$$`), `Veja:\n\n${String.raw`$$\begin{pmatrix} a \\ b \end{pmatrix}$$`}`);
});

test('gráfico aceita nomes em português, vírgula decimal e pi nas faixas', () => {
  const spec = parsePlot('x: -1,5..2,5\ny: -pi..pi\nfuncao: 1,5 sen(x) + raiz(4)\nponto: 1,5; 2,5\nponto: 1,5, -0,5\nponto: 1,0\nlinha: x=pi/2');
  assert.deepEqual([spec.x, spec.y], [{min: -1.5, max: 2.5}, {min: -Math.PI, max: Math.PI}]);
  assert.equal(spec.functions[0].curve(0), 2);
  assert.deepEqual(spec.points.map(({x, y}) => [x, y]), [[1.5, 2.5], [1.5, -0.5], [1, 0]]);
  assert.equal(spec.lines[0].at, Math.PI / 2);
  assert.deepEqual(parsePlot('x: -1,5, 2,5\nfuncao: x').x, {min: -1.5, max: 2.5});
  const pontos = parsePlot('x: 0..10\nponto: 1,5 2,5\nponto: pi / 2,1\nponto: 1 ,2\nponto: (3, 4)\nponto: 5 6').points;
  assert.deepEqual(pontos.map(({x, y}) => [x, y]), [[1.5, 2.5], [Math.PI / 2, 1], [1, 2], [3, 4], [5, 6]]);
  assert.throws(() => parsePlot('x: -x..3\nfuncao: x'));
  assert.deepEqual(parsePlot('x: -3, 3\nfuncao: x').x, {min: -3, max: 3});
});
