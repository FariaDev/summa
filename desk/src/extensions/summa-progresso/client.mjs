// @ts-check
/* Cliente de `ver_progresso` para o OpenCode: a mesma ponte local do quadro
   (`LEARNING_DESK_ACTIVITY_BRIDGE`), rota `/progress`. O host recorta a
   matéria da sessão e devolve só contagens e perguntas do Caderno. */

/**
 * @param {{url?: string, token?: string} | null | undefined} bridge concessão da ponte
 * @param {{fetchImpl?: typeof fetch}} [options]
 * @returns {Promise<{due: number, active: number, inactive: number, items: Array<{question: string, name: string, page: number}>}>}
 * @example await viewProgress({url: 'http://127.0.0.1:9/activity', token: 't'})
 */
export async function viewProgress(bridge, {fetchImpl = fetch} = {}) {
  if (!bridge || typeof bridge.token !== 'string' || !/^http:\/\/127\.0\.0\.1:\d+\/activity$/.test(bridge.url || '')) {
    throw Error('Ver o progresso está disponível nesta sessão da Mesa.');
  }
  const response = await fetchImpl(String(bridge.url).replace(/\/activity$/, '/progress'), {
    method: 'POST',
    headers: {'content-type': 'application/json', 'x-mesa-token': bridge.token},
    body: '{}',
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.progress !== true) throw Error((data && data.error) || 'A Mesa não conseguiu ler o progresso.');
  return {due: Number(data.due) || 0, active: Number(data.active) || 0, inactive: Number(data.inactive) || 0, items: Array.isArray(data.items) ? data.items : []};
}
