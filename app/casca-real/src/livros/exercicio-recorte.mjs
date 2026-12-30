// @ts-check
/** @typedef {import('./leitura-dados.mjs').Bloco & {incerta?:boolean}} Bloco */

/* Sinais que só fazem sentido com o desenho da página (raiz, soma, integral), e
   os ^ e _ que o texto corrido usa no lugar de um expoente sem sinal próprio. */
const DESENHADO=/[√∑∏∫∮\uFFFD^_]/;

/**
 * Trechos da página que mostram o enunciado quando o texto extraído não garante
 * a conta: fração em pé, índice sobre expoente, raiz, ou fórmula solta logo
 * abaixo. Lista vazia quando o texto basta.
 * @param {Bloco[]} blocos blocos da página, em ordem de leitura
 * @param {string} exercicioId
 * @returns {Bloco[]}
 * @example enunciadoDesenhado(blocos,'5:3')
 */
export function enunciadoDesenhado(blocos,exercicioId){
 const inicio=blocos.findIndex(b=>b.exercicioId===exercicioId);
 if(inicio<0)return [];
 const alvo=blocos[inicio],trechos=[alvo];
 const aberto=!/[.!?…]["”’)\]]*$/u.test((alvo.texto||'').trimEnd());
 if(aberto)for(const bloco of blocos.slice(inicio+1)){
  if(bloco.exercicio||bloco.tipo==='titulo'||bloco.tipo==='nota')break;
  trechos.push(bloco);
 }
 return trechos.length>1||trechos.some(b=>b.incerta||DESENHADO.test(b.texto||''))?trechos:[];
}
