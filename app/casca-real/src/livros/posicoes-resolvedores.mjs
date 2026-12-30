// @ts-check

const PASSO_ENTRE_RESOLVEDORES=32;
/* Botão de 28px: centro a 14px da borda mantém o botão inteiro na folha (#687). */
const MEIA_ALTURA_DO_BOTAO=14;

/**
 * Calcula os centros verticais (px) dos botões Resolver de uma folha.
 * Exercícios vizinhos dividem a coluna: cada grupo apertado é espalhado em
 * volta das linhas originais com passo mínimo de 32px e, se encostar no
 * grupo de cima, desce só o necessário (#561). O resultado é então preso ao
 * intervalo útil da folha `[14, altura-14]`, deslocando a coluna inteira em
 * vez de recentrar quando o espalhamento estoura uma borda (#687); grupo mais
 * alto que a folha mantém o comportamento anterior, sem onde pôr.
 * @param {number[]} centros centros atuais dos botões, em px, em ordem de leitura
 * @param {number} alturaFolha altura da folha em px
 * @returns {number[]} centros novos, na mesma ordem
 * @example posicoesDosResolvedores([300,320,340],900) // [288,320,352]
 * @example posicoesDosResolvedores([5,10,15],900) // [14,46,78]
 */
export function posicoesDosResolvedores(centros,alturaFolha){
 const ys=[...centros];
 if(!ys.length||!alturaFolha)return ys;
 const grupos=[];
 for(let inicio=0;inicio<ys.length;){
  let fim=inicio+1;
  while(fim<ys.length&&ys[fim]-ys[fim-1]<PASSO_ENTRE_RESOLVEDORES)fim++;
  const meio=(ys[inicio]+ys[fim-1])/2;
  for(let i=inicio;i<fim;i++)ys[i]=meio+(i-(inicio+fim-1)/2)*PASSO_ENTRE_RESOLVEDORES;
  grupos.push([inicio,fim]);
  inicio=fim;
 }
 for(let i=1;i<ys.length;i++)if(ys[i]-ys[i-1]<PASSO_ENTRE_RESOLVEDORES)ys[i]=ys[i-1]+PASSO_ENTRE_RESOLVEDORES;
 const util=alturaFolha-2*MEIA_ALTURA_DO_BOTAO;
 if(grupos.some(([inicio,fim])=>ys[fim-1]-ys[inicio]>util))return ys;
 const ultimo=ys.length-1;
 ys[ultimo]=Math.min(ys[ultimo],alturaFolha-MEIA_ALTURA_DO_BOTAO);
 for(let i=ultimo-1;i>=0;i--)ys[i]=Math.min(ys[i],ys[i+1]-PASSO_ENTRE_RESOLVEDORES);
 ys[0]=Math.max(ys[0],MEIA_ALTURA_DO_BOTAO);
 for(let i=1;i<ys.length;i++)if(ys[i]-ys[i-1]<PASSO_ENTRE_RESOLVEDORES)ys[i]=ys[i-1]+PASSO_ENTRE_RESOLVEDORES;
 return ys;
}
