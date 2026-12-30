// @ts-check
/* O resumo dos erros antes da prova: quem entra, como se agrupa, para onde o
   link leva e quando o botão de treinar aparece. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {errosPorTipo, errosView} from '../casca-real/src/erros-resumo.mjs';

const ref = {name: 'Lista 3.pdf', page: 4, path: '/iso/Lista 3.pdf'};
const ITENS = [
  {id: 'solto', question: 'Sem tipo A', lapses: 5, lastResult: 'errei', errorKind: 'none', ref},
  {id: 'solto2', question: 'Sem tipo B', lapses: 1, errorKind: '', ref},
  {id: 'solto3', question: 'Sem tipo C', lapses: 1, errorKind: 'tipo-desconhecido', ref},
  {id: 'firme', question: 'Nunca errei', lapses: 0, lastResult: 'bom', errorKind: 'none', ref},
  {id: 'conceito', question: 'Um conceito', lapses: 1, errorKind: 'concept', ref: {name: '', page: 1, path: ''}},
  {id: 'leve', question: 'Método leve', lapses: 0, lastResult: 'bom', errorKind: 'method', interval: 9, ref},
  {id: 'fragil', question: 'Método frágil', lapses: 3, lastResult: 'errei', errorKind: 'method', interval: 1, ref},
];
const tela = (/** @type {any} */ itens, treina = true) => JSON.stringify(errosView(itens, treina), (_, valor) => (typeof valor === 'bigint' ? String(valor) : valor));

test('junta por tipo, o maior primeiro e Sem tipo no fim, do mais frágil ao mais firme', () => {
  const copia = structuredClone(ITENS);
  const grupos = errosPorTipo(ITENS).map(({kind, items}) => [kind, items.map((item) => item.id)]);
  assert.deepEqual(grupos.map(([kind]) => kind), ['method', 'concept', 'none']);
  assert.deepEqual(grupos[0][1], ['fragil', 'leve']);
  assert.deepEqual([...grupos[2][1]].sort(), ['solto', 'solto2', 'solto3']);
  assert.deepEqual(ITENS, copia, 'só lê');
});

test('cada erro mostra a questão e o link da página; sem PDF não há link', () => {
  const texto = tela(ITENS);
  assert.match(texto, /Método frágil/);
  assert.doesNotMatch(texto, /Nunca errei/);
  assert.match(texto, /"data-path","value":"\/iso\/Lista 3\.pdf"/);
  assert.match(texto, /"data-page","value":"4"/);
  assert.equal(texto.match(/"value":"review-ref"/g)?.length, 5, 'seis erros, um sem PDF');
});

test('o PDF que sumiu deixa o link desligado', () => {
  const texto = tela([{...ITENS[6], refState: 'missing'}]);
  assert.match(texto, /"name":"disabled"/);
});

test('treinar só os erros some com um treino no meio e sem erro nenhum', () => {
  assert.match(tela(ITENS), /erros-train/);
  assert.doesNotMatch(tela(ITENS, false), /erros-train/);
  assert.match(tela([ITENS[3]]), /review\.errors\.emptyTitle/);
  assert.doesNotMatch(tela([ITENS[3]]), /erros-train/);
  assert.deepEqual(errosView(null, true), [], 'sem a agenda lida não afirma que não há erros');
});

test('os textos existem nas duas línguas, com os mesmos dados', () => {
  const [pt, en] = ['pt-BR', 'en'].map((lingua) => JSON.parse(readFileSync(new URL(`../casca-real/src/locales/${lingua}.json`, import.meta.url), 'utf8')));
  const chaves = Object.keys(pt).filter((chave) => chave.startsWith('review.errors.'));
  assert.equal(chaves.length, 6);
  const dados = (/** @type {string} */ frase) => (frase.match(/\{[^}]+\}/g) || []).sort();
  for (const chave of [...chaves, 'notebook.errors', 'context.exam.errors']) assert.deepEqual(dados(en[chave]), dados(pt[chave]), chave);
});

test('o tipo escolhido no último Errei vale mais que o de quando a questão foi guardada', () => {
  const item = /** @type {any} */ ({id: 'a', question: 'Q', lapses: 1, active: true, errorKind: 'none',
    history: [{result: 'bom', kind: 'none'}, {result: 'errei', kind: 'method'}]});
  assert.equal(errosPorTipo([item])[0].kind, 'method');
  assert.equal(errosPorTipo([{...item, history: []}])[0].kind, 'none');
});
