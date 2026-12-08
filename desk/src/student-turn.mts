/* Fala do aluno no turno que o tutor está respondendo. A proposta de revisão
   (#536) usa este texto para tirar o pedido colado na pergunta e para só
   aceitar tentativa/dificuldade que o aluno realmente escreveu. Guardar a
   sessão evita validar uma proposta da conversa nova com texto da antiga. */

let current = {session: '', text: ''};

/**
 * Guarda a fala crua do turno aceito.
 * @param {unknown} session id da conversa (o `conversationId` do escopo)
 * @param {unknown} text texto do aluno, antes do contexto da Mesa
 * @returns {void}
 * @example rememberStudentTurn('opencode-1', 'Crie dois cartões.')
 */
export function rememberStudentTurn(session: unknown, text: unknown): void {
  current = {session: typeof session === 'string' ? session : '', text: typeof text === 'string' ? text : ''};
}

/**
 * A fala do aluno daquela conversa; vazio quando não é a mesma.
 * @param {unknown} session
 * @returns {string}
 * @example studentTurnText('opencode-1') // 'Crie dois cartões.'
 */
export function studentTurnText(session: unknown): string {
  return typeof session === 'string' && session && session === current.session ? current.text : '';
}

/** Esquece o turno guardado (troca de sessão nos testes e na saída). @returns {void} */
export function forgetStudentTurn(): void {
  current = {session: '', text: ''};
}
