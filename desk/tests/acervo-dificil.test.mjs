import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {ACERVO_DIFICIL, criarCofreComMateriaApagada, gerarListaNumeradaLonga, gerarLivroApostrofoTipografico,
  gerarLivroCabecalhoRepetido, gerarLivroComMetadeDeslocada, gerarLivroComTrocaNaoAdjacente,
  gerarLivroDeltaNoTitulo, gerarLivroDeltaW,
  gerarLivroExercisesRepetido, gerarLivroExercisesRotacao, gerarLivroFolioIgualCapitulo,
  gerarLivroMarcadoresCertos, gerarLivroMarcadoresDeslocados, gerarLivroMarcadoresEscaneado,
  gerarLivroMarcadoresRotacao, gerarLivroMarcadoresTrocados, gerarLivroPaginaEmBrancoComTitulo,
  gerarLivroSmallCapsEspacado, gerarLivroTituloNoCorpo, gerarPdfEscaneado} from './fixtures/acervo-dificil.mjs';
import {extrairLinhas} from '../src/livros/indice-linhas.mjs';
import {agruparParagrafos} from '../src/livros/indice-paragrafos.mjs';
import {tipoLinha} from '../src/livros/indice-tipos.mjs';
import {lerMarcadores} from '../src/livros/indice-sumario.mjs';
import {montarIndice} from '../src/livros/indice-livro.mjs';
import {corrido} from '../src/livros/hifenizacao.mjs';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';

const require = createRequire(import.meta.url);
const {mergeCourses} = require('../courses.cjs');
const {needsSetup} = require('../config.cjs');

async function abrirPdf(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({data: new Uint8Array(bytes), useWorkerFetch: false, isEvalSupported: false, useSystemFonts: true});
  return {doc: await task.promise, destroy: () => task.destroy()};
}

async function linhasDoDoc(doc) {
  const porPagina = [];
  for (let pagina = 1; pagina <= doc.numPages; pagina += 1) {
    const page = await doc.getPage(pagina);
    try {
      const {linhas} = extrairLinhas(await page.getTextContent(), page.getViewport({scale: 1}));
      porPagina.push(linhas.map((linha) => linha.texto));
    } finally {
      page.cleanup();
    }
  }
  return porPagina;
}

/* O indexador real rasteriza a página num BrowserWindow; no teste de Node o
   índice não depende da tinta, então a imagem entra em branco por um fake com
   nome (as figuras do texto já vêm das máscaras). */
function rasterEmBranco(page, escala) {
  const viewport = page.getViewport({scale: escala});
  const width = Math.ceil(viewport.width);
  const height = Math.ceil(viewport.height);
  return {imagem: {width, height, data: new Uint8ClampedArray(width * height * 4).fill(255)}, capa: Buffer.from('capa')};
}

test('o acervo difícil documenta cada caso e todo gerador devolve PDF', () => {
  assert.equal(new Set(ACERVO_DIFICIL.map((caso) => caso.id)).size, ACERVO_DIFICIL.length);
  for (const caso of ACERVO_DIFICIL) {
    assert.ok(caso.prova?.length > 0, `${caso.id} sem comportamento esperado documentado`);
    assert.ok(caso.gerar || caso.criar, `${caso.id} sem gerador`);
    if (caso.gerar) assert.equal(caso.gerar().subarray(0, 5).toString(), '%PDF-', `${caso.id} não gerou PDF`);
  }
});

test('cofre com matéria cuja pasta foi apagada ignora a quebrada e mantém as outras', () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'acervo-cofre-'));
  try {
    const cofre = criarCofreComMateriaApagada(runtime);
    assert.equal(fs.existsSync(cofre.apagada), false);
    assert.equal(fs.existsSync(cofre.mantenida), true);
    const cursos = mergeCourses(cofre.config);
    assert.deepEqual(cursos.map((curso) => curso.id), ['calc'], 'a matéria sem pasta não pode aparecer na mesa');
    assert.equal(needsSetup(cofre.config, cursos), false, 'a matéria que existe mantém a mesa configurada');
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

test('lista numerada longa: hífen de fim de linha une e o texto carrega os 60 itens', async () => {
  const {doc, destroy} = await abrirPdf(gerarListaNumeradaLonga());
  try {
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.equal(indice.paginas, 2);
    const numerados = indice.blocos.filter((bloco) => /^\d+\.\s/.test(bloco.texto));
    assert.deepEqual(
      numerados.map((bloco) => Number(/^(\d+)\./.exec(bloco.texto)[1])),
      Array.from({length: 60}, (_, index) => index + 1),
      'a lista inteira precisa chegar ao índice, na ordem',
    );
    const primeiro = indice.blocos.find((bloco) => bloco.texto.startsWith('1. '));
    assert.ok(primeiro, 'o primeiro item precisa existir');
    assert.match(primeiro.texto, /responsabilidade/, 'o índice junta a palavra partida');
    assert.doesNotMatch(primeiro.texto, /responsabi- lidade/, 'o espaço depois do hífen não sobrevive');
    assert.equal(corrido('responsabi- lidade'), 'responsabilidade');
  } finally {
    await destroy();
  }
});

test('lista numerada longa: item de lista não vira capítulo enorme (#518)', async () => {
  const {doc, destroy} = await abrirPdf(gerarListaNumeradaLonga({itens: 6}));
  try {
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    const numerados = indice.blocos.filter((bloco) => /^\d+\.\s/.test(bloco.texto));
    assert.ok(numerados.length >= 6);
    assert.deepEqual(numerados.filter((bloco) => bloco.tipo !== 'texto').map((bloco) => bloco.texto), []);
    assert.equal(indice.origemSumario, null, 'lista numerada não é sumário do livro');
  } finally {
    await destroy();
  }
});

test('PDF escaneado fica em semTexto e o índice não inventa capítulos', async () => {
  const {doc, destroy} = await abrirPdf(gerarPdfEscaneado({paginas: 4}));
  try {
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.deepEqual(indice.semTexto, [1, 2, 3, 4]);
    assert.deepEqual(indice.secoes, []);
    assert.equal(indice.origemSumario, null);
    assert.ok(indice.blocos.every((bloco) => bloco.tipo === 'figura'), 'sem texto, a página é figura');
  } finally {
    await destroy();
  }
});

test('marcadores trocados: troca adjacente recusa o outline inteiro', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroMarcadoresTrocados());
  try {
    assert.deepEqual(await lerMarcadores(doc, await linhasDoDoc(doc)), [], 'os dois marcadores têm k diferentes');
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.equal(indice.origemSumario, 'titulos');
    assert.equal(indice.marcadoresRecusados, true);
    assert.deepEqual(
      indice.secoes.map((secao) => [secao.titulo, secao.pagina]),
      [['Chapter 1', 1], ['Chapter 2', 2], ['Chapter 3', 3]],
      'as seções inferidas levam cada capítulo à própria página',
    );
  } finally {
    await destroy();
  }
});

test('rotação de três: um marcador sem casamento recusa o outline inteiro', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroMarcadoresRotacao());
  try {
    assert.deepEqual(await lerMarcadores(doc, await linhasDoDoc(doc)), []);
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.equal(indice.origemSumario, 'titulos');
    assert.equal(indice.marcadoresRecusados, true);
    assert.deepEqual(
      indice.secoes.map((secao) => [secao.titulo, secao.pagina]),
      [['Chapter 1', 1], ['Chapter 2', 2], ['Chapter 3', 3]],
    );
  } finally {
    await destroy();
  }
});

test('deslocamento uniforme +1 é aceito porque todos os marcadores casam no mesmo k', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroMarcadoresDeslocados());
  try {
    assert.deepEqual(
      (await lerMarcadores(doc, await linhasDoDoc(doc))).map((secao) => [secao.titulo, secao.pagina]),
      [['Chapter 1', 1], ['Chapter 2', 2], ['Chapter 3', 3]],
    );
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.equal(indice.origemSumario, 'marcadores');
    assert.equal(indice.marcadoresRecusados, false);
    assert.deepEqual(indice.secoes.map((secao) => [secao.titulo, secao.pagina]),
      [['Chapter 1', 1], ['Chapter 2', 2], ['Chapter 3', 3]]);
  } finally {
    await destroy();
  }
});

test('outline correto continua aceito, mesmo com acento, caixa e espaços diferentes', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroMarcadoresCertos());
  try {
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.equal(indice.origemSumario, 'marcadores');
    assert.equal(indice.marcadoresRecusados, false);
    assert.deepEqual(
      indice.secoes.map((secao) => [secao.titulo, secao.pagina]),
      [['Capitulo 1', 1], ['Chapter 2', 2], ['Chapter   3', 3], ['chapter 4', 4]],
    );
  } finally {
    await destroy();
  }
});

test('troca não adjacente recusa pela ordem das páginas', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroComTrocaNaoAdjacente());
  try {
    assert.deepEqual(await lerMarcadores(doc, await linhasDoDoc(doc)), []);
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.equal(indice.marcadoresRecusados, true);
  } finally {
    await destroy();
  }
});

test('metade do outline deslocada recusa por falta de casamentos', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroComMetadeDeslocada());
  try {
    assert.deepEqual(await lerMarcadores(doc, await linhasDoDoc(doc)), []);
  } finally {
    await destroy();
  }
});

test('rotação de Exercises casa nos destinos mas não passa da ordem das páginas', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroExercisesRotacao());
  try {
    assert.deepEqual(await lerMarcadores(doc, await linhasDoDoc(doc)), []);
  } finally {
    await destroy();
  }
});

test('marcador em página sem texto fica desconhecido e o outline fica', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroPaginaEmBrancoComTitulo());
  try {
    assert.deepEqual((await lerMarcadores(doc, await linhasDoDoc(doc))).map((secao) => [secao.titulo, secao.pagina]),
      [['D', 1]]);
  } finally {
    await destroy();
  }
});

test('D. 1 no meio do corpo não confirma o marcador D.1', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroTituloNoCorpo());
  try {
    assert.deepEqual(await lerMarcadores(doc, await linhasDoDoc(doc)), []);
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.equal(indice.origemSumario, 'titulos');
    assert.equal(indice.marcadoresRecusados, true);
  } finally {
    await destroy();
  }
});

for (const [nome, gerar] of [
  ['fólio igual ao número do capítulo não come o título no corpo', gerarLivroFolioIgualCapitulo],
  ['Exercises repetido no corpo e no cabeçalho não some do corpo', gerarLivroExercisesRepetido],
  ['small caps com espaço entre as letras casa com o título', gerarLivroSmallCapsEspacado],
  ['apóstrofo tipográfico casa com o apóstrofo do outline', gerarLivroApostrofoTipografico],
  ['símbolo matemático só na página não impede o título', gerarLivroDeltaW],
  ['delta no título do outline normaliza igual ao delta da página', gerarLivroDeltaNoTitulo],
]) test(nome, async () => {
  const {doc, destroy} = await abrirPdf(gerar());
  try {
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.equal(indice.origemSumario, 'marcadores');
    assert.equal(indice.marcadoresRecusados, false);
    assert.ok(indice.secoes.length > 0);
  } finally {
    await destroy();
  }
});

test('marcador em página sem texto extraível não é descartado só por falta de conferência', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroMarcadoresEscaneado());
  try {
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.deepEqual(indice.semTexto, [1, 2, 3]);
    assert.equal(indice.origemSumario, 'marcadores', 'sem texto, o outline é a única navegação e não pode cair');
    assert.equal(indice.marcadoresRecusados, false);
    assert.deepEqual(
      indice.secoes.map((secao) => [secao.titulo, secao.pagina]),
      [['Chapter 1', 1], ['Chapter 2', 2], ['Chapter 3', 3]],
    );
  } finally {
    await destroy();
  }
});

test('cabeçalho corrente repetido não confirma um destino no meio do capítulo', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroCabecalhoRepetido());
  try {
    const linhas = await linhasDoDoc(doc);
    assert.ok(linhas[2].some((linha) => /^Chapter 1$/i.test(linha)), 'o cabeçalho está dentro da faixa e é lido');
    assert.deepEqual(await lerMarcadores(doc, linhas), [], 'o título repetido no cabeçalho das quatro páginas não vale');
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.equal(indice.origemSumario, 'titulos');
    assert.equal(indice.marcadoresRecusados, true);
    assert.deepEqual(indice.secoes.map((secao) => [secao.titulo, secao.pagina]), [['Chapter 1', 1]]);
  } finally {
    await destroy();
  }
});

test('as peças puras usadas no teste continuam documentando o comportamento', async () => {
  const {doc, destroy} = await abrirPdf(gerarListaNumeradaLonga({itens: 2}));
  try {
    const pagina = await doc.getPage(1);
    const viewport = pagina.getViewport({scale: 1});
    const {linhas} = extrairLinhas(await pagina.getTextContent(), viewport);
    const blocos = agruparParagrafos(linhas);
    assert.equal(blocos[0].texto.includes('responsabilidade'), true);
    assert.equal(tipoLinha(linhas[0], 10), 'texto', 'a primeira linha é longa demais para ser título de seção');
    pagina.cleanup();
  } finally {
    await destroy();
  }
});

test('fixture de 6 páginas: gabarito e créditos não contam como capítulo (#581)', async () => {
  const {doc, destroy} = await abrirPdf(gerarLivroPdf({paginas: 6}));
  try {
    const {indice} = await montarIndice(doc, {rasterizar: rasterEmBranco});
    assert.equal(indice.capitulos, 1, 'só o Chapter 1 é capítulo');
    assert.deepEqual(indice.paginasRespostas, [5, 6], 'gabarito e créditos são fim de livro');
  } finally {
    await destroy();
  }
});
