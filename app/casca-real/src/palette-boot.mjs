// @ts-check
import {createLazyModule} from './lazy-module.mjs';
/**
 * Monta a fachada de boot da paleta: `window.mesaPalette` e o ⌘K existem desde
 * o começo, mas o módulo da paleta só carrega no primeiro uso. O listener do
 * módulo nasce no import; até lá, este handler cobre o primeiro ⌘K.
 * @param {{loader: {open: (typed?: () => string) => Promise<boolean>, close: () => boolean, current: () => any | null}, window: Window, document: Document, toast: (message: string) => void}} deps
 * @returns {{open: () => Promise<boolean>, close: () => boolean, unbind: () => void}}
 * @example const palette = mountPalette({loader, window, document, toast}); await palette.open();
 */
export function mountPalette({loader, window: win, document: doc, toast}) {
  /* O que se digita enquanto o módulo carrega: sem isso, as primeiras letras caíam
     na caixa do tutor. `null` quando não há busca a caminho. */
  /** @type {string | null} */
  let early = null;
  const open = () => {
    if (!loader.current()) early ??= '';
    return loader.open(() => {const typed = early || ''; early = null; return typed;})
      .catch((error) => {early = null; toast(error.message); return false;});
  };
  const close = () => loader.close();
  win.mesaPalette = {open, close};
  const onKey = (event) => {
    if (early !== null) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Backspace') early = early.slice(0, -1);
      else if (event.key.length === 1) early += event.key;
      else if (event.key !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.defaultPrevented || event.isComposing || loader.current()) return;
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.repeat) return;
    /* ⌘⇧F abria a busca de estudos; hoje é a mesma busca. */
    if (String(event.key || '').toLowerCase() !== (event.shiftKey ? 'f' : 'k')) return;
    if (doc.querySelector('dialog[open]')) return;
    event.preventDefault();
    event.stopPropagation();
    open();
  };
  /* Na captura: ⌘F, sem Shift, procura no PDF ou na conversa e viria antes. */
  win.addEventListener('keydown', onKey, true);
  return {open, close, unbind: () => win.removeEventListener('keydown', onKey, true)};
}

/**
 * Mantém a paleta fora do boot até abrir; fechar antes disso não importa nada.
 * @param {{importModule?: () => Promise<typeof import('./command-palette.mjs')>, options: Record<string, any>}} options
 * @returns {{open: (typed?: () => string) => Promise<boolean>, close: () => boolean, current: () => any | null}}
 * @example const palette = createPaletteLoader({options}); await palette.open();
 */
export function createPaletteLoader({importModule = () => import('./command-palette.mjs'), options}) {
  const lazy = createLazyModule({
    importModule,
    prepare: (module) => module.initCommandPalette(options),
  });
  return {
    open: async (typed) => {
      const module = await lazy.load();
      return module.openCommandPalette(typed?.() || '');
    },
    close: () => lazy.current()?.closeCommandPalette() ?? false,
    current: () => lazy.current(),
  };
}
