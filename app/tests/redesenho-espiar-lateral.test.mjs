// @ts-check
/* Espiar a lateral escondida: espera para abrir, folga para fechar, o que a
   segura aberta e quando ela fica fechada mesmo com o mouse em cima. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createPeek, PEEK_CLOSE_MS, PEEK_OPEN_MS} from '../casca-real/src/side-peek.mjs';

function montar(/** @type {import('node:test').TestContext} */ t) {
  t.mock.timers.enable({apis: ['setTimeout']});
  /** @type {boolean[]} */
  const vistas = [];
  const cena = {presa: false, vistas, passa: (/** @type {number} */ ms) => t.mock.timers.tick(ms)};
  const peek = createPeek({show: (aberta) => { vistas.push(aberta); }, held: () => cena.presa});
  const abrir = () => { peek.enter('trigger'); cena.passa(PEEK_OPEN_MS); };
  return {...cena, cena, peek, abrir};
}

test('o mouse que só passa não abre; o que fica abre depois da espera', (t) => {
  const {peek, passa, vistas} = montar(t);
  peek.enter('trigger');
  passa(PEEK_OPEN_MS - 1);
  peek.enter('');
  passa(1000);
  assert.deepEqual(vistas, []);
  peek.enter('trigger');
  passa(PEEK_OPEN_MS);
  assert.deepEqual(vistas, [true]);
});

test('sair fecha depois da folga, e voltar nesse tempo cancela', (t) => {
  const {peek, passa, vistas, abrir} = montar(t);
  abrir();
  peek.enter('');
  passa(PEEK_CLOSE_MS - 1);
  peek.enter('bar');
  passa(1000);
  assert.deepEqual(vistas, [true]);
  peek.enter('');
  passa(PEEK_CLOSE_MS);
  assert.deepEqual(vistas, [true, false]);
});

test('menu aberto, arraste ou foco do teclado seguram; ao soltar, ela fecha', (t) => {
  const {cena, peek, passa, vistas, abrir} = montar(t);
  abrir();
  cena.presa = true;
  peek.enter('');
  passa(5000);
  assert.deepEqual(vistas, [true]);
  cena.presa = false;
  passa(PEEK_CLOSE_MS);
  assert.deepEqual(vistas, [true, false]);
});

test('Esc fecha na hora, mesmo com o mouse em cima ou o foco dentro', (t) => {
  const {cena, peek, passa, vistas, abrir} = montar(t);
  abrir();
  cena.presa = true;
  peek.dismiss();
  assert.deepEqual(vistas, [true, false]);
  peek.enter('trigger');
  passa(5000);
  assert.deepEqual(vistas, [true, false], 'não reabre sem o mouse sair');
});

test('escondida com um clique, só reabre depois que o mouse sai do botão e volta', (t) => {
  const {peek, passa, vistas, abrir} = montar(t);
  peek.dismiss();
  assert.deepEqual(vistas, [], 'nada pisca ao esconder');
  abrir();
  passa(5000);
  assert.deepEqual(vistas, []);
  peek.enter('');
  abrir();
  assert.deepEqual(vistas, [true]);
});

test('fixar durante a espera ou durante o espiar não deixa relógio para trás', (t) => {
  const {peek, passa, vistas, abrir} = montar(t);
  peek.enter('trigger');
  peek.dismiss();
  passa(5000);
  assert.deepEqual(vistas, []);
  peek.enter('');
  abrir();
  peek.enter('');
  peek.dismiss();
  passa(5000);
  assert.deepEqual(vistas, [true, false]);
});
