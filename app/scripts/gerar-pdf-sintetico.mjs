// @ts-check
/* PDF sintético arbitrário para a importação da B.11 fatia 3: 3 páginas com
   títulos em corpo maior, parágrafos, uma figura (retângulo) e uma linha de
   exercício — sem outline, para o índice nascer por títulos (origem
   `titulos`, que pede confirmação na estante como na 1.5.3).
   Uso como CLI: node scripts/gerar-pdf-sintetico.mjs <caminho-saida.pdf> */
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const LINHAS_CORPO = [
  'Este paragrafo sintético serve para a busca textual do porte.',
  'O termoBuscavelZebra aparece aqui para provar o índice depois.',
  'Funções contínuas admitem valores intermediários em intervalos.',
  'A derivada mede a taxa de variação instantânea da função.',
  'Matrizes quadradas têm determinante e autovalores associados.',
  'Séries numéricas convergem quando os restos tendem a zero.',
];

function escapar(texto) {
  return texto.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function paginaDe(titulo, linhas, figura) {
  const ops = [
    'BT /F2 20 Tf 56 700 Td (' + escapar(titulo) + ') Tj ET',
    ...linhas.map((linha, i) => 'BT /F1 11 Tf 56 ' + (656 - i * 16) + ' Td (' + escapar(linha) + ') Tj ET'),
  ];
  if (figura) ops.push('0 0 1 rg 180 420 220 110 re f 0 0 0 rg');
  return ops.join('\n') + '\n';
}

/** @returns {Buffer} bytes de um PDF sintético válido de 3 páginas */
export function gerarPdfSintetico() {
  const paginas = [
    paginaDe('Capitulo Um Fundamentos', [LINHAS_CORPO[0], LINHAS_CORPO[1], LINHAS_CORPO[2], LINHAS_CORPO[3]], false),
    paginaDe('Secao Dois Aplicacoes', [LINHAS_CORPO[4], LINHAS_CORPO[5], LINHAS_CORPO[1]], true),
    paginaDe('Capitulo Tres Exercicios', ['1.1 Seja f(x) = x^2. Qual e o valor de f(3)?', LINHAS_CORPO[2]], false),
  ];
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R 7 0 R] /Count 3 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 9 0 R /F2 10 0 R >> >> >>',
    '<< /Length ' + Buffer.byteLength(paginas[0]) + ' >>\nstream\n' + paginas[0] + 'endstream',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 9 0 R /F2 10 0 R >> >> >>',
    '<< /Length ' + Buffer.byteLength(paginas[1]) + ' >>\nstream\n' + paginas[1] + 'endstream',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 8 0 R /Resources << /Font << /F1 9 0 R /F2 10 0 R >> >> >>',
    '<< /Length ' + Buffer.byteLength(paginas[2]) + ' >>\nstream\n' + paginas[2] + 'endstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];
  let pdf = '%PDF-1.4\n';
  const deslocamentos = [];
  objetos.forEach((corpo, i) => {
    deslocamentos.push(Buffer.byteLength(pdf));
    pdf += (i + 1) + ' 0 obj\n' + corpo + '\nendobj\n';
  });
  const xref = Buffer.byteLength(pdf);
  pdf += 'xref\n0 ' + (objetos.length + 1) + '\n0000000000 65535 f \n';
  for (const deslocamento of deslocamentos) pdf += String(deslocamento).padStart(10, '0') + ' 00000 n \n';
  pdf += 'trailer\n<< /Size ' + (objetos.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(pdf, 'latin1');
}

const ehPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  const destino = process.argv[2];
  if (!destino) throw new Error('uso: node scripts/gerar-pdf-sintetico.mjs <destino.pdf>');
  writeFileSync(destino, gerarPdfSintetico());
  console.log('PDF sintético escrito em ' + destino);
}
