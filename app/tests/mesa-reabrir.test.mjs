// @ts-check
/* Regressões de salvar e reabrir achadas pelo modelo `tear-reabrir.tear.ts`, cada
   uma no menor caso. Diferenças para a 1.5.3, que não tinha nenhuma delas. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {criarMesaSimulada, criarTela} from './apoio-mesa-simulada.mjs';

async function abrir(mesa = criarMesaSimulada()) {
  for (const velha of [...mesa.janelas]) velha.matar();
  const janela = await mesa.abrirJanela();
  const tela = criarTela(mesa, janela);
  await mesa.esperar(tela.abrir());
  const {desk} = janela.g;
  return {mesa, tela, S: tela.S, desk, reabrir: () => abrir(mesa)};
}
const REF = {name: '', page: 1, path: ''};
const item = (/** @type {string} */ question) => ({question, attempt: '', difficulty: '', ref: REF});

test('cada conversa da matéria guarda o seu rascunho e o seu exercício', async () => {
  const {mesa, tela, S, desk, reabrir} = await abrir();
  const primeira = S.conversa;
  await mesa.esperar(desk.save({draft: 'texto pela metade', study: {title: 'Questão 3', xopp: ''}, pdfs: []}));
  await mesa.esperar(tela.nova());
  assert.equal(S.rascunho, '', 'a nova começa vazia');
  assert.equal((await reabrir()).S.rascunho, '', 'e continua vazia ao reabrir');
  const outra = await reabrir();
  const dados = await mesa.esperar(outra.desk.openSession(primeira));
  assert.equal(dados.state.draft, 'texto pela metade');
  assert.equal(dados.state.study.title, 'Questão 3');
  assert.equal((await reabrir()).S.rascunho, 'texto pela metade');
});

test('duas gravações juntas no Caderno e na agenda ficam as duas', async () => {
  const {mesa, desk} = await abrir();
  const juntas = async (/** @type {Array<() => Promise<any>>} */ ...acoes) => {
    mesa.segurar('casca_estudo_gravar');
    const todas = Promise.all(acoes.map((acao) => acao()));
    await mesa.assentar();
    mesa.soltar('casca_estudo_gravar');
    return mesa.esperar(todas);
  };
  const salvar = (/** @type {string} */ q) => () => desk.reviewSave({mode: 'add', courseId: 'calculo', item: item(q)});
  await juntas(salvar('primeira'), salvar('segunda'));
  const {all} = await mesa.esperar(desk.studyReviewToday());
  assert.deepEqual(all.map((/** @type {any} */ i) => i.question).sort(), ['primeira', 'segunda']);
  await juntas(...all.map((/** @type {any} */ i) => () => desk.studyReviewGrade({id: i.id, result: 'bom'})));
  const depois = await mesa.esperar(desk.studyReviewToday());
  assert.deepEqual(depois.all.map((/** @type {any} */ i) => i.lastResult), ['bom', 'bom']);
});

test('duas notas juntas no PDF ficam as duas', async () => {
  const {mesa, desk} = await abrir();
  await mesa.esperar(desk.studyNotesRead());
  mesa.segurar('casca_estudo_gravar');
  const nota = (/** @type {string} */ note) => desk.studyNotesSave({mode: 'add', item: {kind: 'note', note, quote: '', ref: REF}});
  const juntas = Promise.all([nota('primeira'), nota('segunda')]);
  await mesa.assentar();
  mesa.soltar('casca_estudo_gravar');
  await mesa.esperar(juntas);
  const {items} = await mesa.esperar(desk.studyNotesRead());
  assert.deepEqual(items.map((/** @type {any} */ i) => i.note).sort(), ['primeira', 'segunda']);
});
