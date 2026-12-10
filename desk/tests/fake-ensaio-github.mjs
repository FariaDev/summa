/* Rede falsa do ensaio de atualização (#ensaio macOS/Linux): um fetch da API
   "latest release" com a tag combinada, sem sair do processo de teste.
   Registra cada pedido (url e headers sem o token em claro além do prefixo)
   para o teste provar que o fluxo manda o User-Agent e o Bearer esperado. */

/**
 * Fetch falso da última release publicada.
 * @param {{tagName?: string, status?: number}} [input]
 * @returns {Function} fetch compatível; chamadas em `.calls`
 * @example const fetchImpl = fakeEnsaioLatestFetch({tagName: 'v1.5.2'})
 */
export function fakeEnsaioLatestFetch({tagName = 'v1.5.2', status = 200} = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({url: String(url), headers: options.headers || {}});
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => ({tag_name: tagName}),
    };
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

/**
 * O `fetchLatest` injetável do resolvedor de alvo: devolve a tag combinada.
 * @param {unknown} tag valor devolvido (string com/sem `v` ou objeto da API)
 * @returns {() => Promise<unknown>}
 * @example await resolveEnsaioTarget({from: '1.5.1', fetchLatest: fakeEnsaioLatestTag('v1.5.2')})
 */
export function fakeEnsaioLatestTag(tag) {
  return async () => tag;
}
