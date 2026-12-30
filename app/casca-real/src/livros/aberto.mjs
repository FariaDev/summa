// @ts-check
/* O último livro/exercício aberto no Livros. A conversa do chat principal pode
   ser sobre esse exercício mesmo depois de a pessoa voltar para a matéria (a
   estante fecha ao trocar de aba); o cartão de revisão usa estes fatos quando a
   conversa nomeia o livro ou o exercício (#582). O estado é de interface e vive
   só enquanto o app está aberto. */

/** @typedef {{id: string, titulo: string, pagina: number}} LivroAbertoFatos */
/** @typedef {{id: string, numero: string, pagina: number, pergunta: string}} ExercicioAbertoFatos */
/** @typedef {{id: string, titulo: string, pagina: number, exercicio: ExercicioAbertoFatos | null}} LivroAberto */

/** @type {LivroAberto | null} */
let aberto = null;

/** Registra o livro e a página que o leitor mostrou. Trocar de livro esquece o
 *  exercício do anterior; no mesmo livro, o exercício aberto continua valendo.
 * @param {LivroAbertoFatos} fatos
 * @returns {void}
 * @example registrarLivroAberto({id: 'a'.repeat(64), titulo: 'Apostila', pagina: 2});
 */
export function registrarLivroAberto({id, titulo, pagina}) {
  const livro = String(id || '');
  if (!livro) return;
  const page = Math.max(1, Number(pagina) || 1);
  const same = aberto?.id === livro;
  aberto = {
    id: livro,
    titulo: String(titulo || '').trim() || (same ? aberto?.titulo || '' : ''),
    pagina: page,
    exercicio: same ? aberto?.exercicio || null : null,
  };
}

/** Registra o exercício que o Resolver acabou de abrir. @param {{id: string, titulo?: string, pagina: number, exercicio: string, numero: string, pergunta: string}} fatos
 * @returns {void}
 * @example registrarExercicioAberto({id: 'a'.repeat(64), pagina: 2, exercicio: '1:1', numero: '1.1', pergunta: 'Find the next element.'});
 */
export function registrarExercicioAberto({id, titulo = '', pagina, exercicio, numero, pergunta}) {
  const livro = String(id || '');
  const codigo = String(exercicio || '');
  if (!livro || !codigo) return;
  const page = Math.max(1, Number(pagina) || 1);
  aberto = {
    id: livro,
    titulo: String(titulo || '').trim() || (aberto?.id === livro ? aberto.titulo : ''),
    pagina: page,
    exercicio: {
      id: codigo,
      numero: String(numero || '').trim(),
      pagina: page,
      pergunta: String(pergunta || '').trim(),
    },
  };
}

/** O último livro/exercício aberto, ou `null` se nenhum livro foi aberto.
 * @returns {LivroAberto | null}
 * @example livroAberto()?.exercicio?.numero // '1.1'
 */
export function livroAberto() {
  return aberto ? {...aberto, exercicio: aberto.exercicio ? {...aberto.exercicio} : null} : null;
}

/** Esquece o livro aberto (troca de matéria, de sessão ou de cofre). @returns {void}
 * @example limparLivroAberto();
 */
export function limparLivroAberto() {
  aberto = null;
}

/** Liga a limpeza ao evento de troca de contexto da janela. O teste usa um
 *  `EventTarget` de mentira; o app liga em `window` no carregamento.
 * @param {{addEventListener: (type: string, listener: () => void) => void}} target
 * @returns {void}
 * @example ligarLimpezaAoContexto(window);
 */
export function ligarLimpezaAoContexto(target) {
  target?.addEventListener?.('desk-conversation-changed', limparLivroAberto);
}

if (typeof window !== 'undefined') ligarLimpezaAoContexto(window);
