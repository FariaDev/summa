// @ts-check
import core from '../generated/livros.core.js';
import {eRespostas} from './indice-sumario.mjs';

/* Títulos de fim de livro que não são capítulo (#581). A lista é fechada e
   conservadora: só nomes que, sozinhos, não têm matéria para uma prova. Um
   capítulo de verdade como "Respostas a perguntas frequentes" ou "Answer sets"
   não casa; apêndice também fica de fora, porque pode ter conteúdo real. */
const TRASEIRA=/^(?:credits|créditos|index|índice remissivo|bibliography|bibliografia|references|referências|glossary|glossário)$/iu;

/**
 * Diz se a seção é gabarito ou fim de livro, onde a prova do capítulo não se
 * aplica. A decisão fica no núcleo (`abreCapitulo`), que prova que a resposta
 * certa não vira matéria da prova.
 * @param {string} titulo
 * @returns {boolean}
 * @example eSecaoSemProva('Answers to exercises') // true
 * @example eSecaoSemProva('Respostas a perguntas frequentes') // false
 */
export function eSecaoSemProva(titulo){
 const texto=String(titulo||'').trim();
 return eRespostas(texto)||TRASEIRA.test(texto);
}

/**
 * Diz se a seção abre um capítulo, na mesma regra do leitor e da prova: nível 1
 * com título, e não é gabarito nem fim de livro.
 * @param {{titulo?:string,nivel?:number}} secao
 * @returns {boolean}
 * @example abreCapitulo({titulo:'Chapter 1',nivel:1}) // true
 */
export function abreCapitulo(secao){
 const titulo=String(secao?.titulo||'').trim();
 return core.abreCapitulo(secao?.nivel===1,!!titulo,eSecaoSemProva(titulo));
}
