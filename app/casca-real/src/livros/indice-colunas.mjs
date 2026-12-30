// @ts-check
/* Ordem de leitura em duas colunas (rodada 4: papers). Ordenar só pela altura
   intercalava as colunas: o parágrafo da direita entrava no meio do da
   esquerda, o Revelar pulava de lado e a seção 6.1 vinha antes da 5.2. Numa
   página de colunas, o que atravessa o meio (título do artigo, figura larga)
   corta a página em faixas; em cada faixa vem a coluna da esquerda inteira e
   depois a da direita. Página de uma coluna fica como estava. */

/**
 * Ordena os blocos de uma página na ordem de leitura.
 * @template {{caixa:number[]}} T
 * @param {T[]} blocos caixas [x, y, largura, altura], origem no topo
 * @returns {T[]}
 * @example const ordem=ordemDeLeitura(blocos);
 */
export function ordemDeLeitura(blocos) {
 const porAltura=[...blocos].sort((a,b)=>a.caixa[1]-b.caixa[1]||a.caixa[0]-b.caixa[0]);
 if(porAltura.length<4)return porAltura;
 const esquerda=Math.min(...blocos.map(b=>b.caixa[0])),direita=Math.max(...blocos.map(b=>b.caixa[0]+b.caixa[2]));
 const meio=(esquerda+direita)/2,folga=(direita-esquerda)*0.02;
 const lado=b=>b.caixa[0]+b.caixa[2]<=meio+folga?'e':b.caixa[0]>=meio-folga?'d':'largo';
 const lados=porAltura.map(lado);
 const e=lados.filter(l=>l==='e').length,d=lados.filter(l=>l==='d').length;
 if(e<2||d<2||e+d<porAltura.length/2)return porAltura;
 const saida=[];
 let faixa=[];
 const fechar=()=>{saida.push(...faixa.filter(b=>lado(b)==='e'),...faixa.filter(b=>lado(b)==='d'));faixa=[];};
 for(const bloco of porAltura){
  if(lado(bloco)==='largo'){fechar();saida.push(bloco);}
  else faixa.push(bloco);
 }
 fechar();
 return saida;
}
