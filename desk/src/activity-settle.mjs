// @ts-check

/**
 * Espera o estado da peça chegar ao disco antes de outro caminho lê-lo (#228):
 * força o save pendente e aguarda o que está em voo, até `limitMs`.
 * @param {{saveInFlight?: boolean, dirty?: boolean}} ctl controle do card
 * @param {(ctl: any) => void} flush o `flushState` do card
 * @param {{limitMs?: number, sleep?: (ms: number) => Promise<void>}} [options]
 * @returns {Promise<boolean>} `true` quando não sobrou nada por salvar
 * @example await settleActivityState(ctl, ctx.flushState)
 */
export async function settleActivityState(ctl, flush, {limitMs = 2000, sleep = ms => new Promise(resolve => setTimeout(resolve, ms))} = {}) {
  for (let waited = 0; ; waited += 50) {
    flush(ctl);
    if (!ctl.saveInFlight && !ctl.dirty) return true;
    if (waited >= limitMs) return false;
    await sleep(50);
  }
}
