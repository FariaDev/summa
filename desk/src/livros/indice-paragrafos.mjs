// @ts-check
import {envolver} from './indice-caixas.mjs';
import {tipoLinha} from './indice-tipos.mjs';

const novoItem=/^\s*\d+\.\d+(?=\s|[.):]|$)/;

function podeJuntar(ant, linha) {
 if(!ant||linha.base<=ant.base||linha.base-ant.base>1.4*ant.corpo||novoItem.test(linha.texto))return false;
 const folga=Math.max(24,ant.corpo*2);
 /* Alinhadas à esquerda ou centradas no mesmo eixo: o título de duas linhas
    de um paper ("…for Dynamic / Languages") é um título só. */
 const centro=c=>c[0]+c[2]/2;
 return Math.abs(ant.caixa[0]-linha.caixa[0])<=folga||Math.abs(centro(ant.caixa)-centro(linha.caixa))<=folga;
}

/* Corpo do texto da página: a mediana das linhas que não são código. */
function corpoDoTexto(linhas) {
 const corpos=linhas.filter(l=>!l.mono).map(l=>l.corpo).sort((a,b)=>a-b);
 return corpos.length?corpos[Math.floor(corpos.length/2)]:11;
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
 const grupos=[],anteriores=new Map(),corpoTexto=corpoDoTexto(linhas);
 for(const linha of linhas){
  const tipo=tipoLinha(linha,corpoTexto),grupo=anteriores.get(tipo),ant=grupo?.linhas.at(-1);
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
