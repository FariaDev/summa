// @ts-check
/* Traz de volta a cobertura Node removida em `8b9321f`: os shims reais do
   porte (estudo-shim e livros-shim) leem a cópia migrada na disposição da
   pasta própria `Summa Nativo` (estado.json, estudo/, livros/<id>/, free/)
   e preservam o progresso do livro ao salvar uma página anterior. Roda em
   `npm test` nos 3 SOs, sem binário nem GUI; a migração Rust em si e a cópia
   pelo binário real são provadas em `migracao_testes.rs` e no E2E. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {criarMetodosLivros} from '../casca-real/livros-shim.mjs';

const ID_LIVRO = 'a'.repeat(64);
const LOJAS = ['pdf-notes.json', 'review.json', 'review-schedule.json', 'study-stats.json', 'chat-library.json'];

/** @param {string} base @param {string} rel @param {unknown} conteudo */
function gravar(base, rel, conteudo) {
  const alvo = path.join(base, rel);
  fs.mkdirSync(path.dirname(alvo), {recursive: true});
  fs.writeFileSync(alvo, typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo));
}

/** Semeia a cópia já migrada (layout `Summa Nativo`) com dados sintéticos. */
function semearCopiaMigrada(base) {
  gravar(base, 'estado.json', {theme: 'dark', uiLanguage: 'pt-BR', courseId: 'calc-sintetico'});
  gravar(base, 'estudo/pdf-notes.json', {'calc-sintetico': [{
    id: 'nota-1', quote: 'Seja f continua.', note: 'Limite sintetico', kind: 'note',
    createdAt: 1734134400000, updatedAt: 1734134400000,
    ref: {name: 'aula1.pdf', page: 3, path: '', rel: 'aula1.pdf'},
  }]});
  gravar(base, 'estudo/review.json', {'calc-sintetico': [{
    question: 'Derivada de x^2', attempt: '2x', difficulty: 'medium',
    ref: {name: 'aula1.pdf', page: 3, path: ''},
  }]});
  gravar(base, 'estudo/review-schedule.json', {version: 1, items: {'rev-1': {due: '2026-12-20', interval: 6, ease: 2.5}}});
  gravar(base, 'estudo/study-stats.json', {version: 1, days: {'2026-12-14': {minutes: 42, questions: 5}}});
  gravar(base, 'estudo/chat-library.json', {version: 1, items: [{id: 'chat-1', title: 'Revisao sintetica', courseId: 'calc-sintetico'}]});
  const blocos = [];
  for (let pagina = 1; pagina <= 12; pagina++) {
    blocos.push({pagina, passo: 1, tipo: 'texto', texto: `Paragrafo ${pagina}`, caixa: [56, 652, 480, 64]});
    blocos.push({pagina, passo: 2, tipo: 'texto', texto: `Segundo passo ${pagina}`, caixa: [56, 560, 480, 40]});
    if (pagina === 8) blocos.push({pagina, passo: 3, tipo: 'texto', texto: 'Terceiro passo da pagina 8', caixa: [56, 480, 480, 40]});
  }
  gravar(base, `livros/${ID_LIVRO}/livro.pdf`, '%PDF-1.4\n%livro sintetico shims\n');
  gravar(base, `livros/${ID_LIVRO}/indice.json`, {
    versao: ajudantes.VERSAO_INDICE, titulo: 'Livro Sintetico Shims', paginas: 12,
    capitulos: 1, origemSumario: 'titulos', operacoes: [], semTexto: [], paginasRespostas: [],
    secoes: [{titulo: 'Capitulo 1', pagina: 1, nivel: 1}],
    blocos,
  });
  gravar(base, `livros/${ID_LIVRO}/leitura.json`, {pagina: 8, leuAte: {pagina: 8, passo: 3},
    inverter: false, largura: false, zoom: 1, texto: false, ativa: true});
  gravar(base, `livros/${ID_LIVRO}/marcas.json`, {paginas: [{pagina: 5}],
    trechos: [{id: '11111111-1111-4111-8111-111111111111', pagina: 5, passo: 1,
      texto: 'Trecho sintetico.', nota: 'Rever antes da prova'}]});
  gravar(base, 'free/livre-sintetico/workspace.json', {version: 1, id: 'livre-sintetico', title: 'Sessao livre sintetica'});
  // As cinco lojas existem na cópia (o shim lê estado.json/estudo/).
  for (const nome of LOJAS) assert.ok(fs.existsSync(path.join(base, 'estudo', nome)), nome);
}

/** @param {string} dir */
function criarInvokeDisco(dir) {
  return async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') {
      try { return fs.readFileSync(path.join(dir, 'estudo', args.nome), 'utf8'); } catch { return null; }
    }
    if (comando === 'casca_estudo_gravar') {
      const alvo = path.join(dir, 'estudo', args.nome);
      fs.mkdirSync(path.dirname(alvo), {recursive: true});
      fs.writeFileSync(alvo, args.texto, 'utf8');
      return null;
    }
    if (comando === 'casca_livros_listar') {
      const raiz = path.join(dir, 'livros');
      let itens = [];
      try { itens = fs.readdirSync(raiz, {withFileTypes: true}); } catch { /* sem pasta */ }
      return itens.filter((e) => e.isDirectory()).map((e) => e.name).sort();
    }
    if (comando === 'casca_livro_ler') {
      try { return fs.readFileSync(path.join(dir, 'livros', args.id, args.nome)).toString('base64'); } catch { return null; }
    }
    if (comando === 'casca_livro_gravar') {
      const alvo = path.join(dir, 'livros', args.id, args.nome);
      fs.mkdirSync(path.dirname(alvo), {recursive: true});
      fs.writeFileSync(alvo, Buffer.from(args.base64, 'base64'));
      return null;
    }
    throw new Error(`comando inesperado no invoke de disco: ${comando}`);
  };
}

test('shims reais leem estudo e livros da cópia migrada e preservam o progresso', async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-shims-copia-'));
  t.after(() => fs.rmSync(base, {recursive: true, force: true}));
  semearCopiaMigrada(base);
  const invoke = criarInvokeDisco(base);

  const estudo = criarMetodosEstudo({
    invoke, nucleos,
    cursoAtual: () => ({id: 'calc-sintetico', name: 'Calculo Sintetico'}),
    sessaoAtual: () => ({}),
    agora: () => Date.parse('2026-12-14T12:00:00Z'),
    sementeDeProva: () => false,
  });
  const notas = await estudo.metodos.studyNotesRead();
  assert.equal(notas.items[0].note, 'Limite sintetico');
  const revisao = await estudo.lerItensReview('calc-sintetico');
  assert.equal(revisao[0].question, 'Derivada de x^2');

  // Escrever sobre a cópia migrada: a questão antiga fica e a nova chega ao disco.
  await estudo.salvarItemReview('calc-sintetico', {question: 'Questão nova', attempt: 'Tentei.', difficulty: 'Travei.', errorKind: 'none', ref: {name: 'a.pdf', path: '/iso/a.pdf', page: 1}});
  const gravado = JSON.parse(fs.readFileSync(path.join(base, 'estudo', 'review.json'), 'utf8'));
  assert.deepEqual(gravado['calc-sintetico'].map((/** @type {any} */ i) => i.question).toSorted(), ['Derivada de x^2', 'Questão nova']);

  const livros = criarMetodosLivros({invoke, nucleos, ajudantes, sementeDeProva: () => false});
  const {livros: lista} = await livros.metodos.livrosListar();
  assert.equal(lista[0].titulo, 'Livro Sintetico Shims');
  const aberto = await livros.metodos.livrosAbrir(ID_LIVRO);
  assert.deepEqual(aberto.leitura.leuAte, {pagina: 8, passo: 3});
  const marcas = await livros.metodos.livrosMarcas(ID_LIVRO);
  assert.deepEqual(marcas.paginas, [{pagina: 5}]);
  assert.equal(marcas.trechos[0].nota, 'Rever antes da prova');

  // Salvar uma página anterior não apaga o leuAte nem bloqueia marcas.
  await livros.metodos.livrosSalvarLeitura(ID_LIVRO, {pagina: 5, passo: 1});
  const reaberto = await livros.metodos.livrosAbrir(ID_LIVRO);
  assert.deepEqual(reaberto.leitura.leuAte, {pagina: 8, passo: 3});
  const marcasDepois = await livros.metodos.livrosMarcar(ID_LIVRO, {
    tipo: 'trecho', pagina: 5, passo: 2, nota: 'Marca sintetica apos revisitar pagina 5',
  });
  assert.equal(marcasDepois.trechos.length, 2);
});
