// @ts-check
/* Compara as medições da sonda de fonte do popover do QR (fatia
   phone-sonda-fonte): lê capturas-phone-sonda-fonte/{fiel,porte}-{tema}.json
   e grava comparacao.txt com cada propriedade lado a lado e o veredito
   factual (iguais/diferentes). Não decide aceite nem falha o processo por
   diferença: só mede e relata. */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SAIDA = path.join(RAIZ, 'capturas-phone-sonda-fonte');
const TEMAS = ['claro', 'escuro'];
const PROPRIEDADES = [
  'font-family', 'font-size', 'font-weight', 'line-height',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'vertical-align', 'display',
];

/** @param {string} lado @param {string} tema @returns {any} */
function lerMedicao(lado, tema) {
  const caminho = path.join(SAIDA, `${lado}-${tema}.json`);
  if (!existsSync(caminho)) {
    throw new Error(`medição ausente: recebido sem ${caminho}; esperado as saídas das sondas fiel e porte`);
  }
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

/** @param {unknown} valor @returns {string} */
function texto(valor) {
  return valor === null || valor === undefined ? 'null' : typeof valor === 'string' ? valor : JSON.stringify(valor);
}

/** @param {unknown} a @param {unknown} b @returns {string} */
function veredito(a, b) {
  return JSON.stringify(a) === JSON.stringify(b) ? 'IGUAIS' : 'DIFERENTES';
}

const linhas = [new Date().toISOString()];
for (const tema of TEMAS) {
  const fiel = lerMedicao('fiel', tema);
  const porte = lerMedicao('porte', tema);
  linhas.push('', `== ${tema} ==`);
  linhas.push(`locale: fiel=${texto(fiel.locale)} porte=${texto(porte.locale)} -> ${veredito(fiel.locale, porte.locale)}`);
  linhas.push(`texto do span: fiel=${texto(fiel.texto)} porte=${texto(porte.texto)} -> ${veredito(fiel.texto, porte.texto)}`);
  for (const campo of ['status', 'consulta', 'check']) {
    const a = fiel.fontes?.[campo];
    const b = porte.fontes?.[campo];
    linhas.push(`fontes.${campo}: fiel=${texto(a)} porte=${texto(b)} -> ${veredito(a, b)}`);
  }
  for (const campo of ['family', 'weight', 'style', 'status', 'src']) {
    const a = fiel.fontes?.efetiva?.[campo];
    const b = porte.fontes?.efetiva?.[campo];
    linhas.push(`fontes.efetiva.${campo}: fiel=${texto(a)} porte=${texto(b)} -> ${veredito(a, b)}`);
  }
  const facesFiel = (fiel.fontes?.facesInterface || []).map((/** @type {any} */ f) => `${f.family}|${f.weight}|${f.style}|${f.status}|${f.src}`);
  const facesPorte = (porte.fontes?.facesInterface || []).map((/** @type {any} */ f) => `${f.family}|${f.weight}|${f.style}|${f.status}|${f.src}`);
  linhas.push(`fontes.facesInterface: fiel=${JSON.stringify(facesFiel)} porte=${JSON.stringify(facesPorte)} -> ${veredito(facesFiel, facesPorte)}`);
  for (const alvo of ['span', 'pai']) {
    for (const propriedade of PROPRIEDADES) {
      const a = fiel[alvo]?.computados?.[propriedade];
      const b = porte[alvo]?.computados?.[propriedade];
      linhas.push(`${alvo}.${propriedade}: fiel=${texto(a)} porte=${texto(b)} -> ${veredito(a, b)}`);
    }
  }
  for (const campo of ['caixa', 'caixaArredondada', 'rects', 'rectsArredondados']) {
    const a = fiel.span?.[campo];
    const b = porte.span?.[campo];
    linhas.push(`span.${campo}: fiel=${texto(a)} porte=${texto(b)} -> ${veredito(a, b)}`);
  }
  for (const campo of ['caixa', 'caixaArredondada']) {
    const a = fiel.pai?.[campo];
    const b = porte.pai?.[campo];
    linhas.push(`pai.${campo}: fiel=${texto(a)} porte=${texto(b)} -> ${veredito(a, b)}`);
  }
  const rf = fiel.span?.caixaArredondada || [];
  const rp = porte.span?.caixaArredondada || [];
  linhas.push(`delta span.caixaArredondada (porte - fiel): dx=${rp[0] - rf[0]} dy=${rp[1] - rf[1]} dw=${rp[2] - rf[2]} dh=${rp[3] - rf[3]}`);
}

const relatorio = path.join(SAIDA, 'comparacao.txt');
writeFileSync(relatorio, `${linhas.join('\n')}\n`);
console.log(linhas.join('\n'));
console.log(`comparação -> ${relatorio}`);
