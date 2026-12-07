// @ts-check
/* ⌘K mostra ou esconde a calculadora (rodada 4). Grava só `desk.calculator`,
   a mesma flag do "Recursos da mesa", sem parar o tutor nem reler a matéria:
   a calculadora não toca no tutor. Fora de main.cjs para ele caber nas 800
   linhas do teste file-size. */

/**
 * Registra o canal `desk-calculator`.
 * @param {{ipcMain:{handle:(canal:string,fn:(e:unknown,visible:unknown)=>unknown)=>void},
 *  current:()=>{desk?:Record<string,unknown>},save:(next:any)=>void}} deps
 * @example registerCalculatorHost({ipcMain,current:()=>config,save:next=>{config=next;}});
 */
function registerCalculatorHost({ipcMain,current,save}) {
 ipcMain.handle('desk-calculator',(_e,visible)=>{
  const config=current(),calculator=visible!==false;
  save({...config,desk:{...config.desk,calculator}});
  return {calculator};
 });
}

module.exports={registerCalculatorHost};
