// @ts-check
/* Títulos de artigo científico (rodada 4: Livros também lê papers). Paper
   costuma ter corpo 9–10 e títulos de seção no corpo do texto ou pouco maior,
   em negrito: o corpo sozinho não os acha. Uma linha curta com número de seção
   ("1. Introduction", "2.3 Related work", "IV. RESULTS") ou com um dos nomes
   de sempre (Abstract, References...) vira título. */
const SECAO_NUMERADA=/^(?:\d{1,2}(?:\.\d{1,2}){0,2}\.?|[IVX]{1,5}\.)\s+\p{Lu}[^.!?;]{1,70}$/u;
const SECAO_NOMEADA=/^(?:abstract|resumo|introduction|introdução|conclusions?|conclusão|conclusões|references|referências|bibliography|bibliografia|acknowledge?ments?|agradecimentos|related work|trabalhos relacionados|appendix(?: [a-z])?|apêndice(?: [a-z])?|discussion|discussão|results|resultados|methods?|métodos?)$/iu;

/**
 * A linha tem cara de título de seção de artigo?
 * @param {string} texto
 * @returns {boolean}
 * @example eSecaoDeArtigo('1. Introduction') // true
 */
export function eSecaoDeArtigo(texto) {
 const t=String(texto||'').trim().replace(/\s+/g,' ');
 if(!t||t.length>72)return false;
 if(SECAO_NUMERADA.test(t))return true;
 return /^\p{Lu}/u.test(t)&&SECAO_NOMEADA.test(t);
}

/**
 * Classifica uma linha pelas características tipográficas do PDF. O corpo do
 * texto da página (`corpoTexto`, a mediana) deixa os limites relativos: num
 * paper de corpo 9, a última linha curta de um parágrafo não é nota.
 * @param {{mono:boolean,corpo:number,caixa:number[],texto?:string}} linha
 * @param {number} [corpoTexto]
 * @example tipoLinha({mono:true,corpo:11,caixa:[0,0,120,10]}) // 'codigo'
 */
export function tipoLinha({mono,corpo,caixa,texto=''},corpoTexto=11) {
 if(mono)return 'codigo';
 if(corpo>=13||corpo>=corpoTexto*1.3)return 'titulo';
 if(corpo>=corpoTexto*0.95&&eSecaoDeArtigo(texto))return 'titulo';
 if(corpo<Math.min(10,corpoTexto*0.88)&&caixa[2]<130)return 'nota';
 return 'texto';
}
