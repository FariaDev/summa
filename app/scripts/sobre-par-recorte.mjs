// @ts-check
/* Recorte da área do diálogo Sobre nos PNGs 2× da janela (fiel e porte).
   O retângulo CSS vem do despejo estrutural (`#about-dialog` e `body`),
   é convertido para pixels da janela (escala e altura da barra de título)
   e aplicado igual nos dois PNGs; o fundo fora do diálogo fica de fora da
   comparação de pixel. O metadado devolvido registra o retângulo exato. */
import {readFileSync, writeFileSync} from 'node:fs';
import {PNG} from 'pngjs';

import {expandirDespejo} from './estrutural.mjs';

/**
 * Retângulo CSS [x, y, largura, altura] de um caminho no despejo.
 * @param {unknown} despejo @param {string} caminho @param {string} rotulo
 * @returns {[number, number, number, number]}
 */
function rectDoCaminho(despejo, caminho, rotulo) {
  const linhas = expandirDespejo(/** @type {{locale?: string, linhas?: unknown, propriedades?: string[], estilos?: string[][], tags?: string[]}|null|undefined} */ (despejo)).linhas;
  const linha = linhas.find((l) => String(l.caminho || '') === caminho);
  if (!linha) {
    throw new Error(`recorte: ${rotulo} sem o caminho ${JSON.stringify(caminho)} no despejo; esperado a linha de ${caminho}`);
  }
  const rect = /** @type {unknown} */ (linha.rect);
  if (!Array.isArray(rect) || rect.length !== 4 || !rect.every((n) => Number.isFinite(Number(n)))) {
    throw new Error(`recorte: ${rotulo} ${caminho} com rect=${JSON.stringify(rect)}; esperado [x,y,largura,altura] numérico`);
  }
  return /** @type {[number, number, number, number]} */ (rect.map(Number));
}

/**
 * Copia a região [x,y,largura,altura] de um PNG decodificado para outro PNG.
 * @param {InstanceType<typeof PNG>} imagem
 * @param {{x: number, y: number, largura: number, altura: number}} regiao
 * @returns {InstanceType<typeof PNG>}
 */
function recortarImagem(imagem, regiao) {
  const saida = new PNG({width: regiao.largura, height: regiao.altura});
  for (let linha = 0; linha < regiao.altura; linha++) {
    const inicio = ((regiao.y + linha) * imagem.width + regiao.x) * 4;
    saida.data.set(imagem.data.subarray(inicio, inicio + regiao.largura * 4), linha * regiao.largura * 4);
  }
  return saida;
}

/**
 * Recorta o mesmo retângulo do diálogo Sobre nos PNGs da fiel e do porte,
 * grava os dois recortes e devolve o metadado do recorte.
 * @param {{pngFiel: string, pngPorte: string, despejoFiel: unknown, despejoPorte: unknown, escopo: string, destinoFiel: string, destinoPorte: string}} opcoes
 */
export function recortarParDialogo(opcoes) {
  const {pngFiel, pngPorte, despejoFiel, despejoPorte, escopo, destinoFiel, destinoPorte} = opcoes;
  const imgFiel = PNG.sync.read(readFileSync(pngFiel));
  const imgPorte = PNG.sync.read(readFileSync(pngPorte));
  if (imgFiel.width !== imgPorte.width || imgFiel.height !== imgPorte.height) {
    throw new Error(`recorte: PNGs de tamanhos diferentes (${imgFiel.width}x${imgFiel.height} x ${imgPorte.width}x${imgPorte.height}); esperado mesmo tamanho nos dois lados`);
  }
  const corpoFiel = rectDoCaminho(despejoFiel, 'body', 'fiel');
  const corpoPorte = rectDoCaminho(despejoPorte, 'body', 'porte');
  if (corpoFiel[0] !== 0 || corpoFiel[1] !== 0 || corpoPorte[0] !== 0 || corpoPorte[1] !== 0
    || corpoFiel[2] !== corpoPorte[2] || corpoFiel[3] !== corpoPorte[3]) {
    throw new Error(`recorte: corpo fiel=${JSON.stringify(corpoFiel)} porte=${JSON.stringify(corpoPorte)}; esperado [0,0,largura,altura] iguais nos dois lados`);
  }
  const escala = imgFiel.width / corpoFiel[2];
  if (!Number.isInteger(escala) || escala <= 0) {
    throw new Error(`recorte: escala=${escala}; esperado inteiro positivo (PNG ${imgFiel.width}px / viewport ${corpoFiel[2]} CSS)`);
  }
  const offsetTopoFiel = imgFiel.height - corpoFiel[3] * escala;
  const offsetTopoPorte = imgPorte.height - corpoPorte[3] * escala;
  if (offsetTopoFiel < 0 || offsetTopoFiel !== offsetTopoPorte) {
    throw new Error(`recorte: offset do topo fiel=${offsetTopoFiel} porte=${offsetTopoPorte}; esperado iguais e >= 0 (barra de título)`);
  }
  const rectFiel = rectDoCaminho(despejoFiel, escopo, 'fiel');
  const rectPorte = rectDoCaminho(despejoPorte, escopo, 'porte');
  const x0 = Math.min(rectFiel[0], rectPorte[0]);
  const y0 = Math.min(rectFiel[1], rectPorte[1]);
  const x1 = Math.max(rectFiel[0] + rectFiel[2], rectPorte[0] + rectPorte[2]);
  const y1 = Math.max(rectFiel[1] + rectFiel[3], rectPorte[1] + rectPorte[3]);
  const regiao = {
    x: Math.round(x0 * escala),
    y: Math.round(offsetTopoFiel + y0 * escala),
    largura: Math.round((x1 - x0) * escala),
    altura: Math.round((y1 - y0) * escala),
  };
  if (regiao.x < 0 || regiao.y < 0 || regiao.x + regiao.largura > imgFiel.width
    || regiao.y + regiao.altura > imgFiel.height || regiao.largura <= 0 || regiao.altura <= 0) {
    throw new Error(`recorte: região ${JSON.stringify(regiao)} fora do PNG ${imgFiel.width}x${imgFiel.height}; esperado dentro dos limites`);
  }
  writeFileSync(destinoFiel, PNG.sync.write(recortarImagem(imgFiel, regiao)));
  writeFileSync(destinoPorte, PNG.sync.write(recortarImagem(imgPorte, regiao)));
  return {
    escopo,
    origemFiel: pngFiel,
    origemPorte: pngPorte,
    destinoFiel,
    destinoPorte,
    imagem: {largura: imgFiel.width, altura: imgFiel.height},
    viewportCss: {largura: corpoFiel[2], altura: corpoFiel[3]},
    escala,
    offsetTopoPx: offsetTopoFiel,
    barraTituloCss: offsetTopoFiel / escala,
    rectCssFiel: {x: rectFiel[0], y: rectFiel[1], largura: rectFiel[2], altura: rectFiel[3]},
    rectCssPorte: {x: rectPorte[0], y: rectPorte[1], largura: rectPorte[2], altura: rectPorte[3]},
    rectCssUniao: {x: x0, y: y0, largura: x1 - x0, altura: y1 - y0},
    recortePx: regiao,
  };
}
