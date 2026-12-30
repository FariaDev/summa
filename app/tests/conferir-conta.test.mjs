// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import {avaliar, derivar, lerExpressao} from '../src-tauri/src/expressao.mjs';
import {conferirDerivada, conferirIgualdade, conferirIntegral, conferirPrimitiva, conferirSolucao} from '../src-tauri/src/conferir-conta.mjs';

/** @param {any} desfecho @param {string} resultado @param {string} [aviso] */
function saiu(desfecho, resultado, aviso) {
  assert.equal(desfecho.resultado, resultado, JSON.stringify(desfecho));
  if (aviso) assert.ok(desfecho.avisos.some((/** @type {any} */ a) => a.codigo === aviso), `${aviso} em ${JSON.stringify(desfecho)}`);
  return desfecho;
}

test('formas equivalentes que parecem erradas batem', () => {
  for (const [a, b] of [
    ['\\sen(2x)', '2\\sen x\\cos x'], ['(x+1)^2', 'x^2+2x+1'], ['\\frac{1}{\\sqrt{2}}', '\\frac{\\sqrt{2}}{2}'],
    ['\\tan^2 x', '\\sec^2 x - 1'], ['\\ln(x^2)', '2\\ln|x|'], ['\\sqrt{2}+\\sqrt{3}', '\\sqrt{5+2\\sqrt{6}}'],
    ['x^{1/3}', '\\sqrt[3]{x}'], ['\\frac{x^2-1}{x-1}', 'x+1'], ['e^{x+y}', 'e^x e^y'], ['0,5x', '\\frac{x}{2}'],
    ['\\frac1x+\\frac1{x+1}', '\\frac{2x+1}{x(x+1)}'], ['\\cos^2 x', '\\frac{1+\\cos 2x}{2}'], ['\\sinh x', '\\frac{e^x-e^{-x}}{2}'], ['\\sen 30°', '1/2'], ['\\log_2 8', '3'],
    ['\\arctan x + \\arctan(1/x) - \\frac{\\pi}{2}\\cdot\\frac{x}{|x|}', '0'],
  ]) saiu(conferirIgualdade(a, b), 'bate');
});

test('contas erradas não batem e trazem um valor que a pessoa refaz', () => {
  const quadrado = saiu(conferirIgualdade('(x+1)^2', 'x^2+1'), 'nao_bate');
  assert.deepEqual(quadrado.exemplo, {em: {x: 2}, certo: 9, recebido: 5});
  for (const [a, b] of [
    ['\\sqrt{x^2+y^2}', 'x+y'], ['\\ln(x+y)', '\\ln x+\\ln y'], ['\\frac{1}{x+y}', '\\frac1x+\\frac1y'], ['2^x 3^x', '6^{2x}'],
    ['x^2', 'x^2+10^{-6}'], ['\\pi', '22/7'],
    /* Só diferem longe de zero ou numa faixa fina: por isso ele testa perto dos números escritos. */
    ['|x-5000|', '5000-x'], ['|x-0,111|+|x-0,112|-|2x-0,223|', '0'],
  ]) saiu(conferirIgualdade(a, b), 'nao_bate');
});

test('raiz de x² não é x, e o aviso conta que bate em parte', () => {
  const d = saiu(conferirIgualdade('\\sqrt{x^2}', 'x'), 'nao_bate', 'bateEmParte');
  assert.ok(d.exemplo.em.x < 0);
  saiu(conferirIgualdade('\\sqrt{x^2}', 'x', {dominio: {x: [0, null]}}), 'bate');
});

test('derivadas certas e os erros de sempre', () => {
  saiu(conferirDerivada('x\\cos x', '\\cos x - x\\sen x'), 'bate');
  saiu(conferirDerivada('f(x) = \\ln x', "f'(x) = 1/x"), 'bate');
  saiu(conferirDerivada('x^x', 'x^x(\\ln x+1)'), 'bate');
  saiu(conferirDerivada('x^{2/3}', '\\frac{2}{3\\sqrt[3]{x}}'), 'bate');
  saiu(conferirDerivada('|x|', '\\frac{x}{|x|}'), 'bate');
  saiu(conferirDerivada('\\sen x', '-\\sen x', {ordem: 2}), 'bate');
  saiu(conferirDerivada('a x^2', '2 a x'), 'bate');
  saiu(conferirDerivada('\\cos x', '\\sen x'), 'nao_bate', 'sinalTrocado');
  const cadeia = saiu(conferirDerivada('\\sen(3x)', '\\cos(3x)'), 'nao_bate', 'fatorConstante');
  assert.ok(Math.abs(cadeia.avisos[0].valor - 1 / 3) < 1e-9);
  saiu(conferirDerivada('x\\cos x', '-\\sen x'), 'nao_bate');
  saiu(conferirDerivada('x^2 e^x', '2x e^x'), 'nao_bate');
});

test('primitiva: confere derivando, lembra da constante e do módulo', () => {
  assert.deepEqual(saiu(conferirPrimitiva('2x', 'x^2 + C'), 'bate').avisos, []);
  saiu(conferirPrimitiva('2x', 'x^2'), 'bate', 'semConstante');
  saiu(conferirPrimitiva('1/x', '\\ln x + C'), 'bate', 'primitivaNaoExiste');
  assert.deepEqual(saiu(conferirPrimitiva('1/x', '\\ln|x| + C'), 'bate').avisos, []);
  saiu(conferirPrimitiva('\\cos(2x)', '\\sen(2x) + C'), 'nao_bate', 'fatorConstante');
});

test('integral definida, e a que não existe não passa', () => {
  saiu(conferirIntegral('x^2', '0', '1', '1/3'), 'bate');
  saiu(conferirIntegral('\\sen x', '0', '\\pi', '2'), 'bate');
  saiu(conferirIntegral('x^2', '0', '1', '0,33'), 'bate', 'arredondado');
  saiu(conferirIntegral('x', '1', '0', '1/2'), 'nao_bate', 'sinalTrocado');
  assert.equal(saiu(conferirIntegral('x^2', '0', '2', '4'), 'nao_bate').exemplo.certo, 2.666666667);
  /* A pegadinha clássica: a conta pela primitiva dá -2, e a integral diverge. */
  for (const f of ['1/x^2', '1/x', '1/x^3']) saiu(conferirIntegral(f, '-1', '1', '-2'), 'nao_deu');
  saiu(conferirIntegral('1/x', '0', '1', '5'), 'nao_deu');
  saiu(conferirIntegral('1/(x-0,3)', '-1', '2', '\\ln(17/13)'), 'nao_deu');
});

test('solução de equação, de sistema e a que ficou faltando', () => {
  assert.equal(saiu(conferirSolucao('x^2 = 4', ['2']), 'bate', 'haOutraSolucao').avisos[0].valor, -2);
  saiu(conferirSolucao('x^2 = 4', ['2', '-2'], {todas: true}), 'bate', 'todasSemProva');
  saiu(conferirSolucao('x^2 = 4', ['2'], {todas: true}), 'nao_bate', 'faltaSolucao');
  saiu(conferirSolucao('x^2 = 4', ['3']), 'nao_bate', 'naoEhSolucao');
  saiu(conferirSolucao('x^2 - x - 1 = 0', ['\\frac{1+\\sqrt5}{2}', '\\frac{1-\\sqrt5}{2}']), 'bate');
  saiu(conferirSolucao('a x + b = 0', ['-b/a'], {variavel: 'x'}), 'bate');
  saiu(conferirSolucao(['x+y=3', 'x-y=1'], [{x: '2', y: '1'}]), 'bate');
  saiu(conferirSolucao(['x+y=3', 'x-y=1'], [{x: '1', y: '2'}]), 'nao_bate');
  /* Raiz estranha: aparece ao elevar ao quadrado e não resolve a original. */
  saiu(conferirSolucao('\\sqrt{x+2} = x', ['-1']), 'nao_bate');
  saiu(conferirSolucao('\\sen x = 0', ['0'], {todas: true}), 'nao_bate', 'faltaSolucao');
  /* 1/x troca de sinal em zero e não tem raiz lá. */
  assert.deepEqual(saiu(conferirSolucao('1/x = 1', ['1']), 'bate').avisos, []);
});

test('arredondamento é aviso, não erro; e não esconde conta errada', () => {
  saiu(conferirIgualdade('x/3', '0,33x'), 'bate', 'arredondado');
  saiu(conferirIgualdade('\\sqrt{2}', '1,41'), 'bate', 'arredondado');
  saiu(conferirIgualdade('9,81t', '9,81t + 0,001'), 'nao_bate');
  saiu(conferirIgualdade('x/3', '0,34x'), 'nao_bate');
});

test('n inteiro', () => {
  saiu(conferirIgualdade('\\cos(n\\pi)', '(-1)^n'), 'bate', 'soParaInteiros');
  saiu(conferirIgualdade('(n+1)!', '(n+1)n!'), 'bate', 'soParaInteiros');
  saiu(conferirIgualdade('\\cos(n\\pi)', '(-1)^{n+1}'), 'nao_bate');
});

test('na dúvida, não deu para checar: nunca "bate" por falta de ponto', () => {
  for (const [a, b, motivo] of [
    ['1/2x', 'x/2', 'divisaoAmbigua'], ['\\sen x/2', 'x', 'argumentoAmbiguo'], ['e^2x', 'x', 'expoenteAmbiguo'], ['2e-3', '1', 'notacaoCientifica'],
    ['i^2', '-1', 'complexo'], ['\\lim x', 'x', 'semSuporte'], ['x', '', 'vazia'], ['f(x)', 'x', 'funcaoSemNome'], ['(x', 'x', 'faltaFechar'],
    ['x = 2 = y', 'x', 'igualdadeDentro'], ['1.234,56', '1', 'numerosColados'], ['\\sqrt{-x^2-1}', '\\sqrt{-x^2-1}', 'poucosPontos'],
    ['x+10^{20}-10^{20}', '0', 'contaInstavel'], ['1/0', '1', 'naoExiste'], ['x'.repeat(501), 'x', 'longa'], ['('.repeat(200) + 'x', 'x', 'longa'],
  ]) assert.equal(/** @type {any} */ (saiu(conferirIgualdade(a, b), 'nao_deu')).motivo, motivo, a);
});

test('contas geradas: derivar bate com a medida direta, e estragar a conta é percebido', () => {
  let s = 7;
  const acaso = (/** @type {number} */ n) => { s = (s * 48271) % 2147483647; return s % n; };
  const folha = () => ['x', 'x', String(1 + acaso(5)), '\\pi'][acaso(4)];
  /** @param {number} nivel @returns {string} */
  const gerar = (nivel) => {
    if (nivel === 0) return folha();
    const [a, b] = [gerar(nivel - 1), gerar(nivel - 1)];
    return [`(${a}+${b})`, `(${a}-${b})`, `(${a})\\cdot(${b})`, `\\frac{${a}}{${b}+7}`, `\\sen(${a})`, `\\cos(${a})`, `e^{\\sen(${a})}`,
      `(${a})^2`, `\\ln((${a})^2+1)`, `\\arctan(${a})`, `\\sqrt{(${a})^2+1}`][acaso(11)];
  };
  let medidas = 0;
  for (let k = 0; k < 300; k += 1) {
    const texto = `x + ${gerar(3)}`;
    const f = lerExpressao(texto);
    const d = derivar(f, 'x');
    for (const x of [0.37, -1.21]) {
      const h = 1e-5;
      const [certa, m, p] = [avaliar(d, {x}), avaliar(f, {x: x - h}), avaliar(f, {x: x + h})];
      if (![certa, m, p].every((v) => Number.isFinite(v.v)) || Math.abs(certa.v) > 1e3) continue;
      medidas += 1;
      assert.ok(Math.abs((p.v - m.v) / (2 * h) - certa.v) < 1e-3 * (1 + Math.abs(certa.v)), `${texto} em ${x}`);
    }
    assert.notEqual(conferirIgualdade(texto, texto).resultado, 'nao_bate', texto);
    assert.notEqual(conferirIgualdade(texto, `${texto} + 0,01x`).resultado, 'bate', texto);
  }
  assert.ok(medidas > 400, `só ${medidas} medidas`);
});

test('milhar com ponto ou vírgula não é lido como decimal: 1.000 não pode dar "não bate" com 1000', () => {
  for (const escrito of ['1.000', '1,000', '12.500']) {
    const desfecho = conferirIgualdade(escrito, '1000');
    assert.deepEqual([desfecho.resultado, /** @type {any} */ (desfecho).motivo], ['nao_deu', 'milharAmbiguo'], escrito);
  }
  assert.equal(conferirIgualdade('0,250', '1/4').resultado, 'bate');
  assert.equal(conferirIgualdade('3.142', '\\pi').resultado, 'bate');
});
