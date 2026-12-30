// @ts-check
/* Resolução de destino da busca fiel à 1.5.3 (`search.cjs:387-459`): sempre
 * relê o disco/estado — nunca devolve ref antigo em cache. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {montarFixtureBusca, subirCascaBusca} from './ajuda-busca-corpus-fiel.mjs';

const erro = (resolvido, texto) => {
  assert.equal(resolvido.ok, false);
  assert.equal(resolvido.error, texto);
};

test('resolve: nota apagada → noteMissing; nota editada depois da busca → texto novo', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'resolve-nota');
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'Formulário de cálculo', scope: {sources: ['nota']}, limit: 20});
  const hit = busca.hits.find((/** @type {any} */ h) => h.source === 'nota' && h.id.startsWith('nt:'));
  assert.ok(hit);
  const id = hit.id;

  const arquivo = path.join(fx.runtime, 'pdf-notes.json');
  /* O título da linha é o PDF anotado, nunca o nome do arquivo interno. */
  assert.equal(hit.fileName, JSON.parse(fs.readFileSync(arquivo, 'utf8')).calculo[0].ref.name);
  const store = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  store.calculo[0] = {...store.calculo[0], quote: 'Trecho novo depois da busca', note: 'Observação nova depois da busca'};
  fs.writeFileSync(arquivo, JSON.stringify(store));
  const editada = await casca.desk.studySearchResolve({id});
  assert.equal(editada.ok, true);
  assert.equal(editada.kind, 'note');
  assert.equal(editada.quote, 'Trecho novo depois da busca');
  assert.equal(editada.note, 'Observação nova depois da busca');

  fs.writeFileSync(arquivo, JSON.stringify({}));
  erro(await casca.desk.studySearchResolve({id}), 'Anotação não encontrada.');
});

test('resolve: nota de matéria removida da config → unauthorized', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'resolve-nota-curso');
  const dados = await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'Formulário de cálculo', scope: {sources: ['nota']}, limit: 20});
  const hit = busca.hits.find((/** @type {any} */ h) => h.source === 'nota' && h.id.startsWith('nt:'));
  assert.ok(hit);
  const configSemCalculo = {...dados.config, courses: dados.config.courses.filter((/** @type {any} */ c) => c.id !== 'calculo')};
  await casca.desk.saveConfig(configSemCalculo);
  erro(await casca.desk.studySearchResolve({id: hit.id}), 'O resultado saiu da biblioteca autorizada.');
});

test('resolve: item do Caderno apagado → reviewMissing', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'resolve-review');
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'Questão de limite no infinito', scope: {sources: ['caderno']}, limit: 20});
  const hit = busca.hits.find((/** @type {any} */ h) => h.source === 'caderno' && h.id.startsWith('rv:'));
  assert.ok(hit);
  fs.writeFileSync(path.join(fx.runtime, 'review.json'), JSON.stringify({}));
  erro(await casca.desk.studySearchResolve({id: hit.id}), 'Item do Caderno não encontrado.');
});

test('resolve: lateral apagado → unauthorized; lateral vivo → title do candidato (vazio)', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'resolve-lateral');
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'telescópios orbitais', scope: {sources: ['lateral']}, limit: 20});
  const hit = busca.hits.find((/** @type {any} */ h) => h.source === 'lateral');
  assert.ok(hit);
  const vivo = await casca.desk.studySearchResolve({id: hit.id});
  assert.equal(vivo.ok, true);
  assert.equal(vivo.kind, 'sidechat');
  assert.equal(vivo.title, '');
  fs.rmSync(path.join(fx.runtime, 'sidechats', 'sc-33333333-3333-4333-8333-333333333333.json'));
  erro(await casca.desk.studySearchResolve({id: hit.id}), 'O resultado saiu da biblioteca autorizada.');
});
