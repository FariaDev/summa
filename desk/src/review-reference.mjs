// @ts-check
/* Qual referência vale para o cartão (#582). A ordem é do núcleo
   (`reviewCore.cardRef`): o livro que a fala do aluno nomeia → o PDF citado na
   resposta → o que foi junto no turno → vazio. O casamento de texto fica aqui:
   só o título INTEIRO do livro, com fronteira de palavra, na fala do aluno,
   nomeia o livro. Número de exercício sozinho não nomeia. */

import reviewCore from './generated/review.core.js';
import {coreRef} from './review-entry.mjs';

/** @typedef {{name?: string, page?: number, path?: string, exercise?: string}} ReviewRefFact */
/** @typedef {{id: string, titulo: string, pagina: number, exercicio: {id: string, numero: string, pagina: number, pergunta: string} | null}} BookFact */

/* Sem caixa, sem acento e com espaço único: o título aparece na fala do aluno
   com a pontuação que ele quiser. */
function fold(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A fala do aluno nomeia o livro? Só o título inteiro, como palavra(s)
 *  inteira(s); "Cálculo" não nomeia "Cálculo de Limites". Número de exercício,
 *  pergunta do exercício e pergunta ativa ficam de fora.
 * @param {string} studentText @param {BookFact} book
 * @returns {boolean}
 * @example bookNamed('na Apostila de Limites, exercício 1.1', {titulo: 'Apostila de Limites'})
 */
export function bookNamed(studentText, book) {
  const hay = fold(studentText);
  const title = fold(book?.titulo);
  if (!hay || !title) return false;
  /* O título pode ter pontuação própria; as bordas exigem que não seja um
     pedaço de outra palavra/frase maior. */
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(title)}(?:[^a-z0-9]|$)`);
  return pattern.test(hay);
}

/** A referência do livro aberto, com o exercício quando ele está aberto.
 * @param {BookFact} book @returns {ReviewRefFact}
 * @example bookReference({id: 'a'.repeat(64), titulo: 'Apostila', pagina: 2, exercicio: {id: '1:1', pagina: 2}})
 */
export function bookReference(book) {
  const exercise = book.exercicio;
  return coreRef({
    name: book.titulo,
    page: exercise?.pagina || book.pagina || 1,
    path: `livro:${book.id}`,
    ...(exercise?.id ? {exercise: exercise.id} : {}),
  });
}

function validRef(ref) {
  const path = typeof ref?.path === 'string' ? ref.path.trim() : '';
  return path ? coreRef(ref) : null;
}

function listOf(refs) {
  let out = { $: 'Nil' };
  for (let index = refs.length - 1; index >= 0; index -= 1) out = { $: 'Con', head: refs[index], tail: out };
  return out;
}

/**
 * A referência do cartão a partir dos fatos da conversa. O livro que a fala do
 * aluno nomeia vence; depois o PDF citado na resposta; depois o que foi junto
 * no turno; sem nada, vazio (o diálogo deixa o aluno escolher).
 * @param {{studentText?: string, citedRef?: ReviewRefFact | null, book?: BookFact | null, turnRefs?: ReviewRefFact[] | null}} facts
 * @returns {ReviewRefFact}
 * @example resolveCardReference({studentText: 'Na Apostila de Limites', book, citedRef, turnRefs})
 */
export function resolveCardReference({studentText = '', citedRef = null, book = null, turnRefs = []} = {}) {
  const namedBook = book && bookNamed(studentText, book) ? bookReference(book) : null;
  const cited = validRef(citedRef);
  const turn = (Array.isArray(turnRefs) ? turnRefs : []).map(validRef).filter(Boolean);
  const chosen = reviewCore.cardRef(
    namedBook ? { $: 'Some', value: namedBook } : { $: 'None' },
    cited ? { $: 'Some', value: cited } : { $: 'None' },
    listOf(turn),
  );
  return coreRef(chosen);
}
