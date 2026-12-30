// @ts-check
/* Largura útil das listas de mensagens do tutor (#messages e
   #sidechat-messages) sob a barra clássica `thin`: mesma causa e mesmo padrão
   de `ajustarLarguraCorpoConfig`/`ajustarLarguraCorpoBackup` (shim-boot.mjs).
   Na fiel 1.5.3 (Chromium), `:where(*){scrollbar-width:thin}` (desk/style.css:225-226;
   casca-real/style.css:225-226) reserva 11px nas listas que rolam: #messages
   390 -> artigo 355 (padding `var(--space-4) var(--space-5)` em
   desk/src/tutor/tutor-chat.css:110 e artigo em :150, `--space-5` em
   desk/style.css:138) e #sidechat-messages 399 -> artigo 364 (padding
   `var(--pad)` em desk/src/support-sidechat.css:55, `--pad` em
   desk/style.css:175). A WKWebView reserva 13px e o texto fica 2px mais
   estreito (355x353 e 364x362). Só o WebKit recebe o ajuste
   (`plataformaUsaCorrecoesWebKit` de pre-mono-shim.mjs); em win32 (WebView2,
   Chromium igual à fiel) nada é ligado e nenhuma leitura é feita. No Linux
   (WebKitGTK, barra overlay de 0px) o cálculo próprio reserva a calha de 10px
   da fiel (`RESERVA_BARRA_FIEL_LINUX`) só com transbordo real; sem transbordo
   (`scrollHeight <= clientHeight`) o inline fica vazio e a largura é a da
   fiel sem a reserva.

   O módulo não fixa o padding da folha: guarda por lista o padding-direito
   lido do estilo computado sem o inline do shim (WeakMap). Com o inline do
   shim aplicado e o valor guardado válido, calcula pelo valor guardado sem
   limpar nem reler a folha — só escreve se o resultado mudar, então chamadas
   repetidas não acumulam desconto nem gastam escritas. O valor guardado é
   invalidado (aí sim limpa o inline uma vez e relê) quando a folha pode
   mudar: classe do body ou da lista e resize da janela. Na 1.5.3 `--space-5`
   e `--pad` só são definidos em desk/style.css:138,175; nenhum `:root[...]`
   (desk/style.css:190-218) nem `body[...]` (desk/style.css:184) os redefine e
   não há `setProperty` dessas variáveis em desk/src, então nenhum atributo de
   raiz/body é observado. Classe do body muda padding/rolagem de #messages em
   desk/src/settings/density.css:6 (`body.dense`),
   desk/src/conversations-dividers.css:123-124 (`body.chat-scroll`) e
   desk/src/readers.css:439,443 (`body.chat-full`); media queries como
   `@media(max-height:700px)` (desk/src/conversations-dividers.css:87;
   desk/src/support-sidechat.css:94,120,145) mudam o recorte no resize da janela.
   Em `body.chat-scroll` e `@media(max-height:700px)` quem rola é `#chat` e
   `#messages` fica `overflow:visible`
   (desk/src/conversations-dividers.css:94-95,123-124;
   desk/src/state.mjs:156-175), então o rolador medido é o real; em
   `body.chat-full` a calha é `scrollbar-gutter:stable both-edges`
   (desk/src/readers.css:439) e nada é aplicado. Custo: sem observar `subtree`
   das mensagens (o streaming muda o DOM muitas vezes por segundo);
   ResizeObserver (na lista, no rolador `#chat` e nos filhos diretos, inclusive
   o da resposta que cresce) e MutationObserver só de classe/filhos diretos,
   coalescidos em no máximo uma leitura por quadro via requestAnimationFrame. */
import {plataformaUsaCorrecoesWebKit} from './pre-mono-shim.mjs';

/** Largura que a barra clássica `thin` reserva nas listas de mensagens na fiel
 *  1.5.3 (Chromium): 11px medidos em #messages (390 - padding 24 - artigo 355;
 *  desk/src/tutor/tutor-chat.css:110,150) e em #sidechat-messages (399 -
 *  padding 24 - artigo 364; desk/src/support-sidechat.css:55). A WKWebView
 *  reserva 13px; o excesso acima desta referência é devolvido ao
 *  padding-direito da lista. */
export const RESERVA_BARRA_FIEL_153 = 11;

/** Largura da barra clássica no Linux (Adwaita 2.44/2.46): 10px medidos em
 *  #messages na fiel 1.5.3. No porte (WebKitGTK, overlay default) a barra mede
 *  0px; o cálculo Linux garante 10px de calha à direita qualquer que seja a
 *  barra do motor, e só age com transbordo real (`scrollHeight > clientHeight`).
 *  `GTK_OVERLAY_SCROLLING=0` foi descartado: o `scrollbarSize` de 21px do
 *  Adwaita 2.44/2.46 fazia `.model-list` reservar 21px. */
export const RESERVA_BARRA_FIEL_LINUX = 10;

/** Padding-direito da folha (sem o inline do shim) já lido por lista e o
 *  último inline aplicado pelo shim. Enquanto o inline atual for o aplicado e
 *  o valor não tiver sido invalidado, o ajuste usa o valor guardado sem limpar
 *  o inline nem reler a folha; a invalidação (classe do body/lista, resize da
 *  janela, chat-full) descarta a entrada e a próxima leitura relê uma vez.
 *  @type {WeakMap<object, {valorPx: number, inlineAplicado: string}>} */
const CACHE_PADDING_FOLHA = new WeakMap();

/**
 * Diz se o body tem uma classe, sem quebrar em documento sem classList.
 * @param {any} corpo
 * @param {string} classe
 * @returns {boolean}
 */
function temClasseNoCorpo(corpo, classe) {
  return Boolean(corpo && corpo.classList && typeof corpo.classList.contains === 'function'
    && corpo.classList.contains(classe));
}

/**
 * Descarta o padding da folha guardado para a lista (a próxima leitura relê).
 * @param {any} lista
 */
function invalidarPaddingFolha(lista) {
  if (lista) CACHE_PADDING_FOLHA.delete(lista);
}

/**
 * Calcula o padding-direito final a partir das medidas já lidas do rolador e
 * do padding-direito da folha. Não lê o DOM.
 * @param {{transborda: boolean, larguraBarraPx: number, paddingFolhaPx: number}} medidas
 *   `larguraBarraPx` = `offsetWidth - clientWidth - bordas` (barra medida em px);
 *   `paddingFolhaPx` = padding-direito da folha, sem o inline do shim.
 * @returns {string} valor inline desejado (`'10px'`, `'0px'`) ou `''` quando
 *   não há transbordo, a barra é sobreposta (0) ou não excede a referência
 * @example calcularPaddingLarguraMensagens({transborda: true, larguraBarraPx: 13, paddingFolhaPx: 16}) // '14px'
 */
export function calcularPaddingLarguraMensagens(medidas) {
  const transborda = Boolean(medidas && medidas.transborda);
  const larguraBarraPx = Number(medidas && medidas.larguraBarraPx);
  const paddingFolhaPx = Number(medidas && medidas.paddingFolhaPx);
  const excesso = larguraBarraPx - RESERVA_BARRA_FIEL_153;
  if (!transborda || !(excesso > 0) || !Number.isFinite(paddingFolhaPx)) return '';
  return `${Math.max(0, paddingFolhaPx - excesso)}px`;
}

/**
 * Calcula o padding-direito final no Linux a partir das medidas já lidas do
 * rolador e do padding-direito da folha: soma à folha a calha da barra
 * clássica da fiel Linux (`RESERVA_BARRA_FIEL_LINUX`, 10px) e desconta a barra
 * medida no motor, garantindo 10px à direita mesmo com a barra overlay (0px).
 * Não lê o DOM.
 * @param {{transborda: boolean, larguraBarraPx: number, paddingFolhaPx: number}} medidas
 *   `larguraBarraPx` = `offsetWidth - clientWidth - bordas` (barra medida em px);
 *   `paddingFolhaPx` = padding-direito da folha, sem o inline do shim.
 * @returns {string} valor inline desejado (`'22px'`, `'9px'`) ou `''` quando
 *   não há transbordo, as medidas não são finitas ou a barra já reserva os 10px
 * @example calcularPaddingLarguraMensagensLinux({transborda: true, larguraBarraPx: 13, paddingFolhaPx: 16}) // '13px'
 */
export function calcularPaddingLarguraMensagensLinux(medidas) {
  const transborda = Boolean(medidas && medidas.transborda);
  const larguraBarraPx = Number(medidas && medidas.larguraBarraPx);
  const paddingFolhaPx = Number(medidas && medidas.paddingFolhaPx);
  if (!transborda || !Number.isFinite(larguraBarraPx) || !Number.isFinite(paddingFolhaPx)) return '';
  const desejado = Math.max(0, paddingFolhaPx + RESERVA_BARRA_FIEL_LINUX - larguraBarraPx);
  return desejado === paddingFolhaPx ? '' : `${desejado}px`;
}

/**
 * Mede o rolador real de uma lista de mensagens e devolve ao padding-direito
 * da lista o excesso de barra acima da referência da fiel 1.5.3. Lê o
 * padding-direito da folha pelo estilo computado com o inline do shim
 * removido (chamadas repetidas não acumulam desconto). Em `body.chat-full`
 * limpa o inline e não age; em `body.chat-scroll`/janela baixa
 * (`overflow-y:visible` em #messages) mede `#chat`. Barra sobreposta (0),
 * barra <= referência ou sem transbordo deixam o inline vazio.
 * @param {any} lista elemento `#messages` ou `#sidechat-messages`
 * @param {string} plataforma resultado de `plataformaAtual()` (`darwin`, `linux`, `win32`)
 * @param {any} [documento] documento da lista (padrão: `ownerDocument`/global)
 * @returns {string} inline aplicado (`''` quando limpo ou fora do WebKit)
 */
export function ajustarLarguraMensagens(
  lista,
  plataforma,
  documento = lista?.ownerDocument || (typeof document !== 'undefined' ? document : null),
) {
  if (!lista || !lista.style || !plataformaUsaCorrecoesWebKit(plataforma)) return '';
  const doc = documento || lista.ownerDocument || (typeof document !== 'undefined' ? document : null);
  const janela = doc?.defaultView || (typeof window !== 'undefined' ? window : null);
  if (!doc || !janela || typeof janela.getComputedStyle !== 'function') return '';
  const corpo = doc.body || null;
  if (temClasseNoCorpo(corpo, 'chat-full')) {
    invalidarPaddingFolha(lista);
    if (lista.style.paddingRight !== '') lista.style.paddingRight = '';
    return '';
  }
  const inlineAntes = lista.style.paddingRight || '';
  const guardado = CACHE_PADDING_FOLHA.get(lista);
  const usaGuardado = Boolean(guardado && inlineAntes === guardado.inlineAplicado);
  if (!usaGuardado && inlineAntes !== '') lista.style.paddingRight = '';
  const estiloLista = janela.getComputedStyle(lista);
  const overflowY = String(estiloLista?.overflowY || '');
  const ehMessages = lista.id === 'messages'
    || (typeof lista.matches === 'function' && lista.matches('#messages'));
  const corpoChatScroll = temClasseNoCorpo(corpo, 'chat-scroll');
  const modoChatScroll = overflowY === 'visible' || (corpoChatScroll && ehMessages);
  const chat = modoChatScroll
    ? (typeof lista.closest === 'function' ? lista.closest('#chat') : null)
      || (ehMessages && typeof doc.querySelector === 'function' ? doc.querySelector('#chat') : null)
    : null;
  const rolador = chat && chat !== lista ? chat : lista;
  const estiloRolador = rolador === lista ? estiloLista : janela.getComputedStyle(rolador);
  const bordas = (Number.parseFloat(estiloRolador?.borderLeftWidth) || 0)
    + (Number.parseFloat(estiloRolador?.borderRightWidth) || 0);
  const paddingFolhaPx = usaGuardado ? guardado.valorPx : Number.parseFloat(estiloLista?.paddingRight);
  const transborda = rolador.scrollHeight > rolador.clientHeight;
  const larguraBarraPx = rolador.offsetWidth - rolador.clientWidth - bordas;
  const desejado = plataforma === 'linux'
    ? calcularPaddingLarguraMensagensLinux({transborda, larguraBarraPx, paddingFolhaPx})
    : calcularPaddingLarguraMensagens({transborda, larguraBarraPx, paddingFolhaPx});
  if ((lista.style.paddingRight || '') !== desejado) lista.style.paddingRight = desejado;
  if (Number.isFinite(paddingFolhaPx)) {
    CACHE_PADDING_FOLHA.set(lista, {valorPx: paddingFolhaPx, inlineAplicado: desejado});
  } else {
    invalidarPaddingFolha(lista);
  }
  return desejado;
}

/**
 * Liga (uma vez por documento) o ajuste de largura das listas de mensagens:
 * observa classes do body (`chat-scroll`/`chat-full`), filhos diretos e
 * classe das listas, a cadeia de montagem do chat lateral (#pdf-grid >
 * #support-slot > #support-body, sem subtree) e o tamanho via ResizeObserver
 * (listas, `#chat` e filhos diretos das listas, que crescem no streaming).
 * Todos os gatilhos são coalescidos em no máximo uma leitura por quadro
 * (requestAnimationFrame). Em win32 nada é ligado; idempotente.
 * @param {any} documento
 * @param {string} plataforma resultado de `plataformaAtual()`
 * @param {(metodo: string, detalhe?: unknown) => void} [registrarReal]
 * @returns {boolean} `false` em win32/documento ausente; `true` quando ligado
 */
export function aplicarAjusteLarguraMensagens(documento, plataforma, registrarReal = () => {}) {
  if (!plataformaUsaCorrecoesWebKit(plataforma)) return false;
  if (!documento || !documento.body) return false;
  if (documento.__shimLarguraMensagensCiclo) return true;
  const janela = documento.defaultView || (typeof window !== 'undefined' ? window : null);
  if (!janela) return false;
  const ObservadorMutacoes = janela.MutationObserver || globalThis.MutationObserver;
  const ObservadorTamanho = janela.ResizeObserver || globalThis.ResizeObserver;

  /** @type {any[]} */
  const observadores = [];
  const listasLigadas = new Set();
  const containersCadeia = new Map();
  const filhosObservados = new Map();
  const tamanhosObservados = new Set();
  let observadorTamanho = null;
  let agendado = false;
  /** @type {any} */
  let quadro = null;

  const invalidarTodas = () => {
    for (const lista of listasLigadas) invalidarPaddingFolha(lista);
    if (typeof documento.querySelector === 'function') {
      for (const seletor of ['#messages', '#sidechat-messages']) {
        const lista = documento.querySelector(seletor);
        if (lista) invalidarPaddingFolha(lista);
      }
    }
  };
  const mudouClasseDoAlvo = (/** @type {any} */ registros) => Array.isArray(registros)
    && registros.some((/** @type {any} */ registro) => registro && registro.type === 'attributes'
      && registro.attributeName === 'class');

  const observarTamanho = (/** @type {any} */ alvo) => {
    if (!alvo || tamanhosObservados.has(alvo) || typeof ObservadorTamanho !== 'function') return;
    if (!observadorTamanho) observadorTamanho = new ObservadorTamanho(() => agendar());
    tamanhosObservados.add(alvo);
    observadorTamanho.observe(alvo);
  };
  const desobservarTamanho = (/** @type {any} */ alvo) => {
    if (!alvo || !tamanhosObservados.has(alvo)) return;
    tamanhosObservados.delete(alvo);
    if (observadorTamanho && typeof observadorTamanho.unobserve === 'function') observadorTamanho.unobserve(alvo);
  };
  const sincronizarFilhos = (/** @type {any} */ lista) => {
    if (!lista) return;
    let conjunto = filhosObservados.get(lista);
    if (!conjunto) {
      conjunto = new Set();
      filhosObservados.set(lista, conjunto);
    }
    const atuais = new Set(Array.from(lista.children || []));
    for (const filho of atuais) {
      if (!conjunto.has(filho)) {
        conjunto.add(filho);
        observarTamanho(filho);
      }
    }
    for (const filho of [...conjunto]) {
      if (!atuais.has(filho)) {
        conjunto.delete(filho);
        desobservarTamanho(filho);
      }
    }
  };
  const agendar = () => {
    if (agendado) return;
    agendado = true;
    if (typeof janela.requestAnimationFrame === 'function') quadro = janela.requestAnimationFrame(rodar);
    else rodar();
  };
  function rodar() {
    agendado = false;
    quadro = null;
    executar();
  }
  const ligarLista = (/** @type {any} */ lista) => {
    if (!lista || listasLigadas.has(lista)) return;
    listasLigadas.add(lista);
    if (typeof ObservadorMutacoes === 'function') {
      const obs = new ObservadorMutacoes((/** @type {any} */ registros) => {
        if (mudouClasseDoAlvo(registros)) invalidarPaddingFolha(lista);
        sincronizarFilhos(lista);
        agendar();
      });
      obs.observe(lista, {childList: true, attributes: true, attributeFilter: ['class']});
      observadores.push(obs);
    }
    observarTamanho(lista);
    sincronizarFilhos(lista);
  };
  const procurarListas = () => {
    if (typeof documento.querySelector !== 'function') return;
    for (const seletor of ['#messages', '#sidechat-messages']) {
      const lista = documento.querySelector(seletor);
      if (lista) ligarLista(lista);
    }
    const chat = documento.querySelector('#chat');
    if (chat) observarTamanho(chat);
  };
  const sincronizarCadeia = () => {
    for (const [alvo, obs] of [...containersCadeia]) {
      if (alvo.isConnected === false) {
        if (obs && typeof obs.disconnect === 'function') obs.disconnect();
        containersCadeia.delete(alvo);
        const indice = observadores.indexOf(obs);
        if (indice >= 0) observadores.splice(indice, 1);
      }
    }
    if (typeof ObservadorMutacoes !== 'function' || typeof documento.querySelector !== 'function') return;
    for (const seletor of ['#pdf-grid', '#support-slot', '#support-body']) {
      const alvo = documento.querySelector(seletor);
      if (!alvo || containersCadeia.has(alvo)) continue;
      const obs = new ObservadorMutacoes(() => {
        sincronizarCadeia();
        procurarListas();
        agendar();
      });
      obs.observe(alvo, {childList: true});
      containersCadeia.set(alvo, obs);
      observadores.push(obs);
    }
  };
  const executar = () => {
    sincronizarCadeia();
    procurarListas();
    const listas = typeof documento.querySelector === 'function'
      ? ['#messages', '#sidechat-messages']
        .map((seletor) => documento.querySelector(seletor))
        .filter(Boolean)
      : [...listasLigadas];
    for (const lista of listas) ajustarLarguraMensagens(lista, plataforma, documento);
  };
  const aoRedimensionar = () => {
    invalidarTodas();
    agendar();
  };
  const desconectar = () => {
    for (const obs of observadores) {
      if (obs && typeof obs.disconnect === 'function') obs.disconnect();
    }
    observadores.length = 0;
    if (observadorTamanho && typeof observadorTamanho.disconnect === 'function') observadorTamanho.disconnect();
    observadorTamanho = null;
    if (quadro !== null && typeof janela.cancelAnimationFrame === 'function') janela.cancelAnimationFrame(quadro);
    quadro = null;
    agendado = false;
    if (typeof janela.removeEventListener === 'function') janela.removeEventListener('resize', aoRedimensionar);
    listasLigadas.clear();
    containersCadeia.clear();
    filhosObservados.clear();
    tamanhosObservados.clear();
    documento.__shimLarguraMensagensCiclo = null;
  };

  if (typeof ObservadorMutacoes === 'function') {
    const obsCorpo = new ObservadorMutacoes((/** @type {any} */ registros) => {
      if (mudouClasseDoAlvo(registros)) invalidarTodas();
      sincronizarCadeia();
      procurarListas();
      agendar();
    });
    obsCorpo.observe(documento.body, {
      attributes: true, attributeFilter: ['class'], childList: true,
    });
    observadores.push(obsCorpo);
  }
  if (typeof janela.addEventListener === 'function') janela.addEventListener('resize', aoRedimensionar);
  documento.__shimLarguraMensagensCiclo = {executar, desconectar};
  executar();
  registrarReal(
    'mensagensLargura',
    'ajuste de largura das listas de mensagens ligado (respiro clássico 11px da fiel; excesso acima de 11 devolvido ao padding-direito)',
  );
  return true;
}

/**
 * Mede a largura útil das mensagens num estado SEM transbordo (o rolador com
 * `scrollHeight <= clientHeight`, ex.: `#messages` antes do turno): caixa,
 * larguras, padding computado e inline do shim, barra medida (0 no overlay e
 * na fiel sem rolagem) e largura útil `clientWidth - paddingLeft -
 * paddingRight` (390 - 24 = 366, sem a reserva de 10px). Autônoma de propósito:
 * a mesma função roda no porte (sonda) e na fiel (CDP), e não decide aceite;
 * sem o elemento devolve os campos nulos. Lê o DOM.
 * @param {any} documento
 * @param {string} [seletor]
 * @returns {{momento: string, transborda: boolean, scrollHeight: number|null,
 *   clientHeight: number|null, offsetWidth: number|null, clientWidth: number|null,
 *   rect: number[]|null, paddingLeft: number|null, paddingRight: number|null,
 *   inlinePaddingRight: string, bordas: number|null, barra: number|null,
 *   larguraUtil: number|null, filhos: number|null}}
 */
export function medirLarguraMensagensSemRolagem(documento, seletor = '#messages') {
  const vazio = {momento: 'sem-rolagem', transborda: false, scrollHeight: null, clientHeight: null,
    offsetWidth: null, clientWidth: null, rect: null, paddingLeft: null, paddingRight: null,
    inlinePaddingRight: '', bordas: null, barra: null, larguraUtil: null, filhos: null};
  const lista = documento && typeof documento.querySelector === 'function'
    ? documento.querySelector(seletor) : null;
  const janela = (documento && documento.defaultView) || (typeof window !== 'undefined' ? window : null);
  if (!lista || !janela || typeof janela.getComputedStyle !== 'function') return vazio;
  const cs = janela.getComputedStyle(lista);
  const numero = (/** @type {any} */ valor) => {
    const n = Number.parseFloat(valor);
    return Number.isFinite(n) ? n : 0;
  };
  const arredondar = (/** @type {number} */ valor) => Math.round(valor * 100) / 100;
  const paddingLeft = numero(cs.paddingLeft);
  const paddingRight = numero(cs.paddingRight);
  const bordas = numero(cs.borderLeftWidth) + numero(cs.borderRightWidth);
  const rect = typeof lista.getBoundingClientRect === 'function' ? lista.getBoundingClientRect() : null;
  const clientWidth = Number(lista.clientWidth);
  const offsetWidth = Number(lista.offsetWidth);
  const scrollHeight = Number(lista.scrollHeight);
  const clientHeight = Number(lista.clientHeight);
  return {
    momento: 'sem-rolagem',
    transborda: scrollHeight > clientHeight,
    scrollHeight,
    clientHeight,
    offsetWidth,
    clientWidth,
    rect: rect ? [rect.x, rect.y, rect.width, rect.height].map(arredondar) : null,
    paddingLeft: arredondar(paddingLeft),
    paddingRight: arredondar(paddingRight),
    inlinePaddingRight: String((lista.style && lista.style.paddingRight) || ''),
    bordas: arredondar(bordas),
    barra: arredondar(offsetWidth - clientWidth - bordas),
    larguraUtil: arredondar(clientWidth - paddingLeft - paddingRight),
    filhos: lista.children ? lista.children.length : null,
  };
}
