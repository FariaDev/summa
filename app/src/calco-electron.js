// @ts-check
/* Calço do preload Electron (`window.desk`) para o protótipo Tauri.
   Os módulos copiados da Summa chamam `window.desk.*` nos pontos em que o
   main do Electron lia arquivo e guardava o ajuste de numeração impressa.
   Aqui cada chamada vira um comando Tauri (`invocar` é o `invoke` de
   `@tauri-apps/api/core`, passado por parâmetro para o teste trocar por um
   fake). Só entra o que os módulos copiados da fatia chamam de verdade:
   `readPDF`, `pdfPageLabelsGet/Save` (contrato em pdf-labels.mjs),
   `logError` (markdown.mjs) e os campos de idioma que o ui-text.mjs lê com
   encadeamento opcional. Nada de Electron aqui — este arquivo é a fronteira. */

/** @typedef {(comando: string, args?: Record<string, unknown>) => Promise<any>} InvocarTauri */

/**
 * Converte resposta binária (`ArrayBuffer`/view no IPC nativo, `Array` no fallback postMessage) ou base64 (do comando `ler_pdf`) em bytes.
 * @param {string | ArrayBuffer | ArrayBufferView | number[]} base64
 * @returns {Uint8Array}
 * @example bytesDeBase64('aGVsbG8=') // Uint8Array [104, 101, 108, 108, 111]
 */
export function bytesDeBase64(base64) {
  if (base64 instanceof ArrayBuffer) return new Uint8Array(base64);
  if (ArrayBuffer.isView(base64)) return new Uint8Array(base64.buffer, base64.byteOffset, base64.byteLength);
  if (Array.isArray(base64)) return new Uint8Array(base64);
  const binario = atob(String(base64 ?? ''));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

/**
 * Cria o objeto `desk` do protótipo sobre o `invoke` do Tauri.
 * @param {InvocarTauri} invocar
 * @returns {any} o `window.desk` mínimo dos módulos copiados
 * @example const desk = criarCalcoDesk((cmd, args) => invoke(cmd, args));
 */
export function criarCalcoDesk(invocar) {
  /** Ajuste pessoal de numeração impressa por caminho, como na Summa (memória do protótipo). @type {Map<string, number | null>} */
  const offsetsImpressos = new Map();
  return {
    initialLanguage: 'pt-BR',
    languageGet: async () => null,

    /**
     * Bytes do PDF pelo Rust, no mesmo contrato do `readPDF` do preload.
     * @param {string} caminho
     * @returns {Promise<Uint8Array>}
     */
    async readPDF(caminho) {
      if (typeof caminho !== 'string' || !caminho || !/\.pdf$/i.test(caminho)) {
        throw new TypeError(`readPDF: recebido ${JSON.stringify(caminho)}; esperado caminho de arquivo .pdf (string não vazia).`);
      }
      const base64 = await invocar('ler_pdf', {caminho});
      return bytesDeBase64(base64);
    },

    /** @param {string} caminho @returns {Promise<{offset: number | null}>} */
    async pdfPageLabelsGet(caminho) {
      return {offset: offsetsImpressos.get(String(caminho)) ?? null};
    },

    /**
     * @param {{path: string, offset: number | null}} registro
     * @returns {Promise<{offset: number | null}>}
     */
    async pdfPageLabelsSave(registro) {
      const caminho = String(registro?.path ?? '');
      const offset = registro?.offset ?? null;
      if (!caminho || (offset !== null && (!Number.isInteger(offset) || Math.abs(offset) > 1000000))) {
        throw new TypeError(`pdfPageLabelsSave: recebido ${JSON.stringify(registro)}; esperado {path: string não vazia, offset: inteiro | null}.`);
      }
      offsetsImpressos.set(caminho, offset);
      return {offset};
    },

    /** Log sem caminho pessoal: o Rust imprime no stderr do processo. @param {string} mensagem */
    logError(mensagem) {
      return Promise.resolve(invocar('registrar_log', {mensagem: String(mensagem ?? '').slice(0, 500)})).catch(() => {});
    },
  };
}

/**
 * Instala o calço em `window.desk` antes de qualquer módulo copiado rodar
 * (o ui-text.mjs lê `initialLanguage` na avaliação do módulo).
 * @param {InvocarTauri} invocar
 * @returns {any} o desk instalado
 */
export function instalarCalcoElectron(invocar) {
  const desk = criarCalcoDesk(invocar);
  if (typeof window !== 'undefined') window.desk = desk;
  return desk;
}
