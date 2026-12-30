// @ts-check
/* Treinar para a prova: a rodada de verdade (`treino.mjs` + o núcleo) contra a
   loja de verdade do Caderno (`estudo-shim.mjs`). O que as leis provam sobre o
   núcleo, aqui se confere no arquivo gravado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {createTreino, treinoCounts} from '../casca-real/src/treino.mjs';
import {localDayOf} from '../casca-real/src/study/study-stats-range.mjs';

const HOJE = localDayOf(new Date());
/** Questão → o que a agenda sabe dela. @type {Record<string, any>} */
const AGENDA = {
  firme: {interval: 40, reps: 5, lapses: 0, lastResult: 'facil', due: HOJE + 30},
  nova: {interval: 0, reps: 0, lapses: 0, lastResult: '', due: HOJE},
  antiga: {interval: 6, reps: 2, lapses: 1, lastResult: 'bom', due: HOJE + 5},
  errada: {interval: 1, reps: 0, lapses: 2, lastResult: 'errei', due: HOJE + 9},
  marcada: {interval: 3, reps: 1, lapses: 0, lastResult: 'bom', due: HOJE + 1, errorKind: 'method'},
};

/** Um Caderno com a agenda acima e o treino ligado nele. */
async function cenario() {
  /** @type {Map<string, string>} */
  const loja = new Map();
  let gravacoes = 0;
  loja.set('review.json', JSON.stringify({calculo: Object.keys(AGENDA).map((question) => ({
    question, attempt: '', difficulty: '', errorKind: AGENDA[question].errorKind || 'none', ref: {name: 'Lista.pdf', page: 1, path: '/iso/Lista.pdf'},
  }))}));
  const {metodos} = criarMetodosEstudo({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_estudo_ler') return loja.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { gravacoes += 1; loja.set(args.nome, args.texto); }
      return null;
    },
    nucleos, ajudantes, agora: () => Date.now(), cursoAtual: () => ({id: 'calculo', name: 'Cálculo'}),
    livrosIds: async () => [], caminhosAutorizados: () => ['/iso/Lista.pdf'],
  });
  await metodos.studyReviewToday();
  const agenda = () => JSON.parse(loja.get('review-schedule.json') || '{}');
  const semeada = agenda();
  for (const item of semeada.courses.calculo.items) {
    Object.assign(item, AGENDA[item.question]);
    if (item.lastResult) item.history = [{day: HOJE - 1, result: item.lastResult, kind: 'none', at: 1000}];
  }
  loja.set('review-schedule.json', JSON.stringify(semeada));
  const tela = {items: (await metodos.studyReviewToday()).all, curso: 'calculo'};
  gravacoes = 0;
  const treino = createTreino({
    course: () => tela.curso, items: () => tela.items, changed: () => {},
    tomorrow: async (id) => { await metodos.studyReviewTomorrow({id}); tela.items = (await metodos.studyReviewToday()).all; },
  });
  const texto = () => JSON.stringify(treino.view());
  return {
    loja, agenda, metodos, treino, tela, texto, gravacoes: () => gravacoes,
    questao: () => Object.keys(AGENDA).find((nome) => texto().includes(`"text":"${nome}"`)) || '',
    idDe: (/** @type {string} */ nome) => tela.items.find((/** @type {any} */ item) => item.question === nome).id,
    responde: (/** @type {boolean} */ errou) => { treino.reveal(); treino.answer(errou); },
  };
}

test('tudo entra, do mais frágil ao mais firme, e o que errou volta uma vez no fim', async () => {
  const c = await cenario();
  assert.deepEqual(treinoCounts(c.tela.items), {all: 5, missed: 3});
  c.treino.open();
  c.treino.start(true);
  const ordem = [];
  while (c.treino.stage() === 'cards') {
    const nome = c.questao();
    ordem.push(nome);
    c.responde(nome === 'errada' || nome === 'firme');
    assert.ok(ordem.length < 20, 'a rodada precisa acabar');
  }
  assert.deepEqual(ordem, ['errada', 'antiga', 'marcada', 'nova', 'firme', 'errada', 'firme']);
  assert.match(c.texto(), /review\.training\.score/);
  assert.equal(c.texto().match(/review-row"/g)?.length, 2, 'os dois errados, uma linha cada');
});

test('só o que errei leva os errados e mais ninguém', async () => {
  const c = await cenario();
  c.treino.open();
  c.treino.start(false);
  const vistos = [];
  while (c.treino.stage() === 'cards') { vistos.push(c.questao()); c.responde(false); }
  assert.deepEqual(vistos.sort(), ['antiga', 'errada', 'marcada']);
});

test('o treino inteiro não grava nada: a agenda fica igual byte a byte', async () => {
  const c = await cenario();
  const antes = new Map(c.loja);
  c.treino.open();
  c.treino.start(true);
  for (let n = 0; c.treino.stage() === 'cards'; n += 1) c.responde(n % 2 === 0);
  c.treino.leave();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(c.gravacoes(), 0);
  assert.deepEqual(c.loja, antes);
});

test('sair no meio não grava nem deixa rodada para trás', async () => {
  const c = await cenario();
  const antes = new Map(c.loja);
  c.treino.open();
  c.treino.start(true);
  c.responde(true);
  c.treino.leave();
  assert.equal(c.treino.active(), false);
  assert.deepEqual(c.loja, antes);
  c.treino.open();
  c.treino.start(true);
  c.tela.curso = 'fisica';
  c.treino.keepScope();
  c.tela.curso = 'calculo';
  assert.equal(c.treino.active(), false, 'trocar de matéria encerra a rodada');
});

test('Rever amanhã muda só a data, só daquele item, e só é oferecido a quem venceria depois', async () => {
  const c = await cenario();
  const antes = c.agenda().courses.calculo.items;
  c.treino.open();
  c.treino.start(true);
  while (c.treino.stage() === 'cards') c.responde(true);
  assert.equal(c.texto().match(/treino-tomorrow/g)?.length, 3, 'firme, antiga e errada; hoje e amanhã não têm o que adiantar');
  await c.treino.reviewTomorrow(c.idDe('errada'));
  const depois = c.agenda().courses.calculo.items;
  assert.deepEqual(depois, antes.map((/** @type {any} */ item) => (item.question === 'errada' ? {...item, due: HOJE + 1} : item)));
  assert.equal(c.texto().match(/treino-tomorrow/g)?.length, 2);
  await c.metodos.studyReviewTomorrow({id: c.idDe('nova')});
  assert.equal(c.agenda().courses.calculo.items.find((/** @type {any} */ item) => item.question === 'nova').due, HOJE, 'o que vence hoje não é adiado');
  await assert.rejects(c.metodos.studyReviewTomorrow({id: 'nao-existe'}));
});

test('sem abrir a resposta a nota não conta', async () => {
  const c = await cenario();
  c.treino.open();
  assert.match(c.texto(), /review\.training\.rule/);
  c.treino.start(true);
  const primeira = c.questao();
  c.treino.answer(false);
  assert.equal(c.questao(), primeira);
  assert.doesNotMatch(c.texto(), /treino-grade/);
  c.treino.reveal();
  assert.match(c.texto(), /"data-key","value":"2 3 4"/);
});

test('os textos do treino existem nas duas línguas, com os mesmos dados', () => {
  const [pt, en] = ['pt-BR', 'en'].map((lingua) => JSON.parse(readFileSync(new URL(`../casca-real/src/locales/${lingua}.json`, import.meta.url), 'utf8')));
  const chaves = Object.keys(pt).filter((chave) => chave.startsWith('review.training.') || chave === 'context.exam.train');
  assert.ok(chaves.length > 10);
  const dados = (/** @type {string} */ frase) => (frase.match(/\{[^}]+\}/g) || []).sort();
  for (const chave of chaves) assert.deepEqual(dados(en[chave]), dados(pt[chave]), chave);
});
