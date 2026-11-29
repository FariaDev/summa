// @ts-check

/**
 * Localiza o capítulo e a seção da página do leitor, na ordem do sumário.
 * @param {{pagina:number,nivel:number,titulo:string}[]} secoes @param {number} pagina
 * @example localDoLivro(indice.secoes,6);
 */
export function localDoLivro(secoes,pagina){
 let capitulo=0,secao='';
 for(const s of [...secoes].sort((a,b)=>a.pagina-b.pagina)){
  if(s.pagina>pagina)break;
  if(s.nivel===1){capitulo++;secao='';}
  else secao=s.titulo;
 }
 return {capitulo,secao};
}

/**
 * Embala contexto no turno do motor, sem mostrá-lo na bolha do aluno.
 * @param {string} pergunta @param {number} capitulo @param {string} contexto
 * @example turnoDoLivro('Por quê?',1,'p. 6');
 */
export function turnoDoLivro(pergunta,capitulo,contexto){
 return '[[mesa-livro:'+capitulo+':'+pergunta.length+']]\n'+pergunta+'\n\n'+contexto;
}

/**
 * Separa da fala visível o contexto já salvo com o turno.
 * @param {string} text
 * @example falaDoLivro(turnoDoLivro('Por quê?',1,'p. 6'));
 */
export function falaDoLivro(text){
 const prefixo=/^\[\[mesa-livro:(\d+):(\d+)\]\]\n/.exec(text);
 if(!prefixo)return {capitulo:0,text};
 return {capitulo:Number(prefixo[1]),text:text.slice(prefixo[0].length,prefixo[0].length+Number(prefixo[2]))};
}
