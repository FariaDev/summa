// @ts-check
/* Achados da revisão externa de 24/12/2026: contas em que o conferidor afirmava algo falso,
   ou desistia sem precisar. Cada caso errado vem com um vizinho que não pode quebrar. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {conferirDerivada as D, conferirIgualdade as I, conferirIntegral as N, conferirPrimitiva as P, conferirSolucao as S} from '../src-tauri/src/conferir-conta.mjs';
import {conferirConta, motivoDoGabarito, textoDaConferencia} from '../src-tauri/src/guia-conferir.mjs';

/** @typedef {import('../src-tauri/src/conferir-conta.mjs').Desfecho} Desfecho */
/** @param {Desfecho['resultado']} esperado @param {Array<[string, Desfecho]>} casos */
function saem(esperado, casos) {
  for (const [nome, desfecho] of casos) assert.equal(desfecho.resultado, esperado, `${nome}: ${JSON.stringify(desfecho)}`);
}
const solucao = (/** @type {string} */ conta, /** @type {string} */ resposta) => conferirConta({tipo: 'solucao', conta, resposta});
/** @param {Array<[string, string]>} pares @returns {Array<[string, Desfecho]>} */
const pares = (pares) => pares.map(([a, b]) => [`${a} e ${b}`, I(a, b)]);
const avisos = (/** @type {Desfecho} */ desfecho) => desfecho.avisos.map(({codigo}) => codigo);
const motivo = (/** @type {Desfecho} */ desfecho) => desfecho.resultado === 'nao_deu' ? desfecho.motivo : desfecho.resultado;

test('1.1 letra repetida não apaga a solução errada, e "x = 2" também procura a que falta', () => {
  saem('nao_bate', [['x = 3, x = 2', solucao('x^2 = 4', 'x = 3, x = 2')], ['falta −2', S('x^2 = 4', [{x: '2'}], {todas: true})]]);
  saem('bate', [['x = 2, x = -2', solucao('x^2 = 4', 'x = 2, x = -2')], ['sistema', solucao('x+y=3; x-y=1', 'x=2, y=1')]]);
  assert.ok(avisos(solucao('x^2 = 4', 'x = 2')).includes('haOutraSolucao'));
  assert.deepEqual(avisos(solucao('x^2 = 4', 'x = 2; x = -2')), []);
  for (const resposta of ['x = 999, x = 2, y = 1', 'x=1; y=2; x=2; y=1', '2; 1']) assert.equal(motivo(solucao('x+y=3; x-y=1', resposta)), 'solucaoConfusa', resposta);
  assert.equal(motivo(solucao('x+y=3; x-y=1', 'x = 2')), 'semValor', 'certa, mas incompleta');
});

test('1.2 letra grega e subscrito com chaves são a mesma variável em qualquer escrita', () => {
  for (const variavel of ['\\theta', 'θ', 'theta']) {
    saem('bate', [[variavel, conferirConta({tipo: 'derivada', conta: '\\theta^2', resposta: '2\\theta', variavel})]]);
    saem('nao_bate', [[variavel, conferirConta({tipo: 'derivada', conta: '\\theta^2', resposta: '3\\theta', variavel})]]);
  }
  saem('bate', [['x_{1}', D('x_{1}^2', '2x_{1}', {variavel: 'x_{1}'})], ['θ = 2', solucao('2\\theta = 4', 'θ = 2')], ['x_{1} = 2', solucao('2x_1 = 4', 'x_{1} = 2')],
    ['sistema', solucao('\\theta+\\phi=3; \\theta-\\phi=1', '\\theta = 2, \\phi = 1')]]);
  saem('nao_bate', [['θ = 3', solucao('2\\theta = 4', '\\theta = 3')]]);
  assert.equal(motivo(D('x^2', '0', {variavel: 'dx'})), 'variavelInvalida');
  assert.equal(motivoDoGabarito({options: [{label: '$2\\theta$'}, {label: '$\\theta$'}], correctAnswer: '$2\\theta$', conferir: {tipo: 'derivada', conta: '\\theta^2', variavel: '\\theta'}}), '');
});

test('1.3 decimais vizinhos não batem; arredondamento de um lado só continua valendo', () => {
  saem('nao_bate', [...pares([['0,50', '0,51'], ['9,80', '9,81'], ['0,500', '0,501'], ['0,50x', '0,51x']]), ['primitiva', P('0,50', '0,51x + C')], ['solução', S('x = 0,50', ['0,51'])],
    ['o dado da equação não é arredondado', S('x = 0,50', ['0,503'])]]);
  saem('bate', [...pares([['1/3', '0,33'], ['0,33', '1/3'], ['9,81*2,5', '24,53'], ['\\pi', '3,14159265359']]), ['solução', S('x^2 = 2', ['1,41'])]]);
});

test('1.4 "vale para inteiro" testa negativos e números longe de zero', () => {
  saem('nao_bate', pares([['\\sqrt{m^2}', 'm'], ['|n|', 'n'], ['n^2', 'n|n|'], ['|n - 20|', '20 - n'], ['|n - 1000|', '1000 - n']]));
  saem('nao_bate', [['n > 50', I('n^2', '100n', {dominio: {n: [50, null]}})]]);
  saem('bate', [['n ≥ 0', I('|n|', 'n', {dominio: {n: [0, null]}})], ...pares([['\\sen(n\\pi)', '0'], ['(-1)^{2n}', '1']])]);
  assert.match(textoDaConferencia(I('\\cos(n\\pi)', '(-1)^n')), /Vale para n inteiro\.$/);
  assert.match(textoDaConferencia(I('(n+1)!', '(n+1)n!')), /Vale para n ≥ 0 inteiro\.$/);
});

test('1.5 integral pequena tem a própria escala, e limites iguais exigem que a função exista', () => {
  const G = '6,67*10^{-11}/r^2';
  saem('nao_bate', [['zero', N(G, '10', '20', '0')], ['sinal', N(G, '10', '20', '-3,335*10^{-12}')], ['20%', N(G, '1', '2', '4*10^{-11}')], ['10⁻¹⁹', N('10^{-19}x', '0', '2', '6*10^{-19}')], ['a = b', N('x', '2', '2', '1')]]);
  saem('bate', [['certa', N(G, '10', '20', '3,335*10^{-12}')], ['ímpar', N('x^3', '-1', '1', '0')], ['cos', N('\\cos x', '0', '\\pi', '0')], ['a = b', N('x', '2', '2', '0')]]);
  saem('nao_deu', [['quase zero', N('x^3', '-1', '1', '10^{-11}')], ['1/0', N('1/0', '1', '1', '0')], ['raiz', N('\\sqrt{-1}', '0', '0', '0')], ['ln', N('\\ln x', '-5', '-5', '0')]]);
});

test('1.6 primitiva que não existe em lugar nenhum não bate; a constante zero não é defeito', () => {
  for (const F of ['x^2 + 1/0 + C', 'x^2 + \\sqrt{-1} + C', 'x^2 + \\ln(-5) + C']) assert.equal(motivo(P('2x', F)), 'naoExiste', F);
  assert.deepEqual(avisos(P('1/x', '\\ln|C x|')), []);
  assert.deepEqual(avisos(P('1/x', '\\ln x + C')), ['primitivaNaoExiste']);
  /* Salto em x = 0: vale de cada lado, e o aviso diz onde ela não existe. */
  assert.deepEqual(avisos(P('1', 'x + \\frac{x}{|x|} + C')), ['primitivaNaoExiste']);
});

test('1.7 o que vem antes do igual diz a variável e a ordem', () => {
  saem('nao_bate', [['dy/dt', D('y = x^2 + 3t', 'dy/dt = 2x')], ["f'(t)", D('f(t) = t^2 + x', "f'(t) = 1")]]);
  saem('bate', [['dy/dt', D('y = x^2 + 3t', 'dy/dt = 3')], ["f'(t)", D('f(t) = t^2 + x', "f'(t) = 2t")], ["f''", D('f(x) = x^3', "f''(x) = 6x")], ["f' e f''", D("f'(x) = 3x^2", "f''(x) = 6x")],
    ['mesmo nome', I('y = x^2', 'y = x*x')], ['um lado só', I('y = 5', '5')]]);
  assert.equal(motivo(D('y = x^2 + 3t', 'dy/dt = 2x', {variavel: 'x'})), 'qualVariavel');
  saem('nao_deu', pares([['y = 5', 'x = 5'], ['y = x^2', 'z = x^2'], ['f(x) = 2x', "f'(x) = 2x"]]));
});

test('1.8 escrita que mudava de sentido é recusada, e a parecida que se lê de um jeito só continua', () => {
  for (const [conta, porque] of [
    ['|x |y| + 1|', 'moduloAmbiguo'], ['|x|y|z|', 'moduloAmbiguo'], ['\\frac{d}{dx}(x^3)', 'semSuporte'], ['d/dx (x^2)', 'semSuporte'], ['\\frac 1 cos(x)', 'faltaGrupo'],
    ['\\sen \\sqrt{2} x', 'argumentoAmbiguo'], ['\\sen 2\\sqrt{x}', 'argumentoAmbiguo'], ['\\sen x e^x', 'argumentoAmbiguo'], ['5!!', 'semSuporte'], ['Cos(0)', 'nomeAmbiguo'], ['Ln(e)', 'nomeAmbiguo'],
    ['asen(1/2)', 'nomeAmbiguo'], ['atg(1)', 'nomeAmbiguo'], ['\\sqrt x^2', 'argumentoAmbiguo'], ['x^1/2', 'expoenteAmbiguo'], ['x^-1/2', 'expoenteAmbiguo'],
  ]) assert.equal(motivo(I(conta, 'x')), porque, conta);
  assert.equal(motivo(I('acos(x)', 'a \\cos(x)')), 'nomeAmbiguo');
  saem('nao_bate', pares([['\\left| x \\left| y \\right| - 1 \\right|', '|x| y']]));
  saem('bate', pares([['\\left| x \\left| y \\right| - 1 \\right|', 'abs(x abs(y) - 1)'], ['|a||b|', '|ab|'], ['|x| + 2|y|', '2|y| + |x|'], ['||x| - 1|', 'abs(abs(x) - 1)'], ['\\frac12x', 'x/2'], ['\\frac1x', '1/x'],
    ['\\sen\\sqrt{x}', '\\sen(\\sqrt{x})'], ['\\sen 2x \\cos x', '\\sen(2x)\\cos(x)'], ['(3!)!', '720'], ['asen(x)', 'a \\sen(x)'], ['x^2/2', '\\frac{x^2}{2}'], ['e^-x/2', '\\frac{e^{-x}}{2}']]));
});

test('1.9 quase igual não é igual', () => {
  const perto = (/** @type {number} */ v) => ({dominio: /** @type {Record<string, [number, number]>} */ ({x: [-v, v]})});
  saem('nao_deu', [['seno', I('\\sen x', 'x - x^3/6', perto(0.01))], ['cosseno', I('\\cos x', '1 - x^2/2 + x^4/24', perto(0.05))], ['geométrica', I('1/(1-x)', '1+x+x^2+x^3', perto(0.001))],
    ['10⁻¹⁴', I('\\sen x - \\sen x + 10^{-14}', '0')]]);
  saem('bate', [['no mesmo intervalo', I('\\sen 2x', '2\\sen x\\cos x', perto(0.01))]]);
});

test('1.10 salto pequeno não é raiz; raiz de conta pequena é', () => {
  saem('bate', [['salto', S('(x - 2) * 10^{-7} * x / |x| = 0', ['2'], {todas: true})]]);
  saem('nao_bate', [['raiz', S('10^{-9}(x - 2)(x - 3) = 0', ['2'], {todas: true})]]);
});

test('2.1 e 2.2 zeros e extremos exatos não viram "instável"', () => {
  saem('bate', [...pares([['\\sen^2(0)', '0'], ['(\\ln 1)^2', '0'], ['(0,5 - 1/2)^2', '0'], ['\\arcsin(1)', '\\pi/2'], ['\\arccos(-1)', '\\pi'], ['\\arccos(1)', '0'], ['\\sqrt{\\sin(0)}', '0'], ['\\sqrt{1-\\cos^2(0)}', '0']]),
    ['ln² x', S('(\\ln x)^2 = 0', ['1'])]]);
  saem('nao_bate', [...pares([['\\sen^2(0)', '1'], ['\\arcsin(1)', '\\pi'], ['\\sqrt{\\sin(0)}', '10^{-6}']]), ['ln² x', S('(\\ln x)^2 = 0', ['2'])]]);
});

test('2.3 domínio com π, duas letras, letra grega e ordem trocada', () => {
  const no = (/** @type {string} */ dominio, /** @type {string} */ conta, /** @type {string} */ resposta) => /** @type {[string, Desfecho]} */ ([dominio, conferirConta({tipo: 'igualdade', conta, resposta, dominio})]);
  saem('bate', [no('-pi/2 < x < pi/2', '\\arctan(\\tan x)', 'x'), no('x > 0, y > 0', '\\sqrt{x^2y^2}', 'xy'), no('\\theta > 0', '\\sqrt{\\theta^2}', '\\theta'), no('0 > x', '|x|', '-x'), no('-1,5 < x < 1,5', '|x-1,5|', '1,5-x')]);
  saem('nao_bate', [no('0 > x', '|x|', 'x'), no('x > 0, y < 0', '\\sqrt{x^2y^2}', 'xy')]);
  for (const dominio of ['x', 'x < y', '0 < x > 3', 'x ≠ 0', 'x = 3']) assert.equal(motivo(no(dominio, 'x', 'x')[1]), 'dominio', dominio);
});

test('2.4 soluções com "ou", "e" e vírgula', () => {
  for (const resposta of ['x = 2 ou x = -2', '2, -2', 'x = 2, -2', '2 e -2', 'x = 2 \\text{ ou } x = -2']) {
    assert.deepEqual([resposta, solucao('x^2 = 4', resposta)], [resposta, {resultado: 'bate', avisos: []}]);
  }
  saem('nao_bate', [['2 ou 3', solucao('x^2 = 4', '2 ou 3')]]);
  saem('bate', [['o número e', solucao('x + 1 = 2e', 'x = 2 e - 1')], ['vírgula decimal', solucao('2x = 5', '2,5')], ['sistema', solucao('x^2+y^2=5; xy=2', 'x=1 e y=2 ou x=2 e y=1')]]);
});

test('2.5 símbolos de Física: Δx é uma letra só', () => {
  saem('bate', pares([['\\frac{\\Delta x}{\\Delta t}\\Delta t', 'Δx'], ['θ_0', '\\theta_0'], ['2\\Omega', 'Ω + Ω'], ['\\mathrm{e}^x', 'e^x'], ['x⁻¹', '1/x'], ['\\sen -x', '-\\sen x']]));
  saem('nao_bate', pares([['\\frac{\\Delta x}{\\Delta t}', 'x/t'], ['\\mathrm{e}^x', 'e^{-x}'], ['x⁻²', '1/x']]));
});

test('o dx escrito no integrando diz a variável e não vira letra', () => {
  saem('bate', [['2x dx', P('2x dx', 'x^2 + C')], ['\\,dx', P('\\cos x\\,dx', '\\sen x + C')], ['\\mathrm{d}t', P('a t\\,\\mathrm{d}t', 'a t^2/2 + C')],
    ['dx sozinho', P('dx', 'x + C')], ['dθ', P('\\cos\\theta\\,d\\theta', '\\sen\\theta + C')], ['d é parâmetro', P('d x', 'd x^2/2 + C', {variavel: 'x'})],
    ['definida', N('2x dx', '0', '1', '1')]]);
  saem('nao_bate', [['errada', P('2x dx', 'x^3 + C')], ['definida', N('2x dx', '0', '1', '2')]]);
  saem('nao_deu', [['dx na fração', P('\\frac{dx}{x}', '\\ln|x| + C')], ['definida', N('\\frac{dx}{x}', '1', 'e', '1')]]);
});
