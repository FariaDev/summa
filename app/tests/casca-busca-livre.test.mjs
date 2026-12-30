// @ts-check
/* Busca de estudos — sessões Livre (search-sources.cjs:362-439 e
 * search-extract.cjs:112-133) com a fiação real do shim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {montarFixtureBusca, subirCascaBusca} from './ajuda-busca-corpus-fiel.mjs';

test('livre: registro, título e materiais da sessão Livre com filtro de fonte', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'livre');
  await casca.desk.init();

  const sessao = await casca.desk.studySearch({query: 'Sessão Livre de Cálculo', scope: {sources: ['livre']}, limit: 20});
  assert.ok(sessao.hits.length >= 1);
  const doc = sessao.hits.find((/** @type {any} */ h) => h.id === 'fr:sess-livre:0');
  assert.ok(doc, 'documento de título/rascunho da Livre');
  assert.equal(doc.source, 'livre');
  assert.equal(doc.kind, 'free');
  assert.equal(doc.title, 'Sessão Livre de Cálculo');
  assert.equal(doc.courseId, 'mesa-free');
  assert.equal(doc.courseName, '');
  assert.equal(doc.fileName, 'workspace.json');
  assert.equal(doc.openable, true);
  assert.match(doc.snippet, /polinômios e limites/);
  assert.equal(sessao.hits.every((/** @type {any} */ h) => h.source === 'livre'), true, 'filtro de fonte devolve só Livre');

  const material = await casca.desk.studySearch({query: 'limites-livre', scope: {sources: ['livre']}, limit: 20});
  const porMaterial = material.hits.find((/** @type {any} */ h) => h.id === 'fr:sess-livre:1');
  assert.ok(porMaterial, 'nome do material da Livre entra no índice');
  assert.equal(porMaterial.source, 'livre');

  const filtrada = await casca.desk.studySearch({query: 'Sessão Livre de Cálculo', scope: {sources: ['conversa']}, limit: 20});
  assert.equal(filtrada.hits.some((/** @type {any} */ h) => h.source === 'livre'), false, 'filtro de outra fonte esconde a Livre');

  const resolvido = await casca.desk.studySearchResolve({id: 'fr:sess-livre:0'});
  assert.equal(resolvido.ok, true);
  assert.equal(resolvido.kind, 'free');
  assert.equal(resolvido.sessionId, 'sess-livre');
  assert.equal(resolvido.title, 'Sessão Livre de Cálculo');
  assert.equal(Object.hasOwn(resolvido, 'messageIndex'), false, 'fr: não carrega índice de fala');
});

test('livre: abrir resultado da sessão troca para a Livre pelo caminho existente', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'livre-abrir', {tutorFake: true});
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'Sessão Livre de Cálculo', scope: {sources: ['livre']}, limit: 20});
  const hit = busca.hits.find((/** @type {any} */ h) => h.id === 'fr:sess-livre:0');
  assert.ok(hit);
  const aberto = await casca.desk.studySearchOpen({id: hit.id});
  assert.equal(aberto.destination.kind, 'free');
  assert.equal(aberto.destination.sessionId, 'sess-livre');
  assert.equal(aberto.data.courseId, 'mesa-free');
  assert.equal(aberto.data.workspace?.sessionId, 'sess-livre');
  assert.equal(casca.estadoAtual().courseId, 'mesa-free');
});
