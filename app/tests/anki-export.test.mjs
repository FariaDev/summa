// @ts-check
/* O arquivo que o Anki importa: uma linha por questão, com as fórmulas e os
   símbolos no formato dele, e nada do computador do aluno. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {ankiField, ankiFileName, ankiItems, ankiText} from '../casca-real/src/anki-export.mjs';
import {uiTextReady} from '../casca-real/src/ui-text.mjs';

await uiTextReady;
const ref = {name: 'Lista 3.pdf', page: 4, path: '/iso/segredo/Lista 3.pdf'};
const linhas = (/** @type {any[]} */ itens, materia = 'Cálculo I') =>
  ankiText(itens, materia).split('\n').filter((linha) => linha && !/^#[a-z]/.test(linha)).map((linha) => linha.split('\t'));

test('as fórmulas viram as do Anki e o resto fica texto', () => {
  assert.equal(ankiField('Se $x<1$ e $$a\n&b$$ fim'), 'Se \\(x&lt;1\\) e \\[a &amp;b\\] fim');
  assert.equal(ankiField('Já \\(x\\) e \\[y\\]'), 'Já \\(x\\) e \\[y\\]');
  assert.equal(ankiField('custa $5 e $6, ou \\$7'), 'custa $5 e $6, ou $7');
  assert.equal(ankiField('use `a $x$ b`'), 'use `a $x$ b`');
});

test('HTML, aspas, tabulação, quebra de linha e # não quebram o arquivo', () => {
  assert.equal(ankiField('"a"\t<b>\r\nc'), '&quot;a&quot; &lt;b&gt;<br>c');
  assert.equal(ankiField('#1 Derive'), '&#35;1 Derive');
  const itens = [{id: 'a', question: '"q\t1"\n2', attempt: 'x\ty\nz', difficulty: '"', ref}, {id: 'b', question: '#2'}];
  const saida = linhas(itens, 'Cálculo "I"\t::x');
  assert.equal(saida.length, 2);
  for (const linha of saida) { assert.equal(linha.length, 5); assert.doesNotMatch(linha.join(''), /"/); }
  assert.equal(saida[0][2], "Summa::Cálculo 'I' :x");
});

test('o verso é a solução; sem ela, o que tentou e onde travou; e a fonte sem o caminho', () => {
  const [com, sem, vazio] = linhas([
    {id: 'a', question: 'q', solution: 'S', attempt: 'T', difficulty: 'D', errorKind: 'method', ref},
    {id: 'b', question: 'q', attempt: 'T', difficulty: 'D', errorKind: 'none', ref: {name: 'Notas/Limites.md', page: 1, path: 'note:Notas/Limites.md'}},
    {id: 'c', question: 'q'},
  ]);
  assert.equal(com[1], 'S<br><br><small>Lista 3, p. 4</small>');
  assert.equal(com[3], 'Cálculo_I Método');
  assert.equal(com[4], 'summa-a');
  assert.equal(sem[1], '<b>O que eu tentei</b><br>T<br><br><b>Onde eu travei</b><br>D<br><br><small>Limites</small>');
  assert.equal(sem[3], 'Cálculo_I');
  assert.equal(vazio[1], '');
  assert.doesNotMatch(ankiText([{id: 'a', question: 'q', ref}], 'C'), /segredo/);
});

test('cada livro tem o seu baralho, igual em qualquer matéria, com a resposta certa', () => {
  const livro = {id: 'l', question: 'q', solution: 'R', attempt: 'T', errorKind: 'none', ref: {name: 'Circuitos AC/DC', page: 7, path: 'livro:x'}};
  const [materia, doLivro] = linhas([{id: 'a', question: 'q', ref}, livro]);
  assert.equal(materia[2], 'Summa::Cálculo I');
  assert.deepEqual(doLivro, ['q', 'R<br><br><small>Circuitos AC/DC, p. 7</small>', 'Summa::Circuitos AC/DC', 'Circuitos_AC/DC', 'summa-l']);
  assert.deepEqual(linhas([livro], 'Física'), [doLivro]);
});

test('só lê, e leva o que está na vista Todos', () => {
  const itens = [{id: 'a', question: 'q', due: 20, ref}, {id: 'l', question: 'livro', ref: {name: 'Limites', page: 1, path: 'livro:x'}}];
  const copia = structuredClone(itens);
  assert.deepEqual(ankiItems(itens).map(({id}) => id), ['a', 'l']);
  ankiText(itens, 'C');
  assert.deepEqual(itens, copia);
  assert.deepEqual(ankiItems(null), []);
});

test('o nome do arquivo serve nos três sistemas', () => {
  assert.equal(ankiFileName('Cálculo I'), 'Cálculo I, Anki.txt');
  assert.equal(ankiFileName('../a/b:"c"'), 'a b c, Anki.txt');
  assert.equal(ankiFileName('...'), 'Summa, Anki.txt');
  assert.ok(Buffer.byteLength(ankiFileName('ç'.repeat(400))) < 255);
});

test('os textos existem nas duas línguas, com os mesmos dados', () => {
  const [pt, en] = ['pt-BR', 'en'].map((lingua) => JSON.parse(readFileSync(new URL(`../casca-real/src/locales/${lingua}.json`, import.meta.url), 'utf8')));
  const chaves = Object.keys(pt).filter((chave) => chave.startsWith('review.anki.'));
  assert.equal(chaves.length, 5);
  const dados = (/** @type {string} */ frase) => (frase.match(/\{[^}]+\}/g) || []).sort();
  for (const chave of chaves) assert.deepEqual(dados(en[chave]), dados(pt[chave]), chave);
});

test('o Caderno sai pela janela de salvar do app, e cancelar não é erro', async () => {
  const {abrirApp, chamadas, comandosExtras, encerrar} = await import('./apoio-tutor-ferramentas.mjs');
  try {
    const {desk} = await abrirApp();
    comandosExtras.casca_exportar_chat = ({nome}) => ({saved: true, file: `/iso/${nome}`});
    assert.deepEqual(await desk.reviewExport({name: 'C, Anki.txt', text: 'x'}), {saved: true, file: '/iso/C, Anki.txt'});
    assert.deepEqual(chamadas.findLast(([comando]) => comando === 'casca_exportar_chat')?.[1], {nome: 'C, Anki.txt', texto: 'x'});
    comandosExtras.casca_exportar_chat = () => ({saved: false});
    assert.deepEqual(await desk.reviewExport({name: 'C, Anki.txt', text: 'x'}), {saved: false});
  } finally { await encerrar(); }
});

test('a etiqueta é o tipo do último Errei, como na vista Erros', () => {
  const [linha] = linhas([{id: 'a', question: 'q', errorKind: 'none', history: [{result: 'errei', kind: 'method'}], ref}]);
  assert.match(linha[3], /Método/);
});
