import test from 'node:test';
import assert from 'node:assert/strict';
import {composerFormulas, formulaAt, selectionTouches} from '../src/composer/composer-math.mjs';

/* Fórmulas do Composer (#56): a mesma gramática do chat, fórmula aberta fica
   texto e a fonte sai intacta para o KaTeX e para o envio. */

const sources = (text) => composerFormulas(text).map(({source}) => source);

test('acha várias fórmulas na mesma linha, inline e em bloco', () => {
  assert.deepEqual(composerFormulas('a $x^2$ e $$\\int f$$ fim'), [
    {from: 2, to: 7, tex: 'x^2', display: false, source: '$x^2$'},
    {from: 10, to: 20, tex: '\\int f', display: true, source: '$$\\int f$$'},
  ]);
});

test('aceita \\(...\\) e \\[...\\], como a resposta do tutor', () => {
  const [inline, block] = composerFormulas('\\(a\\) e \\[b\\]');
  assert.deepEqual([inline.tex, inline.display, block.tex, block.display], ['a', false, 'b', true]);
});

test('fórmula ainda aberta, vazia, preço ou dentro de código continua texto', () => {
  for (const text of ['$x', '$$x', '\\(x', 'preço $5 e $6', '`$a$`', '```\n$a$\n```', '$ $', ''])
    assert.deepEqual(sources(text), [], JSON.stringify(text));
});

test('fórmula na citação desenha sem o > das linhas de baixo', () => {
  const [inline] = composerFormulas('> cite $a$');
  assert.equal(inline.source, '$a$');
  const [block] = composerFormulas('> $$a\n> b$$');
  assert.deepEqual([block.tex, block.source], ['a\nb', '$$a\n> b$$'], 'a fonte fica como foi escrita');
});

test('a fonte de cada fórmula é o trecho exato do texto', () => {
  const text = 'x $\\frac{1}{2}$ y \\[\\sum_i i\\] z';
  for (const formula of composerFormulas(text)) assert.equal(text.slice(formula.from, formula.to), formula.source);
  assert.deepEqual(formulaAt('a $x$', {start: 2, end: 5}), {from: 2, to: 5, tex: 'x', display: false, source: '$x$'});
});

test('a seleção que encosta na fórmula mostra o código', () => {
  const formula = {from: 2, to: 5};
  assert.equal(selectionTouches(formula, [{from: 5, to: 5}]), true, 'cursor logo depois');
  assert.equal(selectionTouches(formula, [{from: 2, to: 2}]), true, 'cursor logo antes');
  assert.equal(selectionTouches(formula, [{from: 0, to: 9}]), true, 'seleção por cima');
  assert.equal(selectionTouches(formula, [{from: 6, to: 6}]), false, 'cursor longe');
  assert.equal(selectionTouches(formula, [{from: 0, to: 1}, {from: 7, to: 8}]), false);
});

test('texto longo colado sem cifrão nem barra não varre nada', () => {
  assert.deepEqual(composerFormulas('palavra '.repeat(50000)), []);
  const many = 'termo $x_i$ '.repeat(2000);
  assert.equal(composerFormulas(many).length, 2000);
});
