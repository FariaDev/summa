// @ts-check
/* ⌘K mostra ou esconde a calculadora (rodada 4). Grava só `desk.calculator`,
   a mesma flag do "Recursos da mesa", sem parar o tutor nem reler a matéria:
   a calculadora não toca no tutor. Fora de main.cjs para ele caber nas 800
   linhas do teste file-size. */

/**
 * Registra o canal `desk-calculator`.
 * @param {{registrar:{handle:(canal:string,fn:(e:unknown,visible:unknown)=>unknown)=>void},
 *  current:()=>{desk?:Record<string,unknown>},save:(next:any)=>void}} deps
 * @example registerCalculatorHost({registrar,current:()=>config,save:next=>{config=next;}});
 */
function registerCalculatorHost({registrar,current,save}) {
 registrar.handle('desk-calculator',(_e,visible)=>{
  const config=current(),calculator=visible!==false;
  save({...config,desk:{...config.desk,calculator}});
  return {calculator};
 });
}

module.exports={registerCalculatorHost};
