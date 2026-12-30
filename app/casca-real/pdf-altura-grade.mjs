// @ts-check
/* Conta da altura das páginas do leitor (ver `pdfjs-porte.mjs`). */

const PASSO_WEBKIT = 64;
const PASSO_CHROMIUM_2X = 128;

/** @typedef {{width: number, height: number}} Viewport */
/** @typedef {{scale: number, rotation?: number}} PedidoDeViewport */
/** @typedef {{getViewport: (pedido: PedidoDeViewport) => Viewport}} Pagina */
/** @typedef {{getPage: (numero: number) => Promise<Pagina>}} Documento */

/**
 * Só o WebKit em tela 2× arredonda diferente da 1.5.3; o WebView2 é Chromium.
 * @param {{navigator?: {userAgent: string}, devicePixelRatio?: number}} janela
 * @returns {boolean}
 * @example precisaDaGradeDoChromium(globalThis)
 */
export function precisaDaGradeDoChromium(janela) {
  const agente = janela.navigator?.userAgent ?? '';
  return janela.devicePixelRatio === 2 && /AppleWebKit\//.test(agente) && !/Chrome\//.test(agente);
}

/**
 * Sequência de Thue–Morse: metade das páginas sobe, sem período que coincida
 * com PDFs que alternam dois tamanhos de página (par/ímpar deixaria desvio).
 * @param {number} numero
 * @returns {boolean}
 */
function sobeUmPasso(numero) {
  let impar = false;
  for (let resto = numero; resto > 0; resto >>= 1) impar = impar !== ((resto & 1) === 1);
  return impar;
}

/**
 * Altura a pedir ao WebKit para a soma das páginas seguir a grade de 1/128 px.
 * @param {number} altura altura calculada pelo pdf.js, em px de CSS
 * @param {number} numero número da página, a partir de 1
 * @returns {number} a própria altura, ou o passo seguinte de 1/64 px
 * @example alturaNaGradeDoChromium(10.01, 1) // 10.015625
 */
export function alturaNaGradeDoChromium(altura, numero) {
  const noWebkit = Math.floor(altura * PASSO_WEBKIT) / PASSO_WEBKIT;
  const noChromium = Math.floor(altura * PASSO_CHROMIUM_2X) / PASSO_CHROMIUM_2X;
  if (noChromium === noWebkit || !sobeUmPasso(numero)) return altura;
  return noWebkit + 1 / PASSO_WEBKIT;
}

/**
 * Faz as páginas do documento devolverem a altura ajustada ao leitor de PDF, que
 * é o único que passa `rotation`; Livros e índice pedem só `scale` e não mudam.
 * @param {Documento} doc
 * @param {() => boolean} ativa lida a cada pedido: a janela pode mudar de tela
 * @example usarGradeDoChromium(doc, () => precisaDaGradeDoChromium(globalThis))
 */
export function usarGradeDoChromium(doc, ativa) {
  const getPage = doc.getPage.bind(doc);
  /** @type {WeakSet<Pagina>} */
  const ajustadas = new WeakSet();
  /** @type {any} */ (doc)._ajustarAlturaPagina = (/** @type {number} */ altura, /** @type {number} */ numero) => (
    ativa() ? alturaNaGradeDoChromium(altura, numero) : altura
  );
  doc.getPage = async (numero) => {
    const pagina = await getPage(numero);
    if (!ajustadas.has(pagina)) ajustarPagina(pagina, numero, ativa);
    ajustadas.add(pagina);
    return pagina;
  };
}

/**
 * @param {Pagina} pagina
 * @param {number} numero
 * @param {() => boolean} ativa
 */
function ajustarPagina(pagina, numero, ativa) {
  const getViewport = pagina.getViewport.bind(pagina);
  pagina.getViewport = (pedido) => {
    const viewport = getViewport(pedido);
    if (pedido.rotation !== undefined && ativa()) viewport.height = alturaNaGradeDoChromium(viewport.height, numero);
    return viewport;
  };
}
