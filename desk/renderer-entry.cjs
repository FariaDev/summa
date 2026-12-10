// @ts-check
'use strict';

const path = require('node:path');
const fs = require('node:fs');

/* De onde a janela principal carrega o renderer (#125). O padrão segue
   sendo o código-fonte (`index.html`): zip de release, update e bundle rodam
   `electron .` sem build. O electron-vite só entra quando foi ele que abriu o
   app: `npm run dev` (servidor com HMR, ELECTRON_RENDERER_URL) ou
   `npm run preview` (build em `out/renderer/`). */
const BUILT_INDEX = path.join('out', 'renderer', 'index.html');

/**
 * Escolhe a URL do servidor de dev, o build ou o fonte.
 * @param {{env: Record<string, string|undefined>, deskDir: string, exists?: (file: string) => boolean}} input
 * @returns {{kind: 'url', url: string} | {kind: 'file', file: string}}
 * @example rendererEntry({env: {}, deskDir: '/app/desk'}) // {kind: 'file', file: '/app/desk/index.html'}
 */
function rendererEntry({env, deskDir, exists = fs.existsSync}) {
  const mode = env.NODE_ENV_ELECTRON_VITE;
  const url = String(env.ELECTRON_RENDERER_URL || '');
  if (mode === 'development' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url)) return {kind: 'url', url};
  const built = path.join(deskDir, BUILT_INDEX);
  if (mode === 'production' && exists(built)) return {kind: 'file', file: built};
  return {kind: 'file', file: path.join(deskDir, 'index.html')};
}

/**
 * Carrega o renderer escolhido em `rendererEntry` na janela. O idioma que o
 * main já resolveu vai na URL (`?lang=`): é o único dado que o script inline
 * do <head> lê antes do primeiro desenho para marcar `i18n-pending` quando a
 * interface abre em inglês (#836) — o preload só expõe o idioma depois de os
 * scripts da página rodarem.
 * @param {{loadURL: (url: string) => Promise<unknown>, loadFile: (file: string, options?: {search?: string}) => Promise<unknown>}} win
 * @param {{kind: 'url', url: string} | {kind: 'file', file: string}} entry
 * @param {string} [language] "pt-BR" ou "en"; outro valor não entra na URL
 * @returns {Promise<unknown>}
 * @example loadRenderer(win, rendererEntry({env: process.env, deskDir: __dirname}), 'en');
 */
function loadRenderer(win, entry, language) {
  const search = language === 'pt-BR' || language === 'en' ? `lang=${language}` : '';
  if (entry.kind === 'url') return win.loadURL(search ? `${entry.url}${entry.url.includes('?') ? '&' : '?'}${search}` : entry.url);
  return win.loadFile(entry.file, search ? {search} : undefined);
}

module.exports = {BUILT_INDEX, rendererEntry, loadRenderer};
