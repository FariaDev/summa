// @ts-check
/* Qual referência vale para o cartão (#582). A regra é do núcleo
   (`reviewCore.cardRef`): o material que a CONVERSA nomeia — o exercício aberto
   no Livros ou o PDF citado na resposta — vence o leitor que ficou aberto. Sem
   material nomeado, vale o que foi junto no turno; sem turno, a referência fica
   vazia e o aluno escolhe no diálogo. */

import reviewCore from './generated/review.core.js';
import {coreRef} from './review-entry.mjs';

/** @typedef {{name?: string, page?: number, path?: string, exercise?: string}} ReviewRefFact */
/** @typedef {{id: string, titulo: string, pagina: number, exercicio: {id: string, numero: string, pagina: number, pergunta: string} | null}} BookFact */

/* Sem caixa, sem acento e com espaço único: o título e o número do exercício
   aparecem na fala do aluno com a pontuação que ele quiser. */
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

/** O texto nomeia o livro ou o exercício aberto? Título, "exercício 1.1" ou a
 *  própria pergunta do exercício contam; qualquer outra coisa não.
 * @param {string} text @param {BookFact} book
 * @returns {boolean}
 * @example bookNamed('No exercício 1.1 da Apostila...', {titulo: 'Apostila', exercicio: {numero: '1.1'}})
 */
export function bookNamed(text, book) {
  const hay = fold(text);
  if (!hay) return false;
  const title = fold(book?.titulo);
  if (title && hay.includes(title)) return true;
  const exercise = book?.exercicio;
  if (!exercise) return false;
  const number = fold(exercise.numero);
  if (number) {
    const short = number.replace(/\.0+$/, '');
    const pattern = new RegExp(`(?:exercicio|ex\\.?)\\s*${escapeRegExp(short)}(?![\\d.])`);
    if (pattern.test(hay)) return true;
  }
  const question = fold(exercise.pergunta);
  return question.length >= 24 && hay.includes(question);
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
 * A referência do cartão a partir dos fatos da conversa. O livro/exercício que
 * a conversa nomeia vence; depois o PDF citado na resposta; depois o que foi
 * junto no turno; sem nada, vazio (o diálogo deixa o aluno escolher).
 * @param {{studentText?: string, question?: string, citedRef?: ReviewRefFact | null, book?: BookFact | null, turnRefs?: ReviewRefFact[]}} facts
 * @returns {ReviewRefFact}
 * @example resolveCardReference({studentText: 'No exercício 1.1 da Apostila', book, turnRefs: [{path: '/p/attention.pdf', page: 1}]})
 */
export function resolveCardReference({studentText = '', question = '', citedRef = null, book = null, turnRefs = []} = {}) {
  const namedBook = book && bookNamed(`${studentText}\n${question}`, book) ? bookReference(book) : null;
  const named = namedBook || validRef(citedRef);
  const turn = (Array.isArray(turnRefs) ? turnRefs : []).map(validRef).filter(Boolean);
  const chosen = reviewCore.cardRef(named ? { $: 'Some', value: named } : { $: 'None' }, listOf(turn));
  return coreRef(chosen);
}
