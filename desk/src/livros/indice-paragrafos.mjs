// @ts-check
import {envolver} from './indice-caixas.mjs';
import {tipoLinha} from './indice-tipos.mjs';

const novoItem=/^\s*\d+\.\d+(?=\s|[.):]|$)/;

function podeJuntar(ant, linha) {
 if(!ant||linha.base<=ant.base||novoItem.test(linha.texto))return false;
 // Linha com índice embaixo ou expoente em cima afasta a vizinha nesse tanto.
 if(linha.base-ant.base>1.4*ant.corpo+(ant.desce||0)+(linha.sobe||0))return false;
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
 * @param {Array<{base:number,corpo:number,mono:boolean,caixa:number[],texto:string,desce?:number,sobe?:number}>} linhas
 * @example const blocos=agruparParagrafos(linhas);
 */
export function agruparParagrafos(linhas) {
 const grupos=[],corpoTexto=corpoDoTexto(linhas);
 for(const linha of linhas){
  const tipo=tipoLinha(linha,corpoTexto);
  /* Em duas colunas as linhas chegam intercaladas pela altura (esquerda,
     direita, esquerda…): cada uma procura o parágrafo aberto da sua coluna,
     não só o último do mesmo tipo. */
  const grupo=grupos.findLast(g=>g.tipo===tipo&&podeJuntar(g.linhas.at(-1),linha));
  if(grupo) grupo.linhas.push(linha);
  else grupos.push({tipo,linhas:[linha]});
 }
 return grupos.map(({tipo,linhas})=>{
  const textos=tipo==='codigo'?textoCodigo(linhas).split('\n'):linhas.map(l=>l.texto);
  return {tipo,caixa:envolver(linhas.map(l=>l.caixa)),
   texto:textos.join(tipo==='codigo'?'\n':' '),exercicio:null,
   ...(linhas.length>1?{linhas:linhas.map((l,i)=>({caixa:l.caixa,texto:textos[i]}))}:{})};
 });
}
