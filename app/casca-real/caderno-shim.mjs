// @ts-check
/* `ler_caderno` do tutor (B.11 fatia 12, DECISÃO nº 10): porta de
   `desk/src/notebook-xopp.mjs` (extrator do `.xopp`), de
   `desk/src/extensions/summa-mcp/notebook-background.mjs` (lista branca do
   fundo) e do fluxo de `readNotebookPage` em `notebook-tool.mjs`. O gzip, o
   caminho real, o stat e o spawn do Xournal++ são dependências injetadas:
   na janela vêm de comandos Rust (`ler_xopp`, `casca_caminho_real`,
   `casca_stat_simples`, `casca_caderno_exportar`); em teste, de fakes.
   Caminhos são tratados como POSIX (o porte roda no macOS). */

export const NOTEBOOK_MAX_XML_BYTES_CADERNO = 32 * 1024 * 1024;
const NOTEBOOK_TEXT_LIMIT_CADERNO = 20000;

/** Mensagens fiéis `err.notebook.*` nos dois idiomas. */
const MSG_CADERNO = {
  'pt-BR': {
    badFormat: (r) => `formato não reconhecido: recebido ${r}; esperado um .xopp em gzip com XML Xournal`,
    badPage: (r) => `pagina inválido: recebido ${r}; esperado inteiro a partir de 1`,
    forbidden: (r) => `caminho fora da lista conhecida: recebido ${r}; esperado um .xopp autorizado pela Summa`,
    noImage: (_r, p) => `o Xournal++ não gerou a imagem da página ${p}; esperado um PNG após a exportação`,
    noPages: (r) => `nenhuma página encontrada: recebido ${r}; esperado um .xopp com ao menos uma página`,
    notFound: (r) => `arquivo não encontrado: recebido ${r}; esperado um .xopp existente`,
    pageMissing: (_r, p, t) => `página não existe: recebido ${p}; esperado entre 1 e ${t}`,
    tooLarge: (r) => `caderno grande demais: recebido ${r}; esperado um .xopp com no máximo 32 MB descomprimidos`,
    zip: (r) => `formato ZIP (.xoz) não suportado: recebido ${r}; esperado um .xopp em gzip com XML Xournal`,
    doctype: (r) => `caderno recusado: DOCTYPE ou ENTITY não suportados: recebido ${r}; esperado um .xopp sem declaração DOCTYPE/ENTITY`,
    readFailed: () => 'Não foi possível ler o caderno. Confira o caminho e tente de novo.',
  },
  en: {
    badFormat: (r) => `unrecognized format: received ${r}; expected a .xopp in gzip with XML Xournal`,
    badPage: (r) => `pagina invalid: received ${r}; expected an integer from 1`,
    forbidden: (r) => `path outside the known list: received ${r}; expected a .xopp Summa knows`,
    noImage: (_r, p) => `Xournal++ produced no image for page ${p}; expected a PNG after the export`,
    noPages: (r) => `no pages found: received ${r}; expected a .xopp with at least one page`,
    notFound: (r) => `file not found: received ${r}; expected an existing .xopp`,
    pageMissing: (_r, p, t) => `page does not exist: received ${p}; expected between 1 and ${t}`,
    tooLarge: (r) => `notebook too large: received ${r}; expected a .xopp with at most 32 MB uncompressed`,
    zip: (r) => `ZIP (.xoz) format not supported: received ${r}; expected a .xopp in gzip with XML Xournal`,
    doctype: (r) => `notebook refused: DOCTYPE or ENTITY not supported: received ${r}; expected a .xopp without DOCTYPE/ENTITY declaration`,
    readFailed: () => 'Could not read the notebook. Check the path and try again.',
  },
};

const baseCaderno = (p) => String(p || '').split('/').pop() || String(p || '');
const dirCaderno = (p) => {
  const texto = String(p || '');
  const corte = texto.lastIndexOf('/');
  return corte < 0 ? '.' : (corte === 0 ? '/' : texto.slice(0, corte));
};
const juntarCaderno = (dir, nome) => (String(nome).startsWith('/') ? String(nome) : `${String(dir).replace(/\/+$/, '')}/${nome}`);

/** Normaliza `.`/`..` como `path.posix.normalize`. */
function normalizarCaderno(entrada) {
  const absoluto = String(entrada).startsWith('/');
  const partes = [];
  for (const pedaco of String(entrada).split('/')) {
    if (!pedaco || pedaco === '.') continue;
    if (pedaco === '..') { if (partes.length && partes[partes.length - 1] !== '..') partes.pop(); else if (!absoluto) partes.push('..'); continue; }
    partes.push(pedaco);
  }
  const corpo = partes.join('/');
  return absoluto ? `/${corpo}` : (corpo || '.');
}

function cortarTextoCaderno(valor) {
  const texto = String(valor);
  return texto.length > NOTEBOOK_TEXT_LIMIT_CADERNO ? `${texto.slice(0, NOTEBOOK_TEXT_LIMIT_CADERNO)}…(cortado)` : texto;
}

function decodificarEntidadesCaderno(texto) {
  return String(texto).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number.parseInt(dec, 10))).replace(/&amp;/g, '&');
}

function atributoDeCaderno(attrs, nome) {
  for (const match of String(attrs).matchAll(/([A-Za-z_:][-A-Za-z0-9_.:]*)="([^"]*)"/g)) {
    if (match[1] === nome) return match[2];
  }
  return '';
}

/** Cada `<page>` na ordem (fiel a `pagesOfXml`). */
export function paginasDoXmlCaderno(xml) {
  const pages = [];
  const source = String(xml);
  let at = 0;
  while (true) {
    const start = source.indexOf('<page', at);
    if (start < 0) break;
    const next = source[start + 5];
    if (next !== ' ' && next !== '\t' && next !== '\n' && next !== '\r' && next !== '>' && next !== '/') { at = start + 5; continue; }
    const openEnd = source.indexOf('>', start);
    if (openEnd < 0) break;
    if (source[openEnd - 1] === '/') { at = openEnd + 1; continue; }
    const closeAt = source.indexOf('</page>', openEnd + 1);
    if (closeAt < 0) break;
    pages.push(source.slice(openEnd + 1, closeAt));
    at = closeAt + 7;
  }
  return pages;
}

/** Os `<text>` da página (fiel a `textsOf`). */
export function textosDoXmlCaderno(pageXml) {
  const texts = [];
  const source = String(pageXml);
  let at = 0;
  while (true) {
    const start = source.indexOf('<text', at);
    if (start < 0) break;
    const next = source[start + 5];
    if (next !== ' ' && next !== '\t' && next !== '\n' && next !== '\r' && next !== '>') { at = start + 5; continue; }
    const openEnd = source.indexOf('>', start);
    if (openEnd < 0) break;
    const closeAt = source.indexOf('</text>', openEnd + 1);
    if (closeAt < 0) break;
    const text = decodificarEntidadesCaderno(source.slice(openEnd + 1, closeAt)).trim();
    if (text) texts.push(cortarTextoCaderno(text));
    at = closeAt + 7;
  }
  return texts;
}

const BASE64_PAYLOAD_CADERNO = /^[A-Za-z0-9+/=\s]+$/;

/** LaTeX dos `<teximage>` (fiel a `latexOf`). */
export function latexDoXmlCaderno(pageXml) {
  const latex = [];
  const source = String(pageXml);
  const hasClose = source.includes('</teximage>');
  let at = 0;
  while (true) {
    const start = source.indexOf('<teximage', at);
    if (start < 0) break;
    const next = source[start + 9];
    if (next !== ' ' && next !== '\t' && next !== '\n' && next !== '\r' && next !== '>' && next !== '/') { at = start + 9; continue; }
    const openEnd = source.indexOf('>', start);
    if (openEnd < 0) break;
    const attrs = source.slice(start + 9, openEnd);
    const selfClosing = source[openEnd - 1] === '/';
    const fromAttr = atributoDeCaderno(attrs, 'text') || atributoDeCaderno(attrs, 'tex');
    let inner = '';
    let after = openEnd + 1;
    if (!selfClosing && !fromAttr && hasClose) {
      const closeAt = source.indexOf('</teximage>', openEnd + 1);
      if (closeAt >= 0) { inner = decodificarEntidadesCaderno(source.slice(openEnd + 1, closeAt)).trim(); after = closeAt + 10; }
    }
    const value = fromAttr ? decodificarEntidadesCaderno(fromAttr).trim() : (inner && !(inner.length > 60 && BASE64_PAYLOAD_CADERNO.test(inner)) ? inner : '');
    if (value) latex.push(cortarTextoCaderno(value));
    at = after;
  }
  return latex;
}

export function temDoctypeCaderno(xml) {
  return String(xml).includes('<!DOCTYPE') || String(xml).includes('<!ENTITY');
}

/* ---- Lista branca do fundo (notebook-background.mjs) ---- */

const FUNDO_BRANCO = '<background type="solid" color="#ffffffff" style="plain"/>';
const COR_VALIDA = /^#[0-9a-fA-F]{8}$/;
const ESTILO_VALIDO = /^[a-z]+$/;
const ehEspacoCaderno = (ch) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';

function decodificarValorCaderno(raw) {
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const amp = raw.indexOf('&', i);
    if (amp < 0) { out += raw.slice(i); break; }
    out += raw.slice(i, amp);
    const semi = raw.indexOf(';', amp + 1);
    if (semi < 0 || semi - amp > 12) return {value: '', suspect: true};
    const body = raw.slice(amp + 1, semi);
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const hex = body.slice(2);
      if (!/^[0-9a-fA-F]+$/.test(hex)) return {value: '', suspect: true};
      try { out += String.fromCodePoint(Number.parseInt(hex, 16)); } catch { return {value: '', suspect: true}; }
    } else if (body.startsWith('#')) {
      const dec = body.slice(1);
      if (!/^\d+$/.test(dec)) return {value: '', suspect: true};
      try { out += String.fromCodePoint(Number.parseInt(dec, 10)); } catch { return {value: '', suspect: true}; }
    } else if (body === 'quot') out += '"';
    else if (body === 'apos') out += "'";
    else if (body === 'amp') out += '&';
    else if (body === 'lt') out += '<';
    else if (body === 'gt') out += '>';
    else return {value: '', suspect: true};
    i = semi + 1;
  }
  return {value: out, suspect: false};
}

function analisarAtributosCaderno(attrsText) {
  const attrs = new Map();
  const n = attrsText.length;
  let i = 0;
  const skipSpace = () => { while (i < n && ehEspacoCaderno(attrsText[i])) i += 1; };
  while (true) {
    skipSpace();
    if (i >= n) break;
    if (attrsText[i] === '/') {
      i += 1;
      skipSpace();
      if (i >= n) break;
      return {attrs, suspect: true};
    }
    if (!/[A-Za-z_:]/.test(attrsText[i])) return {attrs, suspect: true};
    const nameStart = i;
    i += 1;
    while (i < n && /[-A-Za-z0-9_.:]/.test(attrsText[i])) i += 1;
    const name = attrsText.slice(nameStart, i);
    if (attrs.has(name)) return {attrs, suspect: true};
    skipSpace();
    if (i >= n || attrsText[i] !== '=') return {attrs, suspect: true};
    i += 1;
    skipSpace();
    if (i >= n) return {attrs, suspect: true};
    const quote = attrsText[i];
    if (quote !== '"' && quote !== "'") return {attrs, suspect: true};
    const close = attrsText.indexOf(quote, i + 1);
    if (close < 0) return {attrs, suspect: true};
    const decoded = decodificarValorCaderno(attrsText.slice(i + 1, close));
    if (decoded.suspect) return {attrs, suspect: true};
    attrs.set(name, decoded.value);
    i = close + 1;
  }
  return {attrs, suspect: false};
}

function fimDaTagCaderno(source, start) {
  let inQuote = null;
  for (let i = start + 11; i < source.length; i += 1) {
    const ch = source[i];
    if (inQuote) { if (ch === inQuote) inQuote = null; }
    else if (ch === '"' || ch === "'") inQuote = ch;
    else if (ch === '>') return i;
  }
  return -1;
}

const escaparAtributoCaderno = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function sobDiretorioCaderno(file, root) {
  const rawFile = String(file || '');
  const rawRoot = String(root || '');
  if (!rawFile || !rawRoot) return false;
  const fileNorm = normalizarCaderno(rawFile);
  let rootNorm = normalizarCaderno(rawRoot);
  while (rootNorm.length > 1 && rootNorm.endsWith('/')) rootNorm = rootNorm.slice(0, -1);
  return fileNorm === rootNorm || fileNorm.startsWith(rootNorm + '/');
}

function arquivoImediatoCaderno(file, dir) {
  return dirCaderno(normalizarCaderno(String(file || ''))) === normalizarCaderno(String(dir || ''));
}

function iniciosDePaginaCaderno(source) {
  const starts = [];
  let at = 0;
  while (true) {
    const start = source.indexOf('<page', at);
    if (start < 0) break;
    const next = source[start + 5];
    if (next !== ' ' && next !== '\t' && next !== '\n' && next !== '\r' && next !== '>' && next !== '/') { at = start + 5; continue; }
    const openEnd = source.indexOf('>', start);
    if (openEnd < 0) break;
    if (source[openEnd - 1] === '/') { at = openEnd + 1; continue; }
    starts.push(start);
    at = openEnd + 1;
  }
  return starts;
}

function indicePaginaCaderno(starts, offset) {
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= offset) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/**
 * Higieniza os fundos do XML (porta de `sanitizeBackgrounds`, com as
 * dependências de disco async do porte).
 * @param {string} xml
 * @param {{notebookPath: string, realpath: (p: string) => Promise<string | null>, pdfAuthorize?: (file: string) => Promise<string | null>, arquivoExiste: (p: string) => Promise<boolean>, statArquivo: (p: string) => Promise<{ehArquivo: boolean} | null>}} deps
 */
export async function higienizarFundosCaderno(xml, deps) {
  const source = String(xml);
  const notebookDir = dirCaderno(deps.notebookPath);
  const realDir = (await deps.realpath(notebookDir)) || notebookDir;
  const pageStarts = iniciosDePaginaCaderno(source);
  const totalPages = pageStarts.length;
  let ignored = false;
  let out = '';
  let at = 0;
  /** @type {Array<{source: string, filename: string}>} */
  const copies = [];

  const tagClone = (type, attrs, pageIdx) => {
    if (type !== 'pixmap') return {tag: FUNDO_BRANCO, ignored: true};
    const filename = attrs.get('filename');
    if (!filename || !/^\d+$/.test(filename)) return {tag: FUNDO_BRANCO, ignored: true};
    const index = Number(filename);
    if (!(index < totalPages && index < pageIdx)) return {tag: FUNDO_BRANCO, ignored: true};
    return {tag: `<background type="pixmap" domain="clone" filename="${filename}"/>`, ignored: false};
  };
  const tagSolida = (attrs) => {
    if (attrs.has('filename')) return {tag: FUNDO_BRANCO, ignored: true};
    const color = attrs.get('color') || '';
    const style = attrs.get('style') || '';
    if (COR_VALIDA.test(color) && ESTILO_VALIDO.test(style)) {
      return {tag: `<background type="solid" color="${color}" style="${style}"/>`, ignored: false};
    }
    return {tag: FUNDO_BRANCO, ignored: true};
  };
  const tagAbsoluta = async (type, attrs) => {
    const filename = attrs.get('filename');
    if (!filename) return {tag: FUNDO_BRANCO, ignored: true};
    const input = juntarCaderno(notebookDir, filename);
    const resolved = (await deps.realpath(input)) || normalizarCaderno(input);
    const allowed = type === 'pdf'
      ? (deps.pdfAuthorize ? String((await deps.pdfAuthorize(resolved)) || '') : '')
      : (arquivoImediatoCaderno(resolved, realDir) ? resolved : '');
    if (!allowed) return {tag: FUNDO_BRANCO, ignored: true};
    const esc = escaparAtributoCaderno(allowed);
    const pageno = attrs.get('pageno');
    const extra = type === 'pdf' && pageno !== undefined && /^\d+$/.test(pageno) ? ` pageno="${pageno}"` : '';
    return {tag: `<background type="${type}" domain="absolute" filename="${esc}"${extra}/>`, ignored: false};
  };
  const tagAnexa = async (type, attrs) => {
    const filename = attrs.get('filename');
    if (!filename) return {tag: FUNDO_BRANCO, ignored: true};
    if (filename.includes('/') || filename.includes('\\') || filename.includes('..') || filename === '.') {
      return {tag: FUNDO_BRANCO, ignored: true};
    }
    const sourcePath = `${deps.notebookPath}.${filename}`;
    if (!(await deps.arquivoExiste(sourcePath))) return {tag: FUNDO_BRANCO, ignored: true};
    const stat = await deps.statArquivo(sourcePath);
    if (!stat || !stat.ehArquivo) return {tag: FUNDO_BRANCO, ignored: true};
    const realSrc = await deps.realpath(sourcePath);
    if (!realSrc || !sobDiretorioCaderno(realSrc, realDir)) return {tag: FUNDO_BRANCO, ignored: true};
    const esc = escaparAtributoCaderno(filename);
    const pageno = attrs.get('pageno');
    const extra = type === 'pdf' && pageno !== undefined && /^\d+$/.test(pageno) ? ` pageno="${pageno}"` : '';
    return {tag: `<background type="${type}" domain="attach" filename="${esc}"${extra}/>`, ignored: false, copy: {source: sourcePath, filename}};
  };

  while (true) {
    const start = source.indexOf('<background', at);
    if (start < 0) { out += source.slice(at); break; }
    const next = source[start + 11];
    if (next !== ' ' && next !== '\t' && next !== '\n' && next !== '\r' && next !== '>' && next !== '/') {
      out += source.slice(at, start + 11);
      at = start + 11;
      continue;
    }
    const openEnd = fimDaTagCaderno(source, start);
    if (openEnd < 0) {
      out += source.slice(at, start);
      out += FUNDO_BRANCO;
      ignored = true;
      break;
    }
    const attrsText = source.slice(start + 11, openEnd);
    out += source.slice(at, start);
    const parsed = analisarAtributosCaderno(attrsText);
    let result;
    if (parsed.suspect) {
      result = {tag: FUNDO_BRANCO, ignored: true};
    } else {
      const type = parsed.attrs.get('type');
      if (type === 'solid') {
        result = tagSolida(parsed.attrs);
      } else if (type === 'pdf' || type === 'pixmap') {
        const domain = parsed.attrs.get('domain');
        if (domain === 'clone') result = tagClone(type, parsed.attrs, indicePaginaCaderno(pageStarts, start));
        else if (domain === 'absolute') result = await tagAbsoluta(type, parsed.attrs);
        else if (domain === 'attach') {
          result = await tagAnexa(type, parsed.attrs);
          if (result.copy) copies.push(result.copy);
        } else result = {tag: FUNDO_BRANCO, ignored: true};
      } else {
        result = {tag: FUNDO_BRANCO, ignored: true};
      }
    }
    if (result.ignored) ignored = true;
    out += result.tag;
    at = openEnd + 1;
  }
  return {xml: out, backgroundIgnored: ignored, attachCopies: copies};
}

/** PDF de fundo autorizado que não está no disco (fiel a `missingPdfOf`). */
export async function fundoPdfAusenteCaderno(pageXml, notebookDir, deps) {
  const source = String(pageXml);
  let at = 0;
  while (true) {
    const start = source.indexOf('<background', at);
    if (start < 0) return false;
    const next = source[start + 11];
    if (next !== ' ' && next !== '\t' && next !== '\n' && next !== '\r' && next !== '>' && next !== '/') { at = start + 11; continue; }
    const openEnd = source.indexOf('>', start);
    if (openEnd < 0) return false;
    const parsed = analisarAtributosCaderno(source.slice(start + 11, openEnd));
    if (parsed.suspect) { at = openEnd + 1; continue; }
    if (parsed.attrs.get('type') !== 'pdf') { at = openEnd + 1; continue; }
    const filename = parsed.attrs.get('filename');
    const domain = parsed.attrs.get('domain');
    if (filename && domain !== 'attach' && domain !== 'clone') {
      const input = juntarCaderno(notebookDir, filename);
      const resolved = (await deps.realpath(input)) || normalizarCaderno(input);
      if (!(deps.pdfAuthorize && (await deps.pdfAuthorize(resolved)))) { at = openEnd + 1; continue; }
      if (!(await deps.arquivoExiste(input))) return true;
    }
    at = openEnd + 1;
  }
}

/**
 * Lê uma página do `.xopp` conhecido (porta de `readNotebookPage`).
 * @param {{caminho?: unknown, pagina?: unknown}} args
 * @param {{conhecidos: () => string[], realpath: (p: string) => Promise<string | null>, lerBytes: (file: string) => Promise<Uint8Array>, gunzip: (bytes: Uint8Array) => Promise<string>, statArquivo: (p: string) => Promise<{tamanho: number, ehArquivo: boolean} | null>, arquivoExiste: (p: string) => Promise<boolean>, pdfAuthorize?: (file: string) => Promise<string | null>, exportarPagina: (pedido: {xml: string, file: string, pagina: number, anexos: Array<{source: string, filename: string}>}) => Promise<{png: string, backgroundIgnored?: boolean}>, idioma?: () => string}} deps
 */
export async function lerPaginaCaderno(args, deps) {
  const msg = MSG_CADERNO[deps.idioma?.() === 'en' ? 'en' : 'pt-BR'] || MSG_CADERNO['pt-BR'];
  const pagina = /** @type {number} */ (args?.pagina);
  if (!Number.isInteger(pagina) || pagina < 1) {
    throw Error(msg.badPage(JSON.stringify(pagina)));
  }
  const bruto = String(args?.caminho || '');
  const normalizado = (await deps.realpath(bruto)) || normalizarCaderno(bruto);
  const conhecidos = new Set(deps.conhecidos());
  if (!conhecidos.has(normalizado)) {
    throw Error(msg.forbidden(baseCaderno(bruto)));
  }
  const file = normalizado;
  const base = baseCaderno(file);
  const info = await deps.statArquivo(file).catch(() => null);
  if (info && typeof info.tamanho === 'number' && info.tamanho > NOTEBOOK_MAX_XML_BYTES_CADERNO) {
    throw Error(msg.tooLarge(base));
  }
  let bytes;
  try {
    bytes = await deps.lerBytes(file);
  } catch (erro) {
    const texto = String(erro instanceof Error ? erro.message : erro || '');
    if (texto.startsWith('ler_xopp: [zipUnsupported]')) throw Error(msg.zip(base));
    if (texto.startsWith('ler_xopp: [tooLarge]')) throw Error(msg.tooLarge(base));
    if (texto.startsWith('ler_xopp: [doctype]')) throw Error(msg.doctype(base));
    if (texto.startsWith('ler_xopp: [badFormat]')) throw Error(msg.badFormat(base));
    throw Error(msg.notFound(base));
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    throw Error(msg.zip(base));
  }
  let xml;
  try {
    xml = await deps.gunzip(bytes);
  } catch (erro) {
    const codigo = String(/** @type {any} */ (erro)?.code || '');
    if (codigo === 'TOO_LARGE' || codigo === 'ERR_BUFFER_TOO_LARGE' || codigo === 'ERR_OUT_OF_RANGE') {
      throw Error(msg.tooLarge(base));
    }
    throw Error(msg.badFormat(base));
  }
  if (temDoctypeCaderno(xml)) {
    throw Error(msg.doctype(base));
  }
  const pages = paginasDoXmlCaderno(xml);
  if (pages.length === 0) throw Error(msg.noPages(base));
  if (pagina > pages.length) throw Error(msg.pageMissing('', pagina, pages.length));
  const pageXml = pages[pagina - 1];
  /* A cópia exportada é relida e higienizada no host a partir de `file`; o
     renderer passa o XML cru só por compatibilidade de IPC. Refazer a
     higienização aqui esconderia o `backgroundIgnored` real calculado sobre a
     cópia canônica (achado MÉDIO da revisão S1-A+B+C). */
  let image;
  let backgroundIgnored = false;
  try {
    const exportado = await deps.exportarPagina({xml, file, pagina, anexos: []});
    if (!exportado || typeof exportado.png !== 'string') throw Error('retorno de exportação inválido');
    image = exportado.png;
    backgroundIgnored = exportado.backgroundIgnored === true;
  } catch (erro) {
    if (erro instanceof Error && /mesa-ler-caderno-erro:/.test(erro.message)) throw erro;
    throw Error(msg.readFailed());
  }
  const missingPdf = await fundoPdfAusenteCaderno(pageXml, dirCaderno(file), {
    realpath: deps.realpath,
    pdfAuthorize: deps.pdfAuthorize,
    arquivoExiste: deps.arquivoExiste,
  });
  return {
    file: base, page: pagina, total: pages.length,
    text: textosDoXmlCaderno(pageXml), latex: latexDoXmlCaderno(pageXml),
    missingPdf, backgroundIgnored, image,
  };
}

/** Descomprime gzip com o teto do caderno (DecompressionStream; para a janela). */
export async function descomprimirGzipCaderno(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  /** @type {Uint8Array[]} */
  const partes = [];
  let total = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    total += value.length;
    if (total > NOTEBOOK_MAX_XML_BYTES_CADERNO) {
      const erro = /** @type {Error & {code?: string}} */ (new Error('too large'));
      erro.code = 'TOO_LARGE';
      throw erro;
    }
    partes.push(value);
  }
  const tudo = new Uint8Array(total);
  let at = 0;
  for (const parte of partes) { tudo.set(parte, at); at += parte.length; }
  return new TextDecoder().decode(tudo);
}
