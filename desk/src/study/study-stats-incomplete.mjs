// @ts-check
/* Intervalo pela metade nas Estatísticas: o resumo do intervalo anterior ficava
   na tela sob o aviso, como se fosse do novo. Sem as duas datas, as seções do
   período somem e só o aviso (e o cronômetro, que não depende do período) fica. */
import {rangeMissing} from './study-stats-range.mjs';

/**
 * Esconde as seções do período enquanto o intervalo personalizado não tem as
 * duas datas e devolve se está incompleto, para quem chama parar ali.
 * @param {{period: {value: string}, rangeStart: {value: string}, rangeEnd: {value: string},
 *   periodViews: Array<{hidden: boolean}>, warning: {textContent: string | null}}} panel
 * @param {string} message aviso de data faltando, já traduzido
 * @returns {boolean}
 * @example if (showIncompleteRange(panel, t('stats.range.error.missing'))) return;
 */
export function showIncompleteRange(panel, message) {
  const incomplete = rangeMissing(panel.period.value, panel.rangeStart.value, panel.rangeEnd.value);
  for (const node of panel.periodViews) node.hidden = incomplete;
  if (incomplete) panel.warning.textContent = message;
  return incomplete;
}
