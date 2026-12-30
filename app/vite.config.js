// @ts-check
/* Vite do protótipo Tauri. Espelha um trecho do electron.vite.config.mjs
   da Summa: tirar o atributo `with {type: 'json'}` dos imports de catálogo
   (o locale-loader.mjs copiado usa a forma que o Node aceita e o servidor
   de dev/barra por MIME). As pastas de dados do pdf.js vão por
   scripts/copiar-pdfjs.mjs para public/ (ver abaixo). */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {defineConfig, minifySync} from 'vite';
import {pluginFolhasViteIgnore} from './scripts/referencias-dist.mjs';
import {trocarShimNoHtml} from './scripts/shim-casca-prova.mjs';
import {adicionarIpcWindowsNoCsp, minificarShimNoHtml} from './scripts/shim-casca-prova.mjs';

const TAURI_DIR = path.dirname(fileURLToPath(import.meta.url));
const JSON_ATTRIBUTE = /,\s*\{\s*with:\s*\{\s*type:\s*'json'\s*\}\s*\}/g;

/** @returns {import('vite').Plugin} */
function semAtributoJson() {
  return {
    name: 'summa-nativo-sem-atributo-json',
    transform(code, id) {
      if (!id.endsWith('.mjs') || !code.includes("type: 'json'")) return null;
      return {code: code.replace(JSON_ATTRIBUTE, ''), map: null};
    },
  };
}

/* B.1: o renderer real importa dependências por caminho relativo
   (`../../node_modules/...` a partir de casca-real/src/). Na árvore
   original isso caía no node_modules do desk; aqui cai no do tauri/. */
/** @returns {import('vite').Plugin} */
function cascaNodeModules() {
  return {
    name: 'summa-nativo-casca-node-modules',
    resolveId(id, importer) {
      if (!importer?.includes('casca-real') || !id.includes('node_modules/')) return null;
      return path.join(TAURI_DIR, id.slice(id.indexOf('node_modules/')));
    },
  };
}

/* O leitor de PDF recebe o pdf.js pela casca do porte, que acerta a altura das
   páginas no WebKit (item 213). Vem antes de `cascaNodeModules`. */
/** @returns {import('vite').Plugin} */
function pdfjsDoPorte() {
  return {
    name: 'summa-nativo-pdfjs-do-porte',
    resolveId(id, importer) {
      if (!importer?.split('?')[0].endsWith('casca-real/src/pdf/pdfjs-loader.mjs') || !id.endsWith('pdfjs-dist/build/pdf.mjs')) return null;
      return path.join(TAURI_DIR, 'casca-real', 'pdfjs-porte.mjs');
    },
  };
}


/* Variante release do frontend (S1-E/F): a `casca.html` rastreada é a
   variante harness; em build sem SUMMA_SHIM_PROVA=1 o inline passa pelo
   strip em memória e o renderer do relógio de prova vira um módulo vazio.
   Nada regrava a worktree. */
/** @param {string | undefined} caminho @returns {string} */
function normalizarCaminhoVite(caminho) {
  return (caminho || '').split('?')[0].replace(/\\/g, '/');
}

/** @returns {import('vite').Plugin} */
function cascaReleaseSemHarness() {
  return {
    name: 'summa-nativo-casca-release-sem-harness',
    enforce: 'pre',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const arquivo = normalizarCaminhoVite(ctx?.filename);
        if (arquivo !== 'casca.html' && !arquivo.endsWith('/casca.html')) return html;
        if (process.env.SUMMA_SHIM_PROVA === '1') return html;
        return trocarShimNoHtml(html);
      },
    },
    resolveId(id, importer) {
      if (process.env.SUMMA_SHIM_PROVA === '1' || id !== './relogio-prova-renderer.mjs') return null;
      const origem = normalizarCaminhoVite(importer);
      if (!origem.endsWith('casca-real/renderer.mjs')) return null;
      return path.join(TAURI_DIR, 'casca-real', 'relogio-congelado-vazio.mjs');
    },
  };
}

/* Libera `http://ipc.localhost` no `connect-src` de `casca.html` SOMENTE no
   Windows (dev e build): o transporte nativo por fetch do Tauri 2 no WebView2
   usa essa origem, enquanto em macOS/Linux ela seria loopback real e fica
   bloqueada. */
/** @returns {import('vite').Plugin} */
function cspIpcWindows() {
  return {
    name: 'summa-nativo-csp-ipc-windows',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const arquivo = normalizarCaminhoVite(ctx?.filename);
        if (arquivo !== 'casca.html' && !arquivo.endsWith('/casca.html')) return html;
        return adicionarIpcWindowsNoCsp(html, process.platform);
      },
    },
  };
}

/* Minifica o shim inline de `casca.html` no build de produção (Vite não
   minifica `<script>` clássico inline): encolhe ~1,6 MB e reduz o tempo de
   parse síncrono na abertura, mantendo o hash SHA-256 do CSP sincronizado. */
/** @returns {import('vite').Plugin} */
function minificarShimCasca() {
  return {
    name: 'summa-nativo-minificar-shim-casca',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const arquivo = normalizarCaminhoVite(ctx?.filename);
        if (arquivo !== 'casca.html' && !arquivo.endsWith('/casca.html')) return html;
        if (process.env.SUMMA_SHIM_PROVA === '1') return html;
        return minificarShimNoHtml(html, (codigo) => {
          const resultado = minifySync('shim-casca.js', codigo);
          if (resultado.errors?.length) {
            throw new Error(`minificarShimCasca: erro ao minificar o shim inline: ${resultado.errors[0].message}`);
          }
          return resultado.code;
        });
      },
    },
  };
}

/* WKWebView, WebView2 e WebKitGTK suportam WOFF2 nativamente: os 40 arquivos
   .woff e .ttf redundantes do KaTeX (~800 KB já comprimidos) nunca são
   carregados e inflavam o binário e os instaladores nos três sistemas. */
/** @returns {import('vite').Plugin} */
function katexSomenteWoff2() {
  const filtrar = (/** @type {string} */ code) => code.replace(/@font-face\s*\{[^}]+\}/g, (bloco) => {
    if (!bloco.includes('.woff2')) return bloco;
    return bloco
      .replace(/,\s*url\([^)]+\.woff\)\s*format\(["']woff["']\)/g, '')
      .replace(/,\s*url\([^)]+\.ttf\)\s*format\(["']truetype["']\)/g, '');
  });
  return {
    name: 'summa-nativo-katex-somente-woff2',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      const limpo = normalizarCaminhoVite(id);
      if (!limpo.endsWith('.css')) return null;
      if (limpo.endsWith('/katex/dist/katex.min.css')) {
        const filtrado = filtrar(code);
        return filtrado === code ? null : {code: filtrado, map: null};
      }
      if (code.includes("@import '../node_modules/katex/dist/katex.min.css';")) {
        const katexCss = filtrar(fs.readFileSync(path.join(TAURI_DIR, 'node_modules/katex/dist/katex.min.css'), 'utf8'))
          .replace(/url\(fonts\//g, 'url(../node_modules/katex/dist/fonts/');
        return {code: code.replace("@import '../node_modules/katex/dist/katex.min.css';", katexCss), map: null};
      }
      return null;
    },
  };
}

/* `ui-text.mjs` tem um ramo exclusivo do Node (`readNodeCatalog`) com
   `new URL(\`./locales/${language}.json\`, import.meta.url)`. O Vite analisa
   esse template estaticamente e emite cópias cruas `.json` de pt-BR e en
   (~916 KB) que nunca são lidas no WebView (os idiomas vêm como chunks `.js`
   via `locale-loader.mjs`). No build de navegador o ramo é morto. */
/** @returns {import('vite').Plugin} */
function semCatalogoNodeNoNavegador() {
  const URL_LOCALE_NODE = /new URL\(`\.\/locales\/\$\{language\}\.json`,\s*import\.meta\.url\)/g;
  return {
    name: 'summa-nativo-sem-catalogo-node-no-navegador',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      if (!normalizarCaminhoVite(id).endsWith('/ui-text.mjs') || !URL_LOCALE_NODE.test(code)) return null;
      URL_LOCALE_NODE.lastIndex = 0;
      return {code: code.replace(URL_LOCALE_NODE, 'null'), map: null};
    },
  };
}

/* As pastas de dados do pdf.js (cmaps/fontes/wasm) são copiadas para
   public/pdfjs-dist/ por scripts/copiar-pdfjs.mjs (predev/prebuild): o
   publicDir as serve no dev e as leva ao build, e o Tauri recusa a pasta
   node_modules/ dentro do frontendDist. */

export default defineConfig({
  root: TAURI_DIR,
  base: './',
  publicDir: 'public',
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    outDir: path.join(TAURI_DIR, 'dist'),
    emptyOutDir: true,
    modulePreload: {polyfill: false},
    /* Em release a janela principal abre direto em casca.html (`lib.rs`);
       `index.html` (calço da fase 0, que também arrastava uma 2ª cópia do
       pdf.worker.mjs de 2,1 MB e chunks extras de locales) entra só com
       SUMMA_SHIM_PROVA=1 (builds de harness/prova). */
    rollupOptions: {
      input: {
        ...(process.env.SUMMA_SHIM_PROVA === '1'
          ? {principal: path.join(TAURI_DIR, 'index.html')}
          : {}),
        casca: path.join(TAURI_DIR, 'casca.html'),
        /* B.11 D2: página de impressão do material na janela escondida. */
        materialPrint: path.join(TAURI_DIR, 'material-print.html'),
        copiando: path.join(TAURI_DIR, 'copiando.html'),
      },
    },
  },
  plugins: [semAtributoJson(), pdfjsDoPorte(), cascaNodeModules(), katexSomenteWoff2(), semCatalogoNodeNoNavegador(), pluginFolhasViteIgnore(TAURI_DIR), cspIpcWindows(), cascaReleaseSemHarness(), minificarShimCasca()],
});
