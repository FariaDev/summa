// @ts-check
/* Mudar a largura do leitor não deixa a folha em branco: o desenho antigo
   ocupa a página nova até o próximo ficar pronto. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {holdVisiblePages, showHeldPages} from '../casca-real/src/pdf/pdf-page-hold.mjs';

function folha(/** @type {number} */ topo, comDesenho = true) {
  /** @type {any} */
  const el = {offsetTop: topo, offsetHeight: 300, canvas: null, querySelector: () => el.canvas, prepend: (/** @type {any} */ c) => { el.canvas = c; }};
  if (comDesenho) el.canvas = {width: 500, height: 600, style: {}, remove: () => { el.canvas = null; }};
  return el;
}

test('só as folhas à vista esperam, no lugar delas e na medida nova', () => {
  const antigas = [folha(0), folha(310), folha(620), folha(1500)];
  const desenho = antigas[1].canvas;
  const guardadas = holdVisiblePages({scrollTop: 320, clientHeight: 250}, antigas);
  assert.deepEqual([...guardadas.keys()], [1]);
  assert.equal(antigas[1].canvas, null, 'fora da página antiga, quem solta as páginas não o apaga');
  assert.ok(antigas[3].canvas, 'fora da vista segue o caminho de sempre');
  const novas = antigas.map((el) => folha(el.offsetTop, false));
  showHeldPages(novas, guardadas);
  assert.equal(novas[1].canvas, desenho);
  assert.equal(desenho.width, 500, 'o desenho continua inteiro');
  assert.deepEqual(desenho.style, {width: '100%', height: '100%'});
});

test('desenho sem página para voltar sai da memória', () => {
  const guardadas = holdVisiblePages({scrollTop: 0, clientHeight: 700}, [folha(0), folha(310)]);
  const [primeiro, segundo] = guardadas.values();
  const jaDesenhada = folha(0);
  const novo = jaDesenhada.canvas;
  showHeldPages([jaDesenhada], guardadas);
  assert.equal(jaDesenhada.canvas, novo, 'o desenho novo ganha do antigo');
  assert.deepEqual([primeiro.width, segundo.width], [0, 0]);
});
