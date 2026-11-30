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
 const questoes=[],respostas=new Map();
 let exercitando=false;
 paginas.forEach((blocos,i)=>{
  const pagina=i+1,apendice=marcadas.respostas.has(pagina);
  if(apendice)exercitando=false;
  for(const bloco of blocos){
   const numero=numeroDe(bloco.texto);
   if(apendice&&numero){
    if(!respostas.has(numero))respostas.set(numero,[]);
    respostas.get(numero).push(bloco);
   }
   if(apendice)continue;
   if(eExercicios(bloco.texto))exercitando=true;
   else if(eRespostas(bloco.texto)||(bloco.tipo==='titulo'&&!numero))exercitando=false;
   if(numero&&(exercitando||marcadas.exercicios.has(pagina))){
    bloco.tipo='exercicio';
    bloco.exercicio=numero;
    questoes.push(bloco);
   }
  }
 });
 const ligacoes=new Map();
 for(const bloco of questoes){
  const resposta=respostas.get(bloco.exercicio)?.shift();
  if(resposta)ligacoes.set(bloco,resposta);
 }
 return ligacoes;
}
