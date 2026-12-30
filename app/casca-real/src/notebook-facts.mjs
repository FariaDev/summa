// @ts-check

/* Os fatos do caderno anexado: a bolha mostra o nome e a página; o caminho, o
   identificador da página e o trecho só servem para voltar a ela no Ambitus e
   nunca vão ao DOM. O caminho segue escondido ao motor no bloco de
   `notebook-note.cjs`, e o histórico do tutor relê esse bloco do texto já
   enviado com `attachedNotebooks`, como `chat-pdf.mjs` faz com os PDFs. */

/** @typedef {{nome: string, pagina: number, caminho?: string, paginaId?: string, recorte?: {x: number, y: number, largura: number, altura: number}}} NotebookFact */

export const MAX_NOTEBOOKS = 4;
/* As mesmas frases de `sidechatctx.notebookHead` nos dois idiomas; o parser e o
   gerador do bloco não podem divergir. */
export const NOTEBOOK_HEADERS = ['Cadernos anexados à mensagem', 'Notebooks attached to the message'];
const HEADER = new RegExp(`(?:^|\\n\\n)\\[(?:${NOTEBOOK_HEADERS.map(escapeRegExp).join('|')})\\]`, 'g');
/* A linha de trecho (`recorte`, o Ambitus manda só o que a pessoa vê) traz as
   mesmas quatro medidas nos dois idiomas; a linha antiga, sem trecho, segue valendo. */
const LINE = /^- (?:caderno|notebook) “(.+?)”, (?:pág\.|p\.) (\d+), (?:(?:trecho|excerpt) x=(\S+) y=(\S+) (?:largura|width)=(\S+) (?:altura|height)=(\S+) pt, )?(?:arquivo|file) (.*)$/;
/* Depois do caminho vem a frase para o tutor e, no fim, o identificador da
   página (`[id …]`); o corte pela frase aguenta um caminho com parênteses. */
const FILE = /^(.+\.xopp)(?:; (?:a imagem|the attached)| \((?:a imagem|the attached|releia|reread))/i;
const PAGE_ID = / \[id ([0-9a-f]{16})\]$/;
const MAX_PAGE = 100000;
const MAX_NAME = 200;

/**
 * O trecho de uma página do Ambitus (`recorte`), em pontos PDF (1/72 in) com a
 * origem no canto superior esquerdo da página. Só vale com as quatro medidas
 * numéricas finitas, `x` e `y` ≥ 0 e `largura` e `altura` > 0; qualquer outra
 * coisa é null (o pedido que a traz é recusado, nunca vira a página inteira).
 * @param {unknown} raw `{x, y, largura, altura}`
 * @returns {{x: number, y: number, largura: number, altura: number}|null}
 * @example notebookRecorte({x: 0, y: 286, largura: 595, altura: 555}) // {x: 0, y: 286, largura: 595, altura: 555}
 * @example notebookRecorte({x: 0, y: 0, largura: 0, altura: 555}) // null
 */
export function notebookRecorte(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const {x, y, largura, altura} = /** @type {{x?: unknown, y?: unknown, largura?: unknown, altura?: unknown}} */ (raw);
  if (![x, y, largura, altura].every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
  const [left, top, width, height] = /** @type {number[]} */ ([x, y, largura, altura]);
  if (left < 0 || top < 0 || width <= 0 || height <= 0) return null;
  return {x: left, y: top, largura: width, altura: height};
}

/**
 * A identidade de um cartão de caderno nas bandejas e no `pending.json`: a
 * página e, quando é um trecho, o `recorte`. Dois trechos da mesma página são
 * dois cartões; o mesmo trecho mandado de novo substitui o anterior.
 * @param {{caminho?: unknown, pagina?: unknown, recorte?: unknown}} item
 * @returns {string}
 * @example notebookCardKey({caminho: '/c/a.xopp', pagina: 2}) // '/c/a.xopp#2'
 * @example notebookCardKey({caminho: '/c/a.xopp', pagina: 2, recorte: {x: 0, y: 286, largura: 595, altura: 555}}) // '/c/a.xopp#2#0,286,595,555'
 */
export function notebookCardKey(item) {
  const {caminho, pagina, recorte} = item || {};
  const excerpt = notebookRecorte(recorte);
  const page = `${caminho}#${pagina}`;
  return excerpt ? `${page}#${excerpt.x},${excerpt.y},${excerpt.largura},${excerpt.altura}` : page;
}

/**
 * O identificador fixo da página no Ambitus (16 hex), que segue valendo quando
 * a página muda de número; '' quando não veio.
 * @param {unknown} raw
 * @returns {string}
 * @example notebookPageId('0123456789abcdef') // '0123456789abcdef'
 */
export function notebookPageId(raw) {
  return typeof raw === 'string' && /^[0-9a-f]{16}$/.test(raw) ? raw : '';
}

/** O que leva de volta à página, só com o que veio. @param {{caminho?: unknown, paginaId?: unknown, recorte?: unknown}} item */
function originOf({caminho, paginaId, recorte}) {
  if (typeof caminho !== 'string' || !caminho) return {};
  const id = notebookPageId(paginaId), excerpt = notebookRecorte(recorte);
  return {caminho, ...(id ? {paginaId: id} : {}), ...(excerpt ? {recorte: excerpt} : {})};
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function oneLine(value) {
  return String(value ?? '').replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * O que a bolha precisa do caderno, até o teto da bandeja: nome e página para
 * mostrar e, quando veio, de onde ele é.
 * @param {unknown} raw `[{caminho, pagina, nome}]` ou já `[{nome, pagina}]`
 * @returns {NotebookFact[]}
 * @example notebookFactsOf([{caminho: '/c/a.xopp', pagina: 2, nome: 'A'}]) // [{nome: 'A', pagina: 2, caminho: '/c/a.xopp'}]
 */
export function notebookFactsOf(raw) {
  const out = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (out.length >= MAX_NOTEBOOKS) break;
    const pagina = Math.trunc(Number(/** @type {{pagina?: unknown}} */ (item)?.pagina));
    if (!Number.isFinite(pagina) || pagina < 1) continue;
    const nome = oneLine(/** @type {{nome?: unknown}} */ (item)?.nome).slice(0, MAX_NAME);
    if (!nome) continue;
    out.push({nome, pagina: Math.min(pagina, MAX_PAGE), ...originOf(/** @type {object} */ (item))});
  }
  return out;
}

/**
 * Lê o bloco escondido dos cadernos de um texto já enviado (histórico): devolve
 * o nome, a página e de onde ela veio. Texto sem o bloco (mensagens antigas)
 * devolve lista vazia.
 * @param {unknown} text
 * @returns {NotebookFact[]}
 * @example attachedNotebooks('[Cadernos anexados à mensagem]\n- caderno “A”, pág. 2, arquivo /c/a.xopp (releia com ler_caderno)') // [{nome: 'A', pagina: 2, caminho: '/c/a.xopp'}]
 */
export function attachedNotebooks(text) {
  const source = String(text ?? '');
  if (!source.includes('[')) return [];
  /* O bloco da Summa vem depois da fala: vale o último, e não um colado nela. */
  const header = [...source.matchAll(HEADER)].at(-1);
  if (!header) return [];
  const out = [];
  for (const line of source.slice(header.index + header[0].length).split('\n')) {
    const hit = LINE.exec(line);
    if (!hit) {
      if (out.length) break;
      continue;
    }
    const [, nome, pagina, x, y, largura, altura, rest] = hit;
    out.push({nome, pagina: Number(pagina), ...originOf({
      caminho: FILE.exec(rest)?.[1], paginaId: PAGE_ID.exec(rest)?.[1],
      recorte: {x: Number(x), y: Number(y), largura: Number(largura), altura: Number(altura)},
    })});
    if (out.length >= MAX_NOTEBOOKS) break;
  }
  return out;
}
