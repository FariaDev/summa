// @ts-check
/* Ordem da foto de janela do porte: ativar, esperar a pintura, fotografar.
   O WebKit não pinta janela encoberta; com a foto no mesmo instante da
   ativação o `provar-tauri-g4` gravou Novidades em branco nos dois temas
   (19/12, recaptura do topo em `ea239543`), com o modal já no despejo. */

/** Pausa usada por `provar-tauri-b11d2d3.mjs` entre ativar e fotografar. */
export const PAUSA_PINTURA_MS = 800;

/**
 * @param {{ativar: () => Promise<void>, esperar: (ms: number) => Promise<void>, capturar: () => Promise<void>, pausaMs?: number}} passos
 * @returns {Promise<void>}
 */
export async function fotografarAposAtivar({ativar, esperar, capturar, pausaMs = PAUSA_PINTURA_MS}) {
  if (!Number.isFinite(pausaMs) || pausaMs <= 0) {
    throw new Error(`pausaMs inválida: recebido ${JSON.stringify(pausaMs)}; esperado número de ms maior que zero`);
  }
  await ativar();
  await esperar(pausaMs);
  await capturar();
}
