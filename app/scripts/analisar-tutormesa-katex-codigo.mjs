// @ts-check
/* Prova complementar da mesa do tutor (critério do Duet 03:21):
   - mesmas caixas de linha/texto e mesmas quebras dentro de cada bloco
     KaTeX e de código, nos dois temas;
   - classificação do pixel diff do painel: quanto cai em vizinhança de
     glifo (tinta forte) e quais pixels ficam fora dela.
   Lê apenas os despejos e PNGs já capturados em
   capturas-tutor-mesa-correcao/depois (fiel×porte × claro×escuro), sem
   abrir app nem tocar em /Applications. Uso: node scripts/analisar-tutormesa-katex-codigo.mjs [--json] */

import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import pixelmatch from 'pixelmatch';
import {PNG} from 'pngjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const pastaArg = process.argv.indexOf('--dir');
const DIR = pastaArg >= 0 && process.argv[pastaArg + 1]
  ? join(process.cwd(), process.argv[pastaArg + 1])
  : join(RAIZ, 'capturas-tutor-mesa-correcao', 'depois');
const TEMAS = ['claro', 'escuro'];
const LADOS = ['fiel', 'porte'];
const ESCALA = 2; // PNG 2380×1526 para viewport 1190×763 (DPR 2)
const MATH = new Set([
  'math', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'munder', 'mover',
  'mfrac', 'msqrt', 'mtext', 'mspace', 'annotation', 'semantics',
]);

/** @typedef {{texto: string, rect: number[]}} Token */
/** @typedef {{tipo: string, indice: number, texto: string, caixa: number[], linhas: Token[][], tokens: Token[]}} Bloco */

/**
 * @param {any} ls
 * @returns {Map<number, number[]>}
 */
function indexarFilhos(ls) {
  /** @type {Map<number, number[]>} */
  const filhos = new Map();
  for (let i = 0; i < ls.length; i++) {
    const pai = ls[i][0];
    if (!filhos.has(pai)) filhos.set(pai, []);
    const lista = filhos.get(pai);
    if (lista) lista.push(i);
  }
  return filhos;
}

/**
 * @param {any} ls
 * @param {Map<number, number[]>} filhos
 * @param {number} raiz
 * @returns {number[]}
 */
function descendentes(ls, filhos, raiz) {
  const out = [];
  const pilha = [raiz];
  while (pilha.length > 0) {
    const i = pilha.pop();
    if (i === undefined) continue;
    out.push(i);
    const kids = filhos.get(i) ?? [];
    for (let k = kids.length - 1; k >= 0; k--) pilha.push(kids[k]);
  }
  return out;
}

/**
 * @param {string} lado
 * @param {string} tema
 */
function lerLado(lado, tema) {
  const d = JSON.parse(readFileSync(join(DIR, `${lado}-mesa-${tema}.json`), 'utf8'));
  const ls = d.linhas;
  const tags = d.tags;
  const filhos = indexarFilhos(ls);
  let resp = -1;
  for (let i = 0; i < ls.length; i++) {
    if (tags[ls[i][1]] === 'h2' && String(ls[i][3]).startsWith('Limite')) {
      let cur = ls[i][0];
      while (cur >= 0 && tags[ls[cur][1]] !== 'article') cur = ls[cur][0];
      resp = cur;
      break;
    }
  }
  if (resp < 0) throw new Error(`ERRO_SEM_RESPOSTA: ${lado}-${tema}`);
  return {ls, tags, filhos, resp};
}

/**
 * @param {any} ls
 * @param {any} tags
 * @param {Map<number, number[]>} filhos
 * @param {number} resp
 */
function extrairBlocos(ls, tags, filhos, resp) {
  const nos = descendentes(ls, filhos, resp);
  const noSet = new Set(nos);
  const mathNos = new Set();
  for (const i of nos) {
    if (MATH.has(tags[ls[i][1]])) {
      for (const z of descendentes(ls, filhos, i)) mathNos.add(z);
    }
  }
  const ehTextoVisivel = (/** @type {number} */ i) => {
    const l = ls[i];
    const tg = tags[l[1]];
    const r = l[5];
    return String(l[3] ?? '').trim().length > 0 && !MATH.has(tg)
      && !mathNos.has(i) && r[2] > 1 && r[3] > 1;
  };
  const token = (/** @type {number} */ i) => ({
    texto: String(ls[i][3]),
    rect: /** @type {number[]} */ (ls[i][5]),
  });
  const ancestrais = (/** @type {number} */ i) => {
    /** @type {Set<number>} */
    const s = new Set();
    let cur = i;
    while (cur >= 0 && noSet.has(cur)) {
      s.add(cur);
      cur = ls[cur][0];
    }
    return s;
  };
  const ehDescendenteDe = (/** @type {number} */ i, /** @type {number} */ anc) => {
    let cur = i;
    while (cur >= 0 && noSet.has(cur)) {
      if (cur === anc) return true;
      cur = ls[cur][0];
    }
    return false;
  };

  /** @type {Bloco[]} */
  const katex = [];
  /** @type {Set<number>} */
  const wrappersVistos = new Set();
  for (const i of nos) {
    if (tags[ls[i][1]] !== 'math') continue;
    let a = ls[i][0];
    while (a >= 0 && noSet.has(a)) {
      const kids = (filhos.get(a) ?? []).filter((k) => noSet.has(k));
      if (kids.length >= 2) break;
      a = ls[a][0];
    }
    if (wrappersVistos.has(a)) continue;
    wrappersVistos.add(a);
    const dentro = nos.filter((j) => ehDescendenteDe(j, a));
    const tokens = dentro.filter(ehTextoVisivel).map(token);
    const xs = tokens.map((t) => t.rect[0]);
    const ys = tokens.map((t) => t.rect[1]);
    const rights = tokens.map((t) => t.rect[0] + t.rect[2]);
    const bottoms = tokens.map((t) => t.rect[1] + t.rect[3]);
    const caixa = [
      Math.min(...xs), Math.min(...ys),
      Math.max(...rights) - Math.min(...xs), Math.max(...bottoms) - Math.min(...ys),
    ];
    katex.push({
      tipo: 'katex',
      indice: katex.length,
      texto: tokens.map((t) => t.texto).join(''),
      caixa,
      linhas: [tokens],
      tokens,
    });
  }

  /** @type {Bloco[]} */
  const pre = [];
  for (const i of nos) {
    if (tags[ls[i][1]] !== 'pre') continue;
    const dentro = descendentes(ls, filhos, i);
    const tokens = dentro.filter(ehTextoVisivel).map(token);
    /** @type {Map<number, Token[]>} */
    const porTopo = new Map();
    for (const t of tokens) {
      const topo = t.rect[1];
      if (!porTopo.has(topo)) porTopo.set(topo, []);
      const lista = porTopo.get(topo);
      if (lista) lista.push(t);
    }
    const linhas = [...porTopo.keys()].sort((a, b) => a - b).map((topo) => {
      const linha = porTopo.get(topo) ?? [];
      return linha.slice().sort((a, b) => a.rect[0] - b.rect[0]);
    });
    const xs = tokens.map((t) => t.rect[0]);
    const rights = tokens.map((t) => t.rect[0] + t.rect[2]);
    const ys = tokens.map((t) => t.rect[1]);
    const bottoms = tokens.map((t) => t.rect[1] + t.rect[3]);
    const caixa = [
      Math.min(...xs), Math.min(...ys),
      Math.max(...rights) - Math.min(...xs), Math.max(...bottoms) - Math.min(...ys),
    ];
    pre.push({
      tipo: 'pre',
      indice: pre.length,
      texto: linhas.map((l) => l.map((t) => t.texto).join(' ')).join('\n'),
      caixa,
      linhas,
      tokens,
    });
  }

  /** @type {Bloco[]} */
  const codeInline = [];
  for (const i of nos) {
    if (tags[ls[i][1]] !== 'code') continue;
    let dentroDePre = false;
    let cur = ls[i][0];
    while (cur >= 0 && noSet.has(cur)) {
      if (tags[ls[cur][1]] === 'pre') { dentroDePre = true; break; }
      cur = ls[cur][0];
    }
    if (dentroDePre) continue;
    if (!String(ls[i][3] ?? '').trim()) {
      const tokens = descendentes(ls, filhos, i).filter(ehTextoVisivel).map(token);
      codeInline.push({
        tipo: 'code-inline',
        indice: codeInline.length,
        texto: tokens.map((t) => t.texto).join(''),
        caixa: ls[i][5],
        linhas: [tokens],
        tokens,
      });
    } else {
      const tokens = [token(i)];
      codeInline.push({
        tipo: 'code-inline',
        indice: codeInline.length,
        texto: String(ls[i][3]),
        caixa: ls[i][5],
        linhas: [tokens],
        tokens,
      });
    }
  }

  return {katex, pre, codeInline, nos, resp};
}

/**
 * @param {number[]} a
 * @param {number[]} b
 */
function deltaCaixa(a, b) {
  return a.map((v, k) => Math.abs(v - b[k]));
}

/**
 * @param {Bloco[]} a
 * @param {Bloco[]} b
 */
function compararBlocos(a, b) {
  const resultado = {
    quantidadeFiel: a.length,
    quantidadePorte: b.length,
    linhasFiel: a.map((x) => x.linhas.length),
    linhasPorte: b.map((x) => x.linhas.length),
    textoIgual: a.length === b.length && a.every((x, k) => x.texto === b[k]?.texto),
    maxDeltaCaixa: [0, 0, 0, 0],
    maxDeltaToken: [0, 0, 0, 0],
    tokensQuantidadeIgual: true,
    tokensTextoIgual: true,
    detalhe: /** @type {any[]} */ ([]),
  };
  if (a.length !== b.length) return resultado;
  for (let k = 0; k < a.length; k++) {
    const x = a[k];
    const y = b[k];
    if (!x || !y) continue;
    const dc = deltaCaixa(x.caixa, y.caixa);
    for (let c = 0; c < 4; c++) {
      if ((dc[c] ?? 0) > (resultado.maxDeltaCaixa[c] ?? 0)) {
        resultado.maxDeltaCaixa[c] = dc[c] ?? 0;
      }
    }
    const linhasOk = x.linhas.length === y.linhas.length;
    if (x.tokens.length !== y.tokens.length) resultado.tokensQuantidadeIgual = false;
    if (!linhasOk || x.tokens.length !== y.tokens.length) {
      resultado.detalhe.push({bloco: k, erro: 'quantidade', fiel: x.tokens.length, porte: y.tokens.length});
      continue;
    }
    for (let t = 0; t < x.tokens.length; t++) {
      const tx = x.tokens[t];
      const ty = y.tokens[t];
      if (!tx || !ty) continue;
      if (tx.texto !== ty.texto) resultado.tokensTextoIgual = false;
      const dt = deltaCaixa(tx.rect, ty.rect);
      for (let c = 0; c < 4; c++) {
        if ((dt[c] ?? 0) > (resultado.maxDeltaToken[c] ?? 0)) {
          resultado.maxDeltaToken[c] = dt[c] ?? 0;
        }
      }
    }
    for (let l = 0; l < x.linhas.length; l++) {
      const lx = x.linhas[l] ?? [];
      const ly = y.linhas[l] ?? [];
      const sx = lx.map((t) => t.texto).join(' ');
      const sy = ly.map((t) => t.texto).join(' ');
      if (sx !== sy) resultado.detalhe.push({bloco: k, linha: l, fiel: sx, porte: sy});
      const uniao = (/** @type {Token[]} */ linha) => {
        const xs = linha.map((t) => t.rect[0]);
        const rights = linha.map((t) => t.rect[0] + t.rect[2]);
        const ys = linha.map((t) => t.rect[1]);
        const bottoms = linha.map((t) => t.rect[1] + t.rect[3]);
        return [
          Math.min(...xs), Math.min(...ys),
          Math.max(...rights) - Math.min(...xs), Math.max(...bottoms) - Math.min(...ys),
        ];
      };
      resultado.detalhe.push({
        bloco: k,
        linha: l,
        caixaFiel: uniao(lx),
        caixaPorte: uniao(ly),
        delta: deltaCaixa(uniao(lx), uniao(ly)),
      });
    }
  }
  return resultado;
}

/**
 * @param {string} tema
 */
function analisarPixels(tema) {
  const A = PNG.sync.read(readFileSync(join(DIR, `fiel-mesa-${tema}.png`)));
  const B = PNG.sync.read(readFileSync(join(DIR, `porte-mesa-${tema}.png`)));
  const W = A.width;
  const H = A.height;
  const mascara = new PNG({width: W, height: H});
  pixelmatch(A.data, B.data, mascara.data, W, H,
    {threshold: 0.1, includeAA: false, diffMask: true});
  const bg = tema === 'claro' ? [255, 255, 255] : [22, 22, 22];
  const tintaForte = (/** @type {InstanceType<typeof PNG>} */ img, /** @type {number} */ x, /** @type {number} */ y) => {
    const p = (y * W + x) * 4;
    const d = Math.max(
      Math.abs(img.data[p] - (bg[0] ?? 0)),
      Math.abs(img.data[p + 1] - (bg[1] ?? 0)),
      Math.abs(img.data[p + 2] - (bg[2] ?? 0)),
    );
    return d > 80;
  };
  // Região do markdown visível: x 812..1178, y 84..429 CSS (abaixo do
  // cabeçalho fixo de 40 px e acima da linha de hora/ações); DPR 2.
  const x0 = 812 * ESCALA;
  const x1 = 1178 * ESCALA;
  const y0 = 84 * ESCALA;
  const y1 = 429 * ESCALA;
  let total = 0;
  let pertoDeGlifo = 0;
  let foraDeGlifo = 0;
  /** @type {Map<number, number>} */
  const linhasFora = new Map();
  for (let y = y0; y < Math.min(y1, H); y++) {
    for (let x = x0; x < Math.min(x1, W); x++) {
      if (mascara.data[(y * W + x) * 4 + 3] === 0) continue;
      total++;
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
        linhasFora.set(y, (linhasFora.get(y) ?? 0) + 1);
      }
    }
  }
  return {
    largura: W,
    altura: H,
    total,
    pertoDeGlifo,
    foraDeGlifo,
    linhasForaDeGlifo: [...linhasFora.entries()].map(([y, n]) => ({
      yDevice: y,
      yCss: y / ESCALA,
      pixels: n,
    })),
  };
}

const json = process.argv.includes('--json');
const relatorio = {temas: /** @type {Record<string, any>} */ {}};
for (const tema of TEMAS) {
  const dados = /** @type {Record<string, any>} */ ({});
  /** @type {Record<string, any>} */
  const blocos = {};
  for (const lado of LADOS) {
    const lido = lerLado(lado, tema);
    dados[lado] = extrairBlocos(lido.ls, lido.tags, lido.filhos, lido.resp);
    blocos[lado] = dados[lado];
  }
  const fiel = blocos.fiel;
  const porte = blocos.porte;
  relatorio.temas[tema] = {
    katex: compararBlocos(fiel.katex, porte.katex),
    pre: compararBlocos(fiel.pre, porte.pre),
    codeInline: compararBlocos(fiel.codeInline, porte.codeInline),
    pixels: analisarPixels(tema),
  };
}

if (json) {
  console.log(JSON.stringify(relatorio, null, 2));
} else {
  for (const tema of TEMAS) {
    const r = relatorio.temas[tema];
    console.log(`=== ${tema} ===`);
    console.log(`KaTeX: ${r.katex.quantidadeFiel}/${r.katex.quantidadePorte} blocos; linhas ${JSON.stringify(r.katex.linhasFiel)}; textoIgual=${r.katex.textoIgual}; maxDeltaCaixa=${JSON.stringify(r.katex.maxDeltaCaixa)} maxDeltaToken=${JSON.stringify(r.katex.maxDeltaToken)}`);
    console.log(`Código inline: ${r.codeInline.quantidadeFiel}/${r.codeInline.quantidadePorte} blocos; textoIgual=${r.codeInline.textoIgual}; maxDeltaCaixa=${JSON.stringify(r.codeInline.maxDeltaCaixa)} maxDeltaToken=${JSON.stringify(r.codeInline.maxDeltaToken)}`);
    console.log(`Código pre: ${r.pre.quantidadeFiel}/${r.pre.quantidadePorte} blocos; linhas ${JSON.stringify(r.pre.linhasFiel)}; textoIgual=${r.pre.textoIgual}; maxDeltaCaixa=${JSON.stringify(r.pre.maxDeltaCaixa)} maxDeltaToken=${JSON.stringify(r.pre.maxDeltaToken)}`);
    console.log(`Pixels (markdown visível): total=${r.pixels.total} pertoDeGlifo=${r.pixels.pertoDeGlifo} foraDeGlifo=${r.pixels.foraDeGlifo} linhasFora=${JSON.stringify(r.pixels.linhasForaDeGlifo)}`);
  }
}
