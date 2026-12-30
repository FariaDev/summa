// @ts-check
/* Phone par estrutural — prova do residual CAIXA>1px do popover: o
   <span> "Ou digite no navegador do celular:" mede [831,440,168,15] no
   Chromium (fiel) e [831,442,168,14] no WebKit (porte) nos dois temas.
   A prova separa causa de motor × defeito de produto sobre os despejos
   e PNGs já capturados:
   1. caixas: todas as diferenças de layout ficam em ≤1 px, menos o
      retângulo inline do span; o pai (.phone-address) tem a mesma
      largura/altura (só desloca 1 px junto com o popover);
   2. glifos: a tinta do span ocupa o MESMO retângulo relativo ao topo
      do pai nos dois motores e temas (a métrica inline do WebKit é que
      reporta 14 px de altura e 1 px de deslocamento interno);
   3. quebras: os blocos de texto estáticos têm o mesmo número de
      linhas de tinta nos dois lados;
   4. pixels fortes fora de glifo = 0: alinhando cada bloco pela própria
      caixa, todo pixel com delta >32 está na máscara de glifos (AA dos
      traços); QR e URL (conteúdo efêmero) ficam fora, como no
      comparador.
   Sai 1 em qualquer violação; grava residual-popover-prova.txt. */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expandirDespejo} from './estrutural.mjs';

const require = createRequire(import.meta.url);
const {PNG} = require('pngjs');
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SAIDA = path.join(RAIZ, 'capturas-phone-par-estrutural');
const TEMAS = ['claro', 'escuro'];
const TEXTO_RESIDUAL = 'Ou digite no navegador do celular:';
const LIMIAR_FORTE = 32;
const LIMIAR_TINTA = 8;
const RAIO_MASCARA = 2;

/** @typedef {{r: number, g: number, b: number}} Cor */
/** @typedef {{largura: number, altura: number, pixels: Uint8Array}} Imagem */
/** @typedef {{caminho: string, tag: string, texto: string, attrs: Record<string, string>, rect: number[], estilo: Record<string, string>}} Linha */
/** @typedef {{linhas: Linha[], corpo: number[]}} Despejo */

/** @param {string} caminho @returns {Imagem} */
function lerImagem(caminho) {
  if (!existsSync(caminho)) {
    throw new Error(`PNG ausente: recebido sem ${caminho}; esperado capturas do par phonepar`);
  }
  const png = PNG.sync.read(readFileSync(caminho));
  return {largura: png.width, altura: png.height, pixels: new Uint8Array(png.data)};
}

/** @param {string} lado @param {string} tema @returns {Despejo} */
function lerDespejo(lado, tema) {
  const caminho = path.join(SAIDA, `${lado}-${tema}-popover.json`);
  if (!existsSync(caminho)) {
    throw new Error(`despejo ausente: recebido sem ${caminho}; esperado dumps do par phonepar`);
  }
  const expandido = expandirDespejo(JSON.parse(readFileSync(caminho, 'utf8')));
  const linhas = expandido.linhas.map((l) => ({
    caminho: String(l.caminho),
    tag: String(l.tag),
    texto: String(l.texto ?? ''),
    attrs: /** @type {Record<string, string>} */ (l.attrs || {}),
    rect: /** @type {number[]} */ (l.rect),
    estilo: /** @type {Record<string, string>} */ (l.estilo || {}),
  }));
  const corpo = linhas[0]?.rect || [0, 0, 0, 0];
  return {linhas, corpo};
}

/** @param {Imagem} img @param {number} x @param {number} y @returns {number[]} */
function corEm(img, x, y) {
  const i = (y * img.largura + x) * 4;
  return [img.pixels[i], img.pixels[i + 1], img.pixels[i + 2]];
}

/** @param {number[]} a @param {number[]} b @returns {number} */
function deltaMax(a, b) {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
}

/** @param {string} texto @returns {string} */
function normalizarTexto(texto) {
  return texto.replace(/http:\/\/\S+/g, '<URL-QR>').replace(/\s+/g, ' ').trim();
}

/** @param {Record<string, string>} estilo @returns {Record<string, string>} */
function normalizarEstilo(estilo) {
  /** @type {Record<string, string>} */
  const saidaEstilo = {};
  for (const [nome, valor] of Object.entries(estilo)) {
    saidaEstilo[nome] = nome === 'font-family'
      ? valor.replace(/["']/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
      : valor;
  }
  return saidaEstilo;
}

/** @param {string} css @returns {number[]|null} */
function parseRgb(css) {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(css);
  if (!m) return null;
  if (m[4] !== undefined && Number(m[4]) === 0) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Fundo opaco mais próximo (o próprio ou um ancestral no despejo). @param {Linha[]} linhas @param {Linha} linha @returns {number[]} */
function fundoDe(linhas, linha) {
  let atual = linha;
  for (let guarda = 0; guarda < 12; guarda++) {
    const cor = parseRgb(atual.estilo['background-color'] || '');
    if (cor) return cor;
    const paiCaminho = atual.caminho.slice(0, atual.caminho.lastIndexOf('>'));
    const pai = linhas.find((l) => l.caminho === paiCaminho);
    if (!pai) break;
    atual = pai;
  }
  return [255, 255, 255];
}

/** @param {number[]} rect @param {number[]} outro @returns {boolean} */
function caixaTolerante(rect, outro) {
  return rect.length === 4 && outro.length === 4 && rect.every((v, i) => Math.abs(v - outro[i]) <= 1);
}

/** Pixels de tinta (≠ fundo > LIMIAR_TINTA) dentro da caixa CSS, em coordenadas da imagem. @param {Imagem} img @param {number[]} rect @param {number} topoDev @param {number[]} fundo @returns {{x0: number, y0: number, x1: number, y1: number, n: number}} */
function tintaNaCaixa(img, rect, topoDev, fundo) {
  const x0 = Math.round(rect[0] * 2);
  const y0 = Math.round(topoDev + rect[1] * 2);
  const x1 = Math.round((rect[0] + rect[2]) * 2);
  const y1 = Math.round(topoDev + (rect[1] + rect[3]) * 2);
  let minx = Infinity, miny = Infinity, maxx = -1, maxy = -1, n = 0;
  for (let y = Math.max(0, y0); y < Math.min(img.altura, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(img.largura, x1); x++) {
      if (deltaMax(corEm(img, x, y), fundo) <= LIMIAR_TINTA) continue;
      n++;
      if (x < minx) minx = x;
      if (x > maxx) maxx = x;
      if (y < miny) miny = y;
      if (y > maxy) maxy = y;
    }
  }
  return {x0: minx, y0: miny, x1: maxx, y1: maxy, n};
}

/** @param {Imagem} img @param {number} x0 @param {number} y0 @param {number} w @param {number} h @param {number[]} fundo @returns {number} */
function contarLinhasDeTinta(img, x0, y0, w, h, fundo) {
  const linhas = [];
  for (let y = 0; y < h; y++) {
    let tem = false;
    for (let x = 0; x < w; x++) {
      if (deltaMax(corEm(img, x0 + x, y0 + y), fundo) > LIMIAR_FORTE) { tem = true; break; }
    }
    linhas.push(tem);
  }
  let total = 0;
  for (let i = 0; i < linhas.length; i++) if (linhas[i] && (i === 0 || !linhas[i - 1])) total++;
  return total;
}

/**
 * Confere um bloco de texto estático: caixas ≤1 px, mesma quebra de
 * linhas e pixels fortes fora da máscara de glifos = 0, alinhando as
 * duas imagens pela origem da própria caixa do elemento.
 * @param {Imagem} a @param {Imagem} b @param {number} topoA @param {number} topoB
 * @param {Linha} lA @param {Linha} lB @param {number[]} fundo
 * @returns {{linhasA: number, linhasB: number, fortesDentro: number, fortesFora: number, caixaOk: boolean, textoIgual: boolean}}
 */
function conferirBlocoTexto(a, b, topoA, topoB, lA, lB, fundo) {
  const ax0 = Math.round(lA.rect[0] * 2);
  const ay0 = Math.round(topoA + lA.rect[1] * 2);
  const aw = Math.round(lA.rect[2] * 2);
  const ah = Math.round(lA.rect[3] * 2);
  const bx0 = Math.round(lB.rect[0] * 2);
  const by0 = Math.round(topoB + lB.rect[1] * 2);
  const bw = Math.round(lB.rect[2] * 2);
  const bh = Math.round(lB.rect[3] * 2);
  const w = Math.min(aw, bw);
  const h = Math.min(ah, bh);
  const mascara = new Uint8Array(w * h);
  const marcar = (/** @type {number} */ x, /** @type {number} */ y) => {
    for (let oy = -RAIO_MASCARA; oy <= RAIO_MASCARA; oy++) {
      for (let ox = -RAIO_MASCARA; ox <= RAIO_MASCARA; ox++) {
        const mx = x + ox, my = y + oy;
        if (mx >= 0 && my >= 0 && mx < w && my < h) mascara[my * w + mx] = 1;
      }
    }
  };
  for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) {
    if (deltaMax(corEm(a, ax0 + x, ay0 + y), fundo) > LIMIAR_TINTA) marcar(x, y);
  }
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    if (deltaMax(corEm(b, bx0 + x, by0 + y), fundo) > LIMIAR_TINTA) marcar(x, y);
  }
  let fortesDentro = 0, fortesFora = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (deltaMax(corEm(a, ax0 + x, ay0 + y), corEm(b, bx0 + x, by0 + y)) <= LIMIAR_FORTE) continue;
    if (mascara[y * w + x]) fortesDentro++; else fortesFora++;
  }
  return {
    linhasA: contarLinhasDeTinta(a, ax0, ay0, aw, ah, fundo),
    linhasB: contarLinhasDeTinta(b, bx0, by0, bw, bh, fundo),
    fortesDentro,
    fortesFora,
    caixaOk: caixaTolerante(lA.rect, lB.rect),
    textoIgual: lA.texto === lB.texto,
  };
}

/** @param {string[]} saida @param {string} linha */
function anotar(saida, linha) {
  saida.push(linha);
  console.log(linha);
}

const saida = [];
const falhas = [];
/** @param {string} condicao @param {string} detalhe */
function exigir(condicao, detalhe) {
  if (!condicao) falhas.push(detalhe);
}
const agora = new Date().toISOString();

for (const tema of TEMAS) {
  const dFiel = lerDespejo('fiel', tema);
  const dPorte = lerDespejo('porte', tema);
  const imgA = lerImagem(path.join(SAIDA, `fiel-${tema}-popover.png`));
  const imgB = lerImagem(path.join(SAIDA, `porte-${tema}-popover.png`));
  exigir(dFiel.corpo[3] === dPorte.corpo[3], `${tema}: altura do viewport difere (${dFiel.corpo[3]} × ${dPorte.corpo[3]})`);
  const topoA = imgA.altura - dFiel.corpo[3] * 2;
  const topoB = imgB.altura - dPorte.corpo[3] * 2;
  const popA = dFiel.linhas.find((l) => l.attrs.id === 'phone-pop');
  const popB = dPorte.linhas.find((l) => l.attrs.id === 'phone-pop');
  if (!popA || !popB) throw new Error(`${tema}: #phone-pop ausente no despejo (recebido: ${Boolean(popA)}/${Boolean(popB)}; esperado nos dois lados)`);
  const fundo = parseRgb(popA.estilo['background-color']) || [255, 255, 255];
  anotar(saida, `\n== ${tema} (viewport CSS ${dFiel.corpo[2]}×${dFiel.corpo[3]}; tinta/fundo ${fundo.join(',')}) ==`);

  const escopoA = dFiel.linhas.filter((l) => l.caminho === popA.caminho || l.caminho.startsWith(`${popA.caminho}>`));
  const noEscopoB = new Map(dPorte.linhas.map((l) => [l.caminho, l]));
  const spanA = escopoA.find((l) => l.texto === TEXTO_RESIDUAL);
  if (!spanA) throw new Error(`${tema}: span ${JSON.stringify(TEXTO_RESIDUAL)} ausente no despejo fiel; esperado texto próprio do popover`);
  const paiA = escopoA.find((l) => l.caminho === spanA.caminho.slice(0, spanA.caminho.lastIndexOf('>')));
  const spanB = noEscopoB.get(spanA.caminho);
  const paiB = paiA ? noEscopoB.get(paiA.caminho) : undefined;
  if (!paiA || !spanB || !paiB) throw new Error(`${tema}: span ou pai .phone-address ausente no porte (recebido: ${Boolean(paiA)}/${Boolean(spanB)}/${Boolean(paiB)}; esperado espelho do despejo fiel)`);

  anotar(saida, `pop #phone-pop: fiel=${JSON.stringify(popA.rect)} porte=${JSON.stringify(popB.rect)}`);
  anotar(saida, `pai .phone-address: fiel=${JSON.stringify(paiA.rect)} porte=${JSON.stringify(paiB.rect)}`);
  anotar(saida, `span residual: fiel=${JSON.stringify(spanA.rect)} porte=${JSON.stringify(spanB.rect)} texto/estilo-iguais=${spanA.texto === spanB.texto && spanA.estilo['font-size'] === spanB.estilo['font-size'] && spanA.estilo['font-weight'] === spanB.estilo['font-weight'] && spanA.estilo.color === spanB.estilo.color}`);
  const dySpan = Math.abs(spanA.rect[1] - spanB.rect[1]);
  const dhSpan = Math.abs(spanA.rect[3] - spanB.rect[3]);
  exigir(normalizarTexto(spanA.texto) === normalizarTexto(spanB.texto), `${tema}: texto do span difere`);
  exigir(spanA.rect[0] === spanB.rect[0] && spanA.rect[2] === spanB.rect[2], `${tema}: x/largura do span diferem`);
  exigir(spanA.estilo['font-size'] === spanB.estilo['font-size'] && spanA.estilo['font-weight'] === spanB.estilo['font-weight'], `${tema}: métrica/estilo do span diferem`);
  exigir(caixaTolerante(paiA.rect, paiB.rect), `${tema}: caixa do pai .phone-address passou de 1 px`);
  exigir(Math.abs(paiA.rect[2] - paiB.rect[2]) === 0 && Math.abs(paiA.rect[3] - paiB.rect[3]) === 0, `${tema}: largura/altura do pai diferem`);
  const deslocPop = popB.rect[1] - popA.rect[1];
  exigir(paiB.rect[1] - paiA.rect[1] === deslocPop, `${tema}: pai não acompanha o deslocamento do popover (${deslocPop})`);
  exigir(dySpan - Math.abs(deslocPop) === 1 && dhSpan === 1, `${tema}: residual fora do padrão esperado (dy=${dySpan}, deslocPop=${deslocPop}, dh=${dhSpan})`);

  for (const l of escopoA) {
    const par = noEscopoB.get(l.caminho);
    if (!par) { exigir(false, `${tema}: caminho ausente no porte ${l.caminho}`); continue; }
    if (l === spanA) continue;
    exigir(normalizarTexto(l.texto) === normalizarTexto(par.texto), `${tema}: texto difere em ${l.caminho}`);
    exigir(caixaTolerante(l.rect, par.rect), `${tema}: caixa >1 px em ${l.caminho}: ${JSON.stringify(l.rect)} × ${JSON.stringify(par.rect)}`);
    exigir(JSON.stringify(normalizarEstilo(l.estilo)) === JSON.stringify(normalizarEstilo(par.estilo)), `${tema}: estilo difere em ${l.caminho}`);
  }

  const tintaA = tintaNaCaixa(imgA, spanA.rect, topoA, fundo);
  const tintaB = tintaNaCaixa(imgB, spanB.rect, topoB, fundo);
  const relPaiA = {
    x: [tintaA.x0 - Math.round(paiA.rect[0] * 2), tintaA.x1 - Math.round(paiA.rect[0] * 2)],
    y: [tintaA.y0 - Math.round((topoA + paiA.rect[1] * 2)), tintaA.y1 - Math.round((topoA + paiA.rect[1] * 2))],
  };
  const relPaiB = {
    x: [tintaB.x0 - Math.round(paiB.rect[0] * 2), tintaB.x1 - Math.round(paiB.rect[0] * 2)],
    y: [tintaB.y0 - Math.round((topoB + paiB.rect[1] * 2)), tintaB.y1 - Math.round((topoB + paiB.rect[1] * 2))],
  };
  anotar(saida, `tinta do span relativa ao pai (px de dispositivo): fiel=${JSON.stringify(relPaiA)} porte=${JSON.stringify(relPaiB)}`);
  exigir(relPaiA.x[0] === relPaiB.x[0] && relPaiA.x[1] === relPaiB.x[1], `${tema}: tinta horizontal do span difere (${JSON.stringify(relPaiA.x)} × ${JSON.stringify(relPaiB.x)})`);
  exigir(relPaiA.y[0] === relPaiB.y[0] && relPaiA.y[1] === relPaiB.y[1], `${tema}: tinta vertical do span difere (${JSON.stringify(relPaiA.y)} × ${JSON.stringify(relPaiB.y)})`);

  /* Blocos de texto estáticos no escopo (QR e URL portam conteúdo efêmero). */
  const linhasB = new Map(dPorte.linhas.map((l) => [l.caminho, l]));
  const estaticos = escopoA.filter((l) => l.texto.trim() !== '' && !l.texto.startsWith('http') && l.tag !== 'span' || l === spanA);
  for (const lA of estaticos) {
    const lB = linhasB.get(lA.caminho);
    if (!lB) { exigir(false, `${tema}: bloco ausente no porte ${lA.caminho}`); continue; }
    const fundoBloco = fundoDe(dFiel.linhas, lA);
    const r = conferirBlocoTexto(imgA, imgB, topoA, topoB, lA, lB, fundoBloco);
    anotar(saida, `bloco ${lA.tag} ${JSON.stringify(lA.texto.slice(0, 26))}: linhas=${r.linhasA}/${r.linhasB} fortesDentro=${r.fortesDentro} fortesFora=${r.fortesFora} caixaOk=${r.caixaOk}`);
    exigir(normalizarTexto(lA.texto) === normalizarTexto(lB.texto), `${tema}: bloco ${lA.caminho} com texto divergente`);
    exigir(lA === spanA || r.caixaOk, `${tema}: bloco ${lA.caminho} com caixa fora de 1 px`);
    exigir(r.linhasA === r.linhasB && r.linhasA > 0, `${tema}: quebras de linha diferem em ${JSON.stringify(lA.texto.slice(0, 30))} (${r.linhasA} × ${r.linhasB})`);
    exigir(r.fortesFora === 0, `${tema}: ${r.fortesFora} pixel(s) forte(s) fora de glifo em ${JSON.stringify(lA.texto.slice(0, 30))}`);
  }
}

anotar(saida, falhas.length === 0
  ? '\nRESULTADO: residual do popover = só métrica inline do motor (glifos alinhados, mesmas caixas/quebras, 0 pixel forte fora de glifo nos dois temas).'
  : `\nRESULTADO: ${falhas.length} violação(ões):\n${falhas.map((f) => `- ${f}`).join('\n')}`);
const relatorio = path.join(SAIDA, 'residual-popover-prova.txt');
writeFileSync(relatorio, `${agora}\n${saida.join('\n')}\n`);
console.log(`prova do residual -> ${relatorio}`);
if (falhas.length) process.exit(1);
