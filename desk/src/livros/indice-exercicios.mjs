// @ts-check
import {eExercicios,eRespostas} from './indice-sumario.mjs';

const numeroDe=texto=>texto.match(/^\s*(\d+\.\d+)(?=\s|[.):]|$)/)?.[1]||null;

/**
 * Identifica exercícios N.M em seções de exercícios e liga respostas do apêndice.
 * @param {Array<Array<{tipo:string,caixa:number[],texto:string,exercicio:string|null}>>} paginas
 * @param {{exercicios:Set<number>,respostas:Set<number>}} marcadas
 * @example const ligacoes=identificarExercicios(paginas,{exercicios,respostas});
 */
export function identificarExercicios(paginas,marcadas) {
 const questoes=new Set(),respostas=new Map();
 let exercitando=false;
 paginas.forEach((blocos,i)=>{
  const pagina=i+1,apendice=marcadas.respostas.has(pagina);
  if(apendice)exercitando=false;
  for(const bloco of blocos){
   const numero=numeroDe(bloco.texto);
   if(apendice&&numero&&!respostas.has(numero))respostas.set(numero,bloco);
   if(apendice)continue;
   if(eExercicios(bloco.texto))exercitando=true;
   else if(eRespostas(bloco.texto)||(bloco.tipo==='titulo'&&!numero))exercitando=false;
   if(numero&&(exercitando||marcadas.exercicios.has(pagina))){
    bloco.tipo='exercicio';
    bloco.exercicio=numero;
    questoes.add(numero);
   }
  }
 });
 return new Map([...respostas].filter(([numero])=>questoes.has(numero)));
}
