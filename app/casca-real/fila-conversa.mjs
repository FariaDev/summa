// @ts-check
/* Uma atualização por vez em cada conversa (descritor + `.turn`): ler, mudar e
   gravar é síncrono na fiel (`src/agents/conversations.cjs:281`); aqui o I/O é
   assíncrono e, sem fila, a última gravação apagava a anterior. */

/** @type {Map<string, Promise<unknown>>} nome do descritor → última tarefa */
const filasPorConversa = new Map();

/* O `ses_` cunhado pelo servidor e ainda não gravado no descritor mora em
   memória por conversa, como o `sessionId` do adaptador fiel
   (`opencode-session-record.mts:16-60`): a próxima admissão usa o mesmo id
   (sem cunhar outra sessão vazia) e tenta gravar de novo. Sem timer; some
   ao gravar, ao remover a conversa ou quando o descritor já tem um `ses_`. */
/** @type {Map<string, {id: string, falhaLogada: boolean}>} */
const sessoesPendentesPorConversa = new Map();

/** @param {string} nome @returns {{id: string, falhaLogada: boolean} | null} */
export function sessaoPendenteDaConversa(nome) {
  return sessoesPendentesPorConversa.get(nome) || null;
}

/** @param {string} nome @param {string} id */
export function guardarSessaoPendenteDaConversa(nome, id) {
  if (!nome || !id) return;
  const atual = sessoesPendentesPorConversa.get(nome);
  if (atual && atual.id === id) return;
  sessoesPendentesPorConversa.set(nome, {id, falhaLogada: false});
}

/**
 * Marca a falha de gravação do período pendente; devolve true só na
 * primeira, para logar uma vez por período como a fiel
 * (`opencode-session-record.mts:55-58`).
 * @param {string} nome @param {string} id @returns {boolean}
 */
export function marcarFalhaDaSessaoPendenteDaConversa(nome, id) {
  const atual = sessoesPendentesPorConversa.get(nome);
  if (!atual || atual.id !== id || atual.falhaLogada) return false;
  atual.falhaLogada = true;
  return true;
}

/** @param {string} nome */
export function esquecerSessaoPendenteDaConversa(nome) {
  sessoesPendentesPorConversa.delete(nome);
}

/**
 * Roda a tarefa depois das anteriores da mesma conversa, mesmo se falharam.
 * A tarefa não pode pedir a fila da própria conversa: esperaria por si mesma.
 * @template T
 * @param {string} nome nome do descritor (`opencode-<uuid>.json`)
 * @param {() => Promise<T>} tarefa
 * @returns {Promise<T>}
 */
export function naFilaDaConversa(nome, tarefa) {
  const anterior = filasPorConversa.get(nome) || Promise.resolve();
  const vez = anterior.then(tarefa, tarefa);
  filasPorConversa.set(nome, vez);
  const soltar = () => { if (filasPorConversa.get(nome) === vez) filasPorConversa.delete(nome); };
  vez.then(soltar, soltar);
  return vez;
}
