// @ts-check
/* A pasta da pessoa vira `~` só na tela, e o corte deixa o último nome à vista. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {displayPath, splitPath} from '../casca-real/src/settings/display-path.mjs';

test('só a pasta da própria pessoa vira ~', () => {
  assert.equal(displayPath('/Users/ana/Faculdade/Cálculo I', '/Users/ana'), '~/Faculdade/Cálculo I');
  assert.equal(displayPath('/home/ana', '/home/ana'), '~');
  assert.equal(displayPath('/Users/anabela/x', '/Users/ana'), '/Users/anabela/x', 'outra pessoa com nome parecido');
  assert.equal(displayPath('C:\\Users\\ana\\Cálculo', ''), 'C:\\Users\\ana\\Cálculo', 'no Windows fica como está');
});

test('o último nome é a parte que não encolhe', () => {
  assert.deepEqual(splitPath('~/Faculdade/Cálculo I'), ['~/Faculdade', '/Cálculo I']);
  assert.deepEqual(splitPath('C:\\Aulas\\Física'), ['C:\\Aulas', '\\Física']);
  assert.deepEqual(splitPath('~'), ['', '~']);
  assert.equal(splitPath('/a/b/').join(''), '/a/b/', 'juntas, as partes dão o caminho inteiro');
});
