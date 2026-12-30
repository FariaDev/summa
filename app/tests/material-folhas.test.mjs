// @ts-check
/* As folhas do PDF do material: no Mac o corte é nosso, e o gabarito saía na
   mesma folha das questões mesmo com "página separada" ligada. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {cortarFolhas, LIVRE_PX} from '../casca-real/material-folhas.mjs';
import {modelPageCss, runningTexts} from '../casca-real/src/materials/template-page.mjs';

test('o gabarito pedido à parte abre folha nova mesmo quando caberia', () => {
  assert.deepEqual(cortarFolhas({total: 528, cortes: [300, 400], quebras: [318], altura: 900}), [{y: 0, h: 318}, {y: 318, h: 210}]);
  assert.deepEqual(cortarFolhas({total: 528, cortes: [300, 400], altura: 900}), [{y: 0, h: 528}]);
});

test('cada folha corta na última borda que cabe, e sem borda corta na altura', () => {
  assert.deepEqual(cortarFolhas({total: 1500, cortes: [400, 900], quebras: [1200]}), [{y: 0, h: 900}, {y: 900, h: 300}, {y: 1200, h: 300}]);
  const reto = cortarFolhas({total: 2000, cortes: []});
  assert.equal(reto.length, 3);
  assert.equal(reto[0].h, LIVRE_PX);
  assert.equal(reto.reduce((soma, f) => soma + f.h, 0), 2000);
});

test('quebra no começo ou no fim não cria folha vazia', () => {
  assert.deepEqual(cortarFolhas({total: 500, cortes: [], quebras: [0, 500]}), [{y: 0, h: 500}]);
});

test('os cinco modelos dividem o cabeçalho, o rodapé e a página "1 / 2"', () => {
  for (const modelo of ['lista', 'apostila', 'resumo', 'simulado', 'formulario']) {
    const textos = runningTexts(modelo, {title: 'Derivadas', context: 'Cálculo I'});
    const css = modelPageCss(modelo, textos);
    assert.match(css, /@bottom-right\{content:counter\(page\) " \/ " counter\(pages\)\}/, modelo);
    assert.match(css, /Cálculo I/, modelo);
    assert.equal(textos.headFirst, '', `${modelo}: a primeira folha já abre com o título`);
    const folha = readFileSync(new URL(`../casca-real/src/materials/pdf-model-${modelo}.css`, import.meta.url), 'utf8');
    assert.doesNotMatch(folha, /small-caps|text-transform/, modelo);
    assert.doesNotMatch(folha, /::marker\{[^}]*content/, `${modelo}: o WebKit ignora content no ::marker`);
    if (modelo !== 'formulario') assert.match(css, /:first\{@top-right\{content:""\}\}/, modelo);
  }
  assert.equal(runningTexts('apostila', {title: 'A', options: {capitulo: 'Capítulo 2'}}).headFirst, 'Capítulo 2');
  assert.equal(runningTexts('lista', {title: 'A', options: {rodape: 'Turma B'}}).footLeft, 'Turma B');
});
