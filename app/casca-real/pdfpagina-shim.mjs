// @ts-check
/* Leitor de páginas de PDF para o tutor (B.11 fatia 12, DECISÃO nº 10):
   porta de `desk/pdf-page-glyphs.cjs`, `desk/pdf-page-view.cjs` e
   `desk/pdf-page-text.cjs` sobre pdf.js na própria janela (o mesmo caminho
   do indexador da fatia 3), com o render da página portado de
   `desk/pdf-render.html` quando há canvas. A autorização do caminho é do
   executor (resolver Rust, espelho de `pdf-read-path.cjs`); aqui só se abre
   o arquivo já autorizado. */

const MAX_PAGES_PDF = 10;
const MAX_IMAGE_PAGES_PDF = 3;
const MAX_CHARS_PER_PAGE_PDF = 12000;
const FIGURE_AREA_RATIO_PDF = 0.15;
const CUT_WORD_MARGIN_PDF = 200;
const CACHE_DOCS_PDF = 2;
const CACHE_PAGES_PDF = 24;
const MAX_IMAGE_CHARS_PDF = 1800000;
const READ_BUDGET_MS_PDF = 22000;
const FORMULA_PATHS_PDF = 100;
const FORMULA_TEXT_PDF = 250;
const FORMULA_MATH_GLYPHS_PDF = 8;
const PATH_OPS_PDF = new Set(['constructPath', 'stroke', 'fill', 'eoFill', 'fillStroke', 'eoFillStroke']);
const IDENTITY_PDF = [1, 0, 0, 1, 0, 0];
const LONG_EDGE_PDF = 1200;
const MIN_LONG_EDGE_PDF = 320;
const SHRINK_PDF = 0.8;
const MARK_COLOR_PDF = '#e00087';
const MARK_FILL_PDF = 'rgba(224, 0, 135, 0.35)';

const MATH_EXTENSION_FONT = /^(?:CMEX|LMMATHEXTENSION)\d*$/;
const MATH_FONTS = [
  /^(?:CMMIB?|CMSY|CMBSY|MSAM|MSBM|EUFM|EUSM|RSFS)\d*$/,
  /^LMMATH(?:(?:ITALIC|SYMBOLS)\d*)?$/,
  /^(?:LATINMODERNMATH|STIX[A-Z0-9]*MATH|CAMBRIAMATH|XITSMATH|TEXGYRE[A-Z]+MATH)$/,
];
const MIXED_SYMBOL_FONT = /^(?:SYMBOL(?:MT)?|MTEXTRA)$/;
const MATH_CHAR = /\p{Math}/u;
const GREEK_LETTER = /(?=\p{Script=Greek})\p{L}/u;
const OT1_SPACING_ACCENTS = '´`ˆ˜¨ˇ˘˙˚˝';
const OT1_COMBINING_ACCENTS = '\u0301\u0300\u0302\u0303\u0308\u030c\u0306\u0307\u030a\u030b';
const OT1_ACCENT_PAIR = new RegExp(`([${OT1_SPACING_ACCENTS}])(\\p{L})|(\\p{L})¸`, 'gu');

/** `describeReceived` fiel, para as mensagens de campo inválido. */
function valorRecebidoPdf(valor) {
  if (valor === null || valor === undefined) return String(valor);
  if (typeof valor === 'string') return /^[\x20-\x7E]*$/.test(valor) ? JSON.stringify(valor) : `string(${valor.length})`;
  if (['number', 'boolean', 'bigint'].includes(typeof valor)) return String(valor);
  if (typeof valor === 'function') return 'function';
  if (Array.isArray(valor)) return `array(${valor.length})`;
  if (typeof valor !== 'object') return typeof valor;
  const chaves = Object.keys(valor);
  return chaves.length ? `{${chaves.join(', ')}}` : '{}';
}

const invalidoPdf = (rotulo, valor, esperado) => `${rotulo} inválido: recebido ${valorRecebidoPdf(valor)}; esperado ${esperado}`;

/** @param {any} accent @param {any} [base] */
function acentoSobreBase(accent, base) {
  if (accent.hasEOL || !base?.str || accent.fontName !== base.fontName) return false;
  if (!accent.transform || !base.transform || !accent.width) return false;
  const [a, b, , , x, y] = accent.transform;
  const [, , , , nextX, nextY] = base.transform;
  const advance = Math.hypot(a, b);
  const dx = nextX - x;
  const dy = nextY - y;
  const along = (a * dx + b * dy) / advance;
  const rise = (b * dx - a * dy) / advance;
  if (Math.abs(rise) < advance * 0.1) return along >= 0 && along < accent.width;
  return accent.str === '`' && /^\p{Lu}/u.test(base.str)
    && rise > advance * 0.1 && rise < advance * 0.5
    && along >= -advance * 0.5 && along < accent.width;
}

/** Trechos da página em linhas, com a composição dos acentos OT1 (fiel). */
export function textoDaPaginaPdf(items) {
  const overlapOffsets = new Set();
  let offset = 0;
  const text = items.map((item, index) => {
    const run = item.str || '';
    if (/[`¸]$/.test(run) && acentoSobreBase(item, items[index + 1])) overlapOffsets.add(offset + run.length - 1);
    const chunk = item.hasEOL ? `${run}\n` : run;
    offset += chunk.length;
    return chunk;
  }).join('');
  const ordered = text.replace(/¸(\p{L})/gu, (pair, base, at) => (
    overlapOffsets.has(at) && /^\p{L}$/u.test(`${base}\u0327`.normalize('NFC')) ? `${base}¸` : pair
  ));
  const composed = ordered.replace(OT1_ACCENT_PAIR, (pair, accent, letter, cedillaBase, at) => {
    if (accent === '`' && !overlapOffsets.has(at)) return pair;
    const mark = accent ? OT1_COMBINING_ACCENTS[OT1_SPACING_ACCENTS.indexOf(accent)] : '\u0327';
    const composedLetter = `${letter || cedillaBase}${mark}`.normalize('NFC');
    return /^\p{L}$/u.test(composedLetter) ? composedLetter : pair;
  });
  return composed.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** @param {string} name */
function tipoFonteMatematica(name) {
  const family = name.replace(/^[A-Z]{6}\+/, '').replace(/[-,]Regular$/i, '').replace(/[\s-]/g, '').toUpperCase();
  if (MATH_EXTENSION_FONT.test(family)) return 'cmex';
  if (MIXED_SYMBOL_FONT.test(family)) return 'symbol';
  return MATH_FONTS.some((font) => font.test(family)) ? 'math' : '';
}

/** @param {string} char @param {string} kind */
function glifoMatematico(char, kind) {
  if (kind === 'cmex' || kind === 'math') return true;
  if (kind === 'symbol') return MATH_CHAR.test(char) || GREEK_LETTER.test(char);
  return (char.codePointAt(0) ?? 0) > 127 && MATH_CHAR.test(char) && !GREEK_LETTER.test(char);
}

/**
 * Conta glifos matemáticos pelo nome PDF da fonte ou por Unicode (fiel).
 * @param {any[]} items @param {any} [fonts]
 */
export function contagemGlifosMatematicos(items, fonts) {
  const kinds = new Map();
  let mathGlyphs = 0;
  let cmexGlyphs = 0;
  for (const {str, fontName} of items) {
    if (!str) continue;
    if (!kinds.has(fontName)) {
      const name = fontName && fonts?.has(fontName) ? fonts.get(fontName)?.name : '';
      kinds.set(fontName, tipoFonteMatematica(name || ''));
    }
    const kind = kinds.get(fontName);
    for (const char of str) {
      if (!/\S/u.test(char)) continue;
      if (kind === 'cmex') cmexGlyphs += 1;
      if (glifoMatematico(char, kind)) mathGlyphs += 1;
    }
  }
  return {mathGlyphs, cmexGlyphs};
}

/** Fração de 0 a 1 com o erro fiel (`fractionOf`). */
function fracaoPdf(rotulo, campo, valor) {
  const number = typeof valor === 'number' ? valor : Number(valor);
  if (!Number.isFinite(number) || number < 0 || number > 1) {
    throw Error(invalidoPdf(`${rotulo}.${campo}`, valor, 'número de 0 a 1'));
  }
  return number;
}

/** Retângulo em proporção da página, depois do giro (fiel). */
function retanguloPdf(rotulo, bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
    throw Error(invalidoPdf(rotulo, bruto, '{x, y, largura, altura} com números de 0 a 1'));
  }
  const rect = {
    x: fracaoPdf(rotulo, 'x', bruto.x), y: fracaoPdf(rotulo, 'y', bruto.y),
    largura: fracaoPdf(rotulo, 'largura', bruto.largura), altura: fracaoPdf(rotulo, 'altura', bruto.altura),
  };
  if (rect.largura === 0) throw Error(invalidoPdf(`${rotulo}.largura`, bruto.largura, 'número maior que 0 e até 1'));
  if (rect.altura === 0) throw Error(invalidoPdf(`${rotulo}.altura`, bruto.altura, 'número maior que 0 e até 1'));
  if (rect.x + rect.largura > 1 + 1e-9) throw Error(invalidoPdf(`${rotulo} (x + largura)`, rect.x + rect.largura, 'até 1'));
  if (rect.y + rect.altura > 1 + 1e-9) throw Error(invalidoPdf(`${rotulo} (y + altura)`, rect.y + rect.altura, 'até 1'));
  return rect;
}

const FORMAS_MARCA_PDF = ['circulo', 'seta', 'destaque'];

/** Normaliza girar/recorte/ampliar/marcas (fiel a `normalizePageView`). */
export function normalizarVisaoPaginaPdf({girar, recorte, ampliar, marcas, imagem} = {}) {
  const GIRAR = [90, 180, 270];
  const rotation = girar == null ? 0 : Number(girar);
  if (girar != null && !GIRAR.includes(rotation)) throw Error(invalidoPdf('girar', girar, '90, 180 ou 270'));
  const zoom = ampliar == null ? 1 : Number(ampliar);
  if (ampliar != null && (!Number.isFinite(zoom) || zoom < 1 || zoom > 3)) {
    throw Error(invalidoPdf('ampliar', ampliar, 'número de 1 a 3'));
  }
  const crop = recorte == null ? null : retanguloPdf('recorte', recorte);
  let marks = [];
  if (marcas != null) {
    if (!Array.isArray(marcas) || marcas.length === 0 || marcas.length > 8) {
      throw Error(invalidoPdf('marcas', marcas, 'lista de 1 a 8 marcas no formato {forma, x, y, largura, altura}'));
    }
    marks = marcas.map((bruta, indice) => {
      const rotulo = `marcas[${indice}]`;
      if (!bruta || typeof bruta !== 'object' || Array.isArray(bruta)) {
        throw Error(invalidoPdf(rotulo, bruta, '{forma, x, y, largura, altura} com números de 0 a 1'));
      }
      if (typeof bruta.forma !== 'string' || !FORMAS_MARCA_PDF.includes(bruta.forma)) {
        throw Error(invalidoPdf(`${rotulo}.forma`, bruta.forma, 'circulo, seta ou destaque'));
      }
      return {forma: bruta.forma, ...retanguloPdf(rotulo, bruta)};
    });
  }
  const visual = rotation !== 0 || crop !== null || zoom !== 1 || marks.length > 0;
  if (visual && imagem === 'nao') {
    throw Error('imagem "nao" não combina com girar, recorte, ampliar ou marcas: a imagem é o que se quer ver. Use imagem "sim" ou "auto".');
  }
  return {girar: rotation, recorte: crop, ampliar: zoom, marcas: marks, visual};
}

/** Corta o texto da página no teto, terminando numa palavra (fiel). */
export function cortarTextoPaginaPdf(text) {
  const total = text.length;
  if (total <= MAX_CHARS_PER_PAGE_PDF) return {text, truncated: false, total};
  let cut = text.slice(0, MAX_CHARS_PER_PAGE_PDF);
  const at = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'), cut.lastIndexOf('\t'));
  if (at >= MAX_CHARS_PER_PAGE_PDF - CUT_WORD_MARGIN_PDF) cut = cut.slice(0, at);
  return {text: cut.trimEnd(), truncated: true, total};
}

/** Intervalo pedido dentro do PDF e do teto por chamada (fiel). */
export function faixaPaginasPdf(first, last, total) {
  const start = Math.trunc(Number(first));
  if (!Number.isFinite(start) || start < 1 || start > total) {
    throw Error(`Página ${JSON.stringify(first)} fora do PDF; esperado de 1 a ${total}.`);
  }
  const wanted = Math.trunc(Number(last ?? start));
  const requestedLast = Number.isFinite(wanted) && wanted >= start ? wanted : start;
  return {
    first: start,
    last: Math.min(requestedLast, total, start + MAX_PAGES_PDF - 1),
    requestedLast,
  };
}

/** Classificação da página pelos totais (fiel a `kindFromCounts`). */
export function tipoPaginaPdf(text, imageRatio, paths, math) {
  const body = String(text || '').trim();
  if (!body) return 'scan';
  if (math && (math.cmexGlyphs > 0 || math.mathGlyphs >= FORMULA_MATH_GLYPHS_PDF)) return 'formula';
  if (imageRatio >= FIGURE_AREA_RATIO_PDF) return 'figure';
  if (paths > FORMULA_PATHS_PDF && body.length < FORMULA_TEXT_PDF) return 'formula';
  return 'text';
}

/** @param {any} pdfjs @returns {Map<number, string>} */
function opsPorNomePdf(pdfjs) {
  return new Map(Object.entries(pdfjs?.OPS || {}).map(([name, id]) => [id, name]));
}

/** Multiplica matrizes afins do `cm` (fiel). @param {number[]} left @param {number[]} right */
function multiplicarMatrizPdf(left, right) {
  return [
    left[0] * right[0] + left[2] * right[1],
    left[1] * right[0] + left[3] * right[1],
    left[0] * right[2] + left[2] * right[3],
    left[1] * right[2] + left[3] * right[3],
    left[0] * right[4] + left[2] * right[5] + left[4],
    left[1] * right[4] + left[3] * right[5] + left[5],
  ];
}

/** @param {number[]} matrix */
const areaMatrizPdf = (matrix) => Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]);

/** Fração da página coberta por imagens pelo CTM (fiel). */
function razaoAreaImagemPdf(byId, fnArray, argsArray, pageArea) {
  if (!(pageArea > 0)) return 0;
  let ctm = IDENTITY_PDF;
  /** @type {number[][]} */
  const stack = [];
  let area = 0;
  const count = fnArray?.length || 0;
  for (let index = 0; index < count; index += 1) {
    const name = byId.get(fnArray[index]) || '';
    const values = argsArray?.[index];
    switch (name) {
      case 'save': stack.push(ctm); break;
      case 'restore': ctm = stack.pop() || IDENTITY_PDF; break;
      case 'transform':
        if (values && typeof values.length === 'number' && values.length >= 6) ctm = multiplicarMatrizPdf(ctm, values);
        break;
      case 'paintFormXObjectBegin':
        stack.push(ctm);
        if (values?.[0] && typeof values[0].length === 'number' && values[0].length >= 6) ctm = multiplicarMatrizPdf(ctm, values[0]);
        break;
      case 'paintFormXObjectEnd': ctm = stack.pop() || IDENTITY_PDF; break;
      case 'paintImageXObject': case 'paintInlineImageXObject': case 'paintImageMaskXObject':
        area += areaMatrizPdf(ctm); break;
      case 'paintImageXObjectRepeat': {
        const scaleX = Number(values?.[1]) || 0;
        const scaleY = Number(values?.[2]) || 0;
        const positions = values?.[3];
        const placements = positions && typeof positions.length === 'number' ? positions.length / 2 : 0;
        area += areaMatrizPdf(ctm) * Math.abs(scaleX * scaleY) * placements;
        break;
      }
      case 'paintImageMaskXObjectRepeat': {
        const scaleX = Number(values?.[1]) || 0;
        const skewX = Number(values?.[2]) || 0;
        const skewY = Number(values?.[3]) || 0;
        const scaleY = Number(values?.[4]) || 0;
        const positions = values?.[5];
        const placements = positions && typeof positions.length === 'number' ? positions.length / 2 : 0;
        area += areaMatrizPdf(ctm) * Math.abs(scaleX * scaleY - skewX * skewY) * placements;
        break;
      }
      case 'paintInlineImageXObjectGroup': case 'paintImageMaskXObjectGroup': {
        const entries = values?.[0] && typeof values[0].length === 'number' ? values[0] : [];
        for (const entry of entries) {
          if (entry?.transform && typeof entry.transform.length === 'number' && entry.transform.length >= 6) {
            area += areaMatrizPdf(multiplicarMatrizPdf(ctm, entry.transform));
          }
        }
        break;
      }
      default: break;
    }
  }
  return area / pageArea;
}

/** @param {any} pdfPage */
function areaPaginaPdf(pdfPage) {
  const view = pdfPage.view;
  if (Array.isArray(view) && view.length === 4) {
    const area = Math.abs((Number(view[2]) - Number(view[0])) * (Number(view[3]) - Number(view[1])));
    if (Number.isFinite(area) && area > 0) return area;
  }
  try {
    const viewport = pdfPage.getViewport?.({scale: 1});
    const area = Number(viewport?.width) * Number(viewport?.height);
    if (Number.isFinite(area) && area > 0) return area;
  } catch { /* folha Carta abaixo */ }
  return 612 * 792;
}

/** Estatísticas da página pelos operadores (fiel a `pageStats`). */
function estatisticasPaginaPdf(pdfjs, operatorList, text, pageArea, math) {
  const byId = opsPorNomePdf(pdfjs);
  let paths = 0;
  for (const id of operatorList?.fnArray || []) {
    if (PATH_OPS_PDF.has(byId.get(id) || '')) paths += 1;
  }
  const imageRatio = razaoAreaImagemPdf(byId, operatorList?.fnArray, operatorList?.argsArray, pageArea);
  return {kind: tipoPaginaPdf(text, imageRatio, paths, math), imageRatio, paths};
}

const nomeBasePdf = (file) => String(file).split(/[\\/]/).pop() || String(file);

/**
 * Abre o PDF autorizado com o pdf.js injetado.
 * @param {any} pdfjs @param {string} file @param {(file: string) => Promise<Uint8Array>} lerBytes @param {Record<string, any>} urls @param {any} [worker] worker que os documentos do leitor dividem
 */
async function abrirDocumentoPdf(pdfjs, file, lerBytes, urls, worker) {
  let bytes;
  try {
    bytes = await lerBytes(file);
  } catch (error) {
    throw Error(`Não abri ${JSON.stringify(file)}: ${error instanceof Error ? error.message : String(error)}. Esperado: o arquivo ainda estar no disco.`);
  }
  const data = bytes instanceof Uint8Array && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes : new Uint8Array(bytes);
  const loading = pdfjs.getDocument({
    data, isEvalSupported: false, useSystemFonts: false, verbosity: 0,
    fontExtraProperties: true, ...urls, ...(worker ? {worker} : {}),
  });
  try {
    return {loading, doc: await loading.promise};
  } catch (error) {
    await loading.destroy?.().catch(() => {});
    throw Error(`Não li ${JSON.stringify(nomeBasePdf(file))}: ${error instanceof Error ? error.message : String(error)}. Esperado: um PDF que o leitor da Mesa consiga abrir.`);
  }
}

/** Texto, corte e classificação de uma página (só a inspeção fica no cache). */
async function inspecionarPaginaPdf({pdfjs, doc, number}) {
  const pdfPage = await doc.getPage(number);
  const content = await pdfPage.getTextContent();
  const cut = cortarTextoPaginaPdf(textoDaPaginaPdf(content.items));
  const page = {page: number, text: cut.text, kind: 'text', textLength: cut.total, textTruncated: cut.truncated, imageRatio: 0};
  try {
    const ops = await pdfPage.getOperatorList();
    const math = contagemGlifosMatematicos(content.items, pdfPage.commonObjs);
    const stats = estatisticasPaginaPdf(pdfjs, ops, page.text, areaPaginaPdf(pdfPage), math);
    page.kind = stats.kind;
    page.imageRatio = stats.imageRatio;
  } catch {
    page.kind = tipoPaginaPdf(page.text, 0, 0, contagemGlifosMatematicos(content.items));
  } finally {
    // O documento fica aberto entre leituras; as operações e imagens da página, não.
    pdfPage.cleanup?.();
  }
  return page;
}

/** Corre a promessa até o sinal abortar (fiel a `untilAborted`). */
function ateAbortarPdf(promise, signal, lateText) {
  if (signal.aborted) return Promise.reject(Error(lateText));
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(Error(lateText));
    signal.addEventListener('abort', onAbort, {once: true});
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** Anexa o PNG da página respeitando o teto de caracteres (fiel). */
async function anexarImagemPdf(page, file, entry, renderPage, view, signal) {
  const copy = {...page};
  const lateText = `a imagem da página ${copy.page} não ficou pronta a tempo; peça só essa página`;
  try {
    /* O desenho que passou do tempo ainda usa o documento: ele só pode ser
       fechado quando o desenho largar. */
    entry.pins += 1;
    const drawing = Promise.resolve().then(() => renderPage({file, page: copy.page, girar: view.girar, recorte: view.recorte, ampliar: view.ampliar, marcas: view.marcas}, {signal, doc: entry.doc}))
      .finally(() => { entry.pins -= 1; });
    const image = await ateAbortarPdf(drawing, signal, lateText);
    if (typeof image !== 'string' || !image) copy.imageError = 'a Mesa não devolveu a imagem';
    else if (image.length > MAX_IMAGE_CHARS_PDF) copy.imageError = `imagem com ${image.length} caracteres; o teto é ${MAX_IMAGE_CHARS_PDF}`;
    else copy.image = image;
  } catch (error) {
    copy.imageError = error instanceof Error ? error.message : String(error);
  }
  return copy;
}

/** `auto`/`sim`/`nao` com o visual forçando imagem (fiel). */
function querImagemPdf(page, mode, canRender, visual = false) {
  if (!canRender || mode === 'nao') return false;
  if (mode === 'sim' || visual) return true;
  return page.kind === 'scan' || page.kind === 'figure' || page.kind === 'formula';
}

/** As primeiras páginas com imagem entram; o teto corta o resto (fiel). */
function paginasComImagemPdf(inspected, wants) {
  let imageCount = 0;
  for (let index = 0; index < inspected.length; index += 1) {
    if (!wants(inspected[index])) continue;
    if (imageCount >= MAX_IMAGE_PAGES_PDF) return {included: inspected.slice(0, index), imageLimitHit: true};
    imageCount += 1;
  }
  return {included: inspected, imageLimitHit: false};
}

/** Recorte em pixels do canvas (fiel a `cropPixels` do render). */
function recortePixelsPdf(recorte, viewport) {
  if (!recorte) return null;
  const x = Math.max(0, Math.min(Math.floor(viewport.width * recorte.x), Math.ceil(viewport.width) - 1));
  const y = Math.max(0, Math.min(Math.floor(viewport.height * recorte.y), Math.ceil(viewport.height) - 1));
  return {
    x, y,
    width: Math.max(1, Math.min(Math.ceil(viewport.width) - x, Math.ceil(viewport.width * recorte.largura))),
    height: Math.max(1, Math.min(Math.ceil(viewport.height) - y, Math.ceil(viewport.height * recorte.altura))),
  };
}

/** @param {any} marca @param {any} viewport @param {any} crop */
function retanguloMarcaPdf(marca, viewport, crop) {
  const originX = crop ? crop.x : 0;
  const originY = crop ? crop.y : 0;
  return {
    x: viewport.width * marca.x - originX,
    y: viewport.height * marca.y - originY,
    width: viewport.width * marca.largura,
    height: viewport.height * marca.altura,
  };
}

/** A seta sai do canto superior esquerdo e aponta para o inferior direito. */
function setaMarcaPdf(ctx, rect) {
  const tailX = rect.x;
  const tailY = rect.y;
  const tipX = rect.x + rect.width;
  const tipY = rect.y + rect.height;
  const angle = Math.atan2(tipY - tailY, tipX - tailX);
  const head = Math.max(ctx.lineWidth * 3, Math.min(rect.width, rect.height) * 0.22);
  const spread = Math.PI / 7;
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.lineTo(tipX - Math.cos(angle) * head * 0.6, tipY - Math.sin(angle) * head * 0.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - Math.cos(angle + spread) * head, tipY - Math.sin(angle + spread) * head);
  ctx.lineTo(tipX - Math.cos(angle - spread) * head, tipY - Math.sin(angle - spread) * head);
  ctx.closePath();
  ctx.fill();
}

/** Desenha as marcas do tutor sobre o PNG (fiel a `drawMarks`). */
export function desenharMarcasPdf(ctx, marcas, viewport, crop) {
  if (!Array.isArray(marcas) || marcas.length === 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.clip();
  ctx.strokeStyle = MARK_COLOR_PDF;
  ctx.fillStyle = MARK_COLOR_PDF;
  ctx.lineWidth = Math.max(3, Math.min(8, Math.round(Math.min(ctx.canvas.width, ctx.canvas.height) * 0.006)));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const marca of marcas) {
    const rect = retanguloMarcaPdf(marca, viewport, crop);
    if (marca.forma === 'destaque') {
      ctx.fillStyle = MARK_FILL_PDF;
      ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
      ctx.fillStyle = MARK_COLOR_PDF;
      ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    } else if (marca.forma === 'circulo') {
      ctx.beginPath();
      ctx.ellipse(rect.x + rect.width / 2, rect.y + rect.height / 2, Math.max(0.5, rect.width / 2), Math.max(0.5, rect.height / 2), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (marca.forma === 'seta') {
      setaMarcaPdf(ctx, rect);
    }
  }
  ctx.restore();
}

/**
 * Renderiza a página em PNG base64 com giro/recorte/ampliação/marcas
 * (porta de `pdf-render.html`, canvas da própria janela).
 * @param {{doc: any}} entrada @param {number} pageNumber @param {{girar?: number, recorte?: any, ampliar?: number, marcas?: any[], signal?: AbortSignal}} [opcoes] `signal` para o desenho no meio
 */
export async function renderizarPaginaPdf({doc}, pageNumber, opcoes = {}) {
  const girar = Number(opcoes.girar) || 0;
  const ampliar = Number(opcoes.ampliar) || 1;
  const recorte = opcoes.recorte || null;
  const marcas = Array.isArray(opcoes.marcas) ? opcoes.marcas : [];
  let canvas = null;
  let page = null;
  try {
    page = await doc.getPage(pageNumber);
    const rotation = ((Number(page.rotate) || 0) + girar) % 360;
    const base = page.getViewport({scale: 1, rotation});
    const longEdge = Math.max(base.width, base.height) || 1;
    const viewport = page.getViewport({scale: (LONG_EDGE_PDF * ampliar) / longEdge, rotation});
    const crop = recortePixelsPdf(recorte, viewport);
    canvas = document.createElement('canvas');
    canvas.width = crop ? crop.width : Math.max(1, Math.ceil(viewport.width));
    canvas.height = crop ? crop.height : Math.max(1, Math.ceil(viewport.height));
    const ctx = canvas.getContext('2d', {alpha: false});
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const transform = crop ? [1, 0, 0, 1, -crop.x, -crop.y] : undefined;
    opcoes.signal?.throwIfAborted();
    const task = page.render({canvasContext: ctx, viewport, intent: 'display', ...(transform ? {transform} : {})});
    const parar = () => task.cancel?.();
    opcoes.signal?.addEventListener('abort', parar, {once: true});
    try { await task.promise; } finally { opcoes.signal?.removeEventListener('abort', parar); }
    desenharMarcasPdf(ctx, marcas, viewport, crop);
    return pngAteTetoPdf(canvas);
  } finally {
    page?.cleanup?.();
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
}

function pngDeCanvasPdf(canvas) {
  return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
}

function encolherCanvasPdf(canvas) {
  const next = document.createElement('canvas');
  next.width = Math.max(1, Math.floor(canvas.width * SHRINK_PDF));
  next.height = Math.max(1, Math.floor(canvas.height * SHRINK_PDF));
  const ctx = next.getContext('2d', {alpha: false});
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, next.width, next.height);
  ctx.drawImage(canvas, 0, 0, next.width, next.height);
  return next;
}

/** A imagem sai daqui quando cabe no teto (fiel a `pngUnderCap`). */
export function pngAteTetoPdf(canvas) {
  let current = canvas;
  let data = pngDeCanvasPdf(current);
  while (data.length > MAX_IMAGE_CHARS_PDF && Math.max(current.width, current.height) > MIN_LONG_EDGE_PDF) {
    const next = encolherCanvasPdf(current);
    if (current !== canvas) { current.width = 0; current.height = 0; }
    current = next;
    data = pngDeCanvasPdf(current);
  }
  if (current !== canvas) { current.width = 0; current.height = 0; }
  if (data.length > MAX_IMAGE_CHARS_PDF) throw Error(`imagem com ${data.length} caracteres; o teto é ${MAX_IMAGE_CHARS_PDF}`);
  return data;
}

/**
 * Leitor de páginas com pdf.js e render injetados (fiel a
 * `createPdfPageReader`, sem warm/count). O `renderPage` recebe em `doc` o
 * documento já aberto, e todos os documentos dividem um worker só.
 * @param {{carregarPdfjs: () => Promise<any>, lerBytes: (file: string) => Promise<Uint8Array>, statArquivo?: (file: string) => ({mtimeMs: number, size: number} | null), renderPage?: ((pedido: any, opcoes?: any) => Promise<string>) | null, urlsPdfjs?: Record<string, any>, readBudgetMs?: number}} deps
 */
export function criarLeitorPaginasPdf(deps) {
  const renderPage = typeof deps.renderPage === 'function' ? deps.renderPage : null;
  const readBudgetMs = deps.readBudgetMs ?? READ_BUDGET_MS_PDF;
  const urls = deps.urlsPdfjs || {};
  /** @type {Map<string, any>} */
  const docs = new Map();
  /** @type {Map<string, Promise<any>>} */
  const opening = new Map();
  /** @type {any} */
  let worker = null;

  /** O pdf.js não destrói junto com o documento um worker que recebeu pronto. */
  function workerDoLeitorPdf(pdfjs) {
    if (pdfjs.PDFWorker && (!worker || worker.destroyed)) {
      const criado = new pdfjs.PDFWorker({name: 'tutor-pdf'});
      worker = criado;
      /* O que não subiu não serve para o próximo PDF. */
      criado.promise?.catch(() => { if (worker === criado) worker = null; criado.destroy?.(); });
    }
    return worker;
  }

  function chaveCachePdf(file) {
    let stat = null;
    try { stat = deps.statArquivo?.(file) ?? null; } catch { /* openDocument diz o erro */ }
    return `${file}\0${Number(stat?.mtimeMs)}\0${Number(stat?.size)}`;
  }

  function despejarDocsPdf(keep) {
    while (docs.size > CACHE_DOCS_PDF) {
      const dropped = [...docs.values()].find((entry) => entry !== keep && entry.pins === 0);
      if (!dropped) return;
      docs.delete(dropped.key);
      Promise.resolve(dropped.loading.destroy?.()).catch(() => {});
    }
  }

  async function abrirPdf(file) {
    const key = chaveCachePdf(file);
    const hit = docs.get(key);
    if (hit) { docs.delete(key); docs.set(key, hit); hit.pins += 1; return hit; }
    const pending = opening.get(key);
    if (pending) { const hit2 = await pending; hit2.pins += 1; return hit2; }
    const job = (async () => {
      const pdfjs = await deps.carregarPdfjs();
      const opened = await abrirDocumentoPdf(pdfjs, file, deps.lerBytes, urls, workerDoLeitorPdf(pdfjs));
      const entry = {key, pdfjs, doc: opened.doc, loading: opened.loading, pages: new Map(), pins: 1};
      docs.set(key, entry);
      despejarDocsPdf(entry);
      return entry;
    })();
    opening.set(key, job);
    try { return await job; } finally { opening.delete(key); }
  }

  function paginaEmCachePdf(entry, number) {
    const cached = entry.pages.get(number);
    if (cached) return cached;
    const job = inspecionarPaginaPdf({pdfjs: entry.pdfjs, doc: entry.doc, number});
    entry.pages.set(number, job);
    job.catch(() => { if (entry.pages.get(number) === job) entry.pages.delete(number); });
    while (entry.pages.size > CACHE_PAGES_PDF) entry.pages.delete(entry.pages.keys().next().value);
    return job;
  }

  async function lerPaginasPdf(entry, {file, first, last, view, mode, signal}) {
    const total = entry.doc.numPages;
    const range = faixaPaginasPdf(first, last, total);
    const numbers = [];
    for (let number = range.first; number <= range.last; number += 1) numbers.push(number);
    const inspected = await Promise.all(numbers.map((number) => paginaEmCachePdf(entry, number)));
    const wants = (page) => querImagemPdf(page, mode, typeof renderPage === 'function', view.visual);
    const {included, imageLimitHit} = paginasComImagemPdf(inspected, wants);
    const pages = await Promise.all(included.map((page) => (wants(page) ? anexarImagemPdf(page, file, entry, renderPage, view, signal) : page)));
    const lastPage = pages.length ? pages[pages.length - 1].page : range.first;
    return {
      file: nomeBasePdf(file), total, requested: {first: range.first, last: range.requestedLast},
      pages, next: lastPage < total ? lastPage + 1 : null, imageLimitHit,
    };
  }

  async function ler(request) {
    const view = normalizarVisaoPaginaPdf({
      girar: request.girar, recorte: request.recorte, ampliar: request.ampliar,
      marcas: request.marcas, imagem: request.imagem,
    });
    const mode = request.imagem === 'sim' || request.imagem === 'nao' ? request.imagem : 'auto';
    const budget = new AbortController();
    const budgetTimer = setTimeout(() => budget.abort(), Math.max(0, readBudgetMs));
    let entry = null;
    try {
      entry = await abrirPdf(request.file);
      return await lerPaginasPdf(entry, {
        file: request.file, first: request.first, last: request.last, view, mode, signal: budget.signal,
      });
    } finally {
      clearTimeout(budgetTimer);
      if (entry) entry.pins -= 1;
    }
  }

  /** Quantas páginas o arquivo tem, do mesmo documento aberto que o `ler` usa. @param {string} file @returns {Promise<number>} */
  async function contar(file) {
    const entry = await abrirPdf(file);
    try { return entry.doc.numPages; } finally { entry.pins -= 1; }
  }

  return {ler, contar};
}
