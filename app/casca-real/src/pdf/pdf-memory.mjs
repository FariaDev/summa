// @ts-check
/* Onde cada PDF da matéria estava: página, zoom, giro e rolagem. São dois
   leitores de verdade para todas as abas; a aba que sai da tela guarda aqui o
   lugar dela e volta nele, em qualquer dos dois. Zerada a cada matéria. */

/** @typedef {{page: number, zoom: number, scrollX: number, scrollY: number, rotation: number}} PdfPlace */
/** @type {Map<string, PdfPlace>} */
export const pdfMemory = new Map();

/** Recomeça com o que o estado salvo diz das abas fora de vista.
 * @param {{path?: string|null, page?: number, zoom?: number, scrollX?: number, scrollY?: number, rotation?: number}[]} saved
 * @returns {void}
 * @example resetPdfMemory([{path: '/m/Prova.pdf', page: 3, zoom: 1}]);
 */
export function resetPdfMemory(saved) {
  pdfMemory.clear();
  for (const {path, page, zoom, scrollX, scrollY, rotation} of saved) {
    if (path) pdfMemory.set(path, {page: page || 1, zoom: zoom || 1, scrollX: scrollX || 0, scrollY: scrollY || 0, rotation: rotation || 0});
  }
}
