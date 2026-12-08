// @ts-check
import {eRespostas,paginasMarcadas} from './indice-sumario.mjs';

/**
 * Diz se a seção é gabarito ou fim de livro, onde a prova do capítulo não se
 * aplica. A decisão real está no título, em JS; `eRespostas` é a mesma fonte
 * que o índice usa para `paginasRespostas`, sem lista duplicada (#581).
 * @param {string} titulo
 * @returns {boolean}
 * @example eSecaoSemProva('Answers to exercises') // true
 * @example eSecaoSemProva('Respostas a perguntas frequentes') // false
 */
export function eSecaoSemProva(titulo){
 return eRespostas(String(titulo||''));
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
 return secao?.nivel===1&&!!titulo&&!eSecaoSemProva(titulo);
}

/**
 * Recalcula os campos derivados do índice a partir das seções (#581). Serve
 * para o índice antigo, que ainda gravou o gabarito como capítulo, sem mexer
 * na versão do índice e sem perder correções manuais.
 * @param {any} indice
 * @returns {any}
 * @example derivarSecoes({paginas:6,secoes:[{titulo:'Chapter 1',pagina:2,nivel:1}]}).capitulos // 1
 */
export function derivarSecoes(indice){
 const secoes=Array.isArray(indice?.secoes)?indice.secoes:[];
 const paginas=Number.isSafeInteger(indice?.paginas)?indice.paginas:0;
 const derivavel=Array.isArray(indice?.secoes)&&paginas>0;
 return {...indice,
  capitulos:secoes.filter(abreCapitulo).length,
  paginasRespostas:derivavel?[...paginasMarcadas(secoes,paginas,eRespostas)].sort((a,b)=>a-b):(indice?.paginasRespostas||[]),
 };
}
