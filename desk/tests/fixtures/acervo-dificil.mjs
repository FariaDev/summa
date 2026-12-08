/* Acervo de material difícil para os Livros (#516–#522): o leitor passou muito
   tempo só com o livro sintético comportado (`livros-pdf.mjs`). Estes casos são
   gerados por código, nunca material do Lucas, e existem para documentar o que
   o app deve fazer quando o PDF não coopera:

   - matéria no config cuja pasta foi apagada;
   - lista numerada longa (o item não é capítulo e o hífen de fim de linha une);
   - PDF escaneado, só imagem, que precisa de OCR;
   - outline que aponta para as páginas trocadas (par cruzado, maioria longe,
     poucos errados, título fora do capítulo e um escaneado sem texto para
     conferir).

   O teste de Node (`tests/acervo-dificil.test.mjs`) carrega cada um e diz o
   comportamento esperado. Se o app falhar num caso, o teste fica `todo` com o
   motivo em vez de corrigir o app nesta fatia. O livro escaneado reaproveita o
   gerador de `acervo-pdf.mjs` (#523), sem segunda cópia. */

import fs from 'node:fs';
import path from 'node:path';
import {gerarLivroEscaneado} from './acervo-pdf.mjs';

const escapar = (text) => String(text).replace(/[()\\]/g, '\\$&');
const texto = (value, x, y, size = 10, font = 'F1') => `BT /${font} ${size} Tf ${x} ${y} Td (${escapar(value)}) Tj ET`;

function paginasDoPdf({paginas, marcadores = []}) {
  const objetos = [];
  const add = (objeto) => {
    objetos.push(objeto);
    return objetos.length;
  };
  const catalogo = add('');
  const pages = add('');
  const regular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const bold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pageRefs = [];
  const contentRefs = [];
  for (const fluxo of paginas) {
    const pageRef = add('');
    const contentRef = add(`<< /Length ${fluxo.length} >>\nstream\n${fluxo}\nendstream`);
    pageRefs.push(pageRef);
    contentRefs.push(contentRef);
  }
  pageRefs.forEach((ref, index) => {
    objetos[ref - 1] = `<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> >> /Contents ${contentRefs[index]} 0 R >>`;
  });
  objetos[pages - 1] = `<< /Type /Pages /Count ${paginas.length} /Kids [${pageRefs.map((ref) => `${ref} 0 R`).join(' ')}] >>`;
  let outline = 0;
  if (marcadores.length) {
    outline = add('');
    const itens = marcadores.map(() => add(''));
    itens.forEach((ref, index) => {
      const destino = pageRefs[marcadores[index].pagina - 1];
      const partes = [`/Title (${escapar(marcadores[index].titulo)})`, `/Parent ${outline} 0 R`];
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
 * Livro com três capítulos e o outline trocando as duas primeiras páginas: o
 * título de cada um casa no destino do outro (par cruzado). O índice não pode
 * aceitar os dois marcadores.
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
 * Livro com quatro capítulos e um outline que aponta cada um para uma página a
 * duas ou mais de distância (o destino pode ser vizinho de outro capítulo,
 * nunca do título do próprio marcador). O app deve desconfiar do outline
 * inteiro quando a maioria dos marcadores não confere.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('longe.pdf', gerarLivroMarcadoresLonge());
 */
export function gerarLivroMarcadoresLonge() {
  return paginasDoPdf({
    paginas: [1, 2, 3, 4].map((numero) => paginaDeCapitulo(numero, `Chapter ${numero}`)),
    marcadores: [
      {titulo: 'Chapter 1', pagina: 3},
      {titulo: 'Chapter 2', pagina: 4},
      {titulo: 'Chapter 3', pagina: 1},
      {titulo: 'Chapter 4', pagina: 2},
    ],
  });
}

/**
 * Livro cujo capítulo continua por três páginas, com o título só na primeira;
 * o outline aponta o capítulo para a terceira página. O marcador não pode ser
 * aceito por causa de um cabeçalho corrente repetido.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('fora-do-capitulo.pdf', gerarLivroMarcadorForaDoCapitulo());
 */
export function gerarLivroMarcadorForaDoCapitulo() {
  return paginasDoPdf({
    paginas: [
      paginaDeCapitulo(1, 'Chapter 1'),
      texto('Continuacao do capitulo 1.', 54, 720, 11),
      texto('Mais conteudo do capitulo 1.', 54, 720, 11),
    ],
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
 * Livro com cinco capítulos e um outline em que só o segundo aponta longe da
 * própria página. O índice deve manter os marcadores certos e descartar só o
 * errado.
 * @returns {Buffer} PDF sintético
 * @example fs.writeFileSync('parcial.pdf', gerarLivroMarcadoresParciais());
 */
export function gerarLivroMarcadoresParciais() {
  return paginasDoPdf({
    paginas: [1, 2, 3, 4, 5].map((numero) => paginaDeCapitulo(numero, `Chapter ${numero}`)),
    marcadores: [
      {titulo: 'Chapter 1', pagina: 1},
      {titulo: 'Chapter 2', pagina: 4},
      {titulo: 'Chapter 3', pagina: 3},
      {titulo: 'Chapter 4', pagina: 4},
      {titulo: 'Chapter 5', pagina: 5},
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
    prova: 'par cruzado não pode aceitar os dois capítulos trocados',
    gerar: gerarLivroMarcadoresTrocados,
  },
  {
    id: 'marcadores-longe',
    prova: 'outline com a maioria dos destinos longe cai nas seções inferidas',
    gerar: gerarLivroMarcadoresLonge,
  },
  {
    id: 'marcador-fora-do-capitulo',
    prova: 'marcador que aponta para outra página do capítulo é recusado',
    gerar: gerarLivroMarcadorForaDoCapitulo,
  },
  {
    id: 'marcadores-certos',
    prova: 'outline correto é aceito, mesmo com acento, caixa e espaços diferentes',
    gerar: gerarLivroMarcadoresCertos,
  },
  {
    id: 'marcadores-parciais',
    prova: 'outline com poucos destinos errados mantém os certos e descarta só os errados',
    gerar: gerarLivroMarcadoresParciais,
  },
  {
    id: 'marcadores-escaneado',
    prova: 'página sem texto extraível não descarta o marcador só por falta de conferência',
    gerar: gerarLivroMarcadoresEscaneado,
  },
];
