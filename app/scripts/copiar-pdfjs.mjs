// @ts-check
/* Copia as pastas de dados do pdf.js (cmaps, standard_fonts, wasm) de
   node_modules para public/pdfjs-dist/, de onde o publicDir do Vite as
   serve no dev e as leva ao build — o caminho que a fatia monta sobre
   document.baseURI. Espelha o RUNTIME_COPIES do electron.vite.config.mjs
   da Summa. Roda nos scripts predev/prebuild.
   B.2: o loader da casca real monta as URLs sob `node_modules/pdfjs-dist/`
   e resolve o worker por `../../node_modules/...`, mas o Tauri recusa a
   pasta `node_modules/` no frontendDist (erro de build medido). O worker
   vai para public/pdfjs-worker/ e o shim da casca reescreve as duas URLs
   para cá (ver shim-boot.mjs) — as pastas de dados já estão em pdfjs-dist/. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/* Em `wasm/`, `quickjs-eval.*` só entra com `pdf.sandbox.mjs` (`enableScripting`,
   nunca ligado) e `*_nowasm_fallback.js` só entra sem WebAssembly (WKWebView,
   WebView2 e WebKitGTK 2.38+ suportam WASM e o CSP libera `wasm-unsafe-eval`).
   `openjpeg.wasm`, `jbig2.wasm`, `qcms_bg.wasm` e as licenças seguem inteiros. */
const WASM_NAO_USADOS = new Set([
  'quickjs-eval.wasm',
  'quickjs-eval.js',
  'openjpeg_nowasm_fallback.js',
  'jbig2_nowasm_fallback.js',
]);

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
  const origem = path.join(RAIZ, 'node_modules', 'pdfjs-dist', dir);
  if (!fs.existsSync(origem)) {
    throw new Error(`copiar-pdfjs: ${dir} não existe em node_modules/pdfjs-dist (${origem}); esperado npm install antes.`);
  }
  const destino = path.join(RAIZ, 'public', 'pdfjs-dist', dir);
  if (dir === 'wasm') {
    fs.rmSync(destino, {recursive: true, force: true});
    fs.cpSync(origem, destino, {
      recursive: true,
      filter: (caminho) => !WASM_NAO_USADOS.has(path.basename(caminho)),
    });
  } else {
    fs.cpSync(origem, destino, {recursive: true});
  }
}
const worker = path.join(RAIZ, 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs');
if (!fs.existsSync(worker)) {
  throw new Error(`copiar-pdfjs: worker minificado não existe (${worker}); esperado npm install antes.`);
}
/* Pasta refeita: uma cópia antiga de arquivo que saiu não vai no instalador. */
fs.rmSync(path.join(RAIZ, 'public', 'pdfjs-worker'), {recursive: true, force: true});
fs.cpSync(worker, path.join(RAIZ, 'public', 'pdfjs-worker', 'pdf.worker.mjs'));
/* O executor da mesa (shim clássico) carrega o pdf.js por import dinâmico:
   o build minificado vai para public/pdfjs-dist/build/pdf.mjs (fatia 12, nº 10). */
const moduloPdfjs = path.join(RAIZ, 'node_modules', 'pdfjs-dist', 'build', 'pdf.min.mjs');
if (!fs.existsSync(moduloPdfjs)) {
  throw new Error(`copiar-pdfjs: pdf.min.mjs não existe (${moduloPdfjs}); esperado npm install antes.`);
}
fs.mkdirSync(path.join(RAIZ, 'public', 'pdfjs-dist', 'build'), {recursive: true});
fs.cpSync(moduloPdfjs, path.join(RAIZ, 'public', 'pdfjs-dist', 'build', 'pdf.mjs'));
/* F4: o ícone da marca da barra do assistente (setup-markup: assets/
   app-icon/...) só existe sob casca-real/assets/; sem esta cópia o
   publicDir não o leva ao dist e ele quebra no bundle (medido: `?`
   azul no lugar do ƒ na captura virgem do porte). */
const iconeOrigem = path.join(RAIZ, 'casca-real', 'assets', 'app-icon');
if (!fs.existsSync(iconeOrigem)) {
  throw new Error(`copiar-pdfjs: app-icon não existe em casca-real/assets/app-icon (${iconeOrigem}); esperado o asset versionado da casca.`);
}
fs.cpSync(iconeOrigem, path.join(RAIZ, 'public', 'assets', 'app-icon'), {recursive: true});
console.log('copiar-pdfjs: cmaps, standard_fonts e wasm em public/pdfjs-dist/; worker em public/pdfjs-worker/; pdf.mjs em public/pdfjs-dist/build/; app-icon em public/assets/app-icon/');
