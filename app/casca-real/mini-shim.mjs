// @ts-check
/* Modo mini do porte Tauri (revisão geral B.11, R6): espelho do canal
   `mini-mode` da 1.5.3 — preload (`desk/preload.cjs:545`: `asPlain` +
   invoke) e host (`desk/mini-mode-host.cjs`: `parseRequest` →
   `{on, alwaysOnTop}`). Antes desta fatia `desk.miniMode` não existia:
   o Proxy do shim-boot resolvia `undefined` e o `createMiniFlow` fiel
   (`casca-real/src/mini-mode.mjs:47-48`) lia `pinned=true` sobre o
   vazio — a UI ligava o mini (chat em tela cheia) sem a janela
   encolher. Aqui o pedido inválido rejeita com o texto do host fiel e
   a resposta sem `{on, alwaysOnTop}` booleanos também rejeita: quem
   chama cai no rollback do fluxo em vez do estado fantasma. A
   geometria (360×480 no canto, mínimo 300×360, pino persistido e
   restauração) mora no Rust (`casca_mini_modo` em janela.rs sobre o
   `resolver_mini` de geometria.rs). */

const PREFIXO_PEDIDO_MINI = 'Modo mini inválido: esperado {on?: boolean, alwaysOnTop?: boolean}, recebido ';

/** O trecho "recebido" dos erros fiéis (JSON truncado em 80, como no host). @param {unknown} valor @returns {string} */
function textoRecebidoMini(valor) {
  try {
    return String(JSON.stringify(valor)).slice(0, 80);
  } catch {
    return String(valor).slice(0, 80);
  }
}

/**
 * O `parseRequest` do host fiel, com o `asPlain` do preload antes:
 * `null`/`undefined` viram `{}`; não-objeto ou campo não-booleano
 * rejeita com o recebido e o esperado.
 * @param {unknown} payload
 * @returns {{on?: boolean, alwaysOnTop?: boolean, height?: number}} `height`: a conversa recolhida (0 devolve)
 * @example validarPedidoMini({on: true}) // {on: true}
 */
export function validarPedidoMini(payload) {
  const bruto = payload == null ? {} : payload;
  if (typeof bruto !== 'object' || Array.isArray(bruto)) {
    throw new Error(`${PREFIXO_PEDIDO_MINI}${textoRecebidoMini(payload)}`);
  }
  const {on, alwaysOnTop, height} = /** @type {{on?: unknown, alwaysOnTop?: unknown, height?: unknown}} */ (bruto);
  if ((on !== undefined && typeof on !== 'boolean')
    || (alwaysOnTop !== undefined && typeof alwaysOnTop !== 'boolean')
    || (height !== undefined && !(Number.isFinite(height) && Number(height) >= 0))) {
    throw new Error(`${PREFIXO_PEDIDO_MINI}${textoRecebidoMini(payload)}`);
  }
  return {
    ...(on === undefined ? {} : {on}),
    ...(alwaysOnTop === undefined ? {} : {alwaysOnTop}),
    ...(height === undefined ? {} : {height: Number(height)}),
  };
}

/**
 * A resposta do host: objeto com os dois booleanos, como o `state()`
 * fiel. Qualquer outra coisa — inclusive o `undefined` do stub antigo —
 * rejeita nomeando o recebido: é isto que mata o mini fantasma, porque
 * o `createMiniFlow` só acredita no mini quando o host responde.
 * @param {unknown} resposta
 * @returns {{on: boolean, alwaysOnTop: boolean}}
 * @example validarRespostaMini({on: true, alwaysOnTop: false}) // {on: true, alwaysOnTop: false}
 */
export function validarRespostaMini(resposta) {
  const estado = /** @type {{on?: unknown, alwaysOnTop?: unknown} | null} */ (resposta);
  if (!estado || typeof estado !== 'object' || Array.isArray(estado)
    || typeof estado.on !== 'boolean' || typeof estado.alwaysOnTop !== 'boolean') {
    throw new Error(`Modo mini: resposta inválida da janela: recebido ${textoRecebidoMini(resposta)}; esperado {on: boolean, alwaysOnTop: boolean}.`);
  }
  return {on: estado.on, alwaysOnTop: estado.alwaysOnTop};
}

/**
 * O `desk.miniMode` do porte: valida o pedido como o host fiel, invoca
 * `casca_mini_modo` e devolve o estado estruturado `{on, alwaysOnTop}`.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invocar
 * @returns {(pedido?: {on?: boolean, alwaysOnTop?: boolean, height?: number}) => Promise<{on: boolean, alwaysOnTop: boolean}>}
 * @example const miniMode = criarMiniMode(invoke); await miniMode({on: true});
 */
export function criarMiniMode(invocar) {
  return async (pedido) => {
    const validado = validarPedidoMini(pedido);
    const resposta = await invocar('casca_mini_modo', {pedido: validado});
    return validarRespostaMini(resposta);
  };
}
