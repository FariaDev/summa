// @ts-check
/* "Relatar um problema" (#62), em Configurações, Sobre: o diálogo só entra na
   primeira abertura (#desempenho). */
import {createLazyModule} from './lazy-module.mjs';

/**
 * Cria a fachada do relato de problema.
 * @param {() => Promise<typeof import('./triage.mjs')>} [importModule]
 * @returns {{load: () => Promise<typeof import('./triage.mjs')>, current: () => typeof import('./triage.mjs') | null, open: () => Promise<void>}}
 * @example const triage = createTriageLoader(); await triage.open();
 */
export function createTriageLoader(importModule = () => import('./triage.mjs')) {
  const lazy = createLazyModule({importModule, prepare: (module) => module.initTriage()});
  return {load: () => lazy.load(), current: () => lazy.current(), open: async () => { await lazy.load(); await lazy.current()?.openTriage(); }};
}

const triage = createTriageLoader();
/** Abre o relato, importando o módulo na primeira vez.
 * @returns {Promise<void>} @example await openTriage();
 */
export const openTriage = () => triage.open();
