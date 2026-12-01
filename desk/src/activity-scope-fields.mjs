// @ts-check
/* Saiu de activity.mjs (que passou de 500 linhas com a reabertura dos quadros):
   o escopo do renderer só sobrescreve o do host com campos preenchidos. */

/**
 * Copia só os campos com valor: `undefined`, `null` e texto vazio ficam de fora,
 * para um escopo parcial não apagar o que o host já sabe.
 * @param {Record<string, unknown> | null | undefined} value
 * @returns {Record<string, unknown>}
 * @example filledScopeFields({conversationId: 'c1', scopeRef: ''}) // {conversationId: 'c1'}
 */
export function filledScopeFields(value) {
  const clean = {};
  for (const [key, item] of Object.entries(value || {})) {
    if (item === undefined || item === null || item === '') continue;
    clean[key] = item;
  }
  return clean;
}
