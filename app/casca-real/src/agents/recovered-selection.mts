// @ts-check
/* Seleção recuperada no descritor (#651): quando o motor recusa o modelo no
   turno e o adaptador troca a escolha ativa (padrão aplicado ou a salva que
   continua), o serviço grava essa seleção pela mesma fronteira da escolha
   do aluno (`onSelection`). Saiu de `service.cjs` para ele continuar abaixo
   do teto — o mesmo movimento de `agent-service-events.mts` (#551). */

/**
 * Grava a seleção que o aviso de recuperação carrega. Serviço parado ou
 * formato fora do esperado não escreve; erro de gravação vai ao `onError`.
 * @param {{event?: Record<string, any>, stopped?: boolean, onSelection?: (patch: {model: string|null, effort: string|null}) => void, onError?: (error: unknown) => void}} options
 * @returns `true` quando a seleção entrou
 * @example persistRecoveredSelection({event: {selection: {model: 'opencode/big-pickle', effort: null}}, onSelection});
 */
export function persistRecoveredSelection(options) {
  const event = options?.event || {};
  const onSelection = options?.onSelection;
  if (options?.stopped === true || typeof onSelection !== 'function') return false;
  const selection = event.selection;
  if (!selection || typeof selection !== 'object') return false;
  const model = typeof selection.model === 'string' && selection.model ? selection.model : null;
  const effort = typeof selection.effort === 'string' && selection.effort ? selection.effort : null;
  try {
    onSelection({model, effort});
    return true;
  } catch (error) {
    if (typeof options?.onError === 'function') options.onError(error);
    return false;
  }
}
