// @ts-check
'use strict';

/* Núcleo do quadro (#42): tokens, paleta e espelho MCP Apps. */
const fs = require('node:fs');
const path = require('node:path');
const activityView = require('./src/activity-view.mjs');
const {normalizeSpec} = require('./activity-store.cjs');
const {ACTIVITY_SCHEME, KATEX_DIST, KATEX_HOST, LIB_HOST} = require('./activity-protocol.cjs');
const {CHART_THEME_SCRIPT, HOST_CSS, RUNTIME_SCRIPT} = require('./activity-page-script.cjs');
const {LOCKDOWN_SCRIPT} = require('./activity-lockdown-script.cjs');
const {cssRoteiro, LIB_ROTEIRO, markupRoteiro, textosRoteiro} = require('./src/quadro/kit-roteiro/documento.cjs');

/* Atividades — o documento servido: escapes, CSP e a montagem do HTML com
   prelude, runtime e o conteúdo do modelo.
   Saiu de activity-runtime.cjs na #43 fase 2. */

const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escapeInlineScript = (value) => String(value).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\u0021--');
const escapeInlineStyle = (value) => String(value).replace(/<\/style/gi, '<\\/style');
/* KaTeX sem <link> (#76753cd6): o prelude remove TODO link do documento vivo
   (o observer não distingue o do host), então o CSS entra embutido em <style>
   com as fontes apontando para o esquema (font-src já aceita; medido: 24.8 KiB,
   sem `</style` no conteúdo). */
let cachedKatexCss = null;
function katexCss() {
  if (cachedKatexCss !== null) return cachedKatexCss;
  try {
    const raw = fs.readFileSync(path.join(KATEX_DIST, 'katex.min.css'), 'utf8');
    cachedKatexCss = raw.replace(/url\(fonts\//g, `url(${ACTIVITY_SCHEME}://${KATEX_HOST}/fonts/`);
  } catch {
    cachedKatexCss = '';
  }
  return cachedKatexCss;
}
function cspFor(katex, charts = false, roteiro = false) {
  const scheme = katex || charts ? ` ${ACTIVITY_SCHEME}:` : '';
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline'${scheme}${roteiro && !scheme ? ` ${ACTIVITY_SCHEME}://${LIB_HOST}/${LIB_ROTEIRO}` : ''}`,
    `style-src 'unsafe-inline'${scheme}`,
    'img-src data:',
    `font-src data:${scheme}`,
    "connect-src 'none'",
    "media-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "worker-src 'none'",
    'trusted-types default mesa-activity-policy',
    "require-trusted-types-for 'script'",
  ].join('; ');
}
/* Documento completo do artefato, montado pelo host. O modelo contribui com
   html/css/js; o wrapper (CSP, prelude, API e runtime) é sempre do host.
   ORDEM OBRIGATÓRIA: o CSP e o `LOCKDOWN_SCRIPT` vêm antes de QUALQUER HTML do
   modelo. O html NÃO é interpolado como markup pelo parser (um `<iframe
   srcdoc>` no HTML cru escaparia do prelude): ele entra como string JSON e é
   inserido pelo host via `innerHTML`, que passa pelo sanitizador do prelude.
   `window.mesa`/`__MESA_ACTIVITY__` também vêm antes do conteúdo para o `js`
   do modelo poder usá-los. */
/** @param {any} spec @param {{id?: any, version?: any, hash?: any, theme?: string, accent?: string, language?: string}} [options] */
function buildActivityDocument(spec, {id, version, hash, theme = 'system', accent = 'graphite', language = 'pt-BR'} = {}) {
  const clean = normalizeSpec(spec);
  const peca = clean.peca;
  const textos = peca ? textosRoteiro(language) : null;
  const katex = clean.katex === true;
  const charts = clean.charts === true;
  const chartTail = charts ? `<script src="${ACTIVITY_SCHEME}://${LIB_HOST}/chart.umd.min.js"></script>\n<script>${CHART_THEME_SCRIPT}</script>` : '';
  const themeCss = activityView.documentThemeCss(theme, accent);
  const katexHead = katex ? `<style>${escapeInlineStyle(katexCss())}</style>` : '';
  const katexTail = katex ? `<script src="${ACTIVITY_SCHEME}://${KATEX_HOST}/katex.min.js"></script>` : '';
  const themeName = theme === 'dark' || theme === 'light' ? theme : 'system';
  const body = peca && textos ? roteiroBody(peca, textos) : `<div id="mesa-activity-root"></div>
<script>window.__MESA_ACTIVITY_HTML__=${escapeInlineScript(JSON.stringify(clean.html))};</script>
<script>(function(){var root=document.getElementById('mesa-activity-root');var html=window.__MESA_ACTIVITY_HTML__;try{delete window.__MESA_ACTIVITY_HTML__;}catch(error){window.__MESA_ACTIVITY_HTML__=undefined;}if(root&&typeof html==='string')root.innerHTML=html;})();</script>`;
  return `<!doctype html>
<html lang="${peca && language === 'en' ? 'en' : 'pt-BR'}" data-theme="${themeName}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${escapeHtml(cspFor(katex, charts, !!peca))}">
<script>${LOCKDOWN_SCRIPT}</script>
<script>window.__MESA_ACTIVITY__=${JSON.stringify({v: 1, id, version, hash})};</script>
<script>${RUNTIME_SCRIPT}</script>
<title>${escapeHtml(clean.title)}</title>
<style id="mesa-theme">${escapeInlineStyle(themeCss)}</style>
<style>${HOST_CSS}</style>
${katexHead}
<style>${escapeInlineStyle(peca ? cssRoteiro() : clean.css)}</style>
</head>
<body>
${body}
${katexTail}
${chartTail}
${peca ? '' : `<script>${escapeInlineScript(clean.js)}</script>`}
</body>
</html>`;
}

/** @param {NonNullable<ReturnType<typeof normalizeSpec>['peca']>} peca @param {Record<string, string>} textos */
function roteiroBody({roteiro, ...definition}, textos) {
  const args = JSON.stringify(JSON.stringify(definition));
  const mount = `window.summaQuadroRoteiro(JSON.parse(${args}), (\n${roteiro}\n), ${JSON.stringify(textos)});`;
  return `<div id="mesa-activity-root">${markupRoteiro(textos, escapeHtml)}</div>
<script src="${ACTIVITY_SCHEME}://${LIB_HOST}/${LIB_ROTEIRO}"></script>
<script>${escapeInlineScript(mount)}</script>`;
}

module.exports = {cspFor, buildActivityDocument};
