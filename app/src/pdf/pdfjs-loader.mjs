// @ts-check
/* O pdf.js é o maior módulo do renderer (~860 KiB) e só é necessário quando um
   material abre. O import estático no `pdf.mjs` fazia o navegador avaliar tudo
   isso antes do primeiro desenho da janela, para uma tela que ainda não tinha
   página nenhuma. O carregador guarda UMA promessa: dois leitores abrindo
   juntos não avaliam o módulo duas vezes (#desempenho). */

/* Protótipo Tauri: o Vite emite o worker como asset (`?url`) e resolve o
   módulo pela dependência; no Electron o caminho sob `../../node_modules`
   resolvia sozinho a partir do fonte. A URL só é resolvida quando o pdf.js
   carrega (nunca na avaliação do módulo), para o Node conseguir importar
   este arquivo nos testes dos módulos que o importam. As pastas de dados
   seguem relativas à base (ver pdfjsDataUrls), copiadas para o build pelo
   vite.config.js. */
const WORKER_URL_FALLBACK = new URL('../../node_modules/pdfjs-dist/build/pdf.worker.mjs', import.meta.url).href;

/** URL do worker do pdf.js: asset do Vite no app, caminho do fonte no resto. @returns {Promise<string>} */
async function resolverWorkerUrl() {
  try {
    const modulo = await import('pdfjs-dist/build/pdf.worker.mjs?url');
    return modulo.default || WORKER_URL_FALLBACK;
  } catch {
    return WORKER_URL_FALLBACK;
  }
}

/**
 * URLs dos dados de pdf.js relativos à página que os carrega.
 * @param {string} base URL base do documento (document.baseURI)
 * @returns {{standardFontDataUrl: string, cMapUrl: string, wasmUrl: string}}
 * @example pdfjsDataUrls('http://localhost:5173/') // URLs sob /node_modules/pdfjs-dist/
 */
export function pdfjsDataUrls(base) {
  /* Protótipo Tauri: o Tauri recusa `node_modules/` dentro do frontendDist,
     então as pastas vão para `pdfjs-dist/` na raiz (scripts/copiar-pdfjs.mjs
     as copia de node_modules para public/); no Electron era
     `node_modules/pdfjs-dist/`, servido do fonte. */
  const dir = (name) => new URL(`pdfjs-dist/${name}/`, base).href;
  return {standardFontDataUrl: dir('standard_fonts'), cMapUrl: dir('cmaps'), wasmUrl: dir('wasm')};
}

/**
 * Cria um carregador de pdf.js com import injetável (teste) e uma promessa só.
 * `loadPdfjs()` devolve o mesmo módulo nas chamadas seguintes; uma falha libera
 * a próxima tentativa.
 * @param {{load?: () => Promise<any>}} [options]
 * @returns {() => Promise<any>}
 * @example const loadPdfjs = createPdfjsLoader();
 * const pdfjs = await loadPdfjs();
 */
export function createPdfjsLoader({load = () => import('pdfjs-dist/build/pdf.mjs')} = {}) {
  /** @type {Promise<any> | null} */
  let pending = null;
  return function loadPdfjs() {
    if (pending) return pending;
    pending = Promise.resolve()
      .then(load)
      .then(async (pdfjs) => {
        pdfjs.GlobalWorkerOptions.workerSrc = await resolverWorkerUrl();
        return pdfjs;
      })
      .catch((error) => {
        pending = null;
        throw error;
      });
    return pending;
  };
}

/** O carregador da janela: um pdf.js por renderer, avaliado no primeiro PDF. */
export const loadPdfjs = createPdfjsLoader();

/** @type {any} */
let sharedWorker = null;

/**
 * O worker do pdf.js que todos os documentos da janela dividem (#252). Sem ele,
 * cada `getDocument` sobe um worker próprio dentro do processo da página. Passado
 * como `worker`, o pdf.js não o destrói junto com o documento (o `workerPort`
 * global seria destruído e derrubaria os outros documentos).
 * @param {{PDFWorker: new (options?: object) => {destroyed: boolean}}} pdfjs o módulo de `loadPdfjs()`
 * @returns {any} o `PDFWorker` da janela
 * @example pdfjs.getDocument({data, worker: sharedPdfWorker(pdfjs)})
 */
export function sharedPdfWorker(pdfjs) {
  if (!sharedWorker || sharedWorker.destroyed) sharedWorker = new pdfjs.PDFWorker({name: 'mesa-pdf'});
  return sharedWorker;
}
