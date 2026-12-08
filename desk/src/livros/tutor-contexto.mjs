// @ts-check
import {abreCapitulo} from './secao-capitulo.mjs';

/**
 * Localiza o capítulo e a seção da página do leitor, na ordem do sumário.
 * @param {{pagina:number,nivel:number,titulo:string}[]} secoes @param {number} pagina
 * @example localDoLivro(indice.secoes,6);
 */
export function localDoLivro(secoes,pagina){
 let capitulo=0,secao='';
 for(const s of [...secoes].sort((a,b)=>a.pagina-b.pagina)){
  if(s.pagina>pagina)break;
  if(abreCapitulo(s)){capitulo++;secao='';}
  else{
   if(s.nivel===1&&s.titulo)capitulo=0;
   secao=s.titulo;
  }
 }
 return {capitulo,secao};
}

/**
 * Embala contexto no turno do motor, sem mostrá-lo na bolha do aluno.
 * @param {string} pergunta @param {number} capitulo @param {string} contexto
 * @param {{pagina:number,passo:number}} [ponto]
 * @example turnoDoLivro('Por quê?',1,'p. 6');
 */
export function turnoDoLivro(pergunta,capitulo,contexto,ponto){
 const anexo=ponto?':'+ponto.pagina+':'+ponto.passo:'';
 return '[[mesa-livro:'+capitulo+':'+pergunta.length+anexo+']]\n'+pergunta+'\n\n'+contexto;
}

/**
 * Separa da fala visível o contexto já salvo com o turno.
 * @param {string} text
 * @example falaDoLivro(turnoDoLivro('Por quê?',1,'p. 6'));
 */
export function falaDoLivro(text){
 const prefixo=/^\[\[mesa-livro:(\d+):(\d+)(?::(\d+):(\d+))?\]\]\n/.exec(text);
 if(!prefixo)return {capitulo:0,text};
 const [,capitulo,tamanho,pagina,passo]=prefixo,inicio=prefixo[0].length;
 return {capitulo:Number(capitulo),text:text.slice(inicio,inicio+Number(tamanho)),
  ...(pagina&&passo?{ponto:{pagina:Number(pagina),passo:Number(passo)}}:{})};
}
