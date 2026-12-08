/* Fala do aluno no turno que o tutor está respondendo. A proposta de revisão
   (#536) usa a união dos últimos turnos desta conversa para tirar o pedido
   colado na pergunta e para só aceitar tentativa/dificuldade que o aluno
   realmente escreveu. O steer entra como mais um turno: o turno em voo não
   some. A chave é a sessão, então uma proposta da conversa nova não é validada
   com texto da antiga. */

const MAX_TURNS = 5;
const MAX_SESSIONS = 5;

/** @type {Map<string, string[]>} */
const sessions = new Map();

/** @param {unknown} session @returns {string} */
function sessionKey(session) {
  return typeof session === 'string' ? session : '';
}

/**
 * Guarda a fala crua de um turno aceito. Texto vazio (turno só com imagem)
 * não entra: sem fala do aluno, os campos do card ficam vazios.
 * @param {unknown} session id da conversa (o `conversationId` do escopo)
 * @param {unknown} text texto do aluno, antes do contexto da Mesa
 * @returns {void}
 * @example rememberStudentTurn('opencode-1', 'Crie dois cartões.')
 */
export function rememberStudentTurn(session: unknown, text: unknown): void {
  const key = sessionKey(session);
  const value = typeof text === 'string' ? text : '';
  if (!key || !value.trim()) return;
  const turns = sessions.get(key) || [];
  turns.push(value);
  if (turns.length > MAX_TURNS) turns.splice(0, turns.length - MAX_TURNS);
  if (!sessions.has(key) && sessions.size >= MAX_SESSIONS) {
    for (const oldest of sessions.keys()) {
      sessions.delete(oldest);
      break;
    }
  }
  sessions.set(key, turns);
}

/**
 * Os últimos turnos daquela conversa, do mais antigo ao mais novo.
 * @param {unknown} session
 * @returns {string[]}
 * @example studentTurns('opencode-1') // ['Crie dois cartões.', 'e agora?']
 */
export function studentTurns(session: unknown): string[] {
  const turns = sessions.get(sessionKey(session));
  return turns ? [...turns] : [];
}

/**
 * A união dos últimos turnos daquela conversa; vazio quando não é a mesma.
 * @param {unknown} session
 * @returns {string}
 * @example studentTurnText('opencode-1') // 'Crie dois cartões.\ne agora?'
 */
export function studentTurnText(session: unknown): string {
  return studentTurns(session).join('\n');
}

/**
 * Esquece uma conversa (ou todas, sem argumento): troca de sessão nos testes
 * e na saída.
 * @param {unknown} [session]
 * @returns {void}
 */
export function forgetStudentTurn(session?: unknown): void {
  if (session === undefined) sessions.clear();
  else sessions.delete(sessionKey(session));
}
