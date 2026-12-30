// @ts-check
/* Adoção e gravação do `ses_` do OpenCode (#767): o servidor cunha o id e o
   adaptador o entrega ao descritor por `onSessionId`. O adaptador expõe
   `adoptSession`/`recordSessionId`; as operações ficam aqui para o arquivo
   dele continuar abaixo do teto de 500 linhas. */

/**
 * O `ses_` que o servidor cunhou passa a ser o desta conversa e é gravado
 * no descritor. A falha da gravação não derruba a ligação: fica o log e a
 * próxima chamada a `recordSessionId` tenta de novo (#767).
 * @param {Record<string, any>} adapter
 * @param {string} id `ses_…` devolvido pelo servidor
 * @returns {Promise<void>}
 * @example await adoptSession(adapter, 'ses_exemplo');
 */
export async function adoptSession(adapter, id) {
  adapter.sessionId = id;
  adapter.reader.sessionId = id;
  adapter.sessionIdRecorded = false;
  adapter.sessionIdFailureLogged = false;
  await recordSessionId(adapter);
}

/**
 * Grava o `ses_` conhecido no descritor, se ainda não estiver lá (#767).
 * Sem timer: quem chama é o ponto natural seguinte (ligação reaproveitada
 * e aceite da entrega). Idempotente: com o id já gravado, não chama de
 * novo; repetir o mesmo id é aceito pelo descritor (`nextNativeId`), então
 * uma escrita que gravou mas lançou depois pode ser refeita sem erro. Sem
 * nova tentativa, a reabertura cunharia outra sessão vazia e o histórico
 * do motor se perderia. O callback devolve `false` quando declina sem
 * gravar (o host já trocou de conversa, #771) e `null` quando a gravação
 * não aconteceu (o `updateNativeConversation` sem descritor no disco, no
 * host lateral): nos dois casos a gravação continua pendente e a flag só
 * fecha com retorno diferente desses e com o mesmo `ses_` capturado no
 * início. A falha é logada uma vez por período pendente, não a cada
 * tentativa.
 * @param {Record<string, any>} adapter
 * @returns {Promise<void>}
 * @example await recordSessionId(adapter); // já gravado: não faz nada
 */
export async function recordSessionId(adapter) {
  if (adapter.sessionIdRecorded || !adapter.sessionId || !adapter.options.onSessionId) return;
  const captured = adapter.sessionId;
  try {
    const recorded = await adapter.options.onSessionId(captured);
    if (recorded === false || recorded === null) return;
    /* O reset do logged só vale para a sessão capturada: a conclusão
       tardia de uma gravação antiga não pode apagar o "já loguei" da
       sessão que entrou no lugar dela. */
    if (adapter.sessionId === captured) {
      adapter.sessionIdFailureLogged = false;
      adapter.sessionIdRecorded = true;
    }
  } catch (error) {
    if (adapter.sessionIdFailureLogged) return;
    adapter.sessionIdFailureLogged = true;
    adapter.log('opencode', `id da sessão não gravado no descritor: ${error?.message || error}`);
  }
}
