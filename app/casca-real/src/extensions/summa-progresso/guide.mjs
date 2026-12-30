// @ts-check
/* `ver_progresso` — UM texto e um formato de resultado para os dois motores
   (Claude e OpenCode `ver_progresso`). Só leitura: devolve o que o APP conta
   do Caderno, nunca uma estimativa de domínio. Descrição e campos são SEMPRE
   em inglês; o resultado (`progressText`) segue em português. */

export const PROGRESS_DESCRIPTION =
  'Shows the student\'s review Notebook as the app counts it: items due now, active and inactive, and the oldest due questions with their source. ' +
  'Use it to decide what to review or to answer "what should I study today". Read-only. ' +
  'The numbers come from the app; never turn them into a mastery level or declare what the student knows.';

export const PROGRESS_FIELDS = {};

const oneLine = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

/**
 * O texto que volta ao tutor: contagens do Caderno e as perguntas vencidas mais antigas.
 * @param {{due?: number, active?: number, inactive?: number, items?: Array<{question?: string, name?: string, page?: number}>}} result
 * @returns {string}
 * @example progressText({due: 1, active: 4, inactive: 0, items: [{question: 'O que é X?', name: 'A.pdf', page: 3}]})
 */
export function progressText(result) {
  const due = Math.max(0, Number(result?.due) || 0);
  const active = Math.max(0, Number(result?.active) || 0);
  const inactive = Math.max(0, Number(result?.inactive) || 0);
  if (!active && !inactive) return 'O Caderno está vazio: nenhum item guardado ainda.';
  const lines = [`Caderno: ${due} para revisar agora, ${active} ativos, ${inactive} inativos.`];
  const items = Array.isArray(result?.items) ? result.items : [];
  if (items.length) {
    lines.push('Vencidos há mais tempo:');
    for (const item of items) {
      const source = item.name ? ` (${oneLine(item.name)}${item.page ? `, p. ${Math.max(1, Number(item.page) || 1)}` : ''})` : '';
      lines.push(`- ${oneLine(item.question)}${source}`);
    }
  }
  return lines.join('\n');
}
