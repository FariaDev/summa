// @ts-check
/* Correção das mensagens do tutor (`tutor-chat.css:155`) que só vale em
   WebKit (WKWebView no macOS, WebKitGTK no Linux): em `win32`
   (WebView2/Chromium, o mesmo motor da fiel) nada é inserido e `#messages`
   mantém `content-visibility:auto;contain-intrinsic-size:auto 160px` como
   na fiel. O gate é o mesmo de `pre-mono-shim.mjs` e a proximidade (150%
   do viewport) reaproveita `FATOR_PROXIMIDADE_MODELOS` de
   `modelos-rolagem-shim.mjs`, sem desligar `content-visibility:auto`
   globalmente. */
import {plataformaUsaCorrecoesWebKit} from './pre-mono-shim.mjs';
import {FATOR_PROXIMIDADE_MODELOS} from './modelos-rolagem-shim.mjs';

/** Altura reservada da mensagem bloqueada (`contain-intrinsic-size:auto 160px`
 *  em `casca-real/src/tutor/tutor-chat.css:155`). Também serve de histerese
 *  de saída (encolhimento máximo de uma bolha bloqueada de 160px→0px). */
export const ALTURA_RESERVA_MENSAGEM = 160;

/** Fator de margem de proximidade (150% do viewport, espelho do Chromium). */
export const FATOR_PROXIMIDADE_MENSAGENS = FATOR_PROXIMIDADE_MODELOS;

export const CLASSE_MENSAGEM_MATERIALIZADA = 'shim-msg-materializada';

export const ID_ESTILO_MENSAGENS_ROLAGEM = 'shim-mensagens-rolagem';

/* Sem `contain-intrinsic-size:none`: ele apagaria a altura lembrada pelo
   `auto 160px` da folha, e a mensagem que sai da margem voltaria a 160px,
   deslocando a conversa visível (279px medidos no WKWebView em 19/12). */
export const REGRA_CSS_MENSAGENS_MATERIALIZADAS = `#messages>.message:not(:last-child).${CLASSE_MENSAGEM_MATERIALIZADA}{content-visibility:visible}`;

/**
 * Calcula, em lote sobre o layout atual, quais mensagens devem entrar ou sair
 * de `.shim-msg-materializada`. Entram as que cruzam a margem exata de 150% do
 * viewport (corrigindo eventual desbloqueio prévio do WebKit acima de 160px);
 * saem as já materializadas que ficam além da margem + 160px de histerese,
 * evitando oscilação na borda sem perder a virtualização em conversas longas.
 * @param {Array<{esq: number, topo: number, largura: number, altura: number, materializada?: boolean}>} mensagens
 * @param {{esq: number, topo: number, largura: number, altura: number}} caixaLista
 * @param {{largura: number, altura: number}} caixaViewport
 * @param {number} [fator]
 * @returns {{adicionar: number[], remover: number[]}}
 */
export function calcularMaterializacaoMensagens(
  mensagens,
  caixaLista,
  caixaViewport,
  fator = FATOR_PROXIMIDADE_MENSAGENS,
) {
  if (!Array.isArray(mensagens) || mensagens.length === 0) return {adicionar: [], remover: []};
  const larguraViewport = Math.max(0, Number(caixaViewport?.largura) || 0);
  const alturaViewport = Math.max(0, Number(caixaViewport?.altura) || 0);
  if (!(larguraViewport > 0) || !(alturaViewport > 0)) return {adicionar: [], remover: []};
  const recorteEsq = Math.max(Number(caixaLista.esq), 0);
  const recorteDir = Math.min(Number(caixaLista.esq) + Number(caixaLista.largura), larguraViewport);
  const recorteTopo = Math.max(Number(caixaLista.topo), 0);
  const recorteBase = Math.min(Number(caixaLista.topo) + Number(caixaLista.altura), alturaViewport);
  if (!(recorteDir > recorteEsq) || !(recorteBase > recorteTopo)) return {adicionar: [], remover: []};
  const margemX = fator * larguraViewport;
  const margemY = fator * alturaViewport;
  const margemSaidaX = margemX + ALTURA_RESERVA_MENSAGEM;
  const margemSaidaY = margemY + ALTURA_RESERVA_MENSAGEM;
  let deslocamento = 0;
  /** @type {number[]} */
  const adicionar = [];
  /** @type {number[]} */
  const remover = [];
  mensagens.forEach((msg, indice) => {
    const materializada = Boolean(msg.materializada);
    const alturaReal = Math.max(0, Number(msg.altura) || 0);
    const topoBruto = Number(msg.topo);
    const naVista = topoBruto < recorteBase && topoBruto + alturaReal > recorteTopo;
    // Só desconta excesso acima de 160px em mensagem VISÍVEL: fora da vista,
    // altura > 160px sem nossa classe vem do `contain-intrinsic-size: auto`
    // lembrado de pintura anterior (e não deve deslocar as mensagens seguintes).
    const autoDesbloqueada = !materializada && naVista && alturaReal > ALTURA_RESERVA_MENSAGEM + 0.01;
    const topo = topoBruto - deslocamento;
    const base = topo + alturaReal;
    const esq = Number(msg.esq);
    const dir = esq + Math.max(0, Number(msg.largura) || 0);
    const cruzaEntrada = esq - margemX < recorteDir && dir + margemX > recorteEsq
      && topo - margemY < recorteBase && base + margemY > recorteTopo;
    if (cruzaEntrada && !materializada) {
      adicionar.push(indice);
    } else if (materializada) {
      const baseAtual = topoBruto + alturaReal;
      const cruzaSaida = esq - margemSaidaX < recorteDir && dir + margemSaidaX > recorteEsq
        && topoBruto - margemSaidaY < recorteBase && baseAtual + margemSaidaY > recorteTopo;
      if (!cruzaSaida) remover.push(indice);
    }
    if (autoDesbloqueada) deslocamento += alturaReal - ALTURA_RESERVA_MENSAGEM;
  });
  return {adicionar, remover};
}

/** @param {any} lista @returns {any[]} */
function listarMensagensAlvo(lista) {
  if (typeof lista.querySelectorAll === 'function') {
    return Array.from(lista.querySelectorAll(':scope > .message:not(:last-child)'));
  }
  if (lista.children) {
    const filhos = Array.from(lista.children);
    return filhos.slice(0, Math.max(0, filhos.length - 1)).filter((el) => el.classList?.contains('message'));
  }
  return [];
}

/**
 * Roda uma mudança de altura sem mover o que está na tela: mede a primeira
 * mensagem que começa dentro da vista antes e depois, e devolve a diferença ao
 * `scrollTop` antes da pintura. Quem está no fim continua no fim; no topo, o
 * começo da conversa fica no topo. O WebKit não tem essa âncora
 * (`overflow-anchor`), e o Chromium da 1.5.3 tem.
 * @param {any} documento @param {any} lista @param {() => void} mudar
 */
function segurandoLeitura(documento, lista, mudar) {
  // No modo rolagem (`body.chat-scroll`), quem rola é `#chat`.
  const chat = documento.querySelector('#chat');
  const rolador = chat && chat.scrollHeight > chat.clientHeight + 1 ? chat : lista;
  const noFim = rolador.scrollHeight - rolador.scrollTop - rolador.clientHeight <= 2;
  const topoVista = rolador.getBoundingClientRect().top;
  const ancora = Array.from(lista.children).find((/** @type {any} */ el) => el.getBoundingClientRect().top >= topoVista) || lista.lastElementChild;
  const antes = ancora.getBoundingClientRect().top;
  mudar();
  const desvio = ancora.getBoundingClientRect().top - antes;
  if (noFim) rolador.scrollTop = rolador.scrollHeight;
  else if (Math.abs(desvio) > 0.5 && rolador.scrollTop > 0) rolador.scrollTop += desvio;
}

/**
 * Calcula e aplica `.shim-msg-materializada` nas mensagens `:not(:last-child)`
 * dentro de 150% do viewport (e remove das que saíram além da histerese).
 * @param {any} documento
 * @param {any} [janela]
 * @returns {{adicionadas: number, removidas: number}}
 */
export function materializarMensagensProximas(documento, janela = documento?.defaultView || globalThis) {
  const lista = documento?.querySelector ? documento.querySelector('#messages') : null;
  if (!lista || typeof lista.getBoundingClientRect !== 'function') return {adicionadas: 0, removidas: 0};
  const caixaListaBruta = lista.getBoundingClientRect();
  if (!(caixaListaBruta.width > 0) || !(caixaListaBruta.height > 0)) return {adicionadas: 0, removidas: 0};
  let esq = caixaListaBruta.left;
  let topo = caixaListaBruta.top;
  let dir = caixaListaBruta.left + caixaListaBruta.width;
  let base = caixaListaBruta.top + caixaListaBruta.height;
  // No modo rolagem (`body.chat-scroll`), quem rola e recorta é `#chat`.
  const chat = documento?.querySelector ? documento.querySelector('#chat') : null;
  if (chat && chat !== lista && typeof chat.getBoundingClientRect === 'function') {
    const caixaChat = chat.getBoundingClientRect();
    if (caixaChat.width > 0 && caixaChat.height > 0) {
      esq = Math.max(esq, caixaChat.left);
      topo = Math.max(topo, caixaChat.top);
      dir = Math.min(dir, caixaChat.left + caixaChat.width);
      base = Math.min(base, caixaChat.top + caixaChat.height);
    }
  }
  if (!(dir > esq) || !(base > topo)) return {adicionadas: 0, removidas: 0};
  const ultimo = lista.lastElementChild;
  if (ultimo && ultimo.classList?.contains(CLASSE_MENSAGEM_MATERIALIZADA)) {
    ultimo.classList.remove(CLASSE_MENSAGEM_MATERIALIZADA);
  }
  const elementos = listarMensagensAlvo(lista);
  if (elementos.length === 0) return {adicionadas: 0, removidas: 0};
  const mensagens = elementos.map((el) => {
    const r = el.getBoundingClientRect();
    return {
      esq: r.left,
      topo: r.top,
      largura: r.width,
      altura: r.height,
      materializada: el.classList.contains(CLASSE_MENSAGEM_MATERIALIZADA),
    };
  });
  const larguraViewport = Number(janela?.innerWidth) || Number(documento.documentElement?.clientWidth) || 0;
  const alturaViewport = Number(janela?.innerHeight) || Number(documento.documentElement?.clientHeight) || 0;
  const {adicionar, remover} = calcularMaterializacaoMensagens(
    mensagens,
    {esq, topo, largura: dir - esq, altura: base - topo},
    {largura: larguraViewport, altura: alturaViewport},
  );
  const adicionarClasses = () => { for (const indice of adicionar) elementos[indice].classList.add(CLASSE_MENSAGEM_MATERIALIZADA); };
  /* Só há o que segurar se cresce algo que começa acima da vista. No fim da
     conversa quem segura é o próprio app, e medir ali atrasava a abertura. */
  const rolador = chat && chat.scrollHeight > chat.clientHeight + 1 ? chat : lista;
  const empurra = adicionar.some((indice) => mensagens[indice].topo < topo)
    && rolador.scrollHeight - rolador.scrollTop - rolador.clientHeight > 2;
  if (empurra) segurandoLeitura(documento, lista, adicionarClasses);
  else adicionarClasses();
  for (const indice of remover) elementos[indice].classList.remove(CLASSE_MENSAGEM_MATERIALIZADA);
  return {adicionadas: adicionar.length, removidas: remover.length};
}

/** Mensagens medidas por vez e tempo sem rolar antes de medir. */
export const LOTE_AQUECIMENTO = 12;
export const CALMA_AQUECIMENTO_MS = 400;

/** Largura da coluna em que a altura real de cada mensagem já foi vista. @type {WeakMap<object, number>} */
const alturasVistas = new WeakMap();

/**
 * Com a conversa parada, monta por um quadro as mensagens que ninguém viu
 * ainda, do fim para o começo: o WebKit passa a lembrar a altura real delas
 * (`contain-intrinsic-size:auto`), e a primeira subida deixa de trocar 160px
 * pela altura real no meio da rolagem. O que está na tela não sai do lugar: a
 * diferença volta ao `scrollTop` antes da pintura. Casca do histórico longo
 * (`data-lazy-shell`) fica de fora, porque ainda vai mudar de altura; quem
 * tira a classe das distantes é a materialização, no quadro seguinte.
 * @param {any} documento
 * @returns {number} quantas mensagens entraram neste lote (0: nada a fazer)
 */
export function aquecerAlturasDasMensagens(documento) {
  const lista = documento?.querySelector ? documento.querySelector('#messages') : null;
  const largura = Number(lista?.clientWidth) || 0;
  if (!lista || !(largura > 0) || !(Number(lista.clientHeight) > 0)) return 0;
  if (typeof lista.hasAttribute === 'function' && lista.hasAttribute('data-lazy-bg')) return 0;
  const lote = [];
  const alvos = listarMensagensAlvo(lista);
  for (let i = alvos.length - 1; i >= 0 && lote.length < LOTE_AQUECIMENTO; i -= 1) {
    const el = alvos[i];
    if (alturasVistas.get(el) !== largura && !el.hasAttribute('data-lazy-shell')) lote.push(el);
  }
  if (lote.length === 0) return 0;
  segurandoLeitura(documento, lista, () => {
    for (const el of lote) {
      el.classList.add(CLASSE_MENSAGEM_MATERIALIZADA);
      alturasVistas.set(el, largura);
    }
  });
  return lote.length;
}

/**
 * Instala (uma vez por documento) o `MutationObserver` em `#messages`
 * (`childList: true`), listeners passivos de `scroll` em `#messages` (e `#chat`
 * quando existir) e `resize` na janela. Expõe `desconectar()` para limpeza.
 * @param {any} documento
 */
function instalarCicloMaterializacaoMensagens(documento) {
  if (!documento || documento.__shimMensagensRolagemCiclo) return;
  const lista = documento.querySelector ? documento.querySelector('#messages') : null;
  if (!lista || typeof lista.addEventListener !== 'function') return;
  const janela = documento.defaultView || globalThis;
  const chat = documento.querySelector ? documento.querySelector('#chat') : null;
  const executar = () => {
    try { return materializarMensagensProximas(documento, janela); } catch { return {adicionadas: 0, removidas: 0}; }
  };
  let agendado = false;
  /* Com o divisor andando, cada quadro muda a altura das mensagens e rola a
     conversa. Trocar as mensagens montadas nessa hora refaz o layout delas
     várias vezes; o que está na tela já aparece sozinho, e a conta sai ao soltar. */
  let arrastando = false;
  const aoArrastar = (/** @type {any} */ evento) => {
    arrastando = Boolean(evento?.detail?.active);
    if (!arrastando) aoMudar();
  };
  /** @type {number|null} */
  let quadro = null;
  const agendar = () => {
    if (agendado || arrastando) return;
    agendado = true;
    const rodar = () => { agendado = false; quadro = null; executar(); };
    if (typeof janela.requestAnimationFrame === 'function') quadro = janela.requestAnimationFrame(rodar);
    else rodar();
  };
  /** @type {any} */
  let espera = null;
  /* A rolagem que o próprio aquecimento fez para segurar a leitura. */
  let topoNosso = '';
  const topoAgora = () => `${lista.scrollTop}/${chat?.scrollTop}`;
  const aquecer = () => {
    espera = null;
    if (typeof janela.requestAnimationFrame !== 'function') return;
    janela.requestAnimationFrame(() => {
      if (espera !== null || !documento.__shimMensagensRolagemCiclo) return;
      try { if (aquecerAlturasDasMensagens(documento) > 0) { topoNosso = topoAgora(); agendar(); espera = janela.setTimeout(aquecer, 40); } } catch { /* fica a altura reservada */ }
    });
  };
  /* Qualquer rolagem, mensagem nova ou mudança de tamanho recomeça a espera. */
  const aquecerDepois = () => {
    if (typeof janela.setTimeout !== 'function') return;
    if (espera !== null) janela.clearTimeout(espera);
    espera = janela.setTimeout(aquecer, CALMA_AQUECIMENTO_MS);
  };
  const aoMudar = () => { agendar(); aquecerDepois(); };
  const aoRolar = () => { if (topoAgora() === topoNosso) agendar(); else aoMudar(); };
  const Observador = janela.MutationObserver || globalThis.MutationObserver;
  /** @type {MutationObserver|null} */
  let observador = null;
  if (typeof Observador === 'function') {
    observador = new Observador(aoMudar);
    // Só `childList`: não observar `class` evita loop ao alternar a própria classe.
    observador.observe(lista, {childList: true});
  }
  lista.addEventListener('scroll', aoRolar, {passive: true});
  if (chat && chat !== lista && typeof chat.addEventListener === 'function') {
    chat.addEventListener('scroll', aoRolar, {passive: true});
  }
  if (typeof janela.addEventListener === 'function') {
    janela.addEventListener('resize', aoMudar);
    janela.addEventListener('desk-drag', aoArrastar);
  }
  const desconectar = () => {
    if (observador) observador.disconnect();
    lista.removeEventListener('scroll', aoRolar);
    if (chat && chat !== lista && typeof chat.removeEventListener === 'function') {
      chat.removeEventListener('scroll', aoRolar);
    }
    if (typeof janela.removeEventListener === 'function') {
      janela.removeEventListener('resize', aoMudar);
      janela.removeEventListener('desk-drag', aoArrastar);
    }
    if (quadro !== null && typeof janela.cancelAnimationFrame === 'function') janela.cancelAnimationFrame(quadro);
    if (espera !== null) janela.clearTimeout(espera);
    espera = null;
    quadro = null;
    agendado = false;
    documento.__shimMensagensRolagemCiclo = null;
  };
  documento.__shimMensagensRolagemCiclo = {executar, aquecerDepois, desconectar};
  executar();
  aquecerDepois();
}

/**
 * Aplica a materialização por proximidade (150%) em `#messages` só onde o
 * motor é WebKit: em `win32` não insere `<style>` nem instala observer ou
 * listeners. Idempotente.
 * @param {any} documento
 * @param {string} plataforma
 * @param {(metodo: string, detalhe?: unknown) => void} [registrarReal]
 * @returns {boolean}
 */
export function aplicarCorrecoesMensagensRolagem(documento, plataforma, registrarReal = () => {}) {
  if (!plataformaUsaCorrecoesWebKit(plataforma)) return false;
  if (!documento || !documento.head) return false;
  if (!documento.getElementById(ID_ESTILO_MENSAGENS_ROLAGEM)) {
    const estilo = documento.createElement('style');
    estilo.id = ID_ESTILO_MENSAGENS_ROLAGEM;
    estilo.textContent = REGRA_CSS_MENSAGENS_MATERIALIZADAS;
    documento.head.appendChild(estilo);
    registrarReal('mensagensRolagemEstilo',
      'materialização por proximidade (150% do viewport) em #messages sem desligar content-visibility:auto globalmente');
  }
  instalarCicloMaterializacaoMensagens(documento);
  return true;
}
