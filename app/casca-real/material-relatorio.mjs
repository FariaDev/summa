// @ts-check
/* Relatório de sucesso da página de impressão do material: os campos medidos
   mais o `templateHash` que o `renderPdf`/`checkMaterial` fiéis expõem
   (`material-pdf.cjs:121,365`; `materialTemplateHash()` de template.mjs). */

/**
 * @param {{diagnosticos: unknown[], transbordos: unknown[], contagemMatematica: number, modelInfo: Record<string, any>, templateHash: string}} medido
 * @returns {Record<string, any>}
 */
export function montarRelatorioMaterial({diagnosticos, transbordos, contagemMatematica, modelInfo, templateHash}) {
  return {ok: true, diagnosticos, transbordos, contagemMatematica, ...modelInfo, templateHash};
}
