// @ts-check
/* Busca de estudos — materiais da matéria (search-sources.cjs:441-453 e
 * search-extract.cjs:134-146) com a fiação real do shim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {montarFixtureBusca, subirCascaBusca} from './ajuda-busca-corpus-fiel.mjs';

test('material: nomes da biblioteca de todas as matérias com o próprio nome e filtro de fonte/matéria', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'material');
  await casca.desk.init();

  const lista = await casca.desk.studySearch({query: 'Lista 1', scope: {sources: ['materia']}, limit: 20});
  const item = lista.hits.find((/** @type {any} */ h) => h.source === 'materia' && h.courseId === 'calculo' && h.openable === true);
  assert.ok(item, 'nome do PDF da biblioteca da matéria');
  assert.equal(item.title, 'Cálculo I');
  assert.equal(item.courseName, 'Cálculo I');
  assert.equal(item.fileName, '');
  assert.equal(item.kind, 'material');
  assert.ok(item.id.startsWith('mt:'));
  assert.match(item.snippet, /Lista 1\.pdf/);

  const outra = await casca.desk.studySearch({query: 'Cinemática', scope: {sources: ['materia']}, limit: 20});
  const fisica = outra.hits.find((/** @type {any} */ h) => h.source === 'materia' && h.courseId === 'fisica' && h.openable === true);
  assert.ok(fisica, 'material da outra matéria');
  assert.equal(fisica.title, 'Física I');
  assert.equal(fisica.courseName, 'Física I');
  assert.match(fisica.snippet, /Cinemática\.pdf/);

  const nomeMateria = await casca.desk.studySearch({query: 'Cálculo I', scope: {sources: ['materia']}, limit: 20});
  const rotulo = nomeMateria.hits.find((/** @type {any} */ h) => h.source === 'materia' && h.title === 'Cálculo I' && h.openable === false);
  assert.ok(rotulo, 'nome da matéria é resultado sem arquivo (não abre)');
  assert.ok(rotulo.id.startsWith('mt:'));

  const soFisica = await casca.desk.studySearch({query: 'Lista 1', scope: {sources: ['materia'], courses: ['fisica']}, limit: 20});
  assert.equal(soFisica.hits.some((/** @type {any} */ h) => h.courseId === 'calculo'), false, 'filtro de matéria esconde Cálculo');
  const semFonte = await casca.desk.studySearch({query: 'Lista 1', scope: {sources: ['conversa']}, limit: 20});
  assert.equal(semFonte.hits.some((/** @type {any} */ h) => h.source === 'materia'), false, 'filtro de fonte esconde matéria');

  const resolvido = await casca.desk.studySearchResolve({id: item.id});
  assert.equal(resolvido.ok, true);
  assert.equal(resolvido.kind, 'material');
  assert.equal(resolvido.courseId, 'calculo');
  assert.equal(resolvido.courseName, 'Cálculo I');
  assert.equal(resolvido.name, 'Lista 1.pdf');
  assert.equal(resolvido.path, fx.calcLista);
  const resolvidoRotulo = await casca.desk.studySearchResolve({id: rotulo.id});
  assert.equal(resolvidoRotulo.ok, true);
  assert.equal(resolvidoRotulo.kind, 'material');
  assert.equal(resolvidoRotulo.name, 'Cálculo I');
  assert.equal(resolvidoRotulo.path, '');

  const aberto = await casca.desk.studySearchOpen({id: item.id});
  assert.equal(aberto.destination.kind, 'material');
  assert.equal(aberto.destination.path, fx.calcLista);
  assert.equal(aberto.data.courseId, 'calculo');
});


test('material: matéria oculta e pasta ausente ficam fora da busca como no host 1.5.3', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const ocultaDir = path.join(fx.root, 'Courses', 'oculta');
  fs.mkdirSync(ocultaDir, {recursive: true});
  fs.writeFileSync(path.join(ocultaDir, '_state.md'), '');
  fx.config.hiddenCourses = [{id: 'oculta', path: ocultaDir}];
  fx.config.courses.push({id: 'ausente', name: 'Matéria Ausente', path: path.join(fx.root, 'Cursos', 'Ausente')});
  const casca = await subirCascaBusca(fx, 'material-oculta');
  await casca.desk.init();

  const catalogo = await casca.desk.studySearchCatalog();
  assert.deepEqual(catalogo.courses.map((/** @type {any} */ c) => c.id), ['mesa-free', 'calculo', 'fisica']);
  const busca = await casca.desk.studySearch({query: 'Cálculo I', scope: {sources: ['materia']}, limit: 20});
  assert.deepEqual(busca.courses.map((/** @type {any} */ c) => c.id), ['mesa-free', 'calculo', 'fisica']);
  assert.equal(busca.hits.some((/** @type {any} */ h) => h.courseId === 'ausente' || h.courseId === 'oculta'), false);
  const fisica = await casca.desk.studySearch({query: 'Cinemática', scope: {sources: ['materia']}, limit: 20});
  assert.deepEqual(fisica.courses.map((/** @type {any} */ c) => c.id), ['mesa-free', 'calculo', 'fisica'], 'oculta não esconde matéria explícita');
});
