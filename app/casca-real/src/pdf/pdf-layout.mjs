// @ts-check
/* Medição progressiva das páginas do leitor (#835): a primeira pintura espera
   só o lote em volta da página atual; o resto é medido em segundo plano, em
   lotes, e aplicado sem remontar o documento. Estados de uma página:
   estimada (caixa com o tamanho da página atual, sem `_viewport`) -> medida
   (`_viewport` e caixa reais). Um render novo (zoom, giro, troca de PDF)
   supersede o anterior pela sequência (`_renderSeq`): lote atrasado não
   aplica caixa nova no documento novo. Quem consome a medida sob demanda é
   o `pdf.mjs` (`goto`, captura da página, pintura visível). */
import {anchoredScrollTop, pageOffsets, scrollAnchorAt} from './pdf-scroll.mjs';
import {refold} from './page-fold.mjs';

/** @typedef {{width: number, height: number, clone?: (options: {scale?: number, rotation?: number}) => PdfViewport}} PdfViewport */
/** @typedef {HTMLElement & {_viewport?: PdfViewport}} PdfPageEl */
/** @typedef {{rotate: number, getViewport: (options: {scale: number, rotation?: number}) => PdfViewport}} PdfPageLike */
/** @typedef {{numPages: number, getPage: (n: number) => Promise<PdfPageLike>, _ajustarAlturaPagina?: (altura: number, numero: number) => number}} PdfDocLike */
/** @typedef {{doc: PdfDocLike | null, _renderSeq: number, _layout: PdfMeasurer | null, pageEls: PdfPageEl[], _pageH: number[], _pageGap: number, _pageHead?: number, _layingOut: boolean, scrollY: number, _scrollWitness: number | null, q: (selector: string) => ({scrollTop: number, offsetWidth: number} | null), updateCurrentPage: () => void}} PdfPanelHost */
/** @typedef {{measure: (n: number) => Promise<PdfViewport>, measureSync: (n: number) => (PdfViewport | undefined), viewportOf: (n: number) => (PdfViewport | undefined), has: (n: number) => boolean, doc: PdfDocLike}} PdfMeasurer */

/** Páginas seguintes à atual medidas antes da primeira pintura. */
export const PDF_FIRST_AFTER = 4;

/** Páginas por lote do preenchimento em segundo plano: pequeno bastante
 * para a rolagem e a pintura respirarem entre lotes. */
export const PDF_MEASURE_CHUNK = 16;

/**
 * Cache intrínseco por documento (`WeakMap<doc, Map<page, {rotate, base}>>`):
 * guarda apenas a rotação nativa e um `PageViewport` em escala 1 (sem reter
 * `PDFPageProxy` nem imagens). Em zoom, redimensionamento ou giro do mesmo
 * documento, o viewport novo sai de `base.clone(...)` de forma síncrona, sem
 * repetir centenas de chamadas `doc.getPage(n)` pelo worker.
 * @type {WeakMap<object, Map<number, {rotate: number, base: PdfViewport}>>}
 */
const intrinsicByDoc = new WeakMap();

/**
 * @param {PdfDocLike} doc
 * @param {number} n
 * @param {{rotate: number, base: PdfViewport}} intrinsic
 * @param {number} available
 * @param {number} rotation
 * @param {number} zoom
 * @returns {PdfViewport}
 */
function viewportFromIntrinsic(doc, n, {rotate, base}, available, rotation, zoom) {
  const turned = (rotate + rotation) % 360;
  const unscaled = /** @type {(o: {scale?: number, rotation?: number}) => PdfViewport} */ (base.clone)({scale: 1, rotation: turned});
  const scale = Math.max(0.1, available / unscaled.width) * zoom;
  const viewport = /** @type {(o: {scale?: number, rotation?: number}) => PdfViewport} */ (base.clone)({scale, rotation: turned});
  if (typeof doc._ajustarAlturaPagina === 'function') {
    viewport.height = doc._ajustarAlturaPagina(viewport.height, n);
  }
  return viewport;
}

/**
 * Páginas do lote da primeira pintura, na ordem de medir: a atual primeiro
 * (ela é a estimativa das demais e o alvo da rolagem restaurada), as quatro
 * seguintes e a anterior — a banda visível inicial.
 * @param {number} currentPage página atual (1-based)
 * @param {number} totalPages total do documento
 * @returns {number[]} páginas únicas dentro de 1..totalPages, atual primeiro
 * @example firstPaintPages(10, 100) // [10, 11, 12, 13, 14, 9]
 */
export function firstPaintPages(currentPage, totalPages) {
  const current = Math.min(Math.max(1, Math.trunc(currentPage) || 1), Math.max(1, totalPages));
  /** @type {number[]} */
  const pages = [];
  for (let n = current; n <= Math.min(totalPages, current + PDF_FIRST_AFTER); n++) pages.push(n);
  if (current > 1) pages.push(current - 1);
  return pages;
}

/**
 * Viewport de uma página no palco: rotação nativa + volta do leitor, escala
 * de caber na largura útil vezes o zoom (a mesma conta do `render` antigo).
 * @param {PdfPageLike} page página do pdf.js
 * @param {number} available largura útil do palco em px de CSS
 * @param {number} rotation volta do leitor em graus
 * @param {number} zoom zoom do leitor
 * @returns {PdfViewport}
 * @example viewportForPage({rotate: 0, getViewport: ({scale}) => ({width: 612 * scale, height: 792 * scale})}, 612, 0, 1) // {width: 612, height: 792}
 */
export function viewportForPage(page, available, rotation, zoom) {
  const turned = (page.rotate + rotation) % 360;
  const base = page.getViewport({scale: 1, rotation: turned});
  const scale = Math.max(0.1, available / base.width) * zoom;
  return page.getViewport({scale, rotation: turned});
}

/**
 * Medidor de um render: `getPage` + viewport por página, com cache e um só
 * `getPage` em voo por página (preenchimento e pintura sob demanda dividem o
 * mesmo trabalho). Conclusão atrasada de render já superseded não entra no
 * cache; falha também não — quem pede de novo tenta de novo.
 * @param {{doc: PdfDocLike, available: number, rotation: number, zoom: number, isCurrent: () => boolean}} options
 * @returns {PdfMeasurer}
 * @example const measurer = createPdfMeasurer({doc, available, rotation: 0, zoom: 1, isCurrent: () => seq === panel._renderSeq});
 */
export function createPdfMeasurer({doc, available, rotation, zoom, isCurrent}) {
  /** @type {Map<number, PdfViewport>} */
  const cache = new Map();
  /** @type {Map<number, Promise<PdfViewport>>} */
  const inflight = new Map();
  let intrinsic = intrinsicByDoc.get(doc);
  if (!intrinsic) {
    intrinsic = new Map();
    intrinsicByDoc.set(doc, intrinsic);
  }
  /**
   * Computa o viewport de forma síncrona se a geometria intrínseca da página
   * já foi lida antes neste documento (zoom, giro, redimensionamento).
   * @param {number} n página 1-based
   * @returns {PdfViewport | undefined}
   */
  function measureSync(n) {
    const known = cache.get(n);
    if (known) return known;
    const saved = intrinsic?.get(n);
    if (!saved) return undefined;
    const viewport = viewportFromIntrinsic(doc, n, saved, available, rotation, zoom);
    if (isCurrent()) cache.set(n, viewport);
    return viewport;
  }
  /**
   * @param {number} n página 1-based
   * @returns {Promise<PdfViewport>}
   */
  function measure(n) {
    const sync = measureSync(n);
    if (sync) return Promise.resolve(sync);
    const pending = inflight.get(n);
    if (pending) return pending;
    const job = (async () => {
      const page = await doc.getPage(n);
      const viewport = viewportForPage(page, available, rotation, zoom);
      const base = page.getViewport({scale: 1});
      if (typeof base?.clone === 'function') {
        intrinsic?.set(n, {rotate: page.rotate || 0, base});
      }
      if (isCurrent()) cache.set(n, viewport);
      return viewport;
    })();
    inflight.set(n, job);
    const done = () => {
      if (inflight.get(n) === job) inflight.delete(n);
    };
    job.then(done, done);
    return job;
  }
  return {measure, measureSync, viewportOf: (n) => cache.get(n), has: (n) => cache.has(n), doc};
}

/**
 * Estimativas de um re-render (zoom, giro, redimensionamento) a partir do
 * que o render anterior já tinha: alturas aplicadas escaladas pela razão
 * entre o viewport novo e o anterior da página atual — a tela pousa no
 * mesmo lugar em vez de reestimar tudo pela página atual e cair no lugar
 * errado até o preenchimento reancorar. Onde não havia medida, vale o
 * viewport atual.
 * @param {number[] | undefined} prevHeights alturas aplicadas no render anterior, por página
 * @param {Array<PdfViewport | undefined>} prevViewports viewports medidos no render anterior, por página
 * @param {number} currentPage página atual (1-based)
 * @param {PdfViewport} currentViewport viewport novo da página atual
 * @param {number} totalPages total do documento
 * @returns {PdfViewport[]} estimativa por página
 * @example reestimate([100, 200], [{width: 50, height: 100}, {width: 60, height: 200}], 2, {width: 120, height: 400}, 2) // [{width: 100, height: 200}, {width: 120, height: 400}]
 */
export function reestimate(prevHeights, prevViewports, currentPage, currentViewport, totalPages) {
  const heights = prevHeights ?? [];
  const current = Math.min(Math.max(1, Math.trunc(currentPage) || 1), Math.max(1, totalPages));
  const prevH = heights[current - 1] || 0;
  const scaleH = prevH > 0 ? currentViewport.height / prevH : 1;
  const prevCur = prevViewports[current - 1];
  const scaleW = prevCur?.width ? currentViewport.width / prevCur.width : scaleH;
  /** @type {PdfViewport[]} */
  const estimates = [];
  for (let n = 1; n <= totalPages; n++) {
    const prevVp = prevViewports[n - 1];
    const prevHeight = heights[n - 1];
    estimates.push({
      width: prevVp ? prevVp.width * scaleW : currentViewport.width,
      height: prevHeight ? prevHeight * scaleH : currentViewport.height,
    });
  }
  return estimates;
}

/**
 * Caixas da primeira pintura: tamanho real onde já mediu e a estimativa (a
 * página atual, ou a por página de um re-render — `reestimate`) no resto;
 * alturas numéricas para a âncora de rolagem do preenchimento
 * (`pdf-scroll.mjs`).
 * @param {PdfMeasurer} measurer medidor do render
 * @param {number} totalPages total do documento
 * @param {PdfViewport} estimate tamanho estimado das páginas ainda não medidas
 * @param {PdfViewport[]} [estimates] estimativa por página, quando há render anterior do mesmo documento
 * @returns {{boxes: {n: number, width: string, height: string}[], heights: number[]}}
 * @example pageBoxes(measurer, 3, {width: 612, height: 792}).heights // [792, 792, 792]
 */
export function pageBoxes(measurer, totalPages, estimate, estimates) {
  /** @type {{n: number, width: string, height: string}[]} */
  const boxes = [];
  /** @type {number[]} */
  const heights = [];
  for (let n = 1; n <= totalPages; n++) {
    const viewport = measurer.viewportOf(n) ?? measurer.measureSync?.(n) ?? estimates?.[n - 1] ?? estimate;
    boxes.push({n, width: `${viewport.width}px`, height: `${viewport.height}px`});
    heights.push(viewport.height);
  }
  return {boxes, heights};
}

/**
 * Aplica tamanhos recém-medidos às caixas e repõe a âncora de rolagem: se a
 * correção cresceu ou encolheu página acima do topo visível, o `scrollTop`
 * acompanha para a leitura não pular. A âncora sai das alturas aplicadas
 * (sem reler o layout), na foto do instante da aplicação — rolagem da
 * pessoa entre lotes é respeitada.
 * @param {PdfPanelHost} host painel do leitor
 * @param {Array<[number, PdfViewport]>} entries página e viewport medidos
 * @example applyMeasuredSizes(panel, [[3, {width: 612, height: 792}]])
 */
export function applyMeasuredSizes(host, entries) {
  const pending = entries.filter(([n, viewport]) => host.pageEls[n - 1]?._viewport !== viewport);
  if (!pending.length) return;
  const box = host.q('.pdf-viewport');
  if (!box) return;
  /* Num PDF uniforme (ex.: 1000 páginas do mesmo tamanho), a maioria dos lotes
     em segundo plano confirma a estimativa: guarda `_viewport`, mas evita
     regravar `style`, ler `offsetWidth`, alocar `pageOffsets` e agendar rAF. */
  /** @type {Array<[number, PdfPageEl, PdfViewport, string]>} */
  const changed = [];
  for (const [n, viewport] of pending) {
    const el = host.pageEls[n - 1];
    if (!el) continue;
    el._viewport = viewport;
    const nextStyle = `width:${viewport.width}px;height:${viewport.height}px`;
    const prevStyle = typeof el.getAttribute === 'function' ? el.getAttribute('style') : null;
    if (prevStyle !== nextStyle || host._pageH[n - 1] !== viewport.height) {
      changed.push([n, el, viewport, nextStyle]);
    }
  }
  if (!changed.length) return;
  // Painel escondido (tela inteira do tutor, minimizado): offsets são zero e
  // tocar o scroll apagaria a posição salva (#98). Aplica os tamanhos, não mexe na rolagem.
  const visible = box.offsetWidth > 0;
  const anchor = visible ? scrollAnchorAt(pageOffsets(host._pageH, host._pageGap, host._pageHead), box.scrollTop) : null;
  host._layingOut = true;
  for (const [n, el, viewport, nextStyle] of changed) {
    // Mesmo formato do atributo da caixa (`pageNode`): o smoke pina
    // `width:Npx;height:Npx` sem espaços; `el.style.width` serializaria outro.
    el.setAttribute('style', nextStyle);
    host._pageH[n - 1] = viewport.height;
    refold(host, el);
  }
  if (visible && anchor) {
    const anchoredTop = anchoredScrollTop(pageOffsets(host._pageH, host._pageGap, host._pageHead), anchor);
    // Testemunha: o evento de rolagem desta escrita pode chegar depois que
    // `_layingOut` cai; o painel reconhece o valor e não o mistura com a
    // rolagem da pessoa (que cancela um goto pendente).
    if (anchoredTop !== box.scrollTop) {
      host._scrollWitness = anchoredTop;
      box.scrollTop = anchoredTop;
    }
    host.scrollY = box.scrollTop;
  }
  requestAnimationFrame(() => {
    host._layingOut = false;
    if (visible) host.updateCurrentPage();
  });
}

/**
 * Viewport da página `n`, medindo agora se ainda estimada e aplicando a
 * caixa. Devolve `null` quando o painel já trocou de documento/render no
 * meio do caminho: nada do render velho é aplicado no novo. Rejeita como o
 * `getPage` rejeita.
 * @param {PdfPanelHost} host painel do leitor
 * @param {number} n página 1-based
 * @returns {Promise<PdfViewport | null>}
 * @example await measuredViewport(panel, 30) // viewport da página 30, medindo se preciso
 */
export async function measuredViewport(host, n) {
  const layout = host._layout;
  const doc = host.doc;
  if (!layout || !doc || layout.doc !== doc) return null;
  const known = layout.viewportOf(n);
  if (known) {
    // Cache do medidor não é caixa aplicada: o preenchimento pode ter
    // medido a página num lote ainda não aplicado (chunk travado adiante).
    applyMeasuredSizes(host, [[n, known]]);
    return known;
  }
  const viewport = await layout.measure(n);
  if (host._layout !== layout || host.doc !== doc) return null;
  applyMeasuredSizes(host, [[n, viewport]]);
  return viewport;
}

/**
 * Preenche as páginas estimadas em segundo plano, em lotes, sem bloquear a
 * rolagem nem a pintura. Para no ato quando o render é superseded (outro
 * `render` assume). Página que falha ao medir fica estimada — `onFailed` só
 * registra; quem navegar até ela vê o erro na pintura (medida de novo, sob
 * demanda).
 * @param {PdfPanelHost} host painel do leitor
 * @param {PdfMeasurer} measurer medidor do render
 * @param {number} seq sequência do render dono do medidor
 * @param {PdfDocLike} doc documento do render
 * @param {(n: number, error: unknown) => void} onFailed registro de falha por página
 * @param {() => void} onDone chamado quando o layout ficou completo e o render ainda é o dono
 * @example void fillPdfLayout(panel, measurer, seq, doc, onFailed, onDone);
 */
export async function fillPdfLayout(host, measurer, seq, doc, onFailed, onDone) {
  const current = () => seq === host._renderSeq && host.doc === doc;
  const total = doc.numPages;
  for (let start = 1; start <= total; start += PDF_MEASURE_CHUNK) {
    if (!current()) return;
    /** @type {Array<[number, PdfViewport]>} */
    const entries = [];
    /** @type {number[]} */
    const asyncPages = [];
    const end = Math.min(total, start + PDF_MEASURE_CHUNK - 1);
    for (let n = start; n <= end; n++) {
      const sync = measurer.measureSync?.(n);
      if (sync) entries.push([n, sync]);
      else asyncPages.push(n);
    }
    if (asyncPages.length) {
      const settled = await Promise.allSettled(asyncPages.map((n) => measurer.measure(n)));
      if (!current()) return;
      for (let i = 0; i < settled.length; i++) {
        const res = settled[i];
        if (res.status === 'fulfilled') entries.push([asyncPages[i], res.value]);
        else onFailed(asyncPages[i], res.reason);
      }
    }
    if (entries.length && current()) applyMeasuredSizes(host, entries);
    if (asyncPages.length || start + PDF_MEASURE_CHUNK <= total && (start - 1) % (PDF_MEASURE_CHUNK * 16) === 0) {
      await new Promise((done) => setTimeout(done, 0));
    }
  }
  if (current()) onDone();
}
