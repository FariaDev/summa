// @ts-check
import {ordemDeLeitura} from './indice-colunas.mjs';
function toca(a,b) {
 return a[0]<=b[0]+b[2]&&b[0]<=a[0]+a[2]&&a[1]<=b[1]+b[3]&&b[1]<=a[1]+a[3];
}

/**
 * Numera os passos por página; títulos e notas ligadas à figura compartilham
 * um número sem perder a caixa nem o tipo de cada bloco.
 * @param {Array<{tipo:string,caixa:number[],texto:string,exercicio:string|null}>} blocos
 * @param {number} pagina
 * @example const passos=atribuirPassos(blocos,1);
 */
export function atribuirPassos(blocos,pagina) {
 const ordenados=ordemDeLeitura(blocos);
 const donos=ordenados.map((bloco,i)=>{
  if(bloco.tipo==='nota'){
   const figura=ordenados.findIndex(b=>b.tipo==='figura'&&toca(bloco.caixa,b.caixa));
   if(figura!==-1)return figura;
  }
  return i;
 });
 for(let i=ordenados.length-2;i>=0;i--){
  if(ordenados[i].tipo==='titulo')donos[i]=donos[i+1];
 }
 const passos=new Map();
 for(const dono of donos)if(!passos.has(dono))passos.set(dono,passos.size+1);
 return ordenados.map((bloco,i)=>({pagina,passo:passos.get(donos[i]),...bloco})).sort((a,b)=>a.passo-b.passo);
}
