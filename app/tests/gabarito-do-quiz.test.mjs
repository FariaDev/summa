// @ts-check
/* O gabarito do quiz de conta é conferido antes de o aluno ver o cartão. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {motivoDoGabarito} from '../src-tauri/src/guia-conferir.mjs';
import {mesaTools} from '../src-tauri/src/mesa-mcp.mjs';
import {semEscapeEmDobro} from '../src-tauri/src/mesa-guias.mjs';
import * as P from './apoio-tutor-ferramentas.mjs';

const {desk} = await P.abrirApp();
test.after(P.encerrar);
/** @type {any[]} */ const cartoes = [];
desk.onEvent((/** @type {any} */ e) => { if (e?.type === 'card') cartoes.push(e.card); });

/** @param {string[]} rotulos @param {string | string[]} certa @param {any} conferir */
const quiz = (rotulos, certa, conferir) => ({question: 'Quanto dá?', options: rotulos.map((label) => ({label})), correctAnswer: certa, ...(conferir ? {conferir} : {})});
const DERIVADA = {tipo: 'derivada', conta: 'x^3'};
const RAIZES = {tipo: 'solucao', conta: 'x^2 = 4'};

test('passa quando só a marcada bate, escrita como o tutor escreve', () => {
  for (const [rotulos, certa, conferir] of /** @type {Array<[string[], string | string[], any]>} */ ([
    [['$3x^2$', '$x^2$', '$3x$'], '$3x^2$', DERIVADA],
    [["$f'(x) = 3x^2$", "$f'(x) = x^2$"], "$f'(x) = 3x^2$", DERIVADA],
    [['$\\frac{dy}{dx} = 3x^2$', '$2x$'], '$\\frac{dy}{dx} = 3x^2$', DERIVADA],
    [['x = 2', 'x = 2 ou x = -2', 'x = 4'], 'x = 2 ou x = -2', RAIZES],
    [['$\\{2\\}$', '$\\{-2, 2\\}$'], '$\\{-2, 2\\}$', RAIZES],
    [['2', '-2', '3'], ['2', '-2'], RAIZES],
    [['$x^2$', '$x^2 + C$', '$2 + C$'], '$x^2 + C$', {tipo: 'primitiva', conta: '2x'}],
    [['x=2, y=1', 'x=1, y=2'], 'x=2, y=1', {tipo: 'solucao', conta: 'x+y=3; x-y=1'}],
    [['0,33', '1/3'], '1/3', {tipo: 'integral', conta: 'x^2', de: '0', ate: '1'}],
  ])) assert.equal(motivoDoGabarito(quiz(rotulos, certa, conferir)), '', rotulos.join(' | '));
});

test('recusa a marcada que não bate e diz qual bate; recusa duas certas', () => {
  assert.match(motivoDoGabarito(quiz(['$3x^2$', '$x^2$'], '$x^2$', DERIVADA)), /^a opção 2, marcada como certa, não bate com a conta\. Não bate\. Em x = .* A opção 1 bate\.$/);
  assert.equal(motivoDoGabarito(quiz(['$3x^2$', '$3 \\cdot x \\cdot x$'], '$3x^2$', DERIVADA)), 'a opção 2 também bate com a conta.');
  assert.equal(motivoDoGabarito(quiz(['x = 2', 'x = 2 ou x = -2'], 'x = 2', RAIZES)), 'a opção 2 também bate com a conta.', 'a completa responde melhor que a marcada');
  assert.equal(motivoDoGabarito(quiz(['2', '-2', '3'], ['2'], RAIZES)), 'a opção 2 também bate com a conta.');
  assert.match(motivoDoGabarito(quiz(['$3x^2$', '$x^2$'], '$x^2$', DERIVADA), 'en'), /^option 2, marked as correct, does not match the work\..* Option 1 matches\.$/);
});

test('sem conta, ou sem dar para checar, o quiz segue como sempre', () => {
  assert.equal(motivoDoGabarito(quiz(['A', 'B'], 'A')), '');
  assert.equal(motivoDoGabarito(quiz(['É crescente em todo ponto', 'É decrescente'], 'É crescente em todo ponto', DERIVADA)), '');
  assert.equal(motivoDoGabarito(quiz(['1/2x', '3'], '1/2x', {tipo: 'derivada', conta: '\\ln(x)/2'})), '');
});

test('o cartão recusado não chega à tela, e a recusa não vira falha', async () => {
  const pasta = P.ultimaPasta();
  const recusado = await P.chamar(pasta, 'quiz', quiz(['$3x^2$', '$x^2$'], '$x^2$', DERIVADA));
  assert.equal(recusado.erro, false);
  assert.match(recusado.texto, /^O cartão não foi mostrado ao aluno: .* Corrija o quiz e mande de novo\.$/);
  assert.equal(cartoes.length, 0);
  const aceito = await P.chamar(pasta, 'quiz', quiz(['$3x^2$', '$x^2$'], '$3x^2$', DERIVADA));
  assert.match(aceito.texto, /^Mostrado ao aluno\./);
  assert.equal((await desk.cardList()).length, 1);
  assert.doesNotMatch(JSON.stringify(await desk.cardList()), /conferir/);
});

test('na segunda recusa seguida o tutor passa a explicar em texto; um cartão mostrado zera a conta', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({shown: true, id: 'c'})));
  const concessao = JSON.stringify({url: 'http://127.0.0.1:9/activity', token: 't'});
  const ferramenta = mesaTools({LEARNING_DESK_CARD_BRIDGE: concessao}).find((/** @type {any} */ f) => f.name === 'quiz');
  const mandar = async (/** @type {string} */ certa) => /** @type {any} */ (await ferramenta?.call(quiz(['$3x^2$', '$x^2$'], certa, DERIVADA))).content[0].text;
  assert.match(await mandar('$x^2$'), /mande de novo\.$/);
  assert.match(await mandar('$x^2$'), /em vez de outro quiz, explique em texto\.$/);
  assert.match(await mandar('$3x^2$'), /^Mostrado/);
  assert.match(await mandar('$x^2$'), /mande de novo\.$/);
});

test('a nota do quiz só aparece depois da resposta', async () => {
  const pasta = P.ultimaPasta();
  const aceito = await P.chamar(pasta, 'quiz', {...quiz(['$3x^2$', '$x^2$'], '$3x^2$'), question: 'E com nota?', note: 'É a regra da potência.'});
  assert.match(aceito.texto, /^Mostrado ao aluno\./);
  const antes = (await desk.cardList()).find((/** @type {any} */ c) => c.question === 'E com nota?');
  assert.doesNotMatch(JSON.stringify([antes, cartoes]), /regra da potência/);
  const depois = await desk.cardAnswer({id: antes.id, answer: {selected: [1]}});
  assert.equal(depois.note, 'É a regra da potência.');
});

test('conjunto com vírgula colada não recusa o cartão certo', async () => {
  const {motivoDoGabarito} = await import('../src-tauri/src/guia-conferir.mjs');
  const motivo = (/** @type {string[]} */ rotulos, /** @type {string} */ conta) => motivoDoGabarito({options: rotulos.map((label) => ({label})), correctAnswer: rotulos[0], conferir: {tipo: 'solucao', conta}});
  assert.equal(motivo(['{-2,2}', '{3}'], 'x^2=4'), '');
  assert.equal(motivo(['$\\{-2,2\\}$', '$\\{3\\}$'], 'x^2=4'), '');
  assert.match(motivo(['{3}', '{-2, 2}'], 'x^2=4'), /opção 1/);
  assert.match(motivo(['x = 2,6', 'x = 2,5'], '2x=5'), /opção 1/);
});

test('LaTeX e quebra de linha com escape em dobro chegam certos ao cartão', async () => {
  const pasta = P.ultimaPasta();
  /* Forma medida com um tutor de verdade: a explicação mistura \ln certo com \\int e "\n\n" por extenso. */
  const resposta = await P.chamar(pasta, 'quiz', {
    ...quiz(['$0$', '$\\dfrac{1}{2}$'], '$\\\\dfrac{1}{2}$'),
    explanation: String.raw`Com $u=\ln x$:\n\n$$\\int \\nabla u$$\nPronto.`,
  });
  assert.match(resposta.texto, /^Mostrado ao aluno\./);
  /* A explicação só vem com a resposta. */
  const {id} = /** @type {any} */ ((await desk.cardList()).at(-1));
  const cartao = await desk.cardAnswer({id, answer: {selected: [1]}});
  assert.equal(cartao.explanation, 'Com $u=\\ln x$:\n\n$$\\int \\nabla u$$\nPronto.');
  for (const certo of ['$x \\neq 0$ e $\\nu$', '$\\begin{matrix}a\\\\b\\end{matrix}$', 'linha\n\\\\outra', '2 + 2']) assert.equal(semEscapeEmDobro(certo), certo);
});
