// @ts-check
/* O `checkMaterial` fiel (`desk/material-pdf.cjs:106`) para o shim clássico:
   o `template.mjs` fiel (marked/KaTeX/DOMPurify) mora no bundle ESM do
   renderer; este módulo, importado pelo `renderer.mjs` antes do `main`,
   publica o conferidor em `globalThis.__summaConferirMaterial` — o mesmo
   endereço que o `nucleos-casca.mjs` e o `figura-publicar.mjs` usam para o
   shim embutido reusar o MESMO código do renderer. O `template.mjs` (que puxa
   o `katex.mjs` de 253 KiB min / 589 KiB crus) só é importado na primeira
   chamada, sem pesar na partida nem em sessões sem fórmulas. */
import {message as uiMsg} from './src/i18n.mjs';

/** @type {Promise<typeof import('./src/materials/template.mjs')> | null} */
let templatePromessa = null;

function carregarTemplate() {
  templatePromessa ??= import('./src/materials/template.mjs').catch((erro) => {
    templatePromessa = null;
    throw erro;
  });
  return templatePromessa;
}

/**
 * Validação pura do material (sem DOM): título único, headings por
 * estrutura Markdown e matemática tokenizada fora de código/escape.
 * @param {{title?: string, markdown?: string}} [pedido]
 * @returns {Promise<{markdown: string, diagnostics: any[], blocking: any[], message: string, templateHash: string}>}
 * @example (await conferirMaterial({title: 'Resumo', markdown: '# Resumo'})).blocking // []
 */
export async function conferirMaterial({title = '', markdown = ''} = {}) {
  const {prepareMaterialMarkdown, checkMaterialMath, materialTemplateHash} = await carregarTemplate();
  const prepared = prepareMaterialMarkdown({title: String(title ?? ''), markdown: String(markdown ?? '')});
  const math = checkMaterialMath(prepared.markdown);
  const diagnostics = [...prepared.diagnostics, ...math.diagnostics];
  const blocking = math.errors;
  const first = blocking[0];
  const message = blocking.length === 0
    ? ''
    : (blocking.length === 1 ? first.message : uiMsg('err.pdf.mathMany', {count: blocking.length}));
  return {markdown: prepared.markdown, diagnostics, blocking, message, templateHash: materialTemplateHash()};
}

globalThis.__summaConferirMaterial = conferirMaterial;
