// @ts-check
/* Janela de novidades sob demanda (#640): o aplicador (`release-notes-ui.mjs`
   e, por ele, os logos de provedor) só entra quando há novidade pendente ou
   alguém abre pelo menu. A checagem do pendente é daqui mesmo, sobre o dado
   leve (`release-notes.mjs`, já na partida pelo `state.mjs`): sem pendência,
   a abertura não paga nem o import. A folha espera antes do módulo, então a
   janela nasce vestida. */
import {createLazyModule} from './lazy-module.mjs';
import {pendingReleaseNotes, releaseNotesSeen} from './release-notes.mjs';
import {ensureStylesheet} from './stylesheet-loader.mjs';

/**
 * Cria a fachada da janela de novidades.
 * @param {{importModule?: () => Promise<typeof import('./release-notes-ui.mjs')>, loadStylesheet?: (href: string) => Promise<void>}} [deps]
 * @returns {{showPendingReleaseNotes: (data: any, options?: {firstRun?: boolean}) => Promise<void>, openReleaseNotes: () => Promise<void>}}
 * @example const notes = createReleaseNotesLoader(); await notes.openReleaseNotes();
 */
export function createReleaseNotesLoader({importModule = () => import('./release-notes-ui.mjs'), loadStylesheet = (href) => ensureStylesheet(href)} = {}) {
  const lazy = createLazyModule({importModule});
  /** @returns {Promise<typeof import('./release-notes-ui.mjs')>} */
  async function openUi() {
    await loadStylesheet('src/release-notes.css');
    return lazy.load();
  }
  return {
    showPendingReleaseNotes: async (data, {firstRun = false} = {}) => {
      const pending = pendingReleaseNotes({seen: releaseNotesSeen(), current: data?.releaseVersion, firstRun});
      if (pending.seen === null || !pending.notes.length) return;
      return (await openUi()).showPendingReleaseNotes(data, {firstRun});
    },
    openReleaseNotes: async () => (await openUi()).openReleaseNotes(),
  };
}

const releaseNotes = createReleaseNotesLoader();

/** Na partida: abre as novidades pendentes, importando o aplicador só se houver alguma.
 * @param {{releaseVersion?: unknown}} data @param {{firstRun?: boolean}} [options]
 * @returns {Promise<void>}
 * @example await showPendingReleaseNotes(data, {firstRun: isFirstRun()});
 */
export const showPendingReleaseNotes = (data, options) => releaseNotes.showPendingReleaseNotes(data, options);

/** Pelo menu e pela paleta: a nota mais recente, importando o aplicador na primeira vez.
 * @returns {Promise<void>}
 * @example await openReleaseNotes();
 */
export const openReleaseNotes = () => releaseNotes.openReleaseNotes();
