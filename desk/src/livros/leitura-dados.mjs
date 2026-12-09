// @ts-check
import core from '../generated/livros.core.js';
import {abreCapitulo} from './secao-capitulo.mjs';

/** @typedef {{pagina:number,passo:number}} Ponto */
/** @typedef {{pagina:number,passo:number,caixa:number[],linhas?:{caixa:number[]}[],texto?:string,tipo?:string,exercicio?:string|null,exercicioId?:string}} Bloco */
/** @typedef {{titulo:string,pagina:number,nivel:number}} Secao */
/** @typedef {{titulo:string,paginas:number,blocos:Bloco[],secoes:Secao[]}} Indice */

/**
 * Fixa o ponto que a página exibe, também usado pelo chip de contexto.
 * @param {number} pagina @param {number} passo
 * @returns {Ponto}
 * @example pontoExibido(5,2); // {pagina:5,passo:2}
 */
export function pontoExibido(pagina,passo){
 const ponto=core.pontoDoChip({$:'Ponto',pagina,passo});
 return {pagina:ponto.pagina,passo:ponto.passo};
}

/**
 * Agrupa as caixas sem perder os blocos que compartilham um passo.
 * @param {Bloco[]} blocos
 * @example const paginas=blocosPorPagina(indice.blocos);
 */
export function blocosPorPagina(blocos){
 /** @type {Map<number,Bloco[]>} */
 const paginas=new Map();
 for(const bloco of blocos){
  if(!paginas.has(bloco.pagina))paginas.set(bloco.pagina,[]);
  paginas.get(bloco.pagina)?.push(bloco);
 }
 return paginas;
}

/**
 * Conta a trilha por passos (não caixas nem páginas). O gabarito e o fim de
 * livro não abrem capítulo (#581): ficam com `capitulo: 0` e `eCapitulo: false`.
 * O motivo do zero vai no campo `semQuiz` (#660): seção de nível ≥2 antes do
 * primeiro capítulo também tem `capitulo: 0`, mas é conteúdo e tem quiz.
 * @param {Indice} indice @param {number[]} cumulativo
 * @example const secoes=trilha(indice,[0,3,7]);
 */
export function trilha(indice,cumulativo){
 const secoes=[...indice.secoes].sort((a,b)=>a.pagina-b.pagina);
 if(secoes[0]?.pagina!==1)secoes.unshift({titulo:'',pagina:1,nivel:1});
 let contador=0,capitulo=0;
 return secoes.map((secao,i)=>{
  const eCapitulo=abreCapitulo(secao);
  if(eCapitulo)capitulo=++contador;
  else if(secao.nivel===1&&secao.titulo)capitulo=0;
  const semQuiz=!eCapitulo&&secao.nivel===1&&!!secao.titulo;
  const inicio=cumulativo[secao.pagina-1],fim=cumulativo[(secoes[i+1]?.pagina??indice.paginas+1)-1];
  return {...secao,capitulo,eCapitulo,semQuiz,inicio,total:fim-inicio};
 });
}

/**
 * Página que abre o quiz da seção. A seção sintética sem título é a capa e só
 * é pulada quando existe uma seção real depois; num livro sem seções ela cobre
 * o livro inteiro e continua valendo (#519). Gabarito e fim de livro não têm
 * quiz (#581): a página do gabarito já é a resposta. Quem decide é o motivo
 * (`semQuiz` da trilha), não o contador: conteúdo antes do primeiro capítulo
 * também está com `capitulo: 0` e continua com quiz (#660).
 * @param {{titulo?: string, pagina: number, total: number, capitulo?: number, semQuiz?: boolean, nivel?: number}} secao
 * @param {{titulo?: string}[]} secoes
 * @returns {number}
 * @example paginaDoQuiz({titulo: '', pagina: 1, total: 3}, [{titulo: ''}]) // 1
 */
export function paginaDoQuiz(secao, secoes) {
  const capa = secao.titulo === '' && secoes.length > 1;
  const semProva = secao.semQuiz !== undefined ? secao.semQuiz : (!!secao.titulo && !secao.capitulo && secao.nivel !== 2);
  return !capa && !semProva && secao.total ? secao.pagina : 0;
}

/**
 * Limita Page Down aos passos que cabem, avançando pelo menos um.
 * @param {number[]} topos @param {number} atual @param {number} limite
 * @example ateFimDaTela([20,50,160],1,100); // 2
 */
export function ateFimDaTela(topos,atual,limite){
 let alvo=Math.min(atual+1,topos.length);
 while(alvo<topos.length&&topos[alvo]<limite)alvo++;
 return alvo;
}
