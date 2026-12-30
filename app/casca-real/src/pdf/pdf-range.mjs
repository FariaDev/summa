// @ts-check
/* Abertura sob demanda do PDF no leitor: arquivos pequenos chegam inteiros em
   uma única chamada IPC (`readPDFStart`), sem custo extra; PDFs grandes
   (> 2 MiB, como apostilas escaneadas ou com capas pesadas) usam
   `PDFDataRangeTransport` com `disableAutoFetch: true` e `disableStream: true`,
   lendo pelo IPC só as faixas de bytes necessárias (xref + páginas abertas).
   Sem `readPDFStart`/`readPDFRange` (Electron ou mocks), cai no `readPDF`
   inteiro de sempre. */

/** Tamanho de bloco das leituras por faixa (256 KiB). */
export const PDF_RANGE_CHUNK_SIZE = 256 * 1024;

/**
 * Reaproveita um `Uint8Array` dono exclusivo do próprio `ArrayBuffer` sem
 * alocar cópia extra antes de transferir para o worker do pdf.js.
 * @param {Uint8Array | ArrayBuffer | ArrayLike<number>} bytes
 * @returns {Uint8Array}
 */
export function ownUint8Array(bytes) {
  if (bytes instanceof Uint8Array && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
    return bytes;
  }
  if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
  return new Uint8Array(bytes);
}

/**
 * Cria o transporte de faixas do pdf.js sobre `readRange(begin, end)`.
 * Trata cancelamento (`abort`) e falha de leitura sem travar a promessa do doc.
 * @param {any} pdfjs módulo pdf.js (expõe `PDFDataRangeTransport`)
 * @param {number} length tamanho total do PDF em bytes
 * @param {Uint8Array} initial primeiros bytes já lidos na abertura
 * @param {(begin: number, end: number) => Promise<Uint8Array>} readRange
 * @param {(error: unknown) => void} [onError]
 * @returns {any}
 */
export function createPdfRangeTransport(pdfjs, length, initial, readRange, onError = () => {}) {
  class DeskPdfRangeTransport extends pdfjs.PDFDataRangeTransport {
    constructor() {
      super(length, initial, false);
      this._aborted = false;
    }
    /** @param {number} begin @param {number} end */
    requestDataRange(begin, end) {
      Promise.resolve()
        .then(() => readRange(begin, end))
        .then((chunk) => {
          if (this._aborted) return;
          this.onDataRange(begin, ownUint8Array(chunk));
        })
        .catch((error) => {
          if (this._aborted) return;
          this._aborted = true;
          onError(error);
          try {
            this.onDataRange(begin, new Uint8Array(0));
          } catch {
            /* transporte já fechado */
          }
        });
    }
    abort() {
      this._aborted = true;
    }
  }
  return new DeskPdfRangeTransport();
}

/**
 * Abre a fonte do PDF para `pdfjs.getDocument`: leitura inicial + faixas
 * quando suportado e maior que o trecho inicial, ou `readPDF` inteiro como
 * reserva.
 * @param {string} file caminho do PDF
 * @param {any} desk ponte `window.desk`
 * @param {() => Promise<any>} loadPdfjs carregador do pdf.js
 * @param {() => void} [onBytesReady] marca de tempo assim que os primeiros bytes chegam
 * @param {() => void} [onPdfjsReady] marca de tempo quando o pdf.js carrega
 * @returns {Promise<{pdfjs: any, source: Record<string, any>, onRangeError: (cb: (e: unknown) => void) => void}>}
 */
export async function openPdfDocumentSource(file, desk, loadPdfjs, onBytesReady = () => {}, onPdfjsReady = () => {}) {
  const canRange = typeof desk?.readPDFStart === 'function' && typeof desk?.readPDFRange === 'function';
  /** @type {(error: unknown) => void} */
  let rangeErrorHandler = () => {};
  const [payload, pdfjs] = await Promise.all([
    (async () => {
      if (canRange) {
        /* Se a leitura por faixas não estiver de pé, o arquivo entra inteiro, como
           sempre entrou; o motivo de uma recusa de verdade vem dessa segunda leitura. */
        const started = await Promise.resolve(desk.readPDFStart(file)).catch(() => null);
        if (started && typeof started.total === 'number' && started.initial instanceof Uint8Array) {
          onBytesReady();
          return {kind: 'start', total: started.total, versao: started.versao, initial: started.initial};
        }
      }
      const bytes = await desk.readPDF(file);
      onBytesReady();
      return {kind: 'full', data: ownUint8Array(bytes)};
    })(),
    loadPdfjs().then((mod) => {
      onPdfjsReady();
      return mod;
    }),
  ]);
  if (payload.kind === 'start' && payload.initial.byteLength < payload.total && typeof pdfjs?.PDFDataRangeTransport === 'function') {
    const range = createPdfRangeTransport(
      pdfjs,
      payload.total,
      payload.initial,
      (begin, end) => desk.readPDFRange(file, begin, end, {total: payload.total, versao: payload.versao}),
      (error) => rangeErrorHandler(error),
    );
    return {
      pdfjs,
      source: {
        range,
        rangeChunkSize: PDF_RANGE_CHUNK_SIZE,
        disableAutoFetch: true,
        disableStream: true,
      },
      onRangeError: (cb) => { rangeErrorHandler = cb; },
    };
  }
  const data = payload.kind === 'start' ? ownUint8Array(payload.initial) : payload.data;
  return {pdfjs, source: {data}, onRangeError: () => {}};
}
