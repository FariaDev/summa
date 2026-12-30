// @ts-check
/* PDF no escuro (redesenho, nº 31) e a barra de rolagem por cima (fatia 6). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {choosePdfPaper, pdfPaperChosenDark, pdfPaperDark, pdfPapersSnapshot, restorePdfPapers} from '../casca-real/src/pdf/pdf-papers.mjs';
import {sanitizePdfPapers} from '../casca-real/src/tabs-model.mjs';
import {aplicarCursoDoRestauroFiel, normalizarEstadoAoGravar, sanitizarEstadoCurso} from '../casca-real/estado-shim.mjs';
import {thumbOf} from '../casca-real/src/overlay-scrollbar.mjs';

const A = '/m/Lista.pdf', B = '/m/Apostila.pdf';

test('sem escolha, o papel segue o tema', () => {
  restorePdfPapers({});
  assert.equal(pdfPaperDark(A, true), true);
  assert.equal(pdfPaperDark(A, false), false);
});

test('estado da 1.5.3: só a página escura ligada conta como escolha', () => {
  restorePdfPapers(null, [{path: A, invert: true}, {path: B, invert: false}, null]);
  assert.deepEqual(pdfPapersSnapshot(), {[A]: 'dark'});
  assert.equal(pdfPaperDark(A, false), true, 'continua escuro no tema claro');
  assert.equal(pdfPaperDark(B, true), true, 'invert:false é o padrão antigo, não um "quero branco"');
});

test('com o campo novo, o invert dos PDFs não migra de novo', () => {
  restorePdfPapers({}, [{path: A, invert: true}]);
  assert.deepEqual(pdfPapersSnapshot(), {});
});

test('branco no tema escuro fica guardado; voltar ao do tema apaga a exceção', () => {
  restorePdfPapers({});
  choosePdfPaper(A, false, true);
  assert.deepEqual(pdfPapersSnapshot(), {[A]: 'light'});
  assert.equal(pdfPaperDark(A, true), false);
  assert.equal(pdfPaperChosenDark(A), false);
  choosePdfPaper(A, true, true);
  assert.deepEqual(pdfPapersSnapshot(), {});
});

test('a escolha passa por gravar, sanear e restaurar; ausente continua null', () => {
  const gravado = normalizarEstadoAoGravar({}, {pdfs: [], pdfPapers: {[A]: 'light', [B]: 'azul'}});
  assert.deepEqual(gravado.pdfPapers, {[A]: 'light'});
  const estado = {courseStates: {calc: {pdfPapers: gravado.pdfPapers}, fis: {pdfs: [{path: B, invert: true}]}}};
  assert.deepEqual(aplicarCursoDoRestauroFiel(estado, 'calc', '').pdfPapers, {[A]: 'light'});
  assert.equal(aplicarCursoDoRestauroFiel(estado, 'fis', '').pdfPapers, null);
  assert.equal(sanitizarEstadoCurso({}).pdfPapers, null);
  assert.equal(sanitizePdfPapers([]), null);
});

test('alça da barra: proporcional, com mínimo, e some quando tudo cabe', () => {
  assert.equal(thumbOf(500, 500, 0), null);
  assert.deepEqual(thumbOf(500, 2000, 1500), {size: 125, offset: 375});
  assert.deepEqual(thumbOf(500, 500000, 499500), {size: 32, offset: 468});
});
