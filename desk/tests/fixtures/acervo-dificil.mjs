/* Acervo de material difícil para os Livros (#516–#522): o leitor passou muito
   tempo só com o livro sintético comportado (`livros-pdf.mjs`). Estes casos são
   gerados por código, nunca material do Lucas, e existem para documentar o que
   o app deve fazer quando o PDF não coopera:

   - matéria no config cuja pasta foi apagada;
   - lista numerada longa (o item não é capítulo e o hífen de fim de linha une);
   - PDF escaneado, só imagem, que precisa de OCR;
   - outline com deslocamento uniforme, troca adjacente, rotação de três,
     cabeçalho corrente repetido e um escaneado sem texto para conferir.

   O teste de Node (`tests/acervo-dificil.test.mjs`) carrega cada um e diz o
   comportamento esperado. Se o app falhar num caso, o teste fica `todo` com o
   motivo em vez de corrigir o app nesta fatia. O livro escaneado reaproveita o
   gerador de `acervo-pdf.mjs` (#523), sem segunda cópia. */

import fs from 'node:fs';
import path from 'node:path';
import {gerarLivroEscaneado} from './acervo-pdf.mjs';

const escapar = (text) => String(text).replace(/[()\\]/g, '\\$&');
const literalPdf = (text) => {
  const string = String(text);
  return [...string].some((char) => char.codePointAt(0) > 0xFF)
    ? `<FEFF${string.split('').map((char) => char.charCodeAt(0).toString(16).padStart(4, '0')).join('')}>`
    : `(${escapar(string)})`;
};
const WINANSI = {'\u2018': '\x91', '\u2019': '\x92', '\u201C': '\x93', '\u201D': '\x94'};
const texto = (value, x, y, size = 10, font = 'F1') => {
  const string = String(value).replace(/[\u2018\u2019\u201C\u201D]/g, (char) => WINANSI[char]);
  const literal = [...string].some((char) => char.codePointAt(0) > 0xFF)
    ? `<FEFF${string.split('').map((char) => char.charCodeAt(0).toString(16).padStart(4, '0')).join('')}>`
    : `(${escapar(string)})`;
  return `BT /${font} ${size} Tf ${x} ${y} Td ${literal} Tj ET`;
};

function paginasDoPdf({paginas, marcadores = []}) {
  const objetos = [];
  const add = (objeto) => {
    objetos.push(objeto);
    return objetos.length;
  };
  const catalogo = add('');
  const pages = add('');
  const regular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const bold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const symbol = add('<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>');
  const pageRefs = [];
  const contentRefs = [];
  for (const fluxo of paginas) {
    const pageRef = add('');
    const contentRef = add(`<< /Length ${fluxo.length} >>\nstream\n${fluxo}\nendstream`);
    pageRefs.push(pageRef);
    contentRefs.push(contentRef);
  }
  pageRefs.forEach((ref, index) => {
    objetos[ref - 1] = `<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R /F3 ${symbol} 0 R >> >> /Contents ${contentRefs[index]} 0 R >>`;
  });
  objetos[pages - 1] = `<< /Type /Pages /Count ${paginas.length} /Kids [${pageRefs.map((ref) => `${ref} 0 R`).join(' ')}] >>`;
  let outline = 0;
  if (marcadores.length) {
    outline = add('');
    const itens = marcadores.map(() => add(''));
    itens.forEach((ref, index) => {
      const destino = pageRefs[marcadores[index].pagina - 1];
      const partes = [`/Title ${literalPdf(marcadores[index].titulo)}`, `/Parent ${outline} 0 R`];
      if (index > 0) partes.push(`/Prev ${itens[index - 1]} 0 R`);
      if (index < itens.length - 1) partes.push(`/Next ${itens[index + 1]} 0 R`);
      partes.push(`/Dest [${destino} 0 R /Fit]`);
      objetos[ref - 1] = `<< ${partes.join(' ')} >>`;
    });
    objetos[outline - 1] = `<< /Type /Outlines /First ${itens[0]} 0 R /Last ${itens[itens.length - 1]} 0 R /Count ${itens.length} >>`;
  }
  objetos[catalogo - 1] = `<< /Type /Catalog /Pages ${pages} 0 R${outline ? ` /Outlines ${outline} 0 R` : ''} >>`;
  let pdf = '%PDF-1.7\n';
  const offsets = [];
  objetos.forEach((objeto, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${objeto}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(`${pdf}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
}

/**
 * Lista numerada longa em duas páginas. O primeiro item é partido no hífen de
 * fim de linha ("responsabi-" / "lidade"), como o PDF do #518; os demais itens
 * são frases curtas em caixa alta no começo, o formato que já virou "capítulo"
 * no seletor do tutor.
 * @param {{itens?: number}} [options]
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('lista.pdf', gerarListaNumeradaLonga());
 */
export function gerarListaNumeradaLonga({itens = 60} = {}) {
  const paginas = [];
  let linhas = [];
  let y = 720;
  const quebra = () => {
    if (!linhas.length) return;
    paginas.push(linhas.join('\n'));
    linhas = [];
    y = 720;
  };
  for (let numero = 1; numero <= itens; numero += 1) {
    if (y < 90) quebra();
    if (numero === 1) {
      linhas.push(texto('1. Primeiro item da lista com uma palavra longa que o PDF parte no fim da linha: responsabi-', 54, y, 10));
      linhas.push(texto('lidade no fim da linha.', 54, y - 12, 10));
      y -= 30;
    } else {
      linhas.push(texto(`${numero}. Item numerado da lista longa para conferir a leitura`, 54, y, 10));
      y -= 18;
    }
  }
  quebra();
  return paginasDoPdf({paginas});
}

/**
 * Livro escaneado: o gerador já mora em `acervo-pdf.mjs` desde a #523; aqui
 * fica só o adaptador da opção, sem segunda cópia do PDF.
 * @param {{paginas?: number}} [options]
 * @example fs.writeFileSync('escaneado.pdf', gerarPdfEscaneado({paginas: 4}));
 */
export function gerarPdfEscaneado({paginas = 4} = {}) {
  return gerarLivroEscaneado(paginas);
}

function paginaDeCapitulo(numero, titulo) {
  return [`0.1 0.1 0.1 rg`, texto(titulo, 54, 720, 22, 'F2'), texto(`Conteudo do capitulo ${numero}.`, 54, 690, 11)].join('\n');
}

/**
 * Livro com três capítulos e o outline trocando as duas primeiras páginas. Os
 * marcadores casam em deslocamentos diferentes, então o outline inteiro sai.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('trocado.pdf', gerarLivroMarcadoresTrocados());
 */
export function gerarLivroMarcadoresTrocados() {
  return paginasDoPdf({
    paginas: [1, 2, 3].map((numero) => paginaDeCapitulo(numero, `Chapter ${numero}`)),
    marcadores: [
      {titulo: 'Chapter 1', pagina: 2},
      {titulo: 'Chapter 2', pagina: 1},
      {titulo: 'Chapter 3', pagina: 3},
    ],
  });
}

/**
 * Rotação de três capítulos: 1→2, 2→3, 3→1. Os dois primeiros casam na
 * vizinha e o terceiro não casa em lugar nenhum; o outline inteiro sai.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('rotacao.pdf', gerarLivroMarcadoresRotacao());
 */
export function gerarLivroMarcadoresRotacao() {
  return paginasDoPdf({
    paginas: [1, 2, 3].map((numero) => paginaDeCapitulo(numero, `Chapter ${numero}`)),
    marcadores: [
      {titulo: 'Chapter 1', pagina: 2},
      {titulo: 'Chapter 2', pagina: 3},
      {titulo: 'Chapter 3', pagina: 1},
    ],
  });
}

/**
 * Deslocamento uniforme +1: os três marcadores apontam um para a capa que
 * precede o título. O outline é confiável porque todos casam no mesmo k.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('deslocado.pdf', gerarLivroMarcadoresDeslocados());
 */
export function gerarLivroMarcadoresDeslocados() {
  return paginasDoPdf({
    paginas: [texto('Capa', 54, 720, 18, 'F2'), paginaDeCapitulo(1, 'Chapter 1'),
      paginaDeCapitulo(2, 'Chapter 2'), paginaDeCapitulo(3, 'Chapter 3')],
    marcadores: [
      {titulo: 'Chapter 1', pagina: 1},
      {titulo: 'Chapter 2', pagina: 2},
      {titulo: 'Chapter 3', pagina: 3},
    ],
  });
}

/**
 * Sumário na p.1 lista os seis títulos com o número da página. No corpo, os
 * títulos ficam nas páginas 2 a 7. O outline troca 2.2 (p.3) com 3.2 (p.6):
 * a ordem das páginas cai e o sumário não pode esconder a troca.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('sumario-troca.pdf', gerarLivroComSumarioETroca());
 */
export function gerarLivroComSumarioETroca() {
  const titulos = ['2.1 Alpha', '2.2 Beta', '2.3 Gamma', '3.1 Delta', '3.2 Epsilon', '3.3 Zeta'];
  return paginasDoPdf({
    paginas: [paginaDeSumario([2, 3, 4, 5, 6, 7], titulos), ...titulos.map((titulo) => paginaComTitulo(titulo))],
    marcadores: [
      {titulo: '2.1 Alpha', pagina: 2},
      {titulo: '2.2 Beta', pagina: 6},
      {titulo: '2.3 Gamma', pagina: 4},
      {titulo: '3.1 Delta', pagina: 5},
      {titulo: '3.2 Epsilon', pagina: 3},
      {titulo: '3.3 Zeta', pagina: 7},
    ],
  });
}

/**
 * Sumário na p.1, títulos 2.1 a 2.3 nas páginas 2 a 4 e 3.1 a 3.3 nas páginas
 * 9 a 11. Os marcadores 2.1 a 2.3 apontam para 6 a 8 (páginas sem título). A
 * ordem cresce; a recusa depende de o sumário não contar como segunda
 * ocorrência do título.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('sumario-deslocado.pdf', gerarLivroComSumarioEDeslocamento());
 */
export function gerarLivroComSumarioEDeslocamento() {
  const titulos = ['2.1 Alpha', '2.2 Beta', '2.3 Gamma', '3.1 Delta', '3.2 Epsilon', '3.3 Zeta'];
  const vazia = (n) => texto(`Pagina sem titulo ${n}.`, 54, 700, 11);
  return paginasDoPdf({
    paginas: [
      paginaDeSumario([2, 3, 4, 9, 10, 11], titulos),
      paginaComTitulo('2.1 Alpha'), paginaComTitulo('2.2 Beta'), paginaComTitulo('2.3 Gamma'),
      vazia('2.1'), vazia('2.2'), vazia('2.3'), vazia('3.0'),
      paginaComTitulo('3.1 Delta'), paginaComTitulo('3.2 Epsilon'), paginaComTitulo('3.3 Zeta'),
    ],
    marcadores: titulos.map((titulo, i) => ({titulo, pagina: i + 6})),
  });
}

function paginaDeSumario(paginas, titulos) {
  return titulos.flatMap((titulo, i) => [
    texto(titulo, 54, 730 - i * 30, 12),
    texto(String(paginas[i]), 54, 718 - i * 30, 12),
  ]).join('\n');
}

function paginaComTitulo(titulo) {
  return [texto(titulo, 54, 700, 18, 'F2'), texto('Conteudo.', 54, 670, 11)].join('\n');
}

/**
 * Cinco "Exercises", um por capítulo, com o outline rodado: 1→2, 2→3, 3→4,
 * 4→5, 5→1. Cada título casa no destino, mas a ordem das páginas decresce.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('exercises-rotacao.pdf', gerarLivroExercisesRotacao());
 */
export function gerarLivroExercisesRotacao() {
  return paginasDoPdf({
    paginas: [1, 2, 3, 4, 5].map((numero) => [
      texto('Exercises', 54, 700, 15),
      texto(`Conteudo ${numero}.`, 54, 670, 11),
    ].join('\n')),
    marcadores: [
      {titulo: 'Exercises', pagina: 2},
      {titulo: 'Exercises', pagina: 3},
      {titulo: 'Exercises', pagina: 4},
      {titulo: 'Exercises', pagina: 5},
      {titulo: 'Exercises', pagina: 1},
    ],
  });
}

/**
 * Página 1 sem texto (escaneada) e o título "D" só na p.6. O marcador D
 * aponta para a p.1; a busca no livro ainda acha a p.6 e contradiz.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('pagina-em-branco.pdf', gerarLivroPaginaEmBrancoComTitulo());
 */
export function gerarLivroPaginaEmBrancoComTitulo() {
  return paginasDoPdf({
    paginas: ['', texto('Conteudo 2.', 54, 700, 11), texto('Conteudo 3.', 54, 700, 11),
      texto('Conteudo 4.', 54, 700, 11), texto('Conteudo 5.', 54, 700, 11), texto('D', 54, 700, 18, 'F2')],
    marcadores: [{titulo: 'D', pagina: 1}],
  });
}

/**
 * O capítulo continua por quatro páginas; o título só está no corpo da
 * primeira. O cabeçalho corrente repete o título nas quatro, e o outline aponta
 * o capítulo para a terceira. Sem ignorar o cabeçalho repetido, o marcador
 * passaria; com a regra, o outline é recusado.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('cabecalho-repetido.pdf', gerarLivroCabecalhoRepetido());
 */
export function gerarLivroCabecalhoRepetido() {
  const pagina = (conteudo) => [texto('Chapter 1', 300, 730, 8), conteudo].join('\n');
  return paginasDoPdf({
    paginas: [pagina(paginaDeCapitulo(1, 'Chapter 1')), pagina(texto('Continuacao do capitulo 1.', 54, 720, 11)),
      pagina(texto('Mais conteudo do capitulo 1.', 54, 720, 11)), pagina(texto('Fim do capitulo 1.', 54, 720, 11))],
    marcadores: [{titulo: 'Chapter 1', pagina: 3}],
  });
}

/**
 * Livro com outline correto; os títulos dos marcadores variam em acento, caixa
 * e espaços em relação ao texto da página. O índice deve aceitar os quatro.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('certos.pdf', gerarLivroMarcadoresCertos());
 */
export function gerarLivroMarcadoresCertos() {
  return paginasDoPdf({
    paginas: [paginaDeCapitulo(1, 'Capítulo 1'), paginaDeCapitulo(2, 'CHAPTER 2'),
      paginaDeCapitulo(3, 'Chapter 3'), paginaDeCapitulo(4, 'Chapter   4')],
    marcadores: [
      {titulo: 'Capitulo 1', pagina: 1},
      {titulo: 'Chapter 2', pagina: 2},
      {titulo: 'Chapter   3', pagina: 3},
      {titulo: 'chapter 4', pagina: 4},
    ],
  });
}

/**
 * Fólio "1" repetido no rodapé de todas as páginas e o capítulo "1
 * Introduction" no corpo da primeira. O filtro de margem não pode comer o "1"
 * do título.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('folio.pdf', gerarLivroFolioIgualCapitulo());
 */
export function gerarLivroFolioIgualCapitulo() {
  const pagina = (numero, titulo) => [
    texto('1', 300, 30, 8),
    texto(String(numero), 54, 700, 22, 'F2'),
    texto(titulo, 80, 700, 22, 'F2'),
    texto(`Conteudo do capitulo ${numero}.`, 54, 670, 11),
  ].join('\n');
  return paginasDoPdf({
    paginas: [pagina(1, 'Introduction'), pagina(2, 'Method'), pagina(3, 'Results')],
    marcadores: [
      {titulo: '1 Introduction', pagina: 1},
      {titulo: '2 Method', pagina: 2},
      {titulo: '3 Results', pagina: 3},
    ],
  });
}

/**
 * "Exercises" no cabeçalho (margem) e no corpo de três páginas. O corpo não
 * pode ser descartado por repetir a mesma linha do cabeçalho.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('exercises.pdf', gerarLivroExercisesRepetido());
 */
export function gerarLivroExercisesRepetido() {
  const pagina = (numero) => [
    texto('Exercises', 300, 775, 8),
    texto('Exercises', 54, 700, 15),
    texto(`Conteudo ${numero}.`, 54, 670, 11),
  ].join('\n');
  return paginasDoPdf({
    paginas: [pagina(1), pagina(2), pagina(3)],
    marcadores: [
      {titulo: 'Exercises', pagina: 1},
      {titulo: 'Exercises', pagina: 2},
      {titulo: 'Exercises', pagina: 3},
    ],
  });
}

/**
 * Small caps do pdf.js com espaço entre as letras: "1 i ntroduction".
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('small-caps.pdf', gerarLivroSmallCapsEspacado());
 */
export function gerarLivroSmallCapsEspacado() {
  return paginasDoPdf({
    paginas: [
      texto('1 i ntroduction', 54, 700, 22, 'F2'),
      texto('2 m ethod', 54, 700, 22, 'F2'),
      texto('3 r esults', 54, 700, 22, 'F2'),
    ],
    marcadores: [
      {titulo: '1 Introduction', pagina: 1},
      {titulo: '2 Method', pagina: 2},
      {titulo: '3 Results', pagina: 3},
    ],
  });
}

/**
 * Apóstrofo tipográfico no texto da página: "aren ’ t".
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('apostrofo.pdf', gerarLivroApostrofoTipografico());
 */
export function gerarLivroApostrofoTipografico() {
  return paginasDoPdf({
    paginas: [
      texto("3 a ren \u2019 t e xisting s olutions g ood e nough ?", 54, 700, 22, 'F2'),
      texto("4 d on \u2019 t b reak the b uild", 54, 700, 22, 'F2'),
      texto("5 i t \u2019 s a t est", 54, 700, 22, 'F2'),
    ],
    marcadores: [
      {titulo: "3 Aren't Existing Solutions Good Enough?", pagina: 1},
      {titulo: "4 Don't Break the Build", pagina: 2},
      {titulo: "5 It's a Test", pagina: 3},
    ],
  });
}

/**
 * Símbolo matemático entre as palavras do texto da página: "Matrix ∆ w
 * Compare to w". O título não tem o delta.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('delta.pdf', gerarLivroDeltaW());
 */
export function gerarLivroDeltaW() {
  const pagina = (prefixo, sufixo, x) => [
    texto(prefixo, 54, 700, 14, 'F2'),
    texto('D', x, 700, 14, 'F3'),
    texto(sufixo, x + 8, 700, 14, 'F2'),
  ].join('\n');
  return paginasDoPdf({
    paginas: [
      pagina('7.3 How Does the Adaptation Matrix ', ' w Compare to w?', 320),
      pagina('8.1 The ', ' w Update', 110),
      pagina('9.2 The ', ' w Norm', 110),
    ],
    marcadores: [
      {titulo: '7.3 How Does the Adaptation Matrix W Compare to W?', pagina: 1},
      {titulo: '8.1 The W Update', pagina: 2},
      {titulo: '9.2 The W Norm', pagina: 3},
    ],
  });
}

/**
 * "D. 1" no meio de uma frase não confirma o marcador D.1; a seção real está
 * na terceira página, fora do alcance -1/0/+1 do destino errado.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('titulo-no-corpo.pdf', gerarLivroTituloNoCorpo());
 */
export function gerarLivroTituloNoCorpo() {
  return paginasDoPdf({
    paginas: [
      texto('See section D. 1 for the proof.', 54, 700, 12),
      texto('Outra pagina sem o titulo.', 54, 700, 12),
      paginaDeCapitulo(1, 'D.1 Main result'),
      paginaDeCapitulo(2, 'Chapter 2'),
    ],
    marcadores: [{titulo: 'D.1', pagina: 1}, {titulo: 'Chapter 2', pagina: 4}],
  });
}

/**
 * Delta no próprio título do outline: "∆W". A página usa o mesmo delta (na
 * fonte Symbol) no começo da linha; os dois lados normalizam para "w".
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('delta-titulo.pdf', gerarLivroDeltaNoTitulo());
 */
export function gerarLivroDeltaNoTitulo() {
  const pagina = (letra, resto) => [
    texto('D', 54, 700, 22, 'F3'),
    texto(letra + resto, 62, 700, 22, 'F2'),
  ].join('\n');
  return paginasDoPdf({
    paginas: [
      pagina('W', ' 7.3 How Does the Adaptation Matrix Compare?'),
      pagina('X', ' 8.1 The Update Rule'),
      pagina('Y', ' 9.2 The Norm Bound'),
    ],
    marcadores: [
      {titulo: '∆W', pagina: 1},
      {titulo: '∆X', pagina: 2},
      {titulo: '∆Y', pagina: 3},
    ],
  });
}

/**
 * Livro escaneado (páginas só de imagem) com outline nos títulos. Sem texto
 * extraível não há como conferir o destino; o marcador não pode ser descartado
 * só por isso.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('escaneado-trocado.pdf', gerarLivroMarcadoresEscaneado());
 */
export function gerarLivroMarcadoresEscaneado() {
  return paginasDoPdf({
    paginas: [1, 2, 3].map(() => '0.55 g 54 120 504 560 re f'),
    marcadores: [
      {titulo: 'Chapter 1', pagina: 1},
      {titulo: 'Chapter 2', pagina: 2},
      {titulo: 'Chapter 3', pagina: 3},
    ],
  });
}

/**
 * Cria um runtime com uma matéria válida e outra no config cuja pasta foi
 * apagada, como no #516. Não toca no cofre real.
 * @param {string} runtime pasta de dados temporária do teste
 * @returns {{runtime: string, mantenida: string, apagada: string, config: object}}
 * @example const cofre = criarCofreComMateriaApagada(fs.mkdtempSync(...));
 */
export function criarCofreComMateriaApagada(runtime) {
  const learning = path.join(runtime, 'learning');
  const mantenida = path.join(learning, 'Courses', 'calc');
  fs.mkdirSync(mantenida, {recursive: true});
  fs.writeFileSync(path.join(mantenida, '_state.md'), '# Calculo I\n');
  fs.writeFileSync(path.join(mantenida, 'Lista.pdf'), gerarListaNumeradaLonga({itens: 4}));
  const apagada = path.join(learning, 'Courses', 'sumiu');
  const config = {
    vaultPath: learning,
    courses: [
      {id: 'calc', name: 'Calculo I', path: mantenida},
      {id: 'sumiu', name: 'Materia apagada', path: apagada},
    ],
  };
  fs.mkdirSync(runtime, {recursive: true});
  fs.writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  return {runtime, mantenida, apagada, config};
}

/** O que cada caso prova; o teste confere esta lista contra os geradores. */
export const ACERVO_DIFICIL = [
  {
    id: 'cofre-materia-apagada',
    prova: 'matéria do config com pasta apagada some sem derrubar as matérias que existem',
    criar: criarCofreComMateriaApagada,
  },
  {
    id: 'lista-numerada-longa',
    prova: 'itens numerados continuam texto, na ordem, e o hífen de fim de linha é unido',
    gerar: gerarListaNumeradaLonga,
  },
  {
    id: 'pdf-escaneado',
    prova: 'página só de imagem fica em semTexto; o índice não inventa capítulos',
    gerar: gerarPdfEscaneado,
  },
  {
    id: 'marcadores-trocados',
    prova: 'troca adjacente tem k diferentes e recusa o outline inteiro',
    gerar: gerarLivroMarcadoresTrocados,
  },
  {
    id: 'marcadores-rotacao',
    prova: 'rotação de três tem um marcador sem casamento e recusa o outline inteiro',
    gerar: gerarLivroMarcadoresRotacao,
  },
  {
    id: 'marcadores-deslocados',
    prova: 'deslocamento uniforme +1 é aceito porque todos casam no mesmo k',
    gerar: gerarLivroMarcadoresDeslocados,
  },
  {
    id: 'marcador-cabecalho-repetido',
    prova: 'cabeçalho corrente repetido não confirma um destino no meio do capítulo',
    gerar: gerarLivroCabecalhoRepetido,
  },
  {
    id: 'marcadores-certos',
    prova: 'outline correto é aceito, mesmo com acento, caixa e espaços diferentes',
    gerar: gerarLivroMarcadoresCertos,
  },
  {
    id: 'folio-igual-capitulo',
    prova: 'fólio repetido na margem não come o número do título no corpo',
    gerar: gerarLivroFolioIgualCapitulo,
  },
  {
    id: 'exercises-repetido',
    prova: 'Exercises no corpo não some por repetir o mesmo texto no cabeçalho',
    gerar: gerarLivroExercisesRepetido,
  },
  {
    id: 'small-caps-espacado',
    prova: 'small caps com espaço entre as letras casa com o título do outline',
    gerar: gerarLivroSmallCapsEspacado,
  },
  {
    id: 'apostrofo-tipografico',
    prova: 'apóstrofo tipográfico da página casa com o apóstrofo reto do outline',
    gerar: gerarLivroApostrofoTipografico,
  },
  {
    id: 'delta-w',
    prova: 'símbolo matemático só no texto da página não impede o título do outline',
    gerar: gerarLivroDeltaW,
  },
  {
    id: 'delta-no-titulo',
    prova: 'delta no título do outline normaliza igual ao delta da página',
    gerar: gerarLivroDeltaNoTitulo,
  },
  {
    id: 'titulo-no-corpo',
    prova: 'D. 1 no meio de uma frase não confirma o marcador D.1',
    gerar: gerarLivroTituloNoCorpo,
  },
  {
    id: 'sumario-esconde-troca',
    prova: 'sumário não pode transformar uma troca de páginas em título desconhecido',
    gerar: gerarLivroComSumarioETroca,
  },
  {
    id: 'sumario-esconde-deslocamento',
    prova: 'sumário não pode esconder um deslocamento uniforme do outline',
    gerar: gerarLivroComSumarioEDeslocamento,
  },
  {
    id: 'exercises-rotacao',
    prova: 'rotação de Exercises casa nos destinos mas viola a ordem das páginas',
    gerar: gerarLivroExercisesRotacao,
  },
  {
    id: 'pagina-em-branco-com-titulo',
    prova: 'página sem texto ainda procura o título no livro e contradiz',
    gerar: gerarLivroPaginaEmBrancoComTitulo,
  },
  {
    id: 'marcadores-escaneado',
    prova: 'página sem texto extraível não conta e não descarta o marcador',
    gerar: gerarLivroMarcadoresEscaneado,
  },
];
