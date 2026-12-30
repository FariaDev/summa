// @ts-check
/* Correções do popover de modelos (fatia opencode-popover-rolagem) que só
   valem em WebKit (WKWebView no macOS, WebKitGTK no Linux): em `win32`
   (WebView2/Chromium, o mesmo motor da fiel) nada é inserido e as linhas
   mantêm `content-visibility:auto;contain-intrinsic-size:auto 36px` como
   na fiel. O gate é o mesmo de `pre-mono-shim.mjs`. */
import {plataformaUsaCorrecoesWebKit} from './pre-mono-shim.mjs';

/** Mistura de proximidade do `content-visibility:auto` do Chromium
 *  (`DisplayLockDocumentState::kViewportMarginPercentage = 150`): a margem
 *  é 150% do viewport raiz aplicada ao retângulo da linha antes do recorte
 *  do contêiner de rolagem (o `.model-list`). */
export const FATOR_PROXIMIDADE_MODELOS = 1.5;

/** Altura reservada da linha bloqueada (conteúdo 36px + padding 6+6 do
 *  `.model-row`/`contain-intrinsic-size:auto 36px` em model-picker.css). */
export const ALTURA_RESERVA_LINHA_MODELOS = 48;

export const CLASSE_LINHA_MATERIALIZADA = 'shim-modelo-materializado';

/** Calcula, em lote sobre o layout ATUAL (antes de materializar), quais
 *  linhas o Chromium materializaria nesta posição. Corrige o deslocamento
 *  quando o WebKit já desbloqueou sozinho alguma linha visível (altura real
 *  > reserva sem a nossa classe): no estado pré-lote da fiel ela ainda teria
 *  48px, então as linhas seguintes sobem `altura - reserva` na conta. */
export function calcularMaterializacaoModelos(
  linhas,
  caixaLista,
  caixaViewport,
  fator = FATOR_PROXIMIDADE_MODELOS,
) {
  if (!Array.isArray(linhas) || linhas.length === 0) return [];
  const larguraViewport = Math.max(0, Number(caixaViewport?.largura) || 0);
  const alturaViewport = Math.max(0, Number(caixaViewport?.altura) || 0);
  if (!(larguraViewport > 0) || !(alturaViewport > 0)) return [];
  const recorteEsq = Math.max(Number(caixaLista.esq), 0);
  const recorteDir = Math.min(Number(caixaLista.esq) + Number(caixaLista.largura), larguraViewport);
  const recorteTopo = Math.max(Number(caixaLista.topo), 0);
  const recorteBase = Math.min(Number(caixaLista.topo) + Number(caixaLista.altura), alturaViewport);
  if (!(recorteDir > recorteEsq) || !(recorteBase > recorteTopo)) return [];
  const margemX = fator * larguraViewport;
  const margemY = fator * alturaViewport;
  let deslocamento = 0;
  /** @type {number[]} */
  const pendentes = [];
  linhas.forEach((linha, indice) => {
    const materializada = Boolean(linha.materializada);
    const alturaReal = Math.max(0, Number(linha.altura) || 0);
    const autoDesbloqueada = !materializada && alturaReal > ALTURA_RESERVA_LINHA_MODELOS + 0.01;
    const topo = Number(linha.topo) - deslocamento;
    const alturaFielPreLote = materializada ? alturaReal : ALTURA_RESERVA_LINHA_MODELOS;
    const base = topo + alturaFielPreLote;
    const esq = Number(linha.esq);
    const dir = esq + Math.max(0, Number(linha.largura) || 0);
    const cruza = esq - margemX < recorteDir && dir + margemX > recorteEsq
      && topo - margemY < recorteBase && base + margemY > recorteTopo;
    if (cruza && !materializada) pendentes.push(indice);
    if (autoDesbloqueada) deslocamento += alturaReal - ALTURA_RESERVA_LINHA_MODELOS;
  });
  return pendentes;
}

/** Aplica as classes de materialização no DOM real do popover. */
export function materializarLinhasProximasModelos(documento, janela = documento?.defaultView || globalThis) {
  const lista = documento?.querySelector ? documento.querySelector('#model-pop .model-list') : null;
  if (!lista || typeof lista.getBoundingClientRect !== 'function') return 0;
  const caixa = lista.getBoundingClientRect();
  if (!(caixa.width > 0) || !(caixa.height > 0)) return 0;
  const elementos = Array.from(lista.querySelectorAll('.model-row[data-row]'));
  if (elementos.length === 0) return 0;
  const linhas = elementos.map((elemento, indice) => {
    const r = elemento.getBoundingClientRect();
    return {
      indice,
      esq: r.left,
      topo: r.top,
      largura: r.width,
      altura: r.height,
      materializada: elemento.classList.contains(CLASSE_LINHA_MATERIALIZADA),
    };
  });
  const larguraViewport = Number(janela?.innerWidth) || Number(documento.documentElement?.clientWidth) || 0;
  const alturaViewport = Number(janela?.innerHeight) || Number(documento.documentElement?.clientHeight) || 0;
  const pendentes = calcularMaterializacaoModelos(
    linhas,
    {esq: caixa.left, topo: caixa.top, largura: caixa.width, altura: caixa.height},
    {largura: larguraViewport, altura: alturaViewport},
  );
  for (const indice of pendentes) elementos[indice].classList.add(CLASSE_LINHA_MATERIALIZADA);
  return pendentes.length;
}

/** Mede, no DOM vivo do popover, o corte de texto de cada linha visível:
 *  número de linhas renderizadas e se há elipse no nome e na nota, via
 *  `Range.getClientRects` e overflow do elemento. Autônoma de propósito:
 *  a mesma função roda no porte (sonda) e na fiel (CDP). */
export function medirTextoLinhasModelos(documento) {
  const lista = documento && documento.querySelector ? documento.querySelector('#model-pop .model-list') : null;
  if (!lista) return {caixaLista: null, paddingLeft: null, paddingRight: null, paddingHorizontal: null, linhas: []};
  const janela = documento.defaultView || globalThis;
  const lerEstilo = janela.getComputedStyle.bind(janela);
  const Filtro = janela.NodeFilter || globalThis.NodeFilter;
  const caixa = lista.getBoundingClientRect();
  const caixaLista = [caixa.x, caixa.y, caixa.width, caixa.height].map((n) => Math.round(n * 100) / 100);
  const estiloLista = lerEstilo(lista);
  const paddingLeft = Number.parseFloat(estiloLista?.paddingLeft) || 0;
  const paddingRight = Number.parseFloat(estiloLista?.paddingRight) || 0;
  const linhas = [];
  for (const linha of Array.from(lista.querySelectorAll('.model-row[data-row]'))) {
    const r = linha.getBoundingClientRect();
    const visivel = r.width > 0 && r.height > 0
      && r.left < caixa.right && r.right > caixa.left
      && r.top < caixa.bottom && r.bottom > caixa.top;
    if (!visivel) continue;
    const medir = (el) => {
      if (!el) return null;
      const cs = lerEstilo(el);
      const er = el.getBoundingClientRect();
      const retangulos = [];
      const caminhante = documento.createTreeWalker(el, Filtro ? Filtro.SHOW_TEXT : 4);
      let no = caminhante.nextNode();
      while (no) {
        if (no.nodeValue && no.nodeValue.trim()) {
          const alcance = documento.createRange();
          alcance.selectNodeContents(no);
          for (const q of Array.from(alcance.getClientRects())) {
            if (q.width > 0.01 && q.height > 0.01) retangulos.push(q);
          }
        }
        no = caminhante.nextNode();
      }
      const tops = [];
      const topsVisiveis = [];
      for (const q of retangulos) {
        if (!tops.some((t) => Math.abs(t - q.top) < 1)) tops.push(q.top);
        if (q.bottom > er.top + 0.01 && q.top < er.bottom - 0.01
          && !topsVisiveis.some((t) => Math.abs(t - q.top) < 1)) topsVisiveis.push(q.top);
      }
      const overflowX = el.scrollWidth > el.clientWidth + 0.5;
      const overflowY = el.scrollHeight > el.clientHeight + 0.5;
      const limiteLinhas = Number.parseInt(cs.getPropertyValue('-webkit-line-clamp') || cs.webkitLineClamp || '0', 10) || 0;
      const linhasRenderizadas = topsVisiveis.length || tops.length;
      const linhasTexto = tops.length;
      const elipse = cs.whiteSpace === 'nowrap'
        ? (cs.textOverflow === 'ellipsis' && overflowX)
        : (limiteLinhas > 0 ? (overflowY || linhasTexto > linhasRenderizadas) : (overflowX || overflowY));
      return {
        texto: String(el.textContent || '').replace(/\s+/g, ' ').trim(),
        linhasRenderizadas,
        linhasTexto,
        elipse,
        overflowX,
        overflowY,
        lineClamp: limiteLinhas,
        whiteSpace: cs.whiteSpace,
        textOverflow: cs.textOverflow,
        display: cs.display,
        caixa: [er.x, er.y, er.width, er.height].map((n) => Math.round(n * 100) / 100),
      };
    };
    linhas.push({
      id: linha.id,
      dataRow: linha.dataset ? linha.dataset.row : null,
      key: linha.dataset ? linha.dataset.key || '' : '',
      titulo: linha.getAttribute ? linha.getAttribute('title') || '' : '',
      rect: [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 100) / 100),
      nome: medir(linha.querySelector('.model-row-name')),
      nota: medir(linha.querySelector('.model-row-note')),
    });
  }
  return {
    caixaLista,
    paddingLeft: Math.round(paddingLeft * 100) / 100,
    paddingRight: Math.round(paddingRight * 100) / 100,
    paddingHorizontal: Math.round((paddingLeft + paddingRight) * 100) / 100,
    linhas,
  };
}

/** Intercepta `hidden` do `#model-pop` sem observer global: o fluxo real do
 *  app abre/fecha o popover atribuindo `.hidden` no elemento. */
function interceptarPopoverModelos(documento, aoAbrir, aoFechar) {
  const pop = documento && documento.querySelector ? documento.querySelector('#model-pop') : null;
  if (!pop) return false;
  const janela = documento.defaultView || globalThis;
  const prototipo = janela && janela.HTMLElement ? janela.HTMLElement.prototype : null;
  const descritor = prototipo ? Object.getOwnPropertyDescriptor(prototipo, 'hidden') : null;
  let estado = Boolean(pop.hidden);
  const ler = () => (descritor && typeof descritor.get === 'function' ? Boolean(descritor.get.call(pop)) : estado);
  const escrever = (valor) => {
    if (descritor && typeof descritor.set === 'function') descritor.set.call(pop, valor);
    else estado = Boolean(valor);
  };
  const definir = (valor) => {
    const antes = ler();
    escrever(valor);
    const agora = ler();
    if (antes === agora) return;
    if (agora) aoFechar();
    else aoAbrir();
  };
  Object.defineProperty(pop, 'hidden', {configurable: true, enumerable: true, get: ler, set: definir});
  if (!ler()) aoAbrir();
  return true;
}

/** Liga a materialização só enquanto o popover está aberto: observer no nó
 *  `#model-pop .model-list` e listeners de rolagem/resize são desligados ao
 *  fechar, sem vazar em abrir/fechar repetidos. */
function instalarCicloMaterializacaoModelos(documento) {
  if (!documento || documento.__shimModelosRolagemCiclo) return;
  const janela = documento.defaultView || globalThis;
  const executar = () => {
    try { materializarLinhasProximasModelos(documento, janela); } catch { /* lista ainda sem caixa */ }
  };
  let parar = null;
  const ativar = () => {
    if (parar) return;
    const lista = documento.querySelector ? documento.querySelector('#model-pop .model-list') : null;
    if (!lista || typeof lista.addEventListener !== 'function') return;
    let agendado = false;
    let quadro = null;
    const agendar = () => {
      if (agendado) return;
      agendado = true;
      const rodar = () => { agendado = false; quadro = null; executar(); };
      if (typeof janela.requestAnimationFrame === 'function') quadro = janela.requestAnimationFrame(rodar);
      else rodar();
    };
    const Observador = janela.MutationObserver || globalThis.MutationObserver;
    let observador = null;
    if (typeof Observador === 'function') {
      observador = new Observador(agendar);
      observador.observe(lista, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style', 'class'],
      });
    }
    lista.addEventListener('scroll', agendar, {passive: true});
    if (typeof janela.addEventListener === 'function') janela.addEventListener('resize', agendar);
    parar = () => {
      if (observador) observador.disconnect();
      lista.removeEventListener('scroll', agendar);
      if (typeof janela.removeEventListener === 'function') janela.removeEventListener('resize', agendar);
      if (quadro !== null && typeof janela.cancelAnimationFrame === 'function') janela.cancelAnimationFrame(quadro);
      quadro = null;
      agendado = false;
      parar = null;
    };
    executar();
  };
  const desativar = () => { if (parar) parar(); };
  documento.__shimModelosRolagemCiclo = {ativar, desativar};
  interceptarPopoverModelos(documento, ativar, desativar);
}

/** Aplica as correções do popover de modelos só onde o motor é WebKit:
 *  em `win32` não insere `<style>` nem instala materialização. Idempotente. */
export function aplicarCorrecoesModelosRolagem(documento, plataforma, registrarReal = () => {}) {
  if (!plataformaUsaCorrecoesWebKit(plataforma)) return false;
  if (!documento || !documento.head) return false;
  if (!documento.getElementById('shim-modelos-rolagem')) {
    const estilo = documento.createElement('style');
    estilo.id = 'shim-modelos-rolagem';
    /* A barra thin do `.model-list` ocupa 13px no WebKit do macOS contra 11px
       no Chromium (medido; o conteúdo de 314px com padding 4/6 resulta em
       293px de linha na fiel). O padding direito 4px escopado devolve os
       293px da linha no WKWebView sem mexer na folha vendorizada; só vale no
       macOS, onde a barra foi medida.
       No Linux (WebKitGTK, overlay default) a barra mede 0px; a fiel 1.5.3
       Linux medida no dispatch 50637284811 dá larguraLista=314,
       larguraLinha=294, larguraBarra=10 e paddingHorizontalLista=10 (4+6),
       então o padding direito 16px (6 + 10) fecha a conta com barra 0:
       paddingHorizontalLista=20 → linha 314 - 20 = 294 (Δ=0; o 17px
       provisório dava linha 293px). `GTK_OVERLAY_SCROLLING=0`
       foi descartado porque o `scrollbarSize` do Adwaita 2.44/2.46 é 21px, o
       que fazia o `.model-list` reservar 21px (linha 283px, -10px). */
    const regraBarra = plataforma === 'darwin'
      ? '.model-pop .model-list{padding-right:4px}'
      : plataforma === 'linux'
        ? '.model-pop .model-list{padding-right:16px}'
        : '';
    estilo.textContent = `.model-row[data-row].${CLASSE_LINHA_MATERIALIZADA}{content-visibility:visible;contain-intrinsic-size:none}`
      + regraBarra;
    documento.head.appendChild(estilo);
    registrarReal('modelosRolagemEstilo',
      `materialização por proximidade (150% do viewport)`);
  }
  instalarCicloMaterializacaoModelos(documento);
  return true;
}
