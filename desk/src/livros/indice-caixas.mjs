// @ts-check
/** Envolve as caixas em pontos, com origem no canto superior esquerdo. */
export function envolver(caixas) {
 const x=Math.min(...caixas.map(c=>c[0])),y=Math.min(...caixas.map(c=>c[1]));
 return [x,y,Math.max(...caixas.map(c=>c[0]+c[2]))-x,Math.max(...caixas.map(c=>c[1]+c[3]))-y];
}
