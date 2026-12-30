// O expoente e o índice do livro chegam ao cartão, ao tutor e ao Caderno sem
// mudar a conta; quando o texto não garante, o cartão mostra a página.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {extrairLinhas} from '../casca-real/src/livros/indice-linhas.mjs';
import {agruparParagrafos} from '../casca-real/src/livros/indice-paragrafos.mjs';
import {enunciadoDesenhado} from '../casca-real/src/livros/exercicio-recorte.mjs';

const viewport = {height: 800, scale: 1, convertToViewportPoint: (x, y) => [x, 800 - y]};
/** Trecho do pdf.js: texto, x, base (de baixo para cima), corpo. */
const t = (str, x, y, corpo = 12) => ({str, width: str.length * corpo * 0.5, fontName: 'f', transform: [corpo, 0, 0, corpo, x, y]});
const linhas = (...items) => extrairLinhas({items, styles: {}}, viewport).linhas;
const texto = (...items) => linhas(...items).map((l) => l.texto).join(' | ');

test('expoente e índice de números viram os sinais próprios', () => {
  assert.equal(texto(t('a derivada de x', 50, 500), t('2', 140, 505, 8), t(' no ponto 3.', 144, 500)), 'a derivada de x² no ponto 3.');
  assert.equal(texto(t('H', 50, 500), t('2', 56, 497, 8), t('O', 60, 500)), 'H₂O');
});

test('expoente com letras ou conta guarda a ordem das operações', () => {
  assert.equal(texto(t('2', 50, 500), t('k', 56, 505, 8), t('+1', 60, 505, 8), t(' = 8', 68, 500)), '2^(k+1) = 8');
  assert.equal(texto(t('λ', 50, 500), t('max', 56, 497, 8)), 'λ_max');
});

test('ordinal e capitular não viram expoente', () => {
  assert.equal(texto(t('no 19', 50, 500), t('th', 80, 505, 8), t(' century', 88, 500)), 'no 19th century');
  const capitular = texto(t('E', 50, 495, 34), t('ra uma vez um texto', 67, 500, 11));
  assert.doesNotMatch(capitular, /[\^_]/);
});

test('fração na linha e conta empilhada ficam marcadas como incertas', () => {
  const [fracao] = linhas(t('some ', 50, 500), t('1', 80, 505, 8), t('2', 80, 496, 8), t(' aqui', 86, 500));
  assert.equal(fracao.incerta, true);
  const [simples] = linhas(t('some x', 50, 500), t('2', 86, 505, 8));
  assert.equal(simples.incerta, undefined);
  const blocos = agruparParagrafos(linhas(t('texto comum da página', 50, 500), t('segue na linha de baixo', 50, 485)));
  assert.equal(blocos.some((b) => b.incerta), false);
});

test('o cartão usa a imagem só quando o texto não basta', () => {
  const ex = (passo, texto, mais = {}) => ({tipo: 'exercicio', exercicio: `1.${passo}`, exercicioId: `5:${passo}`, texto, caixa: [0, passo, 1, 1], ...mais});
  const solta = {tipo: 'texto', exercicio: null, texto: 'f(x+h) − f(x) h', caixa: [0, 9, 1, 1]};
  const blocos = [ex(1, 'Derive x² no ponto 3.'), ex(2, 'Some as frações.', {incerta: true}), ex(3, 'Simplifique'), solta, ex(4, 'Calcule √ 2.')];
  assert.deepEqual(enunciadoDesenhado(blocos, '5:1'), []);
  assert.deepEqual(enunciadoDesenhado(blocos, '5:2'), [blocos[1]]);
  assert.deepEqual(enunciadoDesenhado(blocos, '5:3'), [blocos[2], solta]);
  assert.deepEqual(enunciadoDesenhado(blocos, '5:4'), [blocos[4]]);
  assert.deepEqual(enunciadoDesenhado(blocos, '9:9'), []);
});
