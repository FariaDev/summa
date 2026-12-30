import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gravadorDeLeitura} from '../casca-real/src/livros/leitura-gravar.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

test('a pinça grava uma vez, com o último zoom, quando o gesto para', async () => {
  const gravadas = [];
  const g = gravadorDeLeitura({gravar: async (l) => { gravadas.push(l.zoom); }, falhou: () => assert.fail('sem falha'), espera: 20});
  for (let i = 1; i <= 60; i++) g.depois({zoom: 1 + i / 100});
  assert.deepEqual(gravadas, []);
  await pausa(60);
  assert.deepEqual(gravadas, [1.6]);
});

test('virar a página leva o zoom junto e cancela a gravação que esperava', async () => {
  const gravadas = [];
  const g = gravadorDeLeitura({gravar: async (l) => { gravadas.push(l); }, falhou() {}, espera: 20});
  g.depois({pagina: 1, zoom: 2});
  await g.agora({pagina: 2, zoom: 2});
  await pausa(50);
  assert.deepEqual(gravadas, [{pagina: 2, zoom: 2}]);
});

test('fechar o livro ou o app grava o que esperava e aguarda o que está no ar', async () => {
  const ouvintes = [], gravadas = [];
  const desk = {onSaveFlush: (fn) => ouvintes.push(fn)};
  const novo = () => gravadorDeLeitura({desk, falhou() {}, espera: 5000, gravar: async (l) => { await pausa(15); gravadas.push(l.zoom); }});
  const a = novo();
  a.depois({zoom: 1.5});
  await a.fechar();
  assert.deepEqual(gravadas, [1.5]);
  const b = novo();
  assert.equal(ouvintes.length, 1, 'um ouvinte só, por mais livros que se abram');
  b.depois({zoom: 2.5});
  await ouvintes[0]();
  assert.deepEqual(gravadas, [1.5, 2.5]);
  await b.fechar();
});

test('falha avisa uma vez, e de novo só depois de uma gravação dar certo', async () => {
  let avisos = 0, quebrado = true;
  const g = gravadorDeLeitura({gravar: async () => { if (quebrado) throw new Error('disco cheio'); }, falhou: () => avisos++});
  await g.agora({pagina: 1});
  await g.agora({pagina: 2});
  assert.equal(avisos, 1);
  quebrado = false;
  await g.agora({pagina: 3});
  quebrado = true;
  await g.agora({pagina: 4}, {pagina: 5});
  assert.equal(avisos, 2);
});

test('no leitor, falhar ao guardar a posição não chama o erro que fecha o livro', () => {
  const fonte = readFileSync(new URL('../casca-real/src/livros/leitor.mjs', import.meta.url), 'utf8');
  assert.equal(fonte.split('livrosSalvarLeitura(').length - 1, 1, 'uma porta só para gravar a posição');
  assert.doesNotMatch(fonte, /livrosSalvarLeitura\([^\n]*erro\(\)/);
});
