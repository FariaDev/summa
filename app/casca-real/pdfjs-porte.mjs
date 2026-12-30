// @ts-check
/* O pdf.js do leitor, com a altura das páginas na grade do Chromium (item 213).
   O WebKit encaixa cada caixa em 1/64 px de CSS; o Chromium da 1.5.3, numa tela
   2×, em pixels do aparelho, ou seja 1/128 px. São até 1/128 px por página, que
   somados dão 7,8 px de desvio na página 1000. Uma caixa só não guarda 1/128 no
   WebKit, então metade das páginas sobe um passo e a soma acompanha a 1.5.3.
   O `vite.config.js` troca por este módulo o pdf.js que `src/pdf/pdfjs-loader.mjs`
   importa; `src/` fica igual ao da 1.5.3. */
import * as pdfjs from '../node_modules/pdfjs-dist/build/pdf.mjs';
import {precisaDaGradeDoChromium, usarGradeDoChromium} from './pdf-altura-grade.mjs';

export * from '../node_modules/pdfjs-dist/build/pdf.mjs';

/**
 * `getDocument` do pdf.js; no WebKit em tela 2×, as páginas saem ajustadas.
 * @param {Parameters<typeof pdfjs.getDocument>[0]} origem
 * @returns {ReturnType<typeof pdfjs.getDocument>}
 * @example const doc = await getDocument({data}).promise;
 */
export function getDocument(origem) {
  const carregamento = pdfjs.getDocument(origem);
  // Registrado antes de qualquer `await` de quem chama: roda primeiro. A falha
  // de abertura continua chegando a quem chamou pela promessa original.
  carregamento.promise.then((doc) => usarGradeDoChromium(doc, () => precisaDaGradeDoChromium(globalThis)), () => {});
  return carregamento;
}
