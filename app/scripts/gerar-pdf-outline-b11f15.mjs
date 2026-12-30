// @ts-check
/* PDF sintético com sumário (/Outlines) para a B.11 fatia 15: 24 páginas
   A4, texto em Helvetica. O outline explícito (destinos /XYZ) tem 4
   entradas: "Capitulo 1 Fundamentos" -> página física 2 (com o filho
   "1.1 Limites" -> 3), "Capitulo 2 Derivadas" -> 12 e
   "Capitulo 3 Exercicios" -> 21. Títulos ASCII de propósito (WinAnsi, sem
   codificação especial). Uso como CLI:
   node scripts/gerar-pdf-outline-b11f15.mjs <caminho-saida.pdf> */
import {writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const TOTAL_PAGINAS = 24;
const FRASES = [
  'Seja f uma funcao continua no intervalo fechado [a, b].',
  'O teorema garante a existencia de um ponto c tal que f(c) = 0.',
  'A derivada mede a taxa de variacao instantanea da funcao.',
  'Uma sequencia limitada e monotona converge.',
];

/** Escapa o texto para uma string literal do PDF. */
function escapar(texto) {
  return texto.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/** Capítulo impresso de cada faixa de páginas (para o título corrido). */
function capituloDaPagina(fisica) {
  if (fisica <= 11) return 'Capitulo 1 Fundamentos';
  if (fisica <= 20) return 'Capitulo 2 Derivadas';
  return 'Capitulo 3 Exercicios';
}

/** Fluxo de conteúdo de uma página: título, frases e a figura simples. */
function conteudoDaPagina(fisica) {
  const linhas = [
    `${capituloDaPagina(fisica)} - pagina fisica ${fisica}`,
    ...Array.from({length: 12}, (_, i) => FRASES[(fisica + i) % FRASES.length]),
  ];
  const ops = ['BT', '/F1 16 Tf', '56 790 Td', `(${escapar(linhas[0])}) Tj`, '/F1 11 Tf', '0 -28 Td'];
  for (const linha of linhas.slice(1)) ops.push(`(${escapar(linha)}) Tj`, '0 -16 Td');
  ops.push('ET', '0.2 0.4 0.8 RG 1.5 w', '56 50 m 540 50 l S');
  return `${ops.join('\n')}\n`;
}

/** Objeto de um nó do outline: parente, vizinhos e destino explícito. */
function noOutline({titulo, destinoPagina, pai, anterior, proximo, primeiroFilho, ultimoFilho, contaFilhos}) {
  const partes = [
    `/Title (${escapar(titulo)})`,
    `/Parent ${pai} 0 R`,
    `/Dest [${destinoPagina} 0 R /XYZ 56 800 0]`,
  ];
  if (anterior) partes.push(`/Prev ${anterior} 0 R`);
  if (proximo) partes.push(`/Next ${proximo} 0 R`);
  if (primeiroFilho) partes.push(`/First ${primeiroFilho} 0 R`, `/Last ${ultimoFilho} 0 R`, `/Count ${contaFilhos}`);
  return `<< ${partes.join(' ')} >>`;
}

/** @returns {Buffer} bytes do PDF sintético com outline */
export function gerarPdfComOutline() {
  const objetos = [];
  const novo = (corpo) => {
    objetos.push(corpo);
    return objetos.length;
  };
  novo(''); // 1: catálogo (montado no fim, quando os números existem)
  novo(''); // 2: árvore de páginas
  const fonte = novo('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const paginas = [];
  for (let fisica = 1; fisica <= TOTAL_PAGINAS; fisica++) {
    const fluxo = novo(`<< /Length ${Buffer.byteLength(conteudoDaPagina(fisica), 'latin1')} >>\nstream\n${conteudoDaPagina(fisica)}endstream`);
    paginas.push(novo(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fonte} 0 R >> >> /Contents ${fluxo} 0 R >>`,
    ));
  }
  // Outline: 4 nós; os filhos do Capítulo 1 ficam pendurados nele.
  const raizOutline = novo('<< /Type /Outlines /First 0 0 R /Last 0 0 R /Count 4 >>');
  const pagina = (fisica) => paginas[fisica - 1];
  const cap1 = novo(''); const sec11 = novo(''); const cap2 = novo(''); const cap3 = novo('');
  const montar = (numero, dados) => { objetos[numero - 1] = noOutline(dados); };
  montar(cap1, {titulo: 'Capitulo 1 Fundamentos', destinoPagina: pagina(2), pai: raizOutline, proximo: cap2, primeiroFilho: sec11, ultimoFilho: sec11, contaFilhos: 1});
  montar(sec11, {titulo: '1.1 Limites', destinoPagina: pagina(3), pai: cap1});
  montar(cap2, {titulo: 'Capitulo 2 Derivadas', destinoPagina: pagina(12), pai: raizOutline, anterior: cap1, proximo: cap3});
  montar(cap3, {titulo: 'Capitulo 3 Exercicios', destinoPagina: pagina(21), pai: raizOutline, anterior: cap2});
  objetos[raizOutline - 1] = `<< /Type /Outlines /First ${cap1} 0 R /Last ${cap3} 0 R /Count 4 >>`;
  objetos[1] = `<< /Type /Pages /Kids [${paginas.map((numero) => `${numero} 0 R`).join(' ')}] /Count ${TOTAL_PAGINAS} >>`;
  objetos[0] = `<< /Type /Catalog /Pages 2 0 R /Outlines ${raizOutline} 0 R >>`;

  let pdf = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n';
  const deslocamentos = [];
  objetos.forEach((corpo, indice) => {
    deslocamentos.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${indice + 1} 0 obj\n${corpo}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const deslocamento of deslocamentos) pdf += `${String(deslocamento).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

const ehPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  const destino = process.argv[2];
  if (!destino) throw new Error('uso: node scripts/gerar-pdf-outline-b11f15.mjs <destino.pdf>');
  writeFileSync(destino, gerarPdfComOutline());
  console.log(`PDF com outline escrito em ${destino}`);
}
