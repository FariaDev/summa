// @ts-check
/* A ponte Ambitus no shim (B.11 D27/D28): o porte fiel, peça a peça, das
   quatro peças puras da 1.5.3 — `ambitus-page-broker.cjs` (o corretor do
   long-poll), `ambitus-bridge-host.cjs` (as rotas e a leitura da tinta),
   `ambitus-bridge-wiring.cjs` (a fiação: estado da tinta, `sendPage`,
   `requestPage`) e `notebook-ink-model.cjs` (o modelo que pode ler) — mais o
   achatamento #105 de `ambitus-png.mjs`. A casca fiel é Electron/Node: o
   host escuta HTTP em 127.0.0.1 e escreve `ambitus-bridge.json`. Um WebView
   não escuta porta TCP; aqui o transporte é a fronteira injetada
   (`manipular` recebe método/caminho/cabeçalhos/corpo já entregues), e o
   ouvinte real é o trabalho nomeado de outro dono (ver o RESULTADO da
   fatia). O que a fronteira entrega roda a mesma lógica da fiel: auth,
   tetos, broker, tinta, página ao chat lateral e tradução ao Conferir.
   Nomes com sufixo `Amb`/`Ambitus` porque o bloco embutido da casca.html é
   um único escopo clássico. */
import {achatarPngSobreBrancoAmb} from './ambitus-png.mjs';
import {criarManipuladorRotasAmbitus} from './ambitus-rotas.mjs';

/** Teto do PNG da tinta (o `PNG_CAP` fiel: 8 MiB). */
export const LIMITE_PNG_AMBITUS = 8 * 1024 * 1024;
/** Teto do JSON de página (`ANSWER_CAP` fiel: o PNG em base64 mais folga). */
export const LIMITE_RESPOSTA_AMBITUS = Math.ceil(LIMITE_PNG_AMBITUS * 4 / 3) + 16 * 1024;
/** Espera da leitura da tinta (o `REQUEST_TIMEOUT_MS` fiel: 90 s). */
export const TEMPO_LEITURA_TINTA_AMBITUS = 90000;
/** Nome do arquivo de descoberta da fiel (só referência; o shim não o escreve). */
export const ARQUIVO_PONTE_AMBITUS = 'ambitus-bridge.json';
/** Abrir o Ambitus demora: por este tempo, outro clique só espera. */
const INTERVALO_LANCAR_AMBITUS = 30000;
const ASSINATURA_PNG_AMBITUS = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Os bytes são um PNG (assinatura de 8 bytes), sem decodificar. @param {Uint8Array} bytes @returns {boolean} */
export function ehPngAmbitus(bytes) {
  return bytes.length > 8 && ASSINATURA_PNG_AMBITUS.every((byte, indice) => bytes[indice] === byte);
}

/** A opção de leitura da tinta: só `true` liga (o `inkReadingEnabled` fiel). @param {unknown} estado @returns {boolean} */
export function ehLeituraTintaLigadaAmbitus(estado) {
  return !!estado && typeof estado === 'object' && (/** @type {{inkReading?: unknown}} */ (estado)).inkReading === true;
}

/** Um id de pedido novo (24 hex, como o `randomBytes(12)` fiel). @returns {string} */
function novoIdPedidoAmbitus() {
  const uuid = globalThis.crypto?.randomUUID?.().replaceAll('-', '') || '';
  if (/^[0-9a-f]{24}$/i.test(uuid.slice(0, 24))) return uuid.slice(0, 24).toLowerCase();
  let id = '';
  for (let i = 0; i < 24; i += 1) id += '0123456789abcdef'[Math.floor(Math.random() * 16)];
  return id;
}

/**
 * O corretor dos pedidos de página ao Ambitus (`ambitus-page-broker.cjs`
 * fiel): um long-poll por vez (o novo substitui o anterior com 409), folga
 * de graça entre polls, um pedido entregue espera `answerMs` pela resposta.
 * Um pedido de abrir página (`requestOpen`) só sai num poll que disse
 * `sabe=abrir`: um Ambitus antigo o leria como Conferir. Ele espera até
 * `openWaitMs` na fila, porque o Ambitus pode estar sendo aberto agora.
 * @param {{holdMs?: number, answerMs?: number, graceMs?: number, waitPollMs?: number, openWaitMs?: number, openAnswerMs?: number,
 *   newId?: () => string, onLinkChange?: (connected: boolean) => void}} [opcoes]
 */
export function criarBrokerPaginaAmbitus({holdMs = 25000, answerMs = 5000, graceMs = 3000, waitPollMs = 2000, openWaitMs = 30000, openAnswerMs = 15000, newId = novoIdPedidoAmbitus, onLinkChange = () => {}} = {}) {
  /** @type {{handle: {send: (code: number, payload?: Record<string, unknown>) => void, onClose: (fn: () => void) => void}, timer: any, sabeAbrir: boolean} | null} */
  let atual = null;
  let ultimoFim = 0;
  /** @type {any} */
  let timerGraca;
  let ligado = false;
  let fechado = false;
  /** @type {Map<string, {resolve: (outcome: any) => void, timer: any}>} */
  const pendentes = new Map();
  /** @type {Array<{resolve: (outcome: any) => void, timer: any, abrir?: PaginaParaAbrirAmbitus}>} */
  const querendo = [];

  const estaConectado = () => !fechado && (atual !== null || (ultimoFim > 0 && Date.now() - ultimoFim < graceMs));
  function refrescarLink() {
    const agora = estaConectado();
    if (agora === ligado) return;
    ligado = agora;
    try { onLinkChange(agora); } catch { /* o aviso não derruba a ponte */ }
  }
  function armarGraca() {
    clearTimeout(timerGraca);
    timerGraca = setTimeout(refrescarLink, graceMs + 20);
    timerGraca.unref?.();
  }
  /** @param {number} code @param {Record<string, unknown>} [payload] */
  function terminarPoll(code, payload) {
    if (!atual) return;
    const encerrado = atual;
    atual = null;
    clearTimeout(encerrado.timer);
    ultimoFim = Date.now();
    try { encerrado.handle.send(code, payload); } catch { /* o Ambitus já saiu */ }
    armarGraca();
    refrescarLink();
  }
  /** @param {{resolve: (outcome: any) => void, abrir?: PaginaParaAbrirAmbitus}} entrada */
  function entregar(entrada) {
    const id = newId();
    /* Sem unref: este timer resolve a promise de quem aguarda o pedido;
       unref'd, um consumidor Node com só este handle pendente vê o loop
       esvaziar e a promise nunca assentar (cancelado no CI). */
    const timer = setTimeout(() => {
      pendentes.delete(id);
      entrada.resolve({ok: false, reason: 'timeout'});
    }, entrada.abrir ? openAnswerMs : answerMs);
    pendentes.set(id, {resolve: entrada.resolve, timer});
    terminarPoll(200, {pedido: id, ...(entrada.abrir ? {abrir: entrada.abrir} : {})});
  }
  /** Tira da fila e responde os pedidos de abrir. @param {string} reason */
  function largarAberturas(reason) {
    for (const entrada of querendo.filter((item) => item.abrir)) {
      querendo.splice(querendo.indexOf(entrada), 1);
      clearTimeout(entrada.timer);
      entrada.resolve({ok: false, reason});
    }
  }
  /** Um long-poll novo do Ambitus. @param {{send: (code: number, payload?: Record<string, unknown>) => void, onClose: (fn: () => void) => void}} handle @param {{sabeAbrir?: boolean}} [opcoes] */
  function poll(handle, {sabeAbrir = false} = {}) {
    if (fechado) { handle.send(503, {reason: 'closed'}); return; }
    if (atual) terminarPoll(409, {reason: 'replaced'});
    const timer = setTimeout(() => terminarPoll(204), holdMs);
    timer.unref?.();
    const meu = {handle, timer, sabeAbrir};
    atual = meu;
    handle.onClose(() => {
      if (atual !== meu) return;
      atual = null;
      clearTimeout(timer);
      ultimoFim = 0;
      refrescarLink();
    });
    if (!sabeAbrir) largarAberturas('outdated');
    const proximo = querendo.shift();
    if (proximo) {
      clearTimeout(proximo.timer);
      entregar(proximo);
      return;
    }
    refrescarLink();
  }
  /** @returns {Promise<any>} o desfecho do pedido de página */
  function request() {
    return new Promise((resolve) => {
      if (!estaConectado()) { resolve({ok: false, reason: 'not-connected'}); return; }
      if (atual) { entregar({resolve}); return; }
      /* Sem unref pelo mesmo motivo do timer de `entregar`: resolve a promise. */
      const entrada = {resolve, timer: setTimeout(() => {
        const at = querendo.indexOf(entrada);
        if (at >= 0) querendo.splice(at, 1);
        resolve({ok: false, reason: 'not-connected'});
      }, waitPollMs)};
      querendo.push(entrada);
    });
  }
  /**
   * Pede ao Ambitus para abrir uma página. O clique mais novo vale: um pedido
   * que ainda esperava sai com `replaced`.
   * @param {PaginaParaAbrirAmbitus} abrir @returns {Promise<any>}
   */
  function requestOpen(abrir) {
    largarAberturas('replaced');
    return new Promise((resolve) => {
      if (fechado) { resolve({ok: false, reason: 'closed'}); return; }
      if (atual && !atual.sabeAbrir) { resolve({ok: false, reason: 'outdated'}); return; }
      if (atual) { entregar({resolve, abrir}); return; }
      querendo.push({resolve, abrir, timer: setTimeout(() => largarAberturas('not-connected'), openWaitMs)});
    });
  }
  /** @param {string} id @returns {boolean} */
  const has = (id) => pendentes.has(id);
  /** @param {string} id @param {Record<string, unknown>} payload @returns {boolean} */
  function answer(id, payload) {
    const entrada = pendentes.get(id);
    if (!entrada) return false;
    clearTimeout(entrada.timer);
    pendentes.delete(id);
    entrada.resolve({ok: true, answer: payload});
    return true;
  }
  /** @param {string} id @returns {boolean} */
  function fail(id) {
    const entrada = pendentes.get(id);
    if (!entrada) return false;
    clearTimeout(entrada.timer);
    pendentes.delete(id);
    entrada.resolve({ok: false, reason: 'invalid'});
    return true;
  }
  function close() {
    if (fechado) return;
    terminarPoll(204);
    fechado = true;
    clearTimeout(timerGraca);
    for (const [id, entrada] of pendentes) { clearTimeout(entrada.timer); entrada.resolve({ok: false, reason: 'closed'}); pendentes.delete(id); }
    for (const entrada of querendo.splice(0)) { clearTimeout(entrada.timer); entrada.resolve({ok: false, reason: 'closed'}); }
    refrescarLink();
  }
  function open() { fechado = false; }
  return {poll, request, requestOpen, cancelOpen: largarAberturas, waitingOpen: () => querendo.some((item) => item.abrir), has, answer, fail, connected: estaConectado, close, open};
}

/**
 * O modelo que pode ler a tinta (#158), peça pura (`notebook-ink-model.cjs`
 * fiel): o modelo da pessoa só serve se o catálogo diz que ele recebe imagem
 * na entrada (`factsOf` do seletor) e se não é o grátis do Zen (custo zero).
 * @typedef {{model: string | null, effort: string | null, reason: 'no-model' | 'no-vision' | 'free' | null}} EscolhaTintaAmbitus
 * @param {unknown} selecao escolha guardada (`{model: 'provedor/id', effort}`)
 * @param {unknown} catalogo catálogo sanitizado do `/api/model`
 * @returns {EscolhaTintaAmbitus}
 */
export function selecionarModeloTintaAmbitus(selecao, catalogo) {
  const bruto = selecao && typeof selecao === 'object' ? /** @type {{model?: unknown, effort?: unknown}} */ (selecao) : {};
  const modeloDesejado = typeof bruto.model === 'string' ? bruto.model.trim() : '';
  const esforcoDesejado = typeof bruto.effort === 'string' ? bruto.effort.trim() : '';
  if (!modeloDesejado) return {model: null, effort: null, reason: 'no-model'};
  const corte = modeloDesejado.indexOf('/');
  if (corte <= 0 || corte === modeloDesejado.length - 1) return {model: null, effort: null, reason: 'no-model'};
  const provedor = modeloDesejado.slice(0, corte);
  const id = modeloDesejado.slice(corte + 1);
  const lista = Array.isArray(catalogo) ? catalogo : [];
  const modelo = lista.find((item) => item && typeof item === 'object'
    && (/** @type {{provider?: unknown}} */ (item)).provider === provedor
    && (/** @type {{id?: unknown}} */ (item)).id === id);
  if (!modelo) return {model: null, effort: null, reason: 'no-model'};
  const entrada = /** @type {{input?: unknown, cost?: unknown, variants?: unknown}} */ (modelo);
  const temVisao = Array.isArray(entrada.input) && entrada.input.includes('image');
  if (!temVisao) return {model: null, effort: null, reason: 'no-vision'};
  const custo = entrada.cost && typeof entrada.cost === 'object' && !Array.isArray(entrada.cost)
    ? /** @type {{input?: unknown, output?: unknown}} */ (entrada.cost) : null;
  if (custo && Number.isFinite(custo.input) && Number.isFinite(custo.output) && custo.input === 0 && custo.output === 0) {
    return {model: null, effort: null, reason: 'free'};
  }
  const esforco = esforcoDesejado && Array.isArray(entrada.variants) && entrada.variants.includes(esforcoDesejado)
    ? esforcoDesejado : null;
  return {model: modeloDesejado, effort: esforco, reason: null};
}

/** O trecho (`recorte`) válido em pontos PDF, ou null (o `notebookRecorte` fiel). @param {unknown} valor @returns {{x: number, y: number, largura: number, altura: number} | null} */
function recorteAmbitusValido(valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return null;
  const {x, y, largura, altura} = /** @type {{x?: unknown, y?: unknown, largura?: unknown, altura?: unknown}} */ (valor);
  if (![x, y, largura, altura].every((item) => typeof item === 'number' && Number.isFinite(item))) return null;
  if (/** @type {number} */ (x) < 0 || /** @type {number} */ (y) < 0 || /** @type {number} */ (largura) <= 0 || /** @type {number} */ (altura) <= 0) return null;
  return {x: /** @type {number} */ (x), y: /** @type {number} */ (y), largura: /** @type {number} */ (largura), altura: /** @type {number} */ (altura)};
}

/** O identificador fixo da página (16 hex), ou '' quando não veio ou não vale. @param {unknown} valor @returns {string} */
function idPaginaAmbitus(valor) {
  return typeof valor === 'string' && /^[0-9a-f]{16}$/.test(valor) ? valor : '';
}

/**
 * @typedef {{caminho: string, pagina: number, paginaId?: string, recorte?: {x: number, y: number, largura: number, altura: number}}} PaginaParaAbrirAmbitus
 */

/**
 * O pedido de abrir a página de um cartão, ou null quando ele não diz de onde
 * veio (caderno nunca salvo vem sem caminho).
 * @param {unknown} bruto @returns {PaginaParaAbrirAmbitus | null}
 */
export function paginaParaAbrirAmbitus(bruto) {
  const {caminho, pagina, paginaId, recorte} = /** @type {Record<string, unknown>} */ (bruto && typeof bruto === 'object' ? bruto : {});
  if (!ehXoppAmbitus(caminho) || !ehPaginaAmbitus(pagina)) return null;
  const id = idPaginaAmbitus(paginaId);
  const trecho = recorteAmbitusValido(recorte);
  return {caminho: /** @type {string} */ (caminho), pagina: /** @type {number} */ (pagina), ...(id ? {paginaId: id} : {}), ...(trecho ? {recorte: trecho} : {})};
}

/** @param {unknown} valor @returns {boolean} caminho absoluto de um `.xopp`, numa linha só */
function ehXoppAmbitus(valor) {
  return typeof valor === 'string' && valor.length <= 4096 && ehCaminhoAbsolutoAmbitus(valor)
    && /\.xopp$/i.test(valor) && !valor.includes('\0') && !/[\r\n]/.test(valor);
}

/** @param {unknown} valor @returns {boolean} número de página, de 1 a 100000 */
function ehPaginaAmbitus(valor) {
  return Number.isInteger(valor) && /** @type {number} */ (valor) >= 1 && /** @type {number} */ (valor) <= 100000;
}

/** @param {unknown} valor @returns {string} o nome saneado (o do parser fiel: controle vira espaço, teto 200) */
function nomeAmbitusSaneado(valor) {
  if (typeof valor !== 'string') return '';
  return [...valor].map((letra) => (letra.charCodeAt(0) < 32 ? ' ' : letra)).join('').trim().slice(0, 200);
}

/** @param {string} caminho @returns {boolean} caminho absoluto (`/` do macOS/Linux ou letra: da Windows) */
function ehCaminhoAbsolutoAmbitus(caminho) {
  /* `//servidor/pasta` faria o Windows procurar outro computador na rede. */
  return /^\/(?!\/)/.test(caminho) || /^[a-zA-Z]:[\\/]/.test(caminho);
}

/** @param {string} base64 @returns {Uint8Array | null} */
function bytesDeBase64Ambitus(base64) {
  try {
    const binario = atob(base64);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** @param {Uint8Array} bytes @returns {string} */
export function base64DeBytesAmbitus(bytes) {
  let binario = '';
  const BLOCO = 0x8000;
  for (let at = 0; at < bytes.length; at += BLOCO) {
    binario += String.fromCharCode(...bytes.subarray(at, at + BLOCO));
  }
  return btoa(binario);
}

/**
 * O campo `png` em base64 de uma página: assinatura, teto e achatamento #105
 * (`flattenPagePng` fiel, aqui assíncrono pelo stream do WebView).
 * @param {unknown} png @param {(bytes: Uint8Array, log: (linha: string) => void) => Promise<Uint8Array>} achatar
 * @param {(linha: string) => void} log @returns {Promise<string | null>}
 */
async function pngBase64AchatadoAmbitus(png, achatar, log) {
  if (typeof png !== 'string' || !png || !/^[A-Za-z0-9+/]+={0,2}$/.test(png)) return null;
  const bytes = bytesDeBase64Ambitus(png);
  if (!bytes || bytes.length > LIMITE_PNG_AMBITUS || !ehPngAmbitus(bytes)) return null;
  const achatado = await achatar(bytes, log);
  return achatado === bytes ? png : base64DeBytesAmbitus(achatado);
}

/** @param {unknown} valor @param {string | null} png @returns {{recorte?: {x: number, y: number, largura: number, altura: number}} | null} */
function campoRecorteAmbitus(valor, png) {
  if (valor === undefined) return {};
  const recorte = recorteAmbitusValido(valor);
  return recorte && png ? {recorte} : null;
}

/** @param {Uint8Array} corpo @returns {Record<string, unknown> | null} */
export function jsonDoCorpoAmbitus(corpo) {
  try {
    const bruto = JSON.parse(new TextDecoder().decode(corpo));
    return bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? bruto : null;
  } catch {
    return null;
  }
}

/**
 * O pedido de mandar uma página ao chat lateral (`parsePageRequest` fiel):
 * caminho absoluto `.xopp`, página de 1, nome opcional saneado, PNG opcional
 * achatado e `recorte` opcional só com o PNG.
 * @param {Uint8Array} corpo @param {{achatarPng?: (bytes: Uint8Array, log: (linha: string) => void) => Promise<Uint8Array>, log?: (linha: string) => void}} [deps]
 * @returns {Promise<{caminho: string, pagina: number, nome: string, png?: string, paginaId?: string, recorte?: {x: number, y: number, largura: number, altura: number}} | null>}
 */
export async function analisarPedidoPaginaAmbitus(corpo, {achatarPng = achatarPngSobreBrancoAmb, log = () => {}} = {}) {
  const bruto = jsonDoCorpoAmbitus(corpo);
  if (!bruto) return null;
  const {caminho, pagina, nome, png, recorte} = bruto;
  if (!ehXoppAmbitus(caminho) || !ehPaginaAmbitus(pagina)) return null;
  const paginaId = idPaginaAmbitus(bruto.paginaId);
  const pngAchatado = png === undefined ? null : await pngBase64AchatadoAmbitus(png, achatarPng, log);
  if (png !== undefined && !pngAchatado) return null;
  const trecho = campoRecorteAmbitus(recorte, pngAchatado);
  if (!trecho) return null;
  return {
    caminho: /** @type {string} */ (caminho), pagina: /** @type {number} */ (pagina), nome: nomeAmbitusSaneado(nome),
    ...(paginaId ? {paginaId} : {}), ...(pngAchatado ? {png: pngAchatado} : {}), ...trecho,
  };
}

/** O que o Ambitus responde quando não mandou (`sem-pagina`) ou não abriu a página. */
const ERROS_RESPOSTA_AMBITUS = new Set(['sem-pagina', 'caderno-nao-encontrado', 'pagina-nao-encontrada', 'nao-abriu', 'pedido-invalido']);

/**
 * A resposta do Ambitus a um pedido de página (`parsePageAnswer` fiel): ou
 * `{pedido, erro}`, ou `{pedido, aberto: true, …}` de um pedido de abrir, ou a
 * página renderizada com PNG achatado.
 * @param {Uint8Array} corpo @param {{achatarPng?: (bytes: Uint8Array, log: (linha: string) => void) => Promise<Uint8Array>, log?: (linha: string) => void}} [deps]
 * @returns {Promise<{pedido: string, erro: string} | {pedido: string, aberto: true, caminho: string, pagina: number, exata: boolean} | {pedido: string, caminho: string, pagina: number, nome: string, png: string, paginaId?: string, recorte?: {x: number, y: number, largura: number, altura: number}} | null>}
 */
export async function analisarRespostaPaginaAmbitus(corpo, {achatarPng = achatarPngSobreBrancoAmb, log = () => {}} = {}) {
  const bruto = jsonDoCorpoAmbitus(corpo);
  if (!bruto) return null;
  const {pedido, erro, caminho, pagina, nome, png, recorte} = bruto;
  if (typeof pedido !== 'string' || !/^[0-9a-f]{8,64}$/.test(pedido)) return null;
  if (erro !== undefined) return typeof erro === 'string' && ERROS_RESPOSTA_AMBITUS.has(erro) ? {pedido, erro} : null;
  if (bruto.aberto !== undefined) {
    if (bruto.aberto !== true || !ehXoppAmbitus(caminho) || !ehPaginaAmbitus(pagina)) return null;
    return {pedido, aberto: true, caminho: /** @type {string} */ (caminho), pagina: /** @type {number} */ (pagina), exata: bruto.exata !== false};
  }
  if (typeof caminho !== 'string' || (caminho && !ehXoppAmbitus(caminho)) || !ehPaginaAmbitus(pagina)) return null;
  const paginaId = idPaginaAmbitus(bruto.paginaId);
  const pngAchatado = await pngBase64AchatadoAmbitus(png, achatarPng, log);
  if (!pngAchatado) return null;
  const trecho = campoRecorteAmbitus(recorte, pngAchatado);
  if (!trecho) return null;
  return {
    pedido, caminho, pagina: /** @type {number} */ (pagina), nome: nomeAmbitusSaneado(nome),
    png: pngAchatado, ...(paginaId ? {paginaId} : {}), ...trecho,
  };
}

/**
 * A fiação da ponte no shim (`registerAmbitusBridge` fiel, sem o ouvinte
 * HTTP): catálogo sob demanda, interruptor da tinta conferido antes de
 * gravar, `sendPage` ao chat lateral (autoriza, emite página e miniatura) e
 * `requestPage` para o Conferir. O mundo entra por dependências nomeadas.
 * @param {{lerInkReading: () => boolean, gravarInkReading: (ligado: boolean) => Promise<void>,
 *   lerCatalogo: () => Promise<unknown>, selecaoTinta: (catalogo: unknown) => Promise<{model: string | null, effort: string | null}> | {model: string | null, effort: string | null},
 *   lerTextoTinta: (pngBase64: string, opcoes: {signal: AbortSignal, selection: {model: string, effort: string | null}}) => Promise<{text: string | null, reason: string | null}>,
 *   ehArquivo: (caminho: string) => Promise<boolean>, autorizarXopp: (caminho: string) => Promise<unknown>,
 *   janelaPresente: () => boolean, emitirPagina: (pagina: Record<string, unknown>) => void,
 *   emitirThumb: (thumb: Record<string, unknown>) => void,
 *   renderizarThumb?: ((page: {caminho: string, pagina: number}) => Promise<string | null>) | null,
 *   identidade?: {token: string, porta: number}, achatarPng?: (bytes: Uint8Array, log: (linha: string) => void) => Promise<Uint8Array>,
 *   temposBroker?: {holdMs?: number, answerMs?: number, graceMs?: number, waitPollMs?: number, openWaitMs?: number, openAnswerMs?: number},
 *   lancarAmbitus?: () => Promise<boolean>,
 *   requestTimeoutMs?: number, aoMudarLink?: (conectado: boolean) => void,
 *   log?: (linha: string) => void}} deps
 */
export function criarPonteAmbitus(deps) {
  const log = deps.log || (() => {});
  /** @type {unknown[]} */
  let catalogo = [];

  async function refrescarCatalogo() {
    try {
      const modelos = await deps.lerCatalogo();
      if (Array.isArray(modelos) && modelos.length) catalogo = modelos;
    } catch (erro) {
      log(`ambitus: catálogo não lido: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
  }

  /** @returns {Promise<EscolhaTintaAmbitus>} */
  async function escolherModelo() {
    try {
      /* Cache vazio recarrega na hora (como o `inkStatus`): o refresh da
         criação pode ter corrido com o tutor ainda fora do ar ou antes de
         o estado mesclar — sem isto a leitura nasce `no-model` para sempre. */
      if (!catalogo.length) await refrescarCatalogo();
      const selecao = await deps.selecaoTinta(catalogo);
      return selecionarModeloTintaAmbitus(selecao, catalogo);
    } catch {
      return {model: null, effort: null, reason: 'no-model'};
    }
  }

  /** O modelo conferido agora, ou o motivo de não ler (o `pickReader` fiel). @returns {Promise<{selection: {model: string, effort: string | null} | null, reason: string | null}>} */
  async function pickReader() {
    if (!deps.lerInkReading()) return {selection: null, reason: 'disabled'};
    const escolha = await escolherModelo();
    if (!escolha.model) return {selection: null, reason: escolha.reason || 'no-model'};
    return {selection: {model: escolha.model, effort: escolha.effort}, reason: null};
  }

  /**
   * Leva uma página do Ambitus ao chat lateral (`sendPageToSidechat` fiel):
   * o arquivo precisa existir; entra na lista viva; a janela recebe o
   * pedido (`ambitus-page`), e a miniatura vem no PNG do pedido ou é
   * renderizada depois sem segurar a resposta.
   * @param {{caminho: string, pagina: number, nome: string, png?: string, paginaId?: string, recorte?: {x: number, y: number, largura: number, altura: number}}} page
   * @returns {Promise<{ok: true} | {reason: string}>}
   */
  async function sendPage(page) {
    if (!(await deps.ehArquivo(page.caminho))) return {reason: 'not-found'};
    if (!deps.janelaPresente()) return {reason: 'no-window'};
    await deps.autorizarXopp(page.caminho);
    deps.emitirPagina({
      caminho: page.caminho, pagina: page.pagina, nome: page.nome, ...(page.paginaId ? {paginaId: page.paginaId} : {}),
      ...(page.recorte ? {recorte: page.recorte} : {}),
    });
    if (typeof page.png === 'string' && page.png) {
      deps.emitirThumb({
        caminho: page.caminho, pagina: page.pagina,
        ...(page.recorte ? {recorte: page.recorte} : {}),
        thumb: `data:image/png;base64,${page.png}`,
      });
    } else if (typeof deps.renderizarThumb === 'function') {
      const renderizar = deps.renderizarThumb;
      void (async () => {
        try {
          const thumb = await renderizar({caminho: page.caminho, pagina: page.pagina});
          if (typeof thumb === 'string' && thumb) {
            deps.emitirThumb({caminho: page.caminho, pagina: page.pagina, thumb});
          }
        } catch (erro) {
          log(`ambitus: sem miniatura da página ${page.pagina}: ${erro instanceof Error ? erro.message : String(erro)}`);
        }
      })();
    }
    return {ok: true};
  }

  /**
   * Pede ao Ambitus a página atual para o Conferir (`requestAmbitusPage`
   * fiel): arquivo existente entra na lista viva; arquivo sumido vira
   * `caminho` vazio (a página entra como imagem, sem promessa de releitura).
   * @returns {Promise<any>}
   */
  async function requestPage() {
    const desfecho = await broker.request();
    if (!desfecho.ok) return desfecho;
    const {erro, caminho = '', pagina, nome = '', png, paginaId, recorte} = desfecho.answer;
    if (erro || !png) return {ok: false, reason: 'no-page'};
    const conhecido = caminho && (await deps.ehArquivo(caminho)) ? caminho : '';
    if (conhecido) await deps.autorizarXopp(conhecido);
    return {ok: true, png, caminho: conhecido, pagina, nome, ...(paginaId ? {paginaId} : {}), ...(recorte ? {recorte} : {})};
  }

  let lancadoEm = 0;
  /** Abre o Ambitus se há página esperando e ninguém do outro lado. */
  async function lancarSePreciso() {
    if (!broker.waitingOpen() || broker.connected() || Date.now() - lancadoEm <= INTERVALO_LANCAR_AMBITUS) return;
    lancadoEm = Date.now();
    const lancou = await Promise.resolve(deps.lancarAmbitus?.()).then((valor) => valor === true, () => false);
    if (lancou) return;
    lancadoEm = 0;
    broker.cancelOpen('not-launched');
  }
  /**
   * Abre no Ambitus a página de um cartão. Fechado, a Summa o abre e o pedido
   * espera na fila; um segundo clique nesse meio-tempo não o abre duas vezes.
   * @param {unknown} bruto `{caminho, pagina, paginaId?, recorte?}`
   * @returns {Promise<{ok: true, caminho: string, pagina: number, exata: boolean} | {ok: false, reason: string}>}
   */
  async function openPage(bruto) {
    const abrir = paginaParaAbrirAmbitus(bruto);
    if (!abrir) return {ok: false, reason: 'pedido-invalido'};
    const resposta = broker.requestOpen(abrir);
    await lancarSePreciso();
    const desfecho = await resposta;
    log(`ambitus: abrir-pagina ${desfecho.ok ? desfecho.answer.erro || 'pronto' : desfecho.reason}`);
    if (!desfecho.ok) return {ok: false, reason: desfecho.reason};
    const {erro, aberto, caminho, pagina, exata} = desfecho.answer;
    if (aberto !== true) return {ok: false, reason: erro || 'invalid'};
    return {ok: true, caminho, pagina, exata};
  }


  const broker = criarBrokerPaginaAmbitus({
    ...(deps.temposBroker || {}),
    onLinkChange: (conectado) => {
      log(`ambitus: ${conectado ? 'conectado' : 'desconectado'}`);
      /* Já abriu: se fechar, o próximo clique abre de novo. Quem clicou logo
         depois de ele fechar esperava a folga entre os polls. */
      if (conectado) lancadoEm = 0;
      else void lancarSePreciso();
      try { deps.aoMudarLink?.(conectado); } catch { /* o aviso não derruba a ponte */ }
    },
  });

  const manipular = criarManipuladorRotasAmbitus({
    identidade: deps.identidade || {token: '', porta: 0},
    broker, pickReader,
    readText: (pngBase64, opcoes) => deps.lerTextoTinta(pngBase64, opcoes),
    sendPage, achatarPng: deps.achatarPng, requestTimeoutMs: deps.requestTimeoutMs, log,
  });
  /* Opt-in já salvo: o catálogo vem fora do caminho síncrono da partida. */
  if (deps.lerInkReading()) void refrescarCatalogo();

  /** O estado do interruptor e, ligado, o motivo de não poder ler agora. @returns {Promise<{enabled: boolean, reason: string | null}>} */
  async function inkStatus() {
    const enabled = deps.lerInkReading();
    if (!enabled) return {enabled, reason: null};
    if (!catalogo.length) await refrescarCatalogo();
    return {enabled, reason: (await escolherModelo()).reason};
  }

  /**
   * Liga ou desliga a leitura. Ligar confere antes o modelo contra o
   * catálogo: sem modelo pago com visão, não grava e devolve o motivo.
   * @param {unknown} payload `{on: boolean}`
   * @returns {Promise<{ok: true} | {ok: false, reason: string}>}
   */
  async function setInkReading(payload) {
    const on = payload && typeof payload === 'object' ? /** @type {{on?: unknown}} */ (payload).on : undefined;
    if (typeof on !== 'boolean') {
      throw Error(`ambitus-ink-set: recebido ${String(JSON.stringify(payload)).slice(0, 80)}; esperado {on: boolean}`);
    }
    if (on) {
      await refrescarCatalogo();
      const escolha = await escolherModelo();
      if (!escolha.model) return {ok: false, reason: escolha.reason || 'no-model'};
    }
    await deps.gravarInkReading(on);
    return {ok: true};
  }

  return {
    broker, manipular, sendPage, requestPage, openPage, inkStatus, setInkReading,
    linked: () => broker.connected(),
    close: () => broker.close(),
    open: () => broker.open(),
    refrescarCatalogo,
  };
}


