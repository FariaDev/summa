// @ts-check
/* Análise do traço do token `const` ([data-hl=kw]) da mesa do tutor
   (rodada 2 da fatia tutor-pre-mono): lê os PNGs e as medições já
   capturados (sem abrir app) e mede, em px de dispositivo (DPR 2):
   - área de tinta por cobertura subpixel (projeção da cor do glifo sobre
     o fundo do bloco, somando a cobertura 0..1 de cada pixel);
   - largura média do traço = 2 × distância média (transformada de
     distância chamfer 3-4) nos pixels do esqueleto Zhang-Suen da máscara
     de cobertura ≥ 0.5;
   - comprimento do esqueleto e área da máscara.
   Gera recortes ampliados 6× (nearest) em
   `capturas-tutor-pre-mono/rodada2/traco/`. Uso:
   node scripts/analisar-traco-pre-mono.mjs [--base <dir>] [--json]
   (--base troca a raiz das capturas; a medição Linux usa a pasta
   preparada com fiel + porte e o `porte-mesa-*.png` já com a faixa de
   32 px CSS da barra nativa.) */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const indiceBase = process.argv.indexOf('--base');
const BASE = indiceBase >= 0 && process.argv[indiceBase + 1]
  ? resolve(process.argv[indiceBase + 1])
  : join(RAIZ, 'capturas-tutor-pre-mono');
const DIR_SAIDA = join(BASE, 'rodada2', 'traco');
const JSON_SAIDA = process.argv.includes('--json');
const TEMAS = ['claro', 'escuro'];
const ESCALA = 2;
/* Barra de título do app na foto da janela (32 px CSS): o retângulo do
   DOM começa no viewport, a foto começa no topo da janela. */
const TITULO_CSS = 32;
const LARGURA_RECORTE = 104;
const ALTURA_RECORTE = 51;
const ZOOM = 6;
/* Ordem do painel composto: fiel, porte antes (base), porte r1 (head
   anterior) e porte depois (rodada 2). */
const FONTES = [
  {rotulo: 'fiel', dir: join(BASE, 'rodada2'), lado: 'fiel'},
  {rotulo: 'porte-antes', dir: join(BASE, 'antes'), lado: 'porte'},
  {rotulo: 'porte-r1', dir: join(BASE, 'depois'), lado: 'porte'},
  {rotulo: 'porte-depois', dir: join(BASE, 'rodada2'), lado: 'porte'},
];

/** @param {Buffer} a @param {Buffer} b @param {number} i @returns {number} */
function distanciaCor(a, b, i) {
  return Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]);
}

/** Cores de fundo (moda) e tinta (média dos pixels mais distantes do fundo)
 *  lidas do próprio recorte: não depende de constante de tema. */
function coresDoRecorte(img, x0, y0, w, h) {
  /** @type {Map<number, {n: number, r: number, g: number, b: number}>} */
  const moda = new Map();
  let fundo = [255, 255, 255];
  let maior = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y0 + y) * img.width + (x0 + x)) * 4;
      const chave = (img.data[p] << 16) | (img.data[p + 1] << 8) | img.data[p + 2];
      const atual = moda.get(chave);
      if (atual) atual.n++;
      else moda.set(chave, {n: 1, r: img.data[p], g: img.data[p + 1], b: img.data[p + 2]});
      const n = moda.get(chave)?.n || 0;
      if (n > maior) {
        maior = n;
        fundo = [img.data[p], img.data[p + 1], img.data[p + 2]];
      }
    }
  }
  let maxDist = 0;
  const candidatos = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y0 + y) * img.width + (x0 + x)) * 4;
      const dist = Math.hypot(img.data[p] - fundo[0], img.data[p + 1] - fundo[1], img.data[p + 2] - fundo[2]);
      if (dist > maxDist) maxDist = dist;
      candidatos.push({dist, r: img.data[p], g: img.data[p + 1], b: img.data[p + 2]});
    }
  }
  const fortes = candidatos.filter((c) => c.dist >= maxDist * 0.98);
  const tinta = fortes.length
    ? [
      Math.round(fortes.reduce((s, c) => s + c.r, 0) / fortes.length),
      Math.round(fortes.reduce((s, c) => s + c.g, 0) / fortes.length),
      Math.round(fortes.reduce((s, c) => s + c.b, 0) / fortes.length),
    ]
    : [0, 0, 0];
  return {fundo, tinta};
}

/** Esqueleto Zhang-Suen de uma máscara binária. */
function esqueletizar(mascara, w, h) {
  const m = mascara.slice();
  let mudou = true;
  const em = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]);
  while (mudou) {
    mudou = false;
    for (let passo = 0; passo < 2; passo++) {
      const apagar = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!m[y * w + x]) continue;
          const p2 = em(x, y - 1);
          const p3 = em(x + 1, y - 1);
          const p4 = em(x + 1, y);
          const p5 = em(x + 1, y + 1);
          const p6 = em(x, y + 1);
          const p7 = em(x - 1, y + 1);
          const p8 = em(x - 1, y);
          const p9 = em(x - 1, y - 1);
          const vizinhos = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (vizinhos < 2 || vizinhos > 6) continue;
          const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let transicoes = 0;
          for (let i = 0; i < 8; i++) if (seq[i] === 0 && seq[i + 1] === 1) transicoes++;
          if (transicoes !== 1) continue;
          if (passo === 0) {
            if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue;
          } else if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
          apagar.push(y * w + x);
        }
      }
      if (apagar.length) {
        mudou = true;
        for (const i of apagar) m[i] = 0;
      }
    }
  }
  return m;
}

/** Transformada de distância chamfer 3-4 (1 e √2) da máscara ao fundo. */
function distanciaAoFundo(mascara, w, h) {
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = mascara[i] ? 1e9 : 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mascara[i]) continue;
      if (x > 0) d[i] = Math.min(d[i], d[i - 1] + 1);
      if (y > 0) d[i] = Math.min(d[i], d[i - w] + 1);
      if (x > 0 && y > 0) d[i] = Math.min(d[i], d[i - w - 1] + Math.SQRT2);
      if (x < w - 1 && y > 0) d[i] = Math.min(d[i], d[i - w + 1] + Math.SQRT2);
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!mascara[i]) continue;
      if (x < w - 1) d[i] = Math.min(d[i], d[i + 1] + 1);
      if (y < h - 1) d[i] = Math.min(d[i], d[i + w] + 1);
      if (x < w - 1 && y < h - 1) d[i] = Math.min(d[i], d[i + w + 1] + Math.SQRT2);
      if (x > 0 && y < h - 1) d[i] = Math.min(d[i], d[i + w - 1] + Math.SQRT2);
    }
  }
  return d;
}

/** @param {InstanceType<typeof PNG>} img @param {number[]} rect @returns {any} */
function medirTraco(img, rect) {
  const x0 = Math.round(rect[0] * ESCALA) - 6;
  const y0 = Math.round((rect[1] + TITULO_CSS) * ESCALA) - 6;
  const w = LARGURA_RECORTE;
  const h = ALTURA_RECORTE;
  if (x0 < 0 || y0 < 0 || x0 + w > img.width || y0 + h > img.height) {
    throw new Error(`recorte fora do PNG: x0=${x0}, y0=${y0}, w=${w}, h=${h}, imagem=${img.width}×${img.height}`);
  }
  const {fundo, tinta} = coresDoRecorte(img, x0, y0, w, h);
  const dr = tinta[0] - fundo[0];
  const dg = tinta[1] - fundo[1];
  const db = tinta[2] - fundo[2];
  const dd = dr * dr + dg * dg + db * db;
  if (dd === 0) throw new Error(`cores de fundo e tinta iguais no recorte: fundo=${fundo}, tinta=${tinta}`);
  const mascara = new Uint8Array(w * h);
  let areaTinta = 0;
  let areaMascara = 0;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y0 + y) * img.width + (x0 + x)) * 4;
      const cobertura = Math.max(0, Math.min(1,
        ((img.data[p] - fundo[0]) * dr + (img.data[p + 1] - fundo[1]) * dg + (img.data[p + 2] - fundo[2]) * db) / dd));
      areaTinta += cobertura;
      if (cobertura >= 0.5) {
        mascara[y * w + x] = 1;
        areaMascara++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const esqueleto = esqueletizar(mascara, w, h);
  const dist = distanciaAoFundo(mascara, w, h);
  let esqueletoPx = 0;
  let somaDist = 0;
  for (let i = 0; i < w * h; i++) {
    if (!esqueleto[i]) continue;
    esqueletoPx++;
    somaDist += dist[i];
  }
  const larguraMedia = esqueletoPx > 0 ? (2 * somaDist) / esqueletoPx : 0;
  return {
    recorte: {x: x0, y: y0, w, h},
    cores: {fundo, tinta},
    areaTinta: Math.round(areaTinta * 10) / 10,
    areaMascara50: areaMascara,
    esqueletoPx,
    larguraMediaTraco: Math.round(larguraMedia * 1000) / 1000,
    caixaTinta: [minX, minY, maxX, maxY],
    pixels: Array.from({length: h}, (_, y) => Array.from({length: w}, (_, x) => {
      const p = ((y0 + y) * img.width + (x0 + x)) * 4;
      return [img.data[p], img.data[p + 1], img.data[p + 2]];
    })),
  };
}

/** @param {number[][][]} pixels @param {number} zoom @returns {InstanceType<typeof PNG>} */
function ampliar(pixels, zoom) {
  const h = pixels.length;
  const w = pixels[0].length;
  const out = new PNG({width: w * zoom, height: h * zoom});
  for (let y = 0; y < h * zoom; y++) {
    for (let x = 0; x < w * zoom; x++) {
      const cor = pixels[Math.floor(y / zoom)][Math.floor(x / zoom)];
      const p = (y * w * zoom + x) * 4;
      out.data[p] = cor[0];
      out.data[p + 1] = cor[1];
      out.data[p + 2] = cor[2];
      out.data[p + 3] = 255;
    }
  }
  return out;
}

mkdirSync(DIR_SAIDA, {recursive: true});
const relatorio = {fontes: FONTES.map((f) => `${f.rotulo}: ${f.dir}`), temas: /** @type {Record<string, any>} */ ({})};
for (const tema of TEMAS) {
  /** @type {Record<string, any>} */
  const porTema = {};
  /** @type {Array<InstanceType<typeof PNG>>} */
  const paineis = [];
  for (const fonte of FONTES) {
    const caminhoMedicao = join(fonte.dir, `medicao-${fonte.lado}-${tema}.json`);
    const caminhoPng = join(fonte.dir, `${fonte.lado}-mesa-${tema}.png`);
    if (!existsSync(caminhoMedicao) || !existsSync(caminhoPng)) {
      porTema[fonte.rotulo] = {ausente: caminhoPng};
      continue;
    }
    const medicao = JSON.parse(readFileSync(caminhoMedicao, 'utf8'));
    const rect = medicao?.dom?.constSpan?.rect;
    if (!Array.isArray(rect) || rect.length !== 4) throw new Error(`constSpan.rect ausente/inválido em ${caminhoMedicao}: ${JSON.stringify(rect)}`);
    const img = PNG.sync.read(readFileSync(caminhoPng));
    const res = medirTraco(img, rect);
    const {pixels, ...resumo} = res;
    porTema[fonte.rotulo] = resumo;
    const ampliado = ampliar(pixels, ZOOM);
    writeFileSync(join(DIR_SAIDA, `traco-${fonte.rotulo}-${tema}.png`), PNG.sync.write(ampliado));
    if (['fiel', 'porte-antes', 'porte-r1', 'porte-depois'].includes(fonte.rotulo)) paineis.push(ampliado);
  }
  if (paineis.length) {
    const espaco = 6 * ZOOM;
    const larguraTotal = paineis.reduce((s, p) => s + p.width, 0) + espaco * (paineis.length - 1);
    const altura = Math.max(...paineis.map((p) => p.height));
    const composto = new PNG({width: larguraTotal, height: altura});
    composto.data.fill(255);
    let x = 0;
    for (const painel of paineis) {
      PNG.bitblt(painel, composto, 0, 0, painel.width, painel.height, x, 0);
      x += painel.width + espaco;
    }
    writeFileSync(join(DIR_SAIDA, `traco-${tema}.png`), PNG.sync.write(composto));
  }
  relatorio.temas[tema] = porTema;
}

if (JSON_SAIDA) console.log(JSON.stringify(relatorio, null, 2));
else {
  console.log('método: área de tinta = soma da cobertura subpixel (projeção fundo→tinta); largura média = 2×distância chamfer média no esqueleto Zhang-Suen da máscara cobertura ≥ 0.5; px de dispositivo (DPR 2)');
  for (const tema of TEMAS) {
    console.log(`\n=== ${tema} ===`);
    for (const [rotulo, m] of Object.entries(relatorio.temas[tema])) {
      if (m.ausente) { console.log(`  ${rotulo}: ausente (${m.ausente})`); continue; }
      console.log(`  ${rotulo}: areaTinta=${m.areaTinta} px² areaMascara=${m.areaMascara50} esqueleto=${m.esqueletoPx}px larguraMediaTraco=${m.larguraMediaTraco}px caixaTinta=${JSON.stringify(m.caixaTinta)} cores=${JSON.stringify(m.cores)}`);
    }
  }
  console.log(`\nrecortes ampliados ${ZOOM}× em ${DIR_SAIDA}`);
}
