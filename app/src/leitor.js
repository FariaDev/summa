// @ts-check
/* Leitor de PDF da fatia (novo, sobre os módulos copiados da Summa):
   medição progressiva e caixas de `pdf-layout.mjs`, âncoras de rolagem de
   `pdf-scroll.mjs`, canvas de `page-canvas.mjs`, texto/destaque de
   `pdf-find.mjs`, rótulos de `pdf-labels.mjs` + núcleo `pdfpageview` e o
   contador/próximo pela ponte com o `find.core.js` (ponte-find.js).
   Virtualização igual à da Summa: uma caixa por página no documento,
   canvas+texto só na banda visível (±1 viewport acima, +2 abaixo),
   retenção com teto de canvases. O que o `pdf.mjs` (800 linhas acopladas
   ao estado global da Summa) fazia continua aqui em versão mínima:
   sem zoom, rotação, notas, divisor ou menu "Mais opções". */

import {loadPdfjs, pdfjsDataUrls, sharedPdfWorker} from './pdf/pdfjs-loader.mjs';
import {createPdfMeasurer, fillPdfLayout, firstPaintPages, measuredViewport, pageBoxes} from './pdf/pdf-layout.mjs';
import {pageOffsets, scrollAnchorAt} from './pdf/pdf-scroll.mjs';
import {pageCanvas} from './pdf/page-canvas.mjs';
import {centerFindMark, findAnchorPage, findPattern, findTermFor, highlightLayer, indexedPageText, makeTextLayer, markActiveHit} from './pdf/pdf-find.mjs';
import {labelsList, offsetFacts, readDocLabels} from './pdf/pdf-labels.mjs';
import pdfPageCore from './generated/pdfpageview.core.js';
import {ocorrenciaFind, proximoAlvoFind, textoContadorFind} from './ponte-find.js';
import {toNat} from './bend-nat.mjs';

const BANDA_ACIMA = 1;
const BANDA_ABAIXO = 2;
const MAX_CANVASES_RETIDOS = 12;
/* Orçamento de pixels dos canvases retidos (banda incluída), na forma do
   `PDF_MAX_RETAINED_PIXELS` da Summa. Medido na Etapa A.1 (ver
   RESULTADO-MEMORIA.md): no WKWebView cada pixel retido custa ~5 bytes de
   footprint sujo de superfícies gráficas do WebContent, e o teto de
   contagem sozinho (12 canvases × ~3,4 Mpx a DPR 2 ≈ 47 Mpx retidos) não
   limitava bytes em janela/DPR maiores. 20 Mpx ≈ 80 MB crus de superfície
   no máximo, contra ~190 MB dos 47,5 Mpx da fase 0. */
const ORCAMENTO_PIXELS_RETIDOS = 20 * 1024 * 1024;
const GAP_PAGINAS = 12;

/** @typedef {{page: number, count: number}} PaginaComOcorrencias */
/** @typedef {{aoPintarPrimeiraPagina?: () => void, aoRolarFim?: () => void, aoMudarPagina?: (atual: {fisica: number, impressa: string, total: number}) => void, aoContadorFind?: (texto: string) => void}} CallbacksLeitor */

/**
 * Cria o leitor sobre o viewport existente.
 * @param {{viewportEl: HTMLElement, documentoEl: HTMLElement, callbacks?: CallbacksLeitor}} deps
 * @returns {any} leitor com abrir/irParaImpressa/buscar/proximo/rolarAutomaticamente
 */
export function criarLeitor({viewportEl, documentoEl, callbacks = {}}) {
  const apresentarPrimeira = callbacks.aoPintarPrimeiraPagina ?? (() => {});
  const apresentarFimRolagem = callbacks.aoRolarFim ?? (() => {});
  const aoMudarPagina = callbacks.aoMudarPagina ?? (() => {});
  const aoContadorFind = callbacks.aoContadorFind ?? (() => {});

  /** @type {any} documento do pdf.js aberto */
  let doc = null;
  /** @type {string[]} rótulos impressos do PDF (1-based pelo índice) */
  let rotulos = [];
  let caminhoAtual = '';
  /** @type {Map<number, Promise<string>>} texto dobrado por página física */
  const textos = new Map();
  /** @type {Map<number, any>} tarefas de renderização por página */
  const tarefas = new Map();
  const findEstado = {
    termo: '',
    /** @type {PaginaComOcorrencias[]} */
    paginas: [],
    ativa: 0,
    /** @type {{page: number, nth: number} | null} */
    ocorrencia: null,
  };
  let primeiraPaginaApresentada = false;
  let deltaPrimeiraPagina = 0;

  /* Host que o `pdf-layout.mjs` copiado espera (mesmo formato do PdfPanel
     da Summa, reduzido ao que as funções lêm). */
  const host = {
    doc: null,
    _renderSeq: 0,
    _layout: null,
    /** @type {any[]} */
    pageEls: [],
    _pageH: [],
    _pageGap: GAP_PAGINAS,
    scrollY: 0,
    _scrollWitness: null,
    _layingOut: false,
    q: (seletor) => (seletor === '.pdf-viewport' ? viewportEl : null),
    updateCurrentPage: () => apresentarPaginaAtual(),
  };

  function paginaFisicaAtual() {
    if (!doc || !host.pageEls.length) return 1;
    const deslocados = pageOffsets(host._pageH, GAP_PAGINAS).map((topo) => topo + deltaPrimeiraPagina);
    const centro = viewportEl.scrollTop + viewportEl.clientHeight / 2;
    return scrollAnchorAt(deslocados, centro).index + 1;
  }

  function textoImpresso(fisica) {
    return pdfPageCore.printedLabel(labelsList(rotulos), offsetFacts(null), toNat(fisica));
  }

  function apresentarPaginaAtual() {
    if (!doc) return;
    const fisica = paginaFisicaAtual();
    aoMudarPagina({fisica, impressa: textoImpresso(fisica), total: doc.numPages});
    if (findEstado.paginas.length) {
      aoContadorFind(textoContadorFind(findEstado.paginas, fisica, findEstado.ativa));
    }
  }

  function limparDocumento() {
    for (const tarefa of tarefas.values()) tarefa.cancel?.();
    tarefas.clear();
    textos.clear();
    documentoEl.replaceChildren();
    host.pageEls = [];
    host._pageH = [];
    host.doc = null;
    host._layout = null;
    host._renderSeq += 1;
    primeiraPaginaApresentada = false;
  }

  async function montarCasca() {
    const seq = ++host._renderSeq;
    /* Largura externa (offsetWidth), não clientWidth: a presença da
       scrollbar muda o clientWidth entre montagens, e cada montagem com
       outra largura disponível redesenha as alturas do modelo — a mesma
       posição de rolagem passa a cair noutra página (deriva medida na
       sonda da impressa 700: +16 páginas). */
    const disponivel = Math.max(320, viewportEl.offsetWidth - 28);
    if (window.__SUMMA_DEBUG__) {
      window.desk?.logError?.(`montarCasca seq=${seq} disponivel=${disponivel} clientWidth=${viewportEl.clientWidth} offsetWidth=${viewportEl.offsetWidth} scrollTop=${Math.round(viewportEl.scrollTop)} pagina=${paginaFisicaAtual()}`);
    }
    const measurer = createPdfMeasurer({
      doc,
      available: disponivel,
      rotation: 0,
      zoom: 1,
      isCurrent: () => seq === host._renderSeq && host.doc === doc,
    });
    host._layout = measurer;
    for (const n of firstPaintPages(paginaFisicaAtual(), doc.numPages)) {
      try { await measurer.measure(n); } catch { /* quem pintar vê o erro */ }
      if (seq !== host._renderSeq) return;
    }
    const estimativa = measurer.viewportOf(paginaFisicaAtual()) ?? {width: disponivel, height: disponivel * 1.294};
    const {boxes, heights} = pageBoxes(measurer, doc.numPages, estimativa);
    host._pageH = heights;
    const fragmento = document.createDocumentFragment();
    host.pageEls = boxes.map((caixa) => {
      const el = document.createElement('div');
      el.className = 'pdf-page';
      el.dataset.page = String(caixa.n);
      el.setAttribute('style', `width:${caixa.width};height:${caixa.height}`);
      fragmento.append(el);
      return el;
    });
    documentoEl.replaceChildren(fragmento);
    deltaPrimeiraPagina = host.pageEls[0].getBoundingClientRect().top + viewportEl.scrollTop - viewportEl.getBoundingClientRect().top;
    void fillPdfLayout(host, measurer, seq, doc, () => {}, () => {});
    apresentarPaginaAtual();
  }

  function bandaVisivel() {
    const deslocados = pageOffsets(host._pageH, GAP_PAGINAS).map((topo) => topo + deltaPrimeiraPagina);
    const altura = viewportEl.clientHeight || 600;
    const inicio = scrollAnchorAt(deslocados, Math.max(0, viewportEl.scrollTop - BANDA_ACIMA * altura)).index + 1;
    const fim = scrollAnchorAt(deslocados, viewportEl.scrollTop + altura + BANDA_ABAIXO * altura).index + 1;
    return {inicio: Math.max(1, inicio), fim: Math.min(doc.numPages, fim)};
  }

  async function esperarPaginaPintada(n, timeoutMs = 5000) {
    const el = host.pageEls[n - 1];
    if (!el) return false;
    const ate = Date.now() + timeoutMs;
    while (!el._pintada && Date.now() < ate) {
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    return !!el._pintada;
  }

  async function pintarPagina(n) {
    const el = host.pageEls[n - 1];
    if (!el || el._pintada || el._pintando || !doc) return;
    el._pintando = true;
    /* Geração por elemento (como no `releasePageCanvas`/`_renderGen` da
       Summa): o descarte sobe a geração e um render em voo atrasado não
       instala canvas/camada numa página já liberada — sem isto, o descarte
       em voo "ressuscitava" a página como pintada, sem canvas. */
    const gen = (el._renderGen || 0) + 1;
    el._renderGen = gen;
    const vencida = () => host.pageEls[n - 1] !== el || el._renderGen !== gen;
    /** @type {HTMLCanvasElement | null} */
    let canvasLocal = null;
    /** @type {any} */
    let tarefaLocal = null;
    let instalou = false;
    try {
      const viewport = el._viewport ?? await measuredViewport(host, n);
      if (!viewport || vencida()) return;
      const pagina = await doc.getPage(n);
      if (vencida()) return;
      const escala = window.devicePixelRatio || 1;
      const {canvas, transform} = pageCanvas(viewport, escala);
      canvasLocal = canvas;
      canvas.className = 'pdf-canvas';
      const tarefa = pagina.render({
        canvasContext: canvas.getContext('2d', {alpha: false}),
        viewport,
        transform: transform ?? undefined,
        intent: 'display',
      });
      tarefaLocal = tarefa;
      tarefas.set(n, tarefa);
      el.append(canvas);
      const camada = await makeTextLayer(pagina, viewport).catch(() => null);
      await tarefa.promise.catch(() => {});
      if (vencida()) {
        canvas.width = 0;
        canvas.height = 0;
        return;
      }
      if (camada) {
        el.append(camada.layer);
        el._camadaTexto = {textLayer: camada.textLayer, textContent: camada.textContent};
        if (findEstado.termo) highlightLayer(el._camadaTexto, findEstado.termo);
      }
      instalou = true;
      el._pintada = true;
      if (findEstado.ocorrencia?.page === n) {
        markActiveHit(documentoEl, el, findEstado.ocorrencia.nth);
      }
      if (n === 1 && !primeiraPaginaApresentada) {
        primeiraPaginaApresentada = true;
        /* `primeira_pagina_pdf`: depois que o canvas da página 1 entrou no
           DOM, dois rAF garantem a apresentação do quadro (mesma razão do
           `primeira_pintura` em main.js). */
        requestAnimationFrame(() => requestAnimationFrame(() => apresentarPrimeira()));
      }
    } catch {
      /* Página que falha fica com a caixa; a rolagem tenta de novo. */
      if (!vencida()) el._pintada = false;
    } finally {
      if (canvasLocal && !instalou) {
        canvasLocal.width = 0;
        canvasLocal.height = 0;
      }
      if (el._renderGen === gen) el._pintando = false;
      if (tarefaLocal && tarefas.get(n) === tarefaLocal) tarefas.delete(n);
    }
  }

  /** Libera o miolo de uma página descartada (como o `releasePageCanvas`
   * da Summa): sobe a geração para o render em voo não instalar nada,
   * cancela a tarefa e zera o backing do canvas antes de soltar o nó — a
   * superfície sai já, não quando o GC soltar o elemento (medido na Etapa
   * A.1: o pico transitório de superfícies no meio da rolagem cai ~25%). */
  function liberarPagina(n, el) {
    el._renderGen = (el._renderGen || 0) + 1;
    tarefas.get(n)?.cancel?.();
    for (const canvas of el.querySelectorAll('canvas')) {
      canvas.width = 0;
      canvas.height = 0;
    }
    el.replaceChildren();
    el._pintada = false;
    el._pintando = false;
    el._camadaTexto = null;
  }

  function descartarForaDaBanda(inicio, fim) {
    const pintadas = host.pageEls
      .map((el, i) => [i + 1, el])
      .filter(([, el]) => el._pintada);
    const pxDe = (/** @type {HTMLElement} */ el) => [...el.querySelectorAll('canvas')]
      .reduce((s, c) => s + c.width * c.height, 0);
    const protegida = (/** @type {number} */ n) => n >= inicio - 1 && n <= fim + 1;
    /* A banda (e a vizinha de cada lado) é intocável e conta primeiro no
       orçamento; fora dela, retém da mais perto para a mais longe enquanto
       couber no teto de contagem E no orçamento de pixels — os dois tetos
       da Summa, com o orçamento apertado (ver ORCAMENTO_PIXELS_RETIDOS). */
    let retidos = 0;
    let pixelsRetidos = 0;
    /** @type {Array<[number, HTMLElement]>} */
    const fora = [];
    for (const [n, el] of pintadas) {
      if (protegida(n)) { retidos += 1; pixelsRetidos += pxDe(el); } else fora.push([n, el]);
    }
    fora.sort((a, b) =>
      Math.max(Math.abs(a[0] - inicio), Math.abs(a[0] - fim))
      - Math.max(Math.abs(b[0] - inicio), Math.abs(b[0] - fim)));
    for (const [n, el] of fora) {
      const px = pxDe(el);
      if (retidos < MAX_CANVASES_RETIDOS + (fim - inicio + 1)
        && pixelsRetidos + px <= ORCAMENTO_PIXELS_RETIDOS) {
        retidos += 1;
        pixelsRetidos += px;
      } else {
        liberarPagina(n, el);
      }
    }
  }

  function renderizarVisiveis() {
    if (!doc) return;
    const {inicio, fim} = bandaVisivel();
    for (let n = inicio; n <= fim; n += 1) void pintarPagina(n);
    descartarForaDaBanda(inicio, fim);
    apresentarPaginaAtual();
  }

  async function esperarVisiveisPintadas() {
    const {inicio, fim} = bandaVisivel();
    const altura = viewportEl.clientHeight || 600;
    const deslocados = pageOffsets(host._pageH, GAP_PAGINAS).map((topo) => topo + deltaPrimeiraPagina);
    const topoVisivel = scrollAnchorAt(deslocados, viewportEl.scrollTop).index + 1;
    const fimVisivel = scrollAnchorAt(deslocados, viewportEl.scrollTop + altura).index + 1;
    for (let n = Math.max(inicio, topoVisivel); n <= Math.min(fim, fimVisivel); n += 1) {
      await esperarPaginaPintada(n, 3000);
    }
  }

  async function irParaFisica(fisica) {
    if (!doc) return false;
    const alvo = Math.min(Math.max(1, fisica), doc.numPages);
    const viewport = await measuredViewport(host, alvo).catch(() => null);
    if (!viewport) return false;
    const deslocados = pageOffsets(host._pageH, GAP_PAGINAS).map((topo) => topo + deltaPrimeiraPagina);
    viewportEl.scrollTop = deslocados[alvo - 1] ?? 0;
    if (window.__SUMMA_DEBUG__) {
      const elAlvo = host.pageEls[alvo - 1];
      const el0 = host.pageEls[0];
      window.desk?.logError?.(`goto alvo=${alvo} clientWidth=${viewportEl.clientWidth} delta=${Math.round(deltaPrimeiraPagina)} modeloTopo=${Math.round(deslocados[alvo - 1])} modeloH0=${host._pageH[0]?.toFixed(1)} modeloHAlvo=${host._pageH[alvo - 1]?.toFixed(1)} cascaH0=${el0?.clientHeight} cascaHAlvo=${elAlvo?.clientHeight} cascaTopoDelta=${elAlvo && el0 ? elAlvo.offsetTop - el0.offsetTop : -1} scrollTopLido=${Math.round(viewportEl.scrollTop)}`);
      setTimeout(() => {
        window.desk?.logError?.(`goto+800ms alvo=${alvo} pagina=${paginaFisicaAtual()} scrollTop=${Math.round(viewportEl.scrollTop)} modeloH0=${host._pageH[0]?.toFixed(1)}`);
      }, 800);
    }
    renderizarVisiveis();
    await esperarPaginaPintada(alvo);
    apresentarPaginaAtual();
    return true;
  }

  async function textoPagina(n) {
    const guardado = textos.get(n);
    if (guardado) return guardado;
    const trabalho = (async () => indexedPageText(await (await doc.getPage(n)).getTextContent()))();
    textos.set(n, trabalho);
    try { return await trabalho; } catch (erro) { textos.delete(n); throw erro; }
  }

  async function varrerOcorrencias(termo) {
    const padrao = findPattern(termo);
    /** @type {PaginaComOcorrencias[]} */
    const paginas = [];
    for (let n = 1; n <= doc.numPages; n += 1) {
      const texto = await textoPagina(n);
      let contagem = 0;
      for (const _match of texto.matchAll(padrao)) contagem += 1;
      if (contagem) paginas.push({page: n, count: contagem});
    }
    return paginas;
  }

  async function executarBusca(termoBruto, {ciclar = false, paraFrente = true} = {}) {
    if (!doc) return;
    const termo = findTermFor(termoBruto);
    if (!termo) {
      findEstado.termo = '';
      findEstado.paginas = [];
      findEstado.ativa = 0;
      findEstado.ocorrencia = null;
      aoContadorFind('');
      return;
    }
    const mesmoTermo = ciclar && termo === findEstado.termo;
    if (!mesmoTermo) {
      findEstado.paginas = await varrerOcorrencias(termo);
      findEstado.termo = findEstado.paginas.length ? termo : '';
      findEstado.ativa = 0;
      findEstado.ocorrencia = null;
    }
    const {paginas} = findEstado;
    if (!paginas.length) {
      aoContadorFind('');
      return;
    }
    const ancora = findAnchorPage(viewportEl, host.pageEls, findEstado.ocorrencia, paginaFisicaAtual());
    const alvo = proximoAlvoFind({ciclar: mesmoTermo, paraFrente, paginas, paginaAtual: ancora, ativa: findEstado.ativa});
    const ocorrencia = ocorrenciaFind(paginas, alvo);
    findEstado.ativa = alvo;
    findEstado.ocorrencia = ocorrencia;
    if (!ocorrencia) return;
    if (!mesmoTermo || !host.pageEls[ocorrencia.page - 1]?._camadaTexto) {
      await irParaFisica(ocorrencia.page);
    }
    const el = host.pageEls[ocorrencia.page - 1];
    if (el?._camadaTexto && findEstado.termo) highlightLayer(el._camadaTexto, findEstado.termo);
    const marca = markActiveHit(documentoEl, el, ocorrencia.nth);
    if (marca) centerFindMark(viewportEl, marca);
    apresentarPaginaAtual();
  }

  let quadroRolagem = 0;
  viewportEl.addEventListener('scroll', () => {
    if (quadroRolagem) return;
    quadroRolagem = requestAnimationFrame(() => {
      quadroRolagem = 0;
      renderizarVisiveis();
    });
  }, {passive: true});
  let temporizadorRedimensionar = 0;
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      if (!doc) return;
      clearTimeout(temporizadorRedimensionar);
      temporizadorRedimensionar = setTimeout(() => {
        /* Remontar troca as alturas do modelo: sem reancorar, o mesmo
           scrollTop numérico cai noutra página. Volta à página de antes. */
        const paginaAntes = paginaFisicaAtual();
        void montarCasca().then(async () => {
          renderizarVisiveis();
          await irParaFisica(paginaAntes);
        });
      }, 180);
    }).observe(viewportEl);
  }

  return {
    /**
     * Abre o PDF do caminho (via `window.desk.readPDF`, o calço) e pinta a
     * primeira página. Resolve depois da primeira pintura da página 1.
     * @param {string} caminho
     */
    async abrir(caminho) {
      limparDocumento();
      caminhoAtual = caminho;
      const bytes = await window.desk.readPDF(caminho);
      const pdfjs = await loadPdfjs();
      doc = await pdfjs.getDocument({
        data: bytes,
        ...pdfjsDataUrls(document.baseURI),
        cMapPacked: true,
        worker: sharedPdfWorker(pdfjs),
      }).promise;
      host.doc = doc;
      rotulos = await readDocLabels(doc);
      viewportEl.scrollTop = 0;
      await montarCasca();
      renderizarVisiveis();
      await esperarPaginaPintada(1);
    },
    caminho: () => caminhoAtual,
    paginaFisicaAtual,
    textoImpresso,
    totalPaginas: () => doc?.numPages ?? 0,
    /**
     * Vai à página de número IMPRESSO (a 700 impressa é a física 710).
     * @param {string} textoImpressoDigitado
     * @returns {Promise<boolean>} true se achou
     */
    async irParaImpressa(textoImpressoDigitado) {
      if (!doc) return false;
      const achada = pdfPageCore.resolvePrinted(
        labelsList(rotulos),
        offsetFacts(null),
        toNat(doc.numPages),
        toNat(paginaFisicaAtual()),
        String(textoImpressoDigitado ?? ''),
      );
      if (achada.$ !== 'Some') return false;
      return irParaFisica(Number(achada.value));
    },
    /** @param {string} termoBruto */
    async buscar(termoBruto) { await executarBusca(termoBruto); },
    /** @param {boolean} [paraTras] */
    async proximo(paraTras = false) {
      await executarBusca(findEstado.termo, {ciclar: true, paraFrente: !paraTras});
    },
    contadorFind: () => textoContadorFind(findEstado.paginas, paginaFisicaAtual(), findEstado.ativa),
    /**
     * Contrato SUMMA_NATIVO_ROLAR: do topo ao fim, uma tela por passo de
     * 16 ms, esperando cada página visível pintar; emite `rolagem_fim`.
     */
    async rolarAutomaticamente() {
      if (!doc) return;
      viewportEl.scrollTop = 0;
      renderizarVisiveis();
      await esperarVisiveisPintadas();
      let passos = 0;
      while (passos++ < 20000) {
        const teto = Math.max(0, viewportEl.scrollHeight - viewportEl.clientHeight);
        if (viewportEl.scrollTop >= teto - 2) break;
        viewportEl.scrollTop = Math.min(teto, viewportEl.scrollTop + viewportEl.clientHeight);
        renderizarVisiveis();
        await new Promise((resolve) => setTimeout(resolve, 16));
        await esperarVisiveisPintadas();
      }
      apresentarPaginaAtual();
      apresentarFimRolagem();
    },
  };
}
