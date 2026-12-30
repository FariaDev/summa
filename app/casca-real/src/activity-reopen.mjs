// @ts-check
/* Quadros abertos sobrevivem à recarga do histórico: o `desk-history-rendered`
   (reconexão, troca de conversa) para todos os iframes e recria os cards
   fechados; sem isto o aluno precisava clicar em Abrir de novo em cada um. A
   chave junta a chamada e a peça, para um card de outra conversa nunca abrir
   por engano. */

/**
 * Chave de um card aberto: chamada da conversa + id e versão da peça.
 * @param {{item?: {toolCallId?: string, id?: string, version?: number}}} ctl
 * @returns {string}
 * @example openCardKey({item: {toolCallId: 'call_1', id: 'act-1a2b', version: 2}}) // 'call_1|act-1a2b|2'
 */
export function openCardKey(ctl) {
  const item = ctl?.item || {};
  return `${item.toolCallId || ''}|${item.id || ''}|${item.version || 0}`;
}

/**
 * Cards que o aluno deixou abertos (montados ou pausados fora da tela), sem os
 * que ele parou: são os que voltam abertos depois da recarga.
 * @param {Iterable<{opened?: boolean, auto?: boolean, stopped?: boolean, item?: any}>} cards
 * @returns {Set<string>}
 * @example openCardKeys(host.cards.values())
 */
export function openCardKeys(cards) {
  const keys = new Set();
  for (const ctl of cards) {
    if ((ctl.opened || ctl.auto) && !ctl.stopped) keys.add(openCardKey(ctl));
  }
  return keys;
}

/**
 * Marca o card recriado como aberto quando ele estava aberto antes da recarga.
 * Cada chave vale uma vez. Quem monta é o chamador (o observador de
 * visibilidade, ou na hora quando não há observador).
 * @param {Set<string>} keys o que `openCardKeys` guardou
 * @param {{opened?: boolean, stopped?: boolean, item?: any} | null | undefined} ctl
 * @returns {boolean} `true` quando o card deve abrir
 * @example if (reopenCard(keys, ctl)) mount(ctl)
 */
export function reopenCard(keys, ctl) {
  if (!ctl || ctl.stopped || !keys.delete(openCardKey(ctl))) return false;
  ctl.opened = true;
  return true;
}

/**
 * Estado da recarga para o host: `remember` antes de parar os cards, `apply`
 * em cada card recriado. Quem monta é o observador de visibilidade (o primeiro
 * aviso dele chega depois do render); sem observador, `mountNow` monta na hora.
 * @returns {{remember: (cards: Iterable<any>) => void, apply: (ctl: any, mountNow?: ((ctl: any) => unknown) | null) => any}}
 * @example const reopen = createCardReopen(); reopen.remember(host.cards.values()); reopen.apply(renderCard(...), null)
 */
export function createCardReopen() {
  let keys = new Set();
  return {
    remember(cards) { keys = openCardKeys(cards); },
    apply(ctl, mountNow = null) {
      if (!reopenCard(keys, ctl)) return ctl;
      if (mountNow && !ctl.frame) mountNow(ctl);
      ctl.updateButtons?.();
      return ctl;
    },
  };
}
