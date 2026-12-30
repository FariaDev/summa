/* Troca do `markdown.mjs` nos testes sem navegador: cada parágrafo vira um
   `<p>`, e todo texto desenhado fica anotado. O DOMPurify real pede um DOM. */
export const desenhos = [];
const guardados = new Map();
const escapar = (texto) => texto.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function markup(texto) {
  desenhos.push(String(texto));
  return String(texto).split(/\n{2,}/).filter(Boolean).map((parte) => `<p>${escapar(parte)}</p>`).join('');
}
export const markupLive = markup;
export function markupCached(texto) {
  if (!guardados.has(texto)) guardados.set(texto, markup(texto));
  return guardados.get(texto);
}
export const markupInline = markup;
export const decorateCode = () => {};
export const hydrateMathIn = () => {};
export const ensureMath = async () => {};
export const attrValue = String;
export const assetSource = () => false;
export const assetLocalPath = () => '';
export const markupStats = () => ({calls: desenhos.length});
export const resetMarkupStats = () => { desenhos.length = 0; };
export const modelAttrsPresent = () => false;
export const stripModelAttrs = String;
