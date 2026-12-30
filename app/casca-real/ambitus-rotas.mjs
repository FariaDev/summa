// @ts-check
/* As rotas da ponte Ambitus no shim (B.11 D27/D28): o porte de
   `createAmbitusBridgeHost.handle` da 1.5.3 sobre a fronteira de transporte
   injetada de `ambitus-shim.mjs` — auth de Host/token, tetos, as quatro
   rotas (`/ler-tinta`, `/mandar-pagina`, `/pedido-pagina`, `/pagina-atual`)
   e o achatamento #105 antes da leitura. Quem escuta a porta TCP é o
   ouvinte Rust (`src-tauri/src/ambitus.rs`), que entrega cada pedido a
   `manipular` pelo evento `casca-ambitus-request`; aqui mora a lógica. */
import {
  analisarPedidoPaginaAmbitus, analisarRespostaPaginaAmbitus, base64DeBytesAmbitus,
  criarBrokerPaginaAmbitus, ehPngAmbitus, jsonDoCorpoAmbitus, LIMITE_PNG_AMBITUS,
  LIMITE_RESPOSTA_AMBITUS, TEMPO_LEITURA_TINTA_AMBITUS,
} from './ambitus-shim.mjs';
import {achatarPngSobreBrancoAmb} from './ambitus-png.mjs';

/**
 * @typedef {{metodo: string, caminho: string, host: string, token: string, contentType: string, corpo: Uint8Array, sinal?: AbortSignal}} PedidoRotasAmbitus
 * @typedef {{status: number, corpoJson: Record<string, unknown> | null}} RespostaRotasAmbitus
 */

/** Comparação de token em tempo constante (o `timingSafeEqual` fiel). @param {string} dado @param {string} esperado @returns {boolean} */
function tokenConfereAmbitus(dado, esperado) {
  if (!esperado || dado.length !== esperado.length) return false;
  let difere = 0;
  for (let i = 0; i < dado.length; i += 1) difere |= dado.charCodeAt(i) ^ esperado.charCodeAt(i);
  return difere === 0;
}

/**
 * As rotas da ponte (`ambitus-bridge-host.cjs` fiel) sobre a fronteira de
 * transporte injetada: `POST /ler-tinta`, `POST /mandar-pagina`,
 * `GET /pedido-pagina` (long-poll: a promessa só resolve quando o poll
 * termina) e `POST /pagina-atual`. A fidelidade é da lógica; quem escuta a
 * porta é o ouvinte Rust (`ambitus.rs`). O log recebe só rota, desfecho e
 * tempo: nunca imagem, texto lido, modelo nem token.
 * @param {{identidade: {token: string, porta: number}, broker: ReturnType<typeof criarBrokerPaginaAmbitus> | null,
 *   pickReader: () => Promise<{selection: {model: string, effort: string | null} | null, reason: string | null}>,
 *   readText: (pngBase64: string, opcoes: {signal: AbortSignal, selection: {model: string, effort: string | null}}) => Promise<{text: string | null, reason: string | null}>,
 *   sendPage: ((page: {caminho: string, pagina: number, nome: string, png?: string, paginaId?: string, recorte?: {x: number, y: number, largura: number, altura: number}}) => Promise<{ok: true} | {reason: string}>) | null,
 *   achatarPng?: (bytes: Uint8Array, log: (linha: string) => void) => Promise<Uint8Array>,
 *   requestTimeoutMs?: number, log?: (linha: string) => void, agora?: () => number}} deps
 * @returns {(pedido: PedidoRotasAmbitus) => Promise<RespostaRotasAmbitus>}
 */
export function criarManipuladorRotasAmbitus(deps) {
  const {identidade, broker, pickReader, readText, sendPage} = deps;
  const achatarPng = deps.achatarPng || achatarPngSobreBrancoAmb;
  const log = deps.log || (() => {});
  const agora = deps.agora || Date.now;
  const tempoLimite = Number.isFinite(deps.requestTimeoutMs) && /** @type {number} */ (deps.requestTimeoutMs) > 0
    ? /** @type {number} */ (deps.requestTimeoutMs) : TEMPO_LEITURA_TINTA_AMBITUS;
  let ocupada = false;

  /** @param {number} status @param {Record<string, unknown> | null} corpoJson @returns {RespostaRotasAmbitus} */
  const responder = (status, corpoJson) => ({status, corpoJson});
  /** Host e token conferidos: só loopback na porta da ponte (DNS rebinding) e o token. @param {PedidoRotasAmbitus} pedido @returns {boolean} */
  function autorizadoAmbitus(pedido) {
    if (pedido.host !== `127.0.0.1:${identidade.porta}` && pedido.host !== `localhost:${identidade.porta}`) return false;
    return tokenConfereAmbitus(pedido.token || '', identidade.token || '');
  }

  /**
   * Lê uma página de tinta, uma de cada vez, com teto e cancelamento quando
   * quem chamou desiste (o `readPage` fiel).
   * @param {Uint8Array} png @param {AbortSignal | undefined} sinalExterno @returns {Promise<{text?: string, reason?: string}>}
   */
  async function lerPaginaTintaAmbitus(png, sinalExterno) {
    const {selection, reason} = await pickReader();
    if (!selection) return {reason: reason || 'no-model'};
    if (ocupada) return {reason: 'busy'};
    ocupada = true;
    const controlador = new AbortController();
    const aoAbortarExterno = () => { try { controlador.abort(); } catch { /* já encerrou */ } };
    if (sinalExterno?.aborted) aoAbortarExterno();
    else sinalExterno?.addEventListener('abort', aoAbortarExterno, {once: true});
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const promessaTeto = new Promise((resolve) => {
      timer = setTimeout(() => { aoAbortarExterno(); resolve({reason: 'timeout'}); }, tempoLimite);
    });
    const promessaAbort = new Promise((resolve) => {
      if (controlador.signal.aborted) { resolve({reason: 'timeout'}); return; }
      controlador.signal.addEventListener('abort', () => resolve({reason: 'timeout'}), {once: true});
    });
    try {
      const trabalho = (async () => {
        const resultado = await readText(base64DeBytesAmbitus(png), {signal: controlador.signal, selection});
        if (resultado && resultado.reason) return {reason: resultado.reason};
        return {text: resultado ? String(resultado.text ?? '') : ''};
      })();
      trabalho.catch(() => { /* o teto já respondeu; o erro tardio não vira unhandled */ });
      return await Promise.race([trabalho, promessaTeto, promessaAbort]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      sinalExterno?.removeEventListener('abort', aoAbortarExterno);
      ocupada = false;
    }
  }

  /** @param {PedidoRotasAmbitus} pedido @returns {Promise<RespostaRotasAmbitus>} */
  return async function manipularAmbitus(pedido) {
    try {
      if (!autorizadoAmbitus(pedido)) {
        log('ambitus: recusado (Host ou token)');
        return responder(403, {reason: 'forbidden'});
      }
      const endereco = new URL(pedido.caminho || '/', 'http://127.0.0.1');
      const caminho = endereco.pathname;
      const corpo = pedido.corpo || new Uint8Array(0);
      if (pedido.metodo === 'POST' && caminho === '/mandar-pagina') {
        if (!/^application\/json(;|$)/.test(pedido.contentType || '')) return responder(400, {reason: 'bad-request'});
        if (corpo.length > LIMITE_RESPOSTA_AMBITUS) return responder(413, {reason: 'too-large'});
        const pagina = await analisarPedidoPaginaAmbitus(corpo, {achatarPng, log});
        if (!pagina) return responder(400, {reason: 'bad-request'});
        if (typeof sendPage !== 'function') return responder(200, {reason: 'unavailable'});
        const resultado = await sendPage(pagina);
        log(`ambitus: mandar-pagina ${'reason' in resultado ? resultado.reason : 'pronto'}`);
        return responder(200, resultado);
      }
      if (pedido.metodo === 'GET' && caminho === '/pedido-pagina') {
        if (!broker) return responder(404, {error: 'Rota desconhecida.'});
        return await new Promise((resolve) => {
          broker.poll({
            send: (code, payload) => resolve(responder(code, code === 204 ? null : (payload || {}))),
            onClose: (fn) => {
              if (pedido.sinal?.aborted) fn();
              else pedido.sinal?.addEventListener('abort', fn, {once: true});
            },
          }, {sabeAbrir: endereco.searchParams.get('sabe') === 'abrir'});
        });
      }
      if (pedido.metodo === 'POST' && caminho === '/pagina-atual') {
        if (!broker) return responder(404, {error: 'Rota desconhecida.'});
        if (!/^application\/json(;|$)/.test(pedido.contentType || '')) return responder(400, {reason: 'bad-request'});
        if (corpo.length > LIMITE_RESPOSTA_AMBITUS) return responder(413, {reason: 'too-large'});
        const respostaPagina = await analisarRespostaPaginaAmbitus(corpo, {achatarPng, log});
        if (!respostaPagina) {
          let id = '';
          try { id = String(jsonDoCorpoAmbitus(corpo)?.pedido || ''); } catch { /* sem id legível */ }
          if (id) broker.fail(id);
          return responder(400, {reason: 'bad-request'});
        }
        if (!broker.answer(respostaPagina.pedido, respostaPagina)) return responder(404, {reason: 'unknown-request'});
        log(`ambitus: pagina-atual ${'erro' in respostaPagina ? respostaPagina.erro : 'pronto'}`);
        return responder(200, {ok: true});
      }
      if (pedido.metodo !== 'POST' || caminho !== '/ler-tinta') return responder(404, {error: 'Rota desconhecida.'});
      if (!/^image\/png(;|$)/.test(pedido.contentType || '')) return responder(400, {reason: 'bad-request'});
      if (corpo.length > LIMITE_PNG_AMBITUS) return responder(413, {reason: 'too-large'});
      if (!ehPngAmbitus(corpo)) return responder(400, {reason: 'bad-request'});
      const inicio = agora();
      /* #105: achata sobre branco antes da leitura, como a página. */
      const resultado = await lerPaginaTintaAmbitus(await achatarPng(corpo, log), pedido.sinal);
      log(`ambitus: ler-tinta ${resultado.reason || 'pronto'} em ${Math.max(0, agora() - inicio)} ms`);
      return responder(200, resultado);
    } catch {
      log('ambitus: falha na leitura');
      return responder(500, {error: 'A leitura falhou.'});
    }
  };
}

