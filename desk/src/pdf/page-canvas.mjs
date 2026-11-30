// @ts-check
/* Canvas das páginas do leitor (#252). A tela desenha na escala da tela: o 2×
   fixo de antes quadruplicava os pixels em DPR 1 sem ganho visível. A imagem que
   vai ao tutor (página anexada, recorte de fórmula) sai de um render à parte em
   pelo menos 2×, para o texto chegar legível. */

/** Pixels por pixel de CSS da imagem que vai ao tutor, no mínimo. */
export const EXPORT_MIN_SCALE = 2;
/* Teto de pixels de um canvas no Chromium. */
const MAX_CANVAS_PX = 16777216;

/**
 * Canvas de uma página na escala pedida, limitado ao teto do Chromium, com o
 * `transform` que o `page.render` do pdf.js precisa para essa escala.
 * @param {{width: number, height: number}} viewport viewport do pdf.js em px de CSS
 * @param {number} scale pixels do canvas por px de CSS
 * @returns {{canvas: HTMLCanvasElement, transform: number[] | null}}
 * @example const {canvas, transform} = pageCanvas(viewport, window.devicePixelRatio || 1);
 */
export function pageCanvas(viewport, scale) {
  const output = Math.min(scale, Math.sqrt(MAX_CANVAS_PX / (viewport.width * viewport.height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width * output);
  canvas.height = Math.ceil(viewport.height * output);
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;
  return {canvas, transform: output === 1 ? null : [output, 0, 0, output, 0, 0]};
}

/**
 * Desenha a página fora da tela em pelo menos `EXPORT_MIN_SCALE`, sem o filtro
 * do modo escuro (é o PDF, não a tela). Quem chama zera o canvas depois.
 * @param {{render: (options: object) => {promise: Promise<void>}}} page página do pdf.js
 * @param {{width: number, height: number}} viewport o mesmo viewport da tela
 * @param {number} dpr `window.devicePixelRatio`
 * @returns {Promise<HTMLCanvasElement>}
 * @example const canvas = await exportPageCanvas(await doc.getPage(1), viewport, devicePixelRatio);
 */
export async function exportPageCanvas(page, viewport, dpr) {
  const {canvas, transform} = pageCanvas(viewport, Math.max(dpr || 1, EXPORT_MIN_SCALE));
  try {
    await page.render({canvasContext: canvas.getContext('2d', {alpha: false}), viewport, transform, intent: 'display'}).promise;
  } catch (error) {
    canvas.width = 0;
    canvas.height = 0;
    throw error;
  }
  return canvas;
}
