// @ts-check
/* Mede por pixels as checkboxes do Plano nas capturas do par travado
   (`capturas-plano-checkbox/<etapa>-{fiel,porte}-{claro,escuro}.png`):
   localiza a caixa marcada e as duas desmarcadas (1 na linha "agora" e
   1 na linha normal), mede bbox da caixa, raio do canto (ajuste de
   retângulo arredondado à cobertura anti-seriilhada dos 4 cantos),
   cores de fundo/borda/marca, e na marcada bbox/centróide/área/
   espessura perpendicular da marca por cobertura. Gera os recortes
   ampliados 6× (marcada e desmarcada, antes/depois, fiel/porte, dois
   temas) em `capturas-plano-checkbox/crop-<etapa>-*.png` e o JSON
   `<etapa>-medicoes.json` com o alinhamento entre as duas janelas
   (deslocamento medido na caixa desmarcada da linha normal de mesmo
   rect CSS) e as diferenças fiel×porte.

   Uso: node scripts/medir-plano-checkbox.mjs <etapa> */
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';

const etapa = process.argv[2];
if (!etapa || !/^[a-z0-9][a-z0-9-]*$/.test(etapa)) {
  throw new Error(`uso: medir-plano-checkbox.mjs <etapa>; recebido ${JSON.stringify(etapa)}, esperado rótulo [a-z0-9-] (ex.: antes, depois)`);
}
const RAIZ_TAURI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PASTA = path.join(RAIZ_TAURI, 'capturas-plano-checkbox');
const TEMAS = ['claro', 'escuro'];
const LADOS = ['fiel', 'porte'];
const PALETA = {
  claro: {acento: [48, 48, 48], borda: [118, 118, 118]},
  escuro: {acento: [230, 230, 230], borda: [133, 133, 133]},
};

/** Lê PNG RGBA 8-bit (pngjs, dependência do projeto). */
function lerPng(caminho) {
  let bytes;
  try { bytes = readFileSync(caminho); } catch {
    throw new Error(`PNG não achado: ${caminho}; esperado captura da etapa ${JSON.stringify(etapa)} (rode scripts/capturar-par-plano-checkbox.mjs <tema> ${etapa})`);
  }
  const img = PNG.sync.read(bytes);
  const data = new Uint8Array(img.width * img.height * 4);
  data.set(img.data);
  return {width: img.width, height: img.height, data};
}

/** Componentes 8-conectados de pixels dentro de tolerância de uma cor. */
function componentesDaCor(img, cor, tol) {
  const {width: w, height: h, data} = img;
  const vistos = new Uint8Array(w * h);
  /** @type {Array<{x0: number, y0: number, x1: number, y1: number, n: number}>} */
  const comps = [];
  /** @param {number} i */
  const casa = (i) => {
    const o = i * 4;
    return Math.abs(data[o] - cor[0]) <= tol && Math.abs(data[o + 1] - cor[1]) <= tol && Math.abs(data[o + 2] - cor[2]) <= tol;
  };
  for (let i = 0; i < w * h; i++) {
    if (vistos[i] || !casa(i)) continue;
    const pilha = [i];
    vistos[i] = 1;
    let x0 = w;
    let y0 = h;
    let x1 = -1;
    let y1 = -1;
    let n = 0;
    while (pilha.length) {
      const p = pilha.pop();
      const px = p % w;
      const py = (p - px) / w;
      n += 1;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = px + dx;
          const ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          if (!vistos[ni] && casa(ni)) { vistos[ni] = 1; pilha.push(ni); }
        }
      }
    }
    comps.push({x0, y0, x1, y1, n});
  }
  return comps;
}

/** Pega (r,g,b) de um pixel; fora da imagem devolve preto. */
function rgb(img, x, y) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return [0, 0, 0];
  const o = (y * img.width + x) * 4;
  return [img.data[o], img.data[o + 1], img.data[o + 2]];
}

/** Cor modal de uma região retangular. */
function corModal(img, xa, ya, xb, yb) {
  /** @type {Map<string, {cor: number[], n: number}>} */
  const contas = new Map();
  for (let y = ya; y < yb; y++) {
    for (let x = xa; x < xb; x++) {
      const c = rgb(img, x, y);
      const chave = c.join(',');
      const entrada = contas.get(chave);
      if (entrada) entrada.n += 1;
      else contas.set(chave, {cor: c, n: 1});
    }
  }
  let melhor = {cor: [0, 0, 0], n: -1};
  for (const entrada of contas.values()) if (entrada.n > melhor.n) melhor = entrada;
  return melhor.cor;
}

/** Cor de fundo da linha, amostrada à esquerda da caixa (fora dela). */
function corFundoDaCaixa(img, cx, cy, x0) {
  return corModal(img, Math.max(0, x0 - 14), cy - 4, Math.max(1, x0 - 6), cy + 4);
}

/** Distância Chebyshev entre duas cores RGB. */
function distCor(a, b) {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
}

/** Detecta os três checkboxes do Plano (marcada, desmarcada "agora", desmarcada normal). */
function detectarCaixas(img, paleta) {
  const acentos = componentesDaCor(img, paleta.acento, 4)
    .filter((c) => c.x1 - c.x0 + 1 >= 22 && c.x1 - c.x0 + 1 <= 34 && c.y1 - c.y0 + 1 >= 22 && c.y1 - c.y0 + 1 <= 34 && c.n >= 250);
  const aneis = componentesDaCor(img, paleta.borda, 2)
    .filter((c) => c.x1 - c.x0 + 1 >= 25 && c.x1 - c.x0 + 1 <= 31 && c.y1 - c.y0 + 1 >= 25 && c.y1 - c.y0 + 1 <= 31 && c.n >= 120 && c.n <= 420);
  /** @type {Array<{marcada: object, now: object, normal: object}> | null} */
  let escolha = null;
  for (const a of aneis) {
    for (const b of aneis) {
      if (a === b || b.y0 <= a.y0) continue;
      if (Math.abs(a.x0 - b.x0) > 3) continue;
      const dy = b.y0 - a.y0;
      if (dy < 132 || dy > 152) continue;
      const candidata = acentos.find((m) => Math.abs(m.x0 - a.x0) <= 3 && a.y0 - m.y0 >= 132 && a.y0 - m.y0 <= 152);
      if (candidata) escolha = {marcada: candidata, now: a, normal: b};
    }
  }
  if (!escolha) {
    throw new Error(`checkboxes do Plano não achados na imagem (acentos candidatos=${JSON.stringify(acentos.map((c) => [c.x0, c.y0, c.n]))}; anéis=${JSON.stringify(aneis.map((c) => [c.x0, c.y0, c.n]))}; esperado 1 caixa preenchida + 2 anéis de borda em coluna espaçados ~143 dev px)`);
  }
  return escolha;
}

/** Cobertura observada de um pixel em relação a duas cores (clip 0..1). */
function cobertura(valor, fundo, frente) {
  if (fundo === frente) throw new Error(`cobertura com fundo==frente=${fundo}; esperado cores distintas`);
  return Math.max(0, Math.min(1, (valor - fundo) / (frente - fundo)));
}

/** Fração de um pixel [px,px+1]×[py,py+1] dentro de retângulo arredondado. */
function covRetangulo(ox, oy, tamanho, raio, px, py, n) {
  let dentro = 0;
  for (let iy = 0; iy < n; iy++) {
    const y = py + (iy + 0.5) / n;
    for (let ix = 0; ix < n; ix++) {
      const x = px + (ix + 0.5) / n;
      const dx = Math.max(ox + raio - x, 0, x - (ox + tamanho - raio));
      const dy = Math.max(oy + raio - y, 0, y - (oy + tamanho - raio));
      if (x >= ox && x <= ox + tamanho && y >= oy && y <= oy + tamanho && dx * dx + dy * dy <= raio * raio) dentro += 1;
    }
  }
  return dentro / (n * n);
}

/**
 * Ajusta o raio do contorno (px dev) à cor média dos cantos: retângulo
 * preenchido (marcada: fundo→preenchimento) ou anel de borda de 2 dev
 * (desmarcada: fundo→borda com interior próprio, ex. #3B3B3B no escuro
 * sobre fundo #393939).
 */
function ajustarRaio(obs, anel, fundo, frente, interior) {
  /** @param {number} R @param {number} ox @param {number} oy @param {number} n */
  const custo = (R, ox, oy, n) => {
    let erro = 0;
    for (let ry = 0; ry < 4; ry++) {
      for (let rx = 0; rx < 4; rx++) {
        const externo = covRetangulo(ox, oy, 28, R, rx, ry, n);
        let previsto;
        if (anel) {
          const dentro = covRetangulo(ox + 2, oy + 2, 24, Math.max(0, R - 2), rx, ry, n);
          previsto = fundo + externo * (frente - fundo) + dentro * (interior - frente);
        } else {
          previsto = fundo + externo * (frente - fundo);
        }
        const d = previsto - obs[ry][rx];
        erro += d * d;
      }
    }
    return erro;
  };
  let grosso = {erro: Infinity, R: 4, ox: 0, oy: 0};
  for (let r10 = 20; r10 <= 60; r10 += 1) {
    for (const ox of [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75]) {
      for (const oy of [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75]) {
        const erro = custo(r10 / 10, ox, oy, 8);
        if (erro < grosso.erro) grosso = {erro, R: r10 / 10, ox, oy};
      }
    }
  }
  let fino = {erro: Infinity, R: grosso.R, ox: grosso.ox, oy: grosso.oy};
  for (let dr = -6; dr <= 6; dr++) {
    for (let dox = -2; dox <= 2; dox++) {
      for (let doy = -2; doy <= 2; doy++) {
        const R = grosso.R + dr * 0.02;
        const ox = grosso.ox + dox * 0.05;
        const oy = grosso.oy + doy * 0.05;
        const erro = custo(R, ox, oy, 16);
        if (erro < fino.erro) fino = {erro, R, ox, oy};
      }
    }
  }
  return {raioDev: fino.R, raioCss: fino.R / 2, offset: [fino.ox, fino.oy], erroRms: Math.sqrt(fino.erro / 16)};
}

/** Mede a caixa: bbox, raio, cores e (se marcada) geometria da marca. */
function medirCaixa(img, comp, paleta, marcada, corrida) {
  const centroX = Math.round((comp.x0 + comp.x1 + 1) / 2);
  const centroY = Math.round((comp.y0 + comp.y1 + 1) / 2);
  const fundo = corFundoDaCaixa(img, centroX, centroY, comp.x0);
  const janela = {xa: comp.x0 - 6, ya: comp.y0 - 6, xb: comp.x1 + 7, yb: comp.y1 + 7};
  let x0 = img.width;
  let y0 = img.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = janela.ya; y < janela.yb; y++) {
    for (let x = janela.xa; x < janela.xb; x++) {
      if (distCor(rgb(img, x, y), fundo) > 1) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  const largura = x1 - x0 + 1;
  const altura = y1 - y0 + 1;
  if (largura !== 28 || altura !== 28) {
    throw new Error(`caixa ${marcada ? 'marcada' : 'desmarcada'} (${corrida.lado} ${corrida.tema}): bbox ${largura}×${altura} dev px em (${x0},${y0}); esperado 28×28 dev px (14×14 CSS a 2×)`);
  }
  const interior = corModal(img, x0 + 3, y0 + 3, x0 + 25, y0 + 25);
  const corBorda = marcada ? null : rgb(img, x0, y0 + 14);
  const obsCantos = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (let ry = 0; ry < 4; ry++) {
    for (let rx = 0; rx < 4; rx++) {
      obsCantos[ry][rx] = (rgb(img, x0 + rx, y0 + ry)[0] + rgb(img, x1 - rx, y0 + ry)[0]
        + rgb(img, x0 + rx, y1 - ry)[0] + rgb(img, x1 - rx, y1 - ry)[0]) / 4;
    }
  }
  const raio = ajustarRaio(obsCantos, !marcada, fundo[0], marcada ? interior[0] : (corBorda ?? paleta.borda)[0], interior[0]);
  /** @type {Record<string, unknown>} */
  const medida = {
    bbox: [x0, y0, x0 + largura, y0 + altura],
    tamanho: [largura, altura],
    raioDev: Number(raio.raioDev.toFixed(2)),
    raioCss: Number(raio.raioCss.toFixed(2)),
    raioOffset: raio.offset.map((v) => Number(v.toFixed(2))),
    raioErroRms: Number(raio.erroRms.toFixed(4)),
    cores: {fundoLinha: fundo, interior},
  };
  if (!marcada) {
    medida.cores = {...medida.cores, borda: corBorda ?? paleta.borda};
    return medida;
  }
  // Marca: cobertura entre o preenchimento e a cor da marca, no interior da caixa.
  let corMarca = interior;
  let maiorDist = -1;
  for (let y = y0 + 3; y < y0 + 25; y++) {
    for (let x = x0 + 3; x < x0 + 25; x++) {
      const c = rgb(img, x, y);
      const d = distCor(c, interior);
      if (d > maiorDist) { maiorDist = d; corMarca = c; }
    }
  }
  const cov = Array.from({length: 28}, () => Array(28).fill(0));
  let area = 0;
  let sx = 0;
  let sy = 0;
  let mx0 = 28;
  let my0 = 28;
  let mx1 = -1;
  let my1 = -1;
  for (let ry = 2; ry < 26; ry++) {
    for (let rx = 2; rx < 26; rx++) {
      const t = cobertura(rgb(img, x0 + rx, y0 + ry)[0], interior[0], corMarca[0]);
      cov[ry][rx] = t;
      if (t > 0.02) {
        area += t;
        sx += (rx + 0.5) * t;
        sy += (ry + 0.5) * t;
        if (rx < mx0) mx0 = rx;
        if (rx > mx1) mx1 = rx;
        if (ry < my0) my0 = ry;
        if (ry > my1) my1 = ry;
      }
    }
  }
  const ox = raio.offset[0];
  const oy = raio.offset[1];
  const centroideLocal = [sx / area - ox, sy / area - oy];
  // Espessura perpendicular do braço direito: largura horizontal das fatias
  // (soma da cobertura por linha) do componente mais à direita, excluindo
  // ponta e junção, vezes sin(ângulo) da reta dos centróides dessas fatias.
  /** @type {Array<{y: number, xc: number, w: number}>} */
  const fatias = [];
  for (let ry = 2; ry < 26; ry++) {
    /** @type {Array<{xa: number, xb: number, w: number, xc: number}>} */
    const corridas = [];
    for (let rx = 2; rx < 26; rx++) {
      if (cov[ry][rx] <= 0.02) continue;
      let xb = rx;
      let w = cov[ry][rx];
      let xw = (rx + 0.5) * cov[ry][rx];
      while (xb + 1 < 26 && cov[ry][xb + 1] > 0.02) {
        xb += 1;
        w += cov[ry][xb];
        xw += (xb + 0.5) * cov[ry][xb];
      }
      corridas.push({xa: rx, xb, w, xc: xw / w});
      rx = xb;
    }
    if (!corridas.length) continue;
    const direita = corridas[corridas.length - 1];
    if (direita.w >= 4.2 && direita.w <= 6.4) fatias.push({y: ry + 0.5, xc: direita.xc, w: direita.w});
  }
  let espessuraDev = null;
  let anguloBracoDirDeg = null;
  if (fatias.length >= 4) {
    let somaY = 0;
    let somaX = 0;
    let somaYY = 0;
    let somaYX = 0;
    for (const f of fatias) { somaY += f.y; somaX += f.xc; somaYY += f.y * f.y; somaYX += f.y * f.xc; }
    const n = fatias.length;
    const inclinacao = (n * somaYX - somaY * somaX) / (n * somaYY - somaY * somaY);
    const ordenadas = fatias.map((f) => f.w).sort((a, b) => a - b);
    const mediana = ordenadas[Math.floor(ordenadas.length / 2)];
    if (Math.abs(inclinacao) > 0.05) {
      const angulo = Math.atan2(1, Math.abs(inclinacao));
      anguloBracoDirDeg = (angulo * 180) / Math.PI;
      espessuraDev = mediana * Math.sin(angulo);
    }
  }
  medida.cores = {...medida.cores, marca: corMarca};
  medida.marca = {
    bboxLocalDev: [mx0 - ox, my0 - oy, mx1 + 1 - ox, my1 + 1 - oy],
    centroideLocalDev: centroideLocal,
    areaDev2: area,
    espessuraDev,
    anguloBracoDireitoDeg: anguloBracoDirDeg,
    fatiasBraco: fatias.length,
  };
  return medida;
}

/** Recorta a caixa (60×60 dev px centrados) e amplia em vizinho-mais-próximo. */
function gerarRecorte(img, caixa, escala, destino) {
  const [x0, y0] = caixa.bbox;
  const origemX = Math.round(x0 + 14 - 30);
  const origemY = Math.round(y0 + 14 - 30);
  const lado = 60;
  const png = new PNG({width: lado * escala, height: lado * escala});
  for (let y = 0; y < lado * escala; y++) {
    for (let x = 0; x < lado * escala; x++) {
      const sx = Math.max(0, Math.min(img.width - 1, origemX + Math.floor(x / escala)));
      const sy = Math.max(0, Math.min(img.height - 1, origemY + Math.floor(y / escala)));
      const cor = rgb(img, sx, sy);
      const o = ((y * lado * escala + x) * 4);
      png.data[o] = cor[0]; png.data[o + 1] = cor[1]; png.data[o + 2] = cor[2]; png.data[o + 3] = 255;
    }
  }
  writeFileSync(destino, PNG.sync.write(png));
}

/** Executa a medição da etapa nos dois temas e grava crops + JSON. */
function medirEtapa() {
  mkdirSync(PASTA, {recursive: true});
  const resultado = {etapa, temas: {}};
  for (const tema of TEMAS) {
    const paleta = PALETA[tema];
    /** @type {Record<string, any>} */
    const porLado = {};
    for (const lado of LADOS) {
      const img = lerPng(path.join(PASTA, `${etapa}-${lado}-${tema}.png`));
      const caixas = detectarCaixas(img, paleta);
      const corrida = {lado, tema};
      const marcada = medirCaixa(img, caixas.marcada, paleta, true, corrida);
      const now = medirCaixa(img, caixas.now, paleta, false, corrida);
      const normal = medirCaixa(img, caixas.normal, paleta, false, corrida);
      porLado[lado] = {marcada, now, normal};
      gerarRecorte(img, marcada, 6, path.join(PASTA, `crop-${etapa}-${lado}-${tema}-marcada.png`));
      gerarRecorte(img, normal, 6, path.join(PASTA, `crop-${etapa}-${lado}-${tema}-desmarcada.png`));
      console.log(`${etapa} ${tema} ${lado}: caixa marcada bbox=${JSON.stringify(marcada.bbox)} raio=${marcada.raioDev}dev marca bboxLocal=${JSON.stringify(marcada.marca.bboxLocalDev.map((v) => Number(v.toFixed(2))))} centroide=${JSON.stringify(marcada.marca.centroideLocalDev.map((v) => Number(v.toFixed(3))))}`);
      console.log(`${etapa} ${tema} ${lado}: caixa desmarcada bbox=${JSON.stringify(normal.bbox)} raio=${normal.raioDev}dev; "agora" raio=${now.raioDev}dev`);
    }
    const fiel = porLado.fiel;
    const porte = porLado.porte;
    // Deslocamento entre as duas janelas: âncora na caixa desmarcada da
    // linha "agora" (mesmo rect CSS 544,169 nos dois despejos travados).
    const offsetJanela = [fiel.now.bbox[0] - porte.now.bbox[0], fiel.now.bbox[1] - porte.now.bbox[1]];
    /** @param {number[]} b @param {number[]} off */
    const alinharBbox = (b, off) => [b[0] + off[0], b[1] + off[1], b[2] + off[0], b[3] + off[1]];
    /** @param {object} m @param {number[]} off */
    const alinharCentroide = (m, off) => [
      m.marca.centroideLocalDev[0] + m.bbox[0] + off[0],
      m.marca.centroideLocalDev[1] + m.bbox[1] + off[1],
    ];
    const fielMarcada = {
      bbox: alinharBbox(fiel.marcada.bbox, [0, 0]),
      centroideAlinhadoDev: alinharCentroide(fiel.marcada, [0, 0]),
    };
    const porteMarcada = {
      bbox: alinharBbox(porte.marcada.bbox, offsetJanela),
      centroideAlinhadoDev: alinharCentroide(porte.marcada, offsetJanela),
    };
    const fielNormal = {bbox: alinharBbox(fiel.normal.bbox, [0, 0])};
    const porteNormal = {bbox: alinharBbox(porte.normal.bbox, offsetJanela)};
    const diferenca = {
      offsetPorteParaFielDev: offsetJanela,
      marcada: {
        bboxCaixaAlinhadoFiel: fielMarcada.bbox,
        bboxCaixaAlinhadoPorte: porteMarcada.bbox,
        deltaBboxCaixaDev: Math.max(...[0, 1, 2, 3].map((i) => Math.abs(fielMarcada.bbox[i] - porteMarcada.bbox[i]))),
        deltaRaioDev: Number((fiel.marcada.raioDev - porte.marcada.raioDev).toFixed(2)),
        deltaCentroideMarkDev: [0, 1].map((i) => Number((fielMarcada.centroideAlinhadoDev[i] - porteMarcada.centroideAlinhadoDev[i]).toFixed(3))),
        deltaCentroideMarkLocalDev: [0, 1].map((i) => Number((fiel.marcada.marca.centroideLocalDev[i] - porte.marcada.marca.centroideLocalDev[i]).toFixed(3))),
        deltaBboxMarcaLocalDev: [0, 1, 2, 3].map((i) => Number((fiel.marcada.marca.bboxLocalDev[i] - porte.marcada.marca.bboxLocalDev[i]).toFixed(3))),
        deltaAreaDev2: Number((fiel.marcada.marca.areaDev2 - porte.marcada.marca.areaDev2).toFixed(2)),
        deltaEspessuraDev: Number(((fiel.marcada.marca.espessuraDev ?? NaN) - (porte.marcada.marca.espessuraDev ?? NaN)).toFixed(2)),
        deltaCorMarca: distCor(fiel.marcada.cores.marca, porte.marcada.cores.marca),
        deltaCorInterior: distCor(fiel.marcada.cores.interior, porte.marcada.cores.interior),
      },
      desmarcada: {
        bboxCaixaAlinhadoFiel: fielNormal.bbox,
        bboxCaixaAlinhadoPorte: porteNormal.bbox,
        deltaBboxCaixaDev: Math.max(...[0, 1, 2, 3].map((i) => Math.abs(fielNormal.bbox[i] - porteNormal.bbox[i]))),
        deltaRaioDev: Number((fiel.normal.raioDev - porte.normal.raioDev).toFixed(2)),
        deltaCorBorda: distCor(fiel.normal.cores.borda, porte.normal.cores.borda),
        deltaCorInterior: distCor(fiel.normal.cores.interior, porte.normal.cores.interior),
      },
    };
    resultado.temas[tema] = {fiel, porte, offsetJanela, diferenca};
  }
  const destino = path.join(PASTA, `${etapa}-medicoes.json`);
  writeFileSync(destino, `${JSON.stringify(resultado, null, 2)}\n`);
  console.log(`medidas salvas: ${destino}`);
}

medirEtapa();
