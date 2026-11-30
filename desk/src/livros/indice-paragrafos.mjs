// @ts-check
import {envolver} from './indice-caixas.mjs';
import {tipoLinha} from './indice-tipos.mjs';

const novoItem=/^\s*\d+\.\d+(?=\s|[.):]|$)/;

function podeJuntar(ant, linha) {
 if(!ant||linha.base<=ant.base||linha.base-ant.base>1.4*ant.corpo||novoItem.test(linha.texto))return false;
 return Math.abs(ant.caixa[0]-linha.caixa[0])<=Math.max(24,ant.corpo*2);
}

function textoCodigo(linhas) {
 const inicio=Math.min(...linhas.map(l=>l.caixa[0]));
 return linhas.map(l=>{
  const largura=l.caixa[2]/l.texto.length;
  const recuo=largura>0?Math.round((l.caixa[0]-inicio)/largura):0;
  return ' '.repeat(recuo)+l.texto;
 }).join('\n');
}

/**
 * Quebra parágrafos acima de 1,4 corpos e conserva as quebras do código.
 * @param {Array<{base:number,corpo:number,mono:boolean,caixa:number[],texto:string}>} linhas
 * @example const blocos=agruparParagrafos(linhas);
 */
export function agruparParagrafos(linhas) {
 const grupos=[],anteriores=new Map();
 for(const linha of linhas){
  const tipo=tipoLinha(linha),grupo=anteriores.get(tipo),ant=grupo?.linhas.at(-1);
  if(podeJuntar(ant,linha)) grupo.linhas.push(linha);
  else{
   const novo={tipo,linhas:[linha]};
   grupos.push(novo);
   anteriores.set(tipo,novo);
  }
 }
 return grupos.map(({tipo,linhas})=>{
  const textos=tipo==='codigo'?textoCodigo(linhas).split('\n'):linhas.map(l=>l.texto);
  return {tipo,caixa:envolver(linhas.map(l=>l.caixa)),
   texto:textos.join(tipo==='codigo'?'\n':' '),exercicio:null,
   ...(linhas.length>1?{linhas:linhas.map((l,i)=>({caixa:l.caixa,texto:textos[i]}))}:{})};
 });
}
