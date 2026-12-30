// @ts-check
/* Backup/compartilhamento: o painel autônomo (37 KiB com CSS e templates) só
   entra quando as Configurações ou a paleta o abrem (#desempenho). A partida guarda o IPC
   e o `document`; o init roda uma vez, na primeira abertura. */
import {createLazyModule} from './lazy-module.mjs';
import {ensureStyles} from './backup-panel-style.mjs';

/**
 * Cria a fachada do painel de backup.
 * @param {() => Promise<typeof import('./backup-panel.mjs')>} [importModule]
 * @returns {{init: (documento: Document, ipc?: Record<string, any>, options?: Record<string, any>) => void, load: () => Promise<any>, abrirRestaurar: () => Promise<void>, abrirCompartilhar: () => Promise<void>}}
 * @example const backup = createBackupPanelLoader(); backup.init(document, ipc); await backup.abrirRestaurar();
 */
export function createBackupPanelLoader(importModule = () => import('./backup-panel.mjs')) {
  const lazy = createLazyModule({importModule});
  let args = null;
  let panel = null;
  async function backend() {
    const module = await lazy.load();
    if (!panel) panel = module.initBackupPanel(args?.documento, args?.ipc || {}, args?.options || {});
    return panel;
  }
  return {
    init: (documento, ipc = {}, options = {}) => { args = {documento, ipc, options}; },
    load: () => lazy.load(),
    abrirRestaurar: async () => { await (await backend()).abrirRestaurar(); },
    abrirCompartilhar: async () => { await (await backend()).abrirCompartilhar(); },
  };
}

const backup = createBackupPanelLoader();
/**
 * Guarda o `document`/IPC da partida; o painel é criado na primeira abertura.
 * @param {Document} documento @param {Record<string, any>} [ipc] @param {Record<string, any>} [options]
 * @returns {{abrirRestaurar: () => Promise<void>, abrirCompartilhar: () => Promise<void>}}
 * @example const studyBackup = mountBackupPanelBoot(document, ipc);
 */
export function mountBackupPanelBoot(documento, ipc = {}, options = {}) {
  ensureStyles(documento);
  backup.init(documento, ipc, options);
  return {abrirRestaurar: () => backup.abrirRestaurar(), abrirCompartilhar: () => backup.abrirCompartilhar()};
}
