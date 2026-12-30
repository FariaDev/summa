// @ts-check
import {createLazyModule} from './lazy-module.mjs';

/**
 * Cria uma fachada que busca a navegação só quando uma ação do leitor a usa.
 * @param {() => Promise<typeof import('./nav.mjs')>} importModule
 * @returns {{openRef: (...args: Parameters<typeof import('./nav.mjs').openRef>) => Promise<boolean>, navBack: (...args: Parameters<typeof import('./nav.mjs').navBack>) => Promise<void>, fillPageMenu: (panel: any) => Promise<void>, fillMarksMenu: (panel: any) => Promise<void>, markPage: (panel: any) => Promise<void>, markPageNamed: (panel: any) => Promise<void>}}
 * @example const nav = createNavLoader(() => import('./nav.mjs')); await nav.openRef('Limites.pdf', 2);
 */
export function createNavLoader(importModule = () => import('./nav.mjs')) {
  const lazy = createLazyModule({importModule});
  return {
    openRef: async (...args) => (await lazy.load()).openRef(...args),
    navBack: async (...args) => (await lazy.load()).navBack(...args),
    fillPageMenu: async (panel) => (await lazy.load()).fillPageMenu(panel),
    fillMarksMenu: async (panel) => (await lazy.load()).fillMarksMenu(panel),
    markPage: async (panel) => (await lazy.load()).markPage(panel),
    markPageNamed: async (panel) => (await lazy.load()).markPageNamed(panel),
  };
}

const nav = createNavLoader();
/** Abre uma referência (PDF/material) pela navegação, importando `nav.mjs` no primeiro uso.
 * @param {...any} args nome, página e caminho (contrato do `openRef` de `nav.mjs`)
 * @returns {Promise<boolean>} `true` se a referência abriu
 * @example await openRef('Limites.pdf', 2, '/curso/Limites.pdf');
 */
export const openRef = (...args) => nav.openRef(...args);
/** Volta no histórico de navegação do leitor.
 * @param {...any} args painel que pediu a volta
 * @returns {Promise<void>}
 * @example await navBack('painel');
 */
export const navBack = (...args) => nav.navBack(...args);
/* Os menus da folha: o conteúdo e as marcas são do `nav.mjs`. */
export const {fillPageMenu, fillMarksMenu, markPage, markPageNamed} = nav;

/* O toast mora no `state.mjs` (que depende do DOM): o import só acontece no
   caminho de erro, fora da partida e fora dos testes de nó. */
async function citationFailure(message) {
  try {
    const {toast} = await import('./state.mjs');
    toast(message);
  } catch {}
}

/**
 * Liga o clique delegado nas citações (`button.pdf-ref`) ao `openRef`. Fica no
 * loader (estático) porque o `nav.mjs` só carrega no primeiro uso; sem isto, a
 * primeira citação clicada não teria quem a abrisse.
 * @param {Document} doc
 * @param {(...args: any[]) => any} [open]
 * @param {(message: string) => void} [notify] aviso da falha de importação
 * @returns {() => void} remove o listener
 * @example const unbind = bindCitationLinks(document);
 */
export function bindCitationLinks(doc, open = openRef, notify = citationFailure) {
  const onClick = (event) => {
    const ref = event.target?.closest?.('button.pdf-ref');
    if (!ref) return;
    event.preventDefault();
    const result = open(ref.dataset.name || '', Number(ref.dataset.page) || 1, ref.dataset.path || '');
    if (result && typeof result.catch === 'function') result.catch((error) => notify(error?.message || String(error)));
  };
  doc.addEventListener('click', onClick);
  return () => doc.removeEventListener('click', onClick);
}

if (typeof document !== 'undefined') bindCitationLinks(document);
