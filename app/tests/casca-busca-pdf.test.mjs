// @ts-check
/* Busca de estudos — PDFs por página, matéria e Livre (search-extract.cjs:177-233;
 * search-sources.cjs:424-466) com o leitor de texto do porte e a fiação real do shim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {montarFixtureBusca, subirCascaBusca} from './ajuda-busca-corpus-fiel.mjs';

test('pdf: texto por página de matérias e da Livre, com filtro de fonte/matéria e arquivo ilegível contado', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'pdf');
  await casca.desk.init();

  const pagina = await casca.desk.studySearch({query: 'segunda derivada', scope: {sources: ['pdf']}, limit: 20});
  const hitPagina = pagina.hits.find((/** @type {any} */ h) => h.source === 'pdf' && h.page === 2 && h.courseId === 'calculo');
  assert.ok(hitPagina, 'página 2 achada pelo texto');
  assert.equal(hitPagina.fileName, 'Limites e derivadas.pdf');
  assert.equal(hitPagina.courseId, 'calculo');
  assert.equal(hitPagina.courseName, 'Cálculo I');
  assert.equal(hitPagina.path, fx.calcPdf);
  assert.match(hitPagina.snippet, /segunda derivada/);
  assert.ok(hitPagina.id.startsWith('pd:'));

  const outra = await casca.desk.studySearch({query: 'Cinemática vetorial', scope: {sources: ['pdf']}, limit: 20});
  const hitOutra = outra.hits.find((/** @type {any} */ h) => h.source === 'pdf' && h.courseId === 'fisica');
  assert.ok(hitOutra, 'PDF da outra matéria');
  assert.equal(hitOutra.courseName, 'Física I');
  assert.equal(hitOutra.fileName, 'Cinemática.pdf');
  assert.equal(hitOutra.path, fx.fisicaPdf);

  const livre = await casca.desk.studySearch({query: 'Formulário', scope: {sources: ['pdf']}, limit: 20});
  const hitLivre = livre.hits.find((/** @type {any} */ h) => h.source === 'pdf' && h.courseId === 'mesa-free');
  assert.ok(hitLivre, 'PDF da sessão Livre');
  assert.equal(hitLivre.path, fx.freePdf);
  assert.equal(hitLivre.fileName, 'limites-livre.pdf');
  assert.ok(livre.skipped.errors >= 1, 'PDF corrompido é contado em skipped.errors');
  assert.ok(livre.hits.length >= 1, 'arquivo ilegível não derruba a busca');
  assert.equal(livre.hits.every((/** @type {any} */ h) => h.source === 'pdf'), true, 'filtro de fonte devolve só pdf');

  const soFisica = await casca.desk.studySearch({query: 'limites', scope: {sources: ['pdf'], courses: ['fisica']}, limit: 20});
  assert.equal(soFisica.hits.some((/** @type {any} */ h) => h.courseId === 'calculo' || h.courseId === 'mesa-free'), false, 'filtro de matéria esconde outras matérias e a Livre');
  const semPdf = await casca.desk.studySearch({query: 'segunda derivada', scope: {sources: ['conversa']}, limit: 20});
  assert.equal(semPdf.hits.some((/** @type {any} */ h) => h.source === 'pdf'), false, 'filtro de fonte esconde PDF');

  const resolvido = await casca.desk.studySearchResolve({id: hitPagina.id});
  assert.equal(resolvido.ok, true);
  assert.equal(resolvido.kind, 'pdf');
  assert.equal(resolvido.path, fx.calcPdf);
  assert.equal(resolvido.name, 'Limites e derivadas.pdf');
  assert.equal(resolvido.page, 2);
  assert.equal(resolvido.courseId, 'calculo');
  assert.equal(resolvido.scope, 'course');
  const resolvidoLivre = await casca.desk.studySearchResolve({id: hitLivre.id});
  assert.equal(resolvidoLivre.ok, true);
  assert.equal(resolvidoLivre.kind, 'pdf');
  assert.equal(resolvidoLivre.path, fx.freePdf);
  assert.equal(resolvidoLivre.courseId, 'mesa-free');
  assert.equal(resolvidoLivre.scope, 'free');
});

test('pdf: abrir PDF da matéria e da Livre pelo caminho existente', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'pdf-abrir', {tutorFake: true});
  await casca.desk.init();
  const cur = await casca.desk.studySearch({query: 'segunda derivada', scope: {sources: ['pdf']}, limit: 20});
  const hitCur = cur.hits.find((/** @type {any} */ h) => h.source === 'pdf' && h.page === 2 && h.courseId === 'calculo');
  assert.ok(hitCur);
  const abertoCur = await casca.desk.studySearchOpen({id: hitCur.id});
  assert.equal(abertoCur.destination.kind, 'pdf');
  assert.equal(abertoCur.destination.path, fx.calcPdf);
  assert.equal(abertoCur.data.courseId, 'calculo');

  const livre = await casca.desk.studySearch({query: 'Formulário', scope: {sources: ['pdf']}, limit: 20});
  const hitLivre = livre.hits.find((/** @type {any} */ h) => h.source === 'pdf' && h.courseId === 'mesa-free');
  assert.ok(hitLivre);
  const abertoLivre = await casca.desk.studySearchOpen({id: hitLivre.id});
  assert.equal(abertoLivre.destination.kind, 'pdf');
  assert.equal(abertoLivre.destination.path, fx.freePdf);
  assert.equal(abertoLivre.data.courseId, 'mesa-free');
  assert.equal(casca.estadoAtual().courseId, 'mesa-free');
});
