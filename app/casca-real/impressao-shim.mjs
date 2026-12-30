// @ts-check
/* Impressão PNG do executor (B.11 fatia 11, DECISÃO nº 6): o host fiel
   captura a janela escondida (`capturePage` do Electron) para a prévia e
   para a figura; o porte monta o documento num iframe próprio, separado
   do medidor, serializa a página inteira (estilos computados embutidos no
   clone, bitmaps dos `<canvas>` trocados por imagens, `blob:` virando
   `data:`) e rasteriza no comando nativo `casca_mesa_imprimir` — o canvas
   JS contamina com qualquer SVG que tenha `foreignObject` no WebKit
   (medido na sonda), então quem fotografa é a WKWebView escondida do
   Rust e o JS só normaliza a escala Retina. Falha de impressão é erro
   nomeado (nunca o texto sem imagem calado): quem chama decide, como o
   host fazia quando a captura lançava. */

/** Propriedades computadas embutidas no clone (as de layout, tinta e texto). */
const PROPRIEDADES_ESTILO = [
  'display', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
  'background-color', 'background-image', 'color', 'opacity', 'visibility',
  'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant', 'line-height', 'letter-spacing',
  'text-align', 'text-decoration', 'text-transform', 'text-indent', 'vertical-align',
  'white-space', 'word-break', 'overflow-wrap', 'overflow', 'overflow-x', 'overflow-y',
  'position', 'top', 'right', 'bottom', 'left', 'float', 'clear', 'box-sizing',
  'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content', 'align-self',
  'flex-grow', 'flex-shrink', 'flex-basis', 'order', 'gap', 'row-gap', 'column-gap',
  'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row', 'grid-area',
  'transform', 'transform-origin', 'object-fit', 'object-position', 'cursor', 'pointer-events',
  'fill', 'stroke', 'stroke-width', 'stroke-opacity', 'fill-opacity', 'stroke-dasharray',
  'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'text-anchor', 'dominant-baseline',
  'list-style-type', 'list-style-position', 'border-collapse', 'border-spacing', 'table-layout',
  'white-space', 'clip-path', 'filter', 'box-shadow', 'text-shadow', 'resize', 'user-select',
];

/** @param {number} ms @returns {Promise<void>} */
const esperarMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* Retry da figura (MID-02): porta do `captureWithRetry` fiel de
   `figure-preview.cjs:57-76` (#95) — o compositor pode não ter superfície
   pronta logo após a janela escondida mudar de tamanho, e a captura é
   idempotente. Cinco tentativas, pausas de 100 a 400 ms e nenhuma depois
   da última; erro que não é transitório sai na hora e o final sai
   verbatim. Ao vocabulário fiel somam-se as falhas rápidas do passo de
   snapshot do porte (`impressao.rs`), que são a mesma condição de
   superfície na WKWebView; validação, carga, conversão e o prazo de
   15 s do snapshot ficam fora de propósito (determinísticos ou já
   esperaram demais). Só a figura repete: a prévia fiel captura uma vez
   (`activity-preview.cjs`), sem retry. */
const CAPTURA_TENTATIVAS_FIGURA = 5;
const CAPTURA_TRANSITORIA_FIGURA = /UnknownVizError|CopyFromSurface|viz_main|o snapshot falhou|o snapshot voltou sem imagem|o snapshot devolveu imagem nula/i;

/**
 * Tenta a captura nativa até CAPTURA_TENTATIVAS_FIGURA vezes no erro
 * transitório, dormindo 100 + tentativa × 100 ms entre elas.
 * @param {() => Promise<string>} tentarUmaVez a chamada nativa idempotente
 * @param {(ms: number) => Promise<void>} [dormir] o sono entre tentativas (real por padrão; falso nomeado nos testes)
 * @returns {Promise<string>} o PNG em base64 da tentativa que vingou
 */
export async function capturarComRetry(tentarUmaVez, dormir = esperarMs) {
  /** @type {unknown} */
  let ultimoErro;
  for (let tentativa = 0; tentativa < CAPTURA_TENTATIVAS_FIGURA; tentativa += 1) {
    try {
      return await tentarUmaVez();
    } catch (erro) {
      ultimoErro = erro;
      const texto = erro instanceof Error ? erro.message : String(erro);
      if (!CAPTURA_TRANSITORIA_FIGURA.test(texto)) throw erro;
      if (tentativa + 1 < CAPTURA_TENTATIVAS_FIGURA) await dormir(100 + tentativa * 100);
    }
  }
  throw ultimoErro;
}

/**
 * Embute os estilos computados do documento no clone, elemento a elemento
 * (as duas árvores têm a mesma forma: o clone nasce do documento).
 * @param {Document} documento @param {Element} clone
 */
function embutirEstilosComputados(documento, clone) {
  const view = documento.defaultView;
  if (!view) return;
  const origem = documento.documentElement;
  const walkerOrigem = documento.createTreeWalker(origem, /** @type {any} */ (1));
  const walkerClone = documento.createTreeWalker(clone, /** @type {any} */ (1));
  let noOrigem = walkerOrigem.currentNode;
  let noClone = walkerClone.currentNode;
  while (noOrigem && noClone) {
    const computado = view.getComputedStyle(/** @type {Element} */ (noOrigem));
    const estiloClone = /** @type {HTMLElement} */ (noClone).style;
    if (estiloClone) {
      for (const nome of PROPRIEDADES_ESTILO) {
        const valor = computado.getPropertyValue(nome);
        if (valor) estiloClone.setProperty(nome, valor);
      }
    }
    noOrigem = walkerOrigem.nextNode();
    noClone = walkerClone.nextNode();
  }
}

/**
 * Troca cada `<canvas>` do clone pela imagem do bitmap atual (o Chart.js e
 * o canvas puro desenham no bitmap; a serialização levaria a tag vazia).
 * @param {Document} documento @param {Element} clone
 */
function embutirBitmapsDeCanvas(documento, clone) {
  const originais = [...documento.querySelectorAll('canvas')];
  const copias = [...clone.querySelectorAll('canvas')];
  for (let indice = 0; indice < Math.min(originais.length, copias.length); indice += 1) {
    const original = /** @type {HTMLCanvasElement} */ (originais[indice]);
    const copia = /** @type {HTMLElement} */ (copias[indice]);
    try {
      const img = documento.createElementNS('http://www.w3.org/1999/xhtml', 'img');
      img.setAttribute('src', original.toDataURL('image/png'));
      img.setAttribute('style', copia.getAttribute('style') || '');
      img.setAttribute('width', String(original.width));
      img.setAttribute('height', String(original.height));
      copia.replaceWith(img);
    } catch { /* canvas sujo de origem cruzada fica como está */ }
  }
}

/**
 * Troca `src="blob:…"` do clone por URL `data:` (B8): URL de objeto não
 * sobrevive à serialização — a imagem rasterizada nascia quebrada. O blob
 * é lido na view externa (a casca) e o `data:` vai ao clone. A leitura é
 * por `<img>`+canvas primeiro: a CSP da casca é `connect-src 'self'` (a
 * mesma da 1.5.3) e barra o fetch de `blob:` no WKWebView (`Load failed`
 * medido na sonda B8), mas `img-src` cobre `blob:`; o fetch fica de
 * reserva onde ele passa. Falha dos dois é log nomeado, nunca calada.
 * @param {Window} view janela da casca que lê o blob e pinta o canvas
 * @param {string} url a URL `blob:` do clone
 * @returns {Promise<string>} a URL `data:` da imagem
 */
async function lerBlobComoDados(view, url) {
  try {
    return await new Promise((resolve, reject) => {
      const imagem = new view.Image();
      imagem.onload = () => {
        try {
          if (!imagem.naturalWidth || !imagem.naturalHeight) throw new Error('imagem blob sem tamanho');
          const tela = view.document.createElement('canvas');
          tela.width = imagem.naturalWidth;
          tela.height = imagem.naturalHeight;
          const contexto = tela.getContext('2d');
          if (!contexto) throw new Error('canvas 2d indisponível para o blob');
          contexto.drawImage(imagem, 0, 0);
          resolve(tela.toDataURL('image/png'));
        } catch (erro) {
          reject(erro instanceof Error ? erro : new Error(String(erro)));
        }
      };
      imagem.onerror = () => reject(new Error('a imagem blob não carregou'));
      imagem.src = url;
    });
  } catch {
    const resposta = await view.fetch(url);
    if (resposta && resposta.ok === false) throw new Error(`HTTP ${resposta.status}`);
    const blob = await resposta.blob();
    return new Promise((resolve, reject) => {
      const leitor = new view.FileReader();
      leitor.onload = () => resolve(String(leitor.result || ''));
      leitor.onerror = () => reject(new Error('leitura do blob da imagem falhou'));
      leitor.readAsDataURL(blob);
    });
  }
}

/**
 * @param {Document} documento @param {Element} clone
 * @param {(nome: string, detalhe: unknown) => void} registrarReal
 * @param {Window} [viewExterna] janela da casca que lê os blobs
 * @returns {Promise<number>} quantos blobs foram embutidos
 */
async function embutirBlobsComoDados(documento, clone, registrarReal, viewExterna) {
  const view = viewExterna || documento.defaultView;
  if (!view) return 0;
  const copias = [...clone.querySelectorAll('img')];
  let embutidos = 0;
  for (let indice = 0; indice < copias.length; indice += 1) {
    const copia = copias[indice];
    const src = copia.getAttribute('src') || '';
    if (!/^blob:/.test(src)) continue;
    try {
      const dataUrl = await lerBlobComoDados(view, src);
      if (dataUrl.startsWith('data:')) { copia.setAttribute('src', dataUrl); embutidos += 1; }
    } catch (erro) {
      registrarReal('mesaImpressao', `blob não embutido (${erro instanceof Error ? erro.message : String(erro)})`);
    }
  }
  return embutidos;
}

/**
 * Serializa o documento INTEIRO como imagem SVG pronta para rasterizar
 * (prévia e figura, B1/B2): o host fiel captura a janela — a figura
 * impressa é a página toda (margens, aviso de cerca quando não há SVG),
 * não só o primeiro `<svg>`. Estilos computados e bitmaps de canvas são
 * embutidos no clone para o `foreignObject` pintar igual ao documento.
 * @param {Document} documento @param {{largura: number, altura: number}} alvo
 * @param {(nome: string, detalhe: unknown) => void} registrarReal
 * @param {Window} [viewExterna] janela da casca para o fetch dos blobs
 * @returns {Promise<string>}
 */
async function serializarParaImagem(documento, {largura, altura}, registrarReal, viewExterna) {
  const view = documento.defaultView;
  if (!view) throw new Error('impressão sem janela: documento sem view.');
  const serializador = new view.XMLSerializer();
  const clone = documento.documentElement.cloneNode(true);
  embutirEstilosComputados(documento, clone);
  embutirBitmapsDeCanvas(documento, clone);
  await embutirBlobsComoDados(documento, clone, registrarReal, viewExterna);
  for (const script of [...clone.querySelectorAll('script')]) script.remove();
  clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  clone.setAttribute('width', String(largura));
  clone.setAttribute('height', String(altura));
  const interno = serializador.serializeToString(clone);
  return `<?xml version="1.0" encoding="utf-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}"><foreignObject x="0" y="0" width="${largura}" height="${altura}">${interno}</foreignObject></svg>`;
}

/**
 * Rasteriza o SVG serializado pelo comando nativo `casca_mesa_imprimir`
 * (WKWebView escondida + `takeSnapshot`) e devolve o PNG em base64 (sem o
 * prefixo `data:`, como o `screenshot.data` do host fiel) — o canvas JS
 * contamina com qualquer SVG que tenha `foreignObject` no WebKit (medido
 * na sonda), e o documento impresso é sempre um foreignObject de página
 * inteira. O PNG nativo pode sair em 2x (tela Retina); o contrato fiel é
 * em CSS px, então redesenho no tamanho alvo quando a escala difere.
 * @param {Document} documento @param {string} svgTexto @param {number} largura @param {number} altura
 * @param {((svgTexto: string, largura: number, altura: number) => Promise<string>) | null} capturar
 * @param {boolean} repetirTransitorio true só na figura (MID-02): a chamada nativa idempotente ganha o retry do host fiel
 * @param {(ms: number) => Promise<void>} [dormir] o sono entre tentativas do retry (real por padrão)
 * @returns {Promise<string>}
 */
async function capturarPngNativo(documento, svgTexto, largura, altura, capturar, repetirTransitorio, dormir) {
  const view = documento.defaultView;
  if (!view) throw new Error('impressão sem janela: documento sem view.');
  if (typeof capturar !== 'function') {
    throw new Error('impressão: captura nativa indisponível (falta o comando casca_mesa_imprimir no host).');
  }
  const bruto = repetirTransitorio
    ? await capturarComRetry(() => capturar(svgTexto, largura, altura), dormir)
    : await capturar(svgTexto, largura, altura);
  if (typeof bruto !== 'string' || bruto.length === 0) {
    throw new Error(`impressão: a captura nativa devolveu ${typeof bruto === 'string' ? 'string vazia' : typeof bruto}; esperado PNG em base64.`);
  }
  const imagem = new view.Image();
  await new Promise((resolve, reject) => {
    imagem.onload = () => resolve(undefined);
    imagem.onerror = () => reject(new Error('impressão: o PNG nativo não decodificou para normalizar a escala.'));
    imagem.src = `data:image/png;base64,${bruto}`;
  });
  if (imagem.naturalWidth === largura && imagem.naturalHeight === altura) return bruto;
  const canvas = documento.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  const contexto = canvas.getContext('2d');
  if (!contexto) throw new Error('impressão: canvas 2d indisponível.');
  contexto.drawImage(imagem, 0, 0, largura, altura);
  return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
}

/**
 * @param {{documentRef?: Document | null, registrarReal?: (nome: string, detalhe: unknown) => void, prazoMs?: number, capturar?: ((svgTexto: string, largura: number, altura: number) => Promise<string>) | null, dormir?: (ms: number) => Promise<void>}} [deps]
 * @returns {{imprimir: (documentoHtml: string, alvo: {largura: number, altura: number, tema?: string, figura?: boolean}) => Promise<{data: string, mimeType: string, width: number, height: number}>,
 *   medirFolha: (documentoHtml: string, largura: number) => Promise<number>}}
 */
export function criarImpressora(deps = {}) {
  const documentoRef = deps.documentoRef === undefined
    ? (typeof document !== 'undefined' ? document : null) : deps.documentoRef;
  const registrarReal = deps.registrarReal || (() => {});
  const prazoMs = deps.prazoMs || 10000;
  const capturar = typeof deps.capturar === 'function' ? deps.capturar : null;
  const dormirRetry = typeof deps.dormir === 'function' ? deps.dormir : undefined;

  /**
   * Monta o documento num iframe próprio (fora do medidor), espera a
   * pintura assentar e devolve o iframe e o documento filho.
   * @param {string} documentoHtml @param {number} largura @param {number} altura @param {string} titulo
   */
  async function montarQuadroOculto(documentoHtml, largura, altura, titulo) {
    const quadro = documentoRef.createElement('iframe');
    quadro.style.cssText = `position:fixed;left:-10000px;top:0;width:${largura}px;height:${altura}px;visibility:hidden;border:0`;
    quadro.title = titulo;
    /* `allow-same-origin` sem `allow-scripts`: a folha/figura impressa é
       a variante estática montada no host, então o pai continua lendo
       `contentDocument` e nenhum script embutido no HTML roda. Sem a
       permissão de mesma origem a origem opaca tornaria a impressão
       impossível (medido na sonda). */
    quadro.setAttribute('sandbox', 'allow-same-origin');
    quadro.setAttribute('referrerpolicy', 'no-referrer');
    (documentoRef.body || documentoRef.documentElement).appendChild(quadro);
    try {
      const carregou = new Promise((resolve) => {
        quadro.addEventListener('load', () => resolve(true), {once: true});
      });
      quadro.srcdoc = documentoHtml;
      const inicio = Date.now();
      while (Date.now() - inicio < prazoMs) {
        const pronto = await Promise.race([carregou, esperarMs(200).then(() => false)]);
        /* Sem atalho por readyState: o documento inicial em branco do
           iframe já nasce `complete` antes do srcdoc montar. */
        if (pronto) break;
      }
      const filho = quadro.contentDocument;
      if (!filho || filho.readyState !== 'complete') {
        throw new Error(`impressão: o documento não ficou pronto em ${prazoMs} ms.`);
      }
      const viewFilho = filho.defaultView;
      if (viewFilho?.document?.fonts?.ready) {
        await Promise.race([viewFilho.document.fonts.ready, esperarMs(1500)]);
      }
      /* Teto na espera: com a janela encoberta ou minimizada o WebKit suspende
         os quadros, e a impressão pedida pelo tutor nunca voltaria (a janela
         oculta da 1.5.3 captura com `backgroundThrottling: false`). */
      await Promise.race([
        new Promise((resolve) => { viewFilho?.requestAnimationFrame?.(() => viewFilho.requestAnimationFrame(() => resolve(undefined))); }),
        esperarMs(500),
      ]);
      await esperarMs(80);
      return {quadro, filho, viewFilho};
    } catch (erro) {
      quadro.remove();
      throw erro;
    }
  }

  /**
   * Monta o documento num iframe próprio (fora do medidor), espera a
   * pintura assentar e rasteriza `largura` × `altura` em PNG.
   * @param {string} documentoHtml
   * @param {{largura: number, altura: number, tema?: string, figura?: boolean}} alvo
   */
  async function imprimir(documentoHtml, alvo) {
    if (!documentoRef || typeof documentoRef.createElement !== 'function') {
      throw new Error('impressão indisponível sem janela (ambiente de teste).');
    }
    const largura = Math.max(1, Math.round(Number(alvo.largura) || 560));
    const altura = Math.max(1, Math.round(Number(alvo.altura) || 48));
    const {quadro, filho} = await montarQuadroOculto(documentoHtml, largura, altura, alvo.figura ? 'Figura do tutor' : 'Prévia de atividade');
    try {
      const svgTexto = await serializarParaImagem(filho, {largura, altura}, registrarReal, documentoRef.defaultView || undefined);
      const data = await capturarPngNativo(documentoRef, svgTexto, largura, altura, capturar, alvo.figura === true, dormirRetry);
      registrarReal('mesaImpressao', `${alvo.figura ? 'figura' : 'previa'} ${largura}x${altura} tema=${alvo.tema || ''}`);
      return {data, mimeType: 'image/png', width: largura, height: altura};
    } finally {
      quadro.remove();
    }
  }

  /**
   * Altura de conteúdo da folha estática na largura pedida, como o
   * `settle`/`measure` da janela oculta fiel (`desk/activity-preview.cjs:135-156,
   * 182-184,201`; runtime `desk/activity-page-script.cjs:204-215` measure):
   * documento em iframe oculto de `largura × 900` (altura inicial da janela
   * fiel :106), body + margens e `scrollHeight` do root quando maior,
   * esperando parar de mudar por 300 ms (teto 3.000 ms).
   * @param {string} documentoHtml @param {number} largura @returns {Promise<number>}
   */
  async function medirFolha(documentoHtml, largura) {
    if (!documentoRef || typeof documentoRef.createElement !== 'function') {
      throw new Error('impressão indisponível sem janela (ambiente de teste).');
    }
    const larguraLimpa = Math.max(1, Math.round(Number(largura) || 800));
    const {quadro, filho, viewFilho} = await montarQuadroOculto(documentoHtml, larguraLimpa, 900, 'Folha da peça');
    try {
      const inicio = Date.now();
      let ultima = -1;
      let mudou = Date.now();
      while (Date.now() - inicio < 3000) {
        const body = filho.body;
        const root = filho.documentElement;
        let altura = 0;
        if (body && viewFilho && typeof viewFilho.getComputedStyle === 'function') {
          const style = viewFilho.getComputedStyle(body);
          altura = body.getBoundingClientRect().height + (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
        }
        if (root && root.scrollHeight > root.clientHeight) altura = Math.max(altura, root.scrollHeight);
        altura = Math.ceil(altura);
        const lida = altura > 0 ? altura : 0;
        if (lida !== ultima) {
          ultima = lida;
          mudou = Date.now();
        } else if (Date.now() - mudou >= 300) {
          break;
        }
        await esperarMs(40);
      }
      return Math.max(0, Math.round(ultima < 0 ? 0 : ultima));
    } finally {
      quadro.remove();
    }
  }

  return {imprimir, medirFolha};
}
