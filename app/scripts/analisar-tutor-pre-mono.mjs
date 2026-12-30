// @ts-check
/* Análise do par da mesa do tutor para a fatia tutor-pre-mono:
   lê os despejos estruturais, as medições de fonte/linha/KaTeX e os PNGs
   já capturados (sem abrir app) e resume:
   - falhas estruturais no escopo da mesa e decomposição por causa
     (KaTeX MathML oculto, código/pre, outros);
   - medidas por motor e tema (família mono resolvida/carregada,
     font-size, line-height computado e usado, padding/borda/margem de
     pre/code, métrica dos glifos KaTeX);
   - diff de pixels da região do markdown visível, separando pixels
     perto de tinta de glifo (vizinhança de 2 px de dispositivo = 1 px
     CSS) dos que ficam fora.
   Uso: node scripts/analisar-tutor-pre-mono.mjs [--dir <pasta>] [--json] */
import {readFileSync, existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import pixelmatch from 'pixelmatch';
import {PNG} from 'pngjs';

import {
  compararEstruturas, expandirDespejo, filtrarEscopo, normalizarColecao,
} from './estrutural.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const pastaArg = args.indexOf('--dir');
const DIR = pastaArg >= 0 && args[pastaArg + 1]
  ? join(process.cwd(), args[pastaArg + 1])
  : join(RAIZ, 'capturas-tutor-pre-mono', 'depois');
const JSON_SAIDA = args.includes('--json');
const TEMAS = ['claro', 'escuro'];
const ESCALA = 2;
const ESCOPO_PADRAO = 'body>main:nth-of-type(1)>aside:nth-of-type(1)>section:nth-of-type(1)';
const ESCOPO = process.env.ESTRUTURA_ESCOPO || ESCOPO_PADRAO;
const MATHML = new Set([
  'math', 'mrow', 'semantics', 'annotation', 'mi', 'mo', 'mn', 'ms', 'mtext',
  'mspace', 'msup', 'msub', 'msubsup', 'munder', 'mover', 'munderover', 'mfrac',
  'msqrt', 'mroot', 'mstyle', 'mpadded', 'mphantom', 'menclose', 'mtable', 'mtr', 'mtd',
]);

/**
 * @param {Record<string, unknown>} linha
 * @returns {string[]}
 */
function tagsDoCaminho(linha) {
  return String(linha.caminho || '').split('>').map((parte) => parte.replace(/:nth-of-type\(\d+\)/, ''));
}

/**
 * @param {string} falha
 * @returns {{tipo: string, caminho: string, detalhe: string}}
 */
function decomporFalha(falha) {
  const corte = falha.indexOf(' ');
  const tipo = corte < 0 ? falha : falha.slice(0, corte);
  const resto = corte < 0 ? '' : falha.slice(corte + 1);
  const doisPontos = resto.indexOf(': ');
  const caminho = (doisPontos < 0 ? resto : resto.slice(0, doisPontos)).split(' ')[0] || '';
  return {tipo, caminho, detalhe: doisPontos < 0 ? resto : resto.slice(doisPontos + 2)};
}

/**
 * @param {string[]} falhas
 */
function resumirFalhas(falhas) {
  /** @type {Record<string, number>} */
  const tipos = {};
  /** @type {Record<string, number>} */
  const causas = {};
  /** @type {Array<{tipo: string, causa: string, linha: string}>} */
  const itens = [];
  for (const falha of falhas) {
    const {tipo, caminho, detalhe} = decomporFalha(falha);
    tipos[tipo] = (tipos[tipo] || 0) + 1;
    const tags = tagsDoCaminho({caminho});
    const tagAlvo = tags[tags.length - 1] || '';
    let causa = 'outros';
    if (MATHML.has(tagAlvo) || tags.some((t) => MATHML.has(t))) causa = 'katex-mathml';
    else if (tags.includes('pre') || tags.includes('code')) causa = 'codigo-pre';
    else if (tipo === 'ESTILO' && /^font-size:/.test(detalhe)) causa = 'estilo-font-size';
    else if (tipo === 'ESTILO' && /^display:/.test(detalhe)) causa = 'estilo-display';
    else if (tipo === 'FALTA-NO-PORTE') causa = 'falta';
    else if (tipo === 'SOBRA-NO-PORTE') causa = 'sobra';
    else causa = `outros:${tipo}`;
    causas[causa] = (causas[causa] || 0) + 1;
    itens.push({tipo, causa, linha: falha});
  }
  return {total: falhas.length, tipos, causas, itens};
}

/**
 * @param {string} tema
 */
function analisarEstrutura(tema) {
  const fiel = JSON.parse(readFileSync(join(DIR, `fiel-mesa-${tema}.json`), 'utf8'));
  const porte = JSON.parse(readFileSync(join(DIR, `porte-mesa-${tema}.json`), 'utf8'));
  const escopoFiel = filtrarEscopo(normalizarColecao(fiel, []), ESCOPO);
  const escopoPorte = filtrarEscopo(normalizarColecao(porte, []), ESCOPO);
  const cheio = compararEstruturas(normalizarColecao(fiel, []), normalizarColecao(porte, []));
  const escopo = compararEstruturas(escopoFiel, escopoPorte);
  return {
    linhas: {
      fiel: expandirDespejo(fiel).linhas.length,
      porte: expandirDespejo(porte).linhas.length,
    },
    escopo: resumirFalhas(escopo.falhas),
    cheio: resumirFalhas(cheio.falhas),
    avisosEscopo: escopo.avisos.length,
    avisosCheio: cheio.avisos.length,
  };
}

/**
 * @param {any} m
 * @returns {any}
 */
function resumirMedicao(m) {
  if (!m) return null;
  const fontes = m.fontes || {};
  const fila = (/** @type {RegExp} */ re) => (fontes.carregadas || []).filter((x) => re.test(x));
  const dom = m.dom || null;
  const pre = dom?.pre || null;
  const tops = [];
  for (const r of dom?.preTexto || []) {
    const y = Math.round(r[1] * 1000) / 1000;
    if (!tops.some((t) => Math.abs(t - y) < 0.01)) tops.push(y);
  }
  tops.sort((a, b) => a - b);
  const passoLinhasPre = tops.length >= 2 ? Math.round((tops[1] - tops[0]) * 10000) / 10000 : null;
  const raizKatex = (k) => k ? {
    rect: k.rect,
    display: k.display,
    fontSize: k.fontSizeRaiz || k.fontSize,
    lineHeight: k.lineHeightRaiz || k.lineHeight,
    mathml: k.mathml ? {rect: k.mathml.rect, position: k.mathml.position, clipPath: k.mathml.clipPath} : null,
    math: k.math ? {rect: k.math.rect, display: k.math.display} : null,
    html: k.html ? {rect: k.html.rect} : null,
    folhas: (k.folhas || []).slice(0, 8).map((f) => `${f.texto}:${f.rect.map((v) => Math.round(v * 100) / 100).join(',')}:${f.fontFamily.split(',')[0]}:${f.fontSize}`),
  } : null;
  const blocos = (dom?.blocos || []).filter((b) => ['li', 'ul', 'p', 'div', 'pre', 'code', 'h2'].includes(b.tag));
  return {
    fontesStatus: fontes.status,
    plexMono: fontes.plexMono,
    plexSans: fontes.plexSans,
    katexCarregadas: (fontes.katex || []).filter((x) => x.endsWith('|loaded')),
    katexChecagem: fontes.check ? {
      mono400: fontes.check.plexMono400, mono500: fontes.check.plexMono500,
      mono600: fontes.check.plexMono600, katexMain: fontes.check.katexMain,
      katexMath: fontes.check.katexMath,
    } : null,
    canvas: {
      pilhaMonoConst: m.canvas?.pilhaMono?.const,
      plexMono400Const: m.canvas?.plexMono400?.const,
      plexMono500Const: m.canvas?.plexMono500?.const,
      plexMono600Const: m.canvas?.plexMono600?.const,
      menloConst: m.canvas?.menlo?.const,
      monoPadraoConst: m.canvas?.monoPadrao?.const,
      katexMainLim: m.canvas?.katexMain?.lim,
      katexMathX: m.canvas?.katexMath?.x,
      serifLim: m.canvas?.serif?.lim,
      timesLim: m.canvas?.times?.lim,
    },
    sondas: Object.fromEntries(Object.entries(m.sondas || {}).map(([k, v]) => {
      const valor = /** @type {any} */ (v);
      return [k, {rect: valor.rect, lineHeight: valor.lineHeight}];
    })),
    pre: pre ? {
      rect: pre.rect, fontFamily: pre.fontFamily, fontSize: pre.fontSize,
      lineHeight: pre.lineHeight, padding: pre.padding, border: pre.border, margin: pre.margin,
    } : null,
    preLinhas: {
      topsY: tops,
      passo: passoLinhasPre,
      primeiroTextoY: dom?.preTexto?.[0]?.[1] ?? null,
      alturaTexto: dom?.preTexto?.[0]?.[3] ?? null,
      codePre: dom?.codePre ? {rect: dom.codePre.rect, fontFamily: dom.codePre.fontFamily, fontSize: dom.codePre.fontSize, lineHeight: dom.codePre.lineHeight, padding: dom.codePre.padding, border: dom.codePre.border, margin: dom.codePre.margin} : null,
    },
    constSpan: dom?.constSpan ? {
      rect: dom.constSpan.rect, fontFamily: dom.constSpan.fontFamily,
      fontWeight: dom.constSpan.fontWeight, fontSize: dom.constSpan.fontSize,
      lineHeight: dom.constSpan.lineHeight, fontSynthesis: dom.constSpan.fontSynthesis,
    } : null,
    codeInline: (dom?.codeInline || []).map((c) => ({texto: c.texto, rect: c.rect, fontSize: c.fontSize, lineHeight: c.lineHeight})),
    blocos: blocos.map((b) => ({tag: b.tag, classe: b.classe, texto: b.texto, rect: b.rect, lineHeight: b.lineHeight})),
    katex: (m.katex || []).map(raizKatex),
  };
}

/**
 * @param {string} tema
 */
function analisarPixels(tema) {
  const caminhoFiel = join(DIR, `fiel-mesa-${tema}.png`);
  const caminhoPorte = join(DIR, `porte-mesa-${tema}.png`);
  if (!existsSync(caminhoFiel) || !existsSync(caminhoPorte)) return null;
  const A = PNG.sync.read(readFileSync(caminhoFiel));
  const B = PNG.sync.read(readFileSync(caminhoPorte));
  const W = A.width;
  const H = A.height;
  const mascara = new PNG({width: W, height: H});
  pixelmatch(A.data, B.data, mascara.data, W, H, {threshold: 0.1, includeAA: false, diffMask: true});
  const bg = tema === 'claro' ? [255, 255, 255] : [22, 22, 22];
  const tintaForte = (/** @type {InstanceType<typeof PNG>} */ img, /** @type {number} */ x, /** @type {number} */ y) => {
    const p = (y * W + x) * 4;
    const d = Math.max(
      Math.abs(img.data[p] - bg[0]), Math.abs(img.data[p + 1] - bg[1]), Math.abs(img.data[p + 2] - bg[2]),
    );
    return d > 80;
  };
  /* O PNG da janela (2380×1526 = 1190×763 @2x) inclui a barra de título
     de 32 px CSS sobre o viewport de 731 px (body rect do despejo); a
     região do markdown visível em coordenadas do DOM (x 812..1178,
     y 84..432 — abaixo do cabeçalho da mesa, até o fim do bloco de
     código, antes da hora/ações em y≈440) vira device somando 32 CSS. */
  const x0 = 812 * ESCALA;
  const x1 = 1178 * ESCALA;
  const y0 = (84 + 32) * ESCALA;
  const y1 = (432 + 32) * ESCALA;
  let totalRegiao = 0;
  let pertoDeGlifo = 0;
  let foraDeGlifo = 0;
  let totalJanela = 0;
  let forcaMaximaFora = 0;
  /** @type {Map<number, number>} */
  const linhasFora = new Map();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (mascara.data[(y * W + x) * 4 + 3] === 0) continue;
      totalJanela++;
      if (x < x0 || x >= Math.min(x1, W) || y < y0 || y >= Math.min(y1, H)) continue;
      totalRegiao++;
      let tinta = false;
      for (let dy = -2; dy <= 2 && !tinta; dy++) {
        for (let dx = -2; dx <= 2 && !tinta; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          if (tintaForte(A, xx, yy) || tintaForte(B, xx, yy)) tinta = true;
        }
      }
      if (tinta) pertoDeGlifo++;
      else {
        foraDeGlifo++;
        linhasFora.set(y, (linhasFora.get(y) || 0) + 1);
        const forca = Math.max(
          Math.abs(A.data[(y * W + x) * 4] - B.data[(y * W + x) * 4]),
          Math.abs(A.data[(y * W + x) * 4 + 1] - B.data[(y * W + x) * 4 + 1]),
          Math.abs(A.data[(y * W + x) * 4 + 2] - B.data[(y * W + x) * 4 + 2]),
        );
        if (forca > forcaMaximaFora) forcaMaximaFora = forca;
      }
    }
  }
  return {
    largura: W, altura: H,
    totalJanela, totalRegiao, pertoDeGlifo, foraDeGlifo, forcaMaximaFora,
    linhasForaDeGlifo: [...linhasFora.entries()].map(([y, n]) => ({yDevice: y, yCss: y / ESCALA, pixels: n})),
  };
}

const relatorio = {dir: DIR, escopo: ESCOPO, temas: /** @type {Record<string, any>} */ ({})};
for (const tema of TEMAS) {
  const medicaoFiel = existsSync(join(DIR, `medicao-fiel-${tema}.json`))
    ? JSON.parse(readFileSync(join(DIR, `medicao-fiel-${tema}.json`), 'utf8')) : null;
  const medicaoPorte = existsSync(join(DIR, `medicao-porte-${tema}.json`))
    ? JSON.parse(readFileSync(join(DIR, `medicao-porte-${tema}.json`), 'utf8')) : null;
  relatorio.temas[tema] = {
    estrutura: analisarEstrutura(tema),
    medicao: {fiel: resumirMedicao(medicaoFiel), porte: resumirMedicao(medicaoPorte)},
    pixels: analisarPixels(tema),
  };
}

if (JSON_SAIDA) {
  console.log(JSON.stringify(relatorio, null, 2));
} else {
  console.log(`pasta: ${relatorio.dir}`);
  console.log(`escopo: ${relatorio.escopo}`);
  for (const tema of TEMAS) {
    const r = relatorio.temas[tema];
    const e = r.estrutura;
    console.log(`\n=== ${tema} ===`);
    console.log(`estrutural: linhas fiel=${e.linhas.fiel} porte=${e.linhas.porte}; escopo falhas=${e.escopo.total} tipos=${JSON.stringify(e.escopo.tipos)} causas=${JSON.stringify(e.escopo.causas)}; janela cheia=${e.cheio.total}`);
    for (const item of e.escopo.itens) console.log(`  ${item.tipo} [${item.causa}] ${item.linha.slice(0, 260)}`);
    for (const lado of /** @type {const} */ (['fiel', 'porte'])) {
      const m = r.medicao[lado];
      if (!m) { console.log(`  medição ${lado}: ausente`); continue; }
      console.log(`  [${lado}] fontes plexMono=${JSON.stringify(m.plexMono)} katex=${JSON.stringify(m.katexCarregadas)} check=${JSON.stringify(m.katexChecagem)}`);
      console.log(`  [${lado}] canvas mono400=${JSON.stringify(m.canvas.plexMono400Const && {w: m.canvas.plexMono400Const.largura})} mono600=${JSON.stringify(m.canvas.plexMono600Const && {w: m.canvas.plexMono600Const.largura})} menlo=${JSON.stringify(m.canvas.menloConst && {w: m.canvas.menloConst.largura})} katexMainLim=${JSON.stringify(m.canvas.katexMainLim && {w: m.canvas.katexMainLim.largura})} katexMathX=${JSON.stringify(m.canvas.katexMathX && {w: m.canvas.katexMathX.largura})}`);
      console.log(`  [${lado}] sondas width mono400=${m.sondas.mono400?.rect?.[2]} mono600=${m.sondas.mono600?.rect?.[2]} mono600SemSintese=${m.sondas.mono600SemSintese?.rect?.[2]} alturas=${m.sondas.mono400?.rect?.[3]}/${m.sondas.mono600?.rect?.[3]}`);
      console.log(`  [${lado}] pre rect=${JSON.stringify(m.pre?.rect)} ff=${m.pre?.fontFamily} fs=${m.pre?.fontSize} lh=${m.pre?.lineHeight} pad=${JSON.stringify(m.pre?.padding)} bd=${JSON.stringify(m.pre?.border)} mg=${JSON.stringify(m.pre?.margin)}`);
      console.log(`  [${lado}] pre linhas tops=${JSON.stringify(m.preLinhas.topsY)} passo=${m.preLinhas.passo} codePre=${JSON.stringify(m.preLinhas.codePre?.rect)} lh=${m.preLinhas.codePre?.lineHeight}`);
      console.log(`  [${lado}] const=${JSON.stringify(m.constSpan)} codeInline=${JSON.stringify(m.codeInline.map((c) => c.rect))}`);
      console.log(`  [${lado}] blocos=${m.blocos.filter((b) => ['li', 'ul', 'pre', 'div'].includes(b.tag)).map((b) => `${b.tag}:${JSON.stringify(b.rect)}`).join(' ')}`);
      for (const k of m.katex.slice(0, 3)) console.log(`  [${lado}] katex#${k.rect ? '' : ''} root=${JSON.stringify(k.rect)} lh=${k.lineHeight} mathml=${JSON.stringify(k.mathml?.rect)} math=${JSON.stringify(k.math)} html=${JSON.stringify(k.html?.rect)} folhas=${k.folhas.slice(0, 4).join(' | ')}`);
    }
    if (r.pixels) {
      console.log(`  pixels: região markdown total=${r.pixels.totalRegiao} pertoDeGlifo=${r.pixels.pertoDeGlifo} foraDeGlifo=${r.pixels.foraDeGlifo} forcaMaximaFora=${r.pixels.forcaMaximaFora} linhasFora=${JSON.stringify(r.pixels.linhasForaDeGlifo)}; janela=${r.pixels.totalJanela}`);
    }
  }
}
