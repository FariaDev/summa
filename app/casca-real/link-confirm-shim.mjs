// @ts-check
/* Confirmação do link externo do applet do GeoGebra (revisão geral B.11,
   R7; questão #81 da fiel): espelho no shim do `link-confirm-host.cjs` da
   1.5.3 sobre a ponte existente (`dispararOuvintes`/`registrarOuvinteReal`
   do `shim-boot.mjs`). O clique de link `https:` na página do applet chega
   por postMessage (guarda em `public/ggb.html`, o `guardPage` de
   `web-guards.cjs` no iframe), este host leva a pergunta ao ouvinte
   `onLinkConfirm` do renderer — que mostra o diálogo da Mesa
   (`src/link-confirm.mjs`, cópia fiel intocada) — e espera o
   `linkConfirmRespond`. Abrir no navegador é trabalho de quem chamou
   `confirmar` (no boot, o `openExternal` real), como o `guardPage` fiel
   abre só depois do `confirmLink` resolver `true`. Sem resposta (janela
   fechando, renderer recarregado), o link não abre: `cancelarTudo` fecha
   todo pedido pendente como não. */

/**
 * Só `https:` sai para o navegador do sistema (`isExternalLink` de
 * `web-guards.cjs` da 1.5.3): http, file, javascript e o esquema interno do
 * app não abrem nada por aqui — nem chegam ao diálogo.
 * @param {unknown} url valor recebido do pedido de link
 * @returns {boolean}
 */
export function ehLinkExternoHttps(url) {
  try {
    return new URL(/** @type {string} */ (url)).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * @typedef {{resolve: (ok: boolean) => void, done: boolean}} PedidoDeLink
 * @typedef {{ok: boolean, stale?: boolean}} RespostaDeLink
 */

/**
 * Pergunta ao renderer se pode abrir um link e espera o "Abrir" do diálogo.
 * @param {{disparar: (canal: string, dado: {id: string, url: string}) => boolean,
 *   novoId?: () => string}} deps
 *   `disparar` devolve `false` quando ninguém ouviu (o `send` que devolve
 *   `false` sem janela na fiel); aí o link não abre.
 * @returns {{confirmar: (url: string) => Promise<boolean>,
 *   responder: (carga: unknown) => RespostaDeLink,
 *   cancelarTudo: () => void, pendentes: Map<string, PedidoDeLink>}}
 * @example const host = criarConfirmacaoDeLink({disparar, novoId: () => crypto.randomUUID()});
 */
export function criarConfirmacaoDeLink({disparar, novoId = () => crypto.randomUUID()}) {
  /** @type {Map<string, PedidoDeLink>} */
  const pendentes = new Map();

  /** @param {PedidoDeLink} pedido @param {boolean} ok */
  function terminar(pedido, ok) {
    if (pedido.done) return;
    pedido.done = true;
    pedido.resolve(ok === true);
  }

  /**
   * `true` só com a resposta "Abrir". URL que não é `https:` nem chega ao
   * renderer.
   * @param {string} url
   * @returns {Promise<boolean>}
   * @example await host.confirmar('https://exemplo.com/x')
   */
  function confirmar(url) {
    if (!ehLinkExternoHttps(url)) return Promise.resolve(false);
    const id = novoId();
    return new Promise((resolve) => {
      const pedido = {resolve, done: false};
      pendentes.set(id, pedido);
      let entregou = false;
      try { entregou = disparar('onLinkConfirm', {id, url}) === true; } catch { entregou = false; }
      if (!entregou) {
        pendentes.delete(id);
        terminar(pedido, false);
      }
    });
  }

  /**
   * Fecha o pedido pendente com a resposta do diálogo. Id desconhecido,
   * vazio ou já respondido é `stale` (o `respond` fiel sem remetente válido
   * e o `asString` do preload, aqui sem lançar: o renderer só manda o seu
   * próprio `{id, ok}` e o chamador do shim nunca recebe a falha).
   * @param {unknown} carga valor recebido do `linkConfirmRespond`
   * @returns {RespostaDeLink}
   */
  function responder(carga) {
    const id = typeof (/** @type {{id?: unknown}} */ (carga))?.id === 'string'
      ? /** @type {{id: string}} */ (carga).id : '';
    const pedido = pendentes.get(id);
    if (!pedido) return {ok: false, stale: true};
    pendentes.delete(id);
    terminar(pedido, (/** @type {{ok?: unknown}} */ (carga))?.ok === true);
    return {ok: true};
  }

  /** Fecha todo pedido pendente como não (janela fechando, renderer novo). */
  function cancelarTudo() {
    for (const [id, pedido] of pendentes) {
      pendentes.delete(id);
      terminar(pedido, false);
    }
  }

  return {confirmar, responder, cancelarTudo, pendentes};
}
