// @ts-check
import {envolver} from './indice-caixas.mjs';

/** @typedef {{texto:string,caixa:number[]}} Linha */
/** @typedef {{pagina:number,passo:number,tipo:string,caixa:number[],texto?:string,linhas?:Linha[],exercicio?:string|null}} Bloco */
/** @typedef {{tipo:string,caixa:number[]}} Ancora */
/** @typedef {{pagina:number,tipo:'juntar'|'tirar'|'separar',alvos:Ancora[],linha?:number}} Operacao */
/** @typedef {{pagina:number,passo:number}} Ponto */

/** @param {number[]} caixa */
const area=([,,w,h])=>w*h;
/** @param {number[]} caixa */
const meio=([,y,,h])=>y+h/2;

/** @param {number[]} primeira @param {number[]} segunda */
function intersecao([x,y,w,h],[a,b,c,d]){
 return Math.max(0,Math.min(x+w,a+c)-Math.max(x,a))*Math.max(0,Math.min(y+h,b+d)-Math.max(y,b));
}

/** @param {Bloco[]} blocos @param {Ancora} alvo */
function localizar(blocos,alvo){
 let melhor=.55,indice=-1;
 for(const [i,b] of blocos.entries()){
  if(b.tipo!==alvo.tipo)continue;
  const cruzada=intersecao(b.caixa,alvo.caixa);
  const medida=cruzada/(area(b.caixa)+area(alvo.caixa)-cruzada);
  if(medida>melhor){melhor=medida;indice=i;}
 }
 return indice;
}

/** @param {Linha[]} linhas @param {number} y */
function indiceDaLinha(linhas,y){
 let proxima=0,distancia=Infinity;
 linhas.forEach((linha,i)=>{
  const d=Math.abs(meio(linha.caixa)-y);
  if(d<distancia){distancia=d;proxima=i;}
 });
 return proxima;
}

/** Linha selecionada; a primeira não tem conteúdo acima para separar.
 * @param {Bloco} bloco @param {number} y coordenada em pontos no PDF
 * @example const linha=linhaDoCorte(bloco,240);
 */
export function linhaDoCorte(bloco,y){
 const linhas=bloco.linhas||[],indice=indiceDaLinha(linhas,y);
 return indice?meio(linhas[indice].caixa):undefined;
}

/** @param {Bloco} bloco @param {Linha[]} linhas @returns {Bloco} */
function parte(bloco,linhas){
 /* Uma linha só, separada da fórmula, volta a ser texto; o modo texto decide pelo que ela diz. */
 const {formula,...resto}=/** @type {Bloco & {formula?:boolean}} */ (bloco);
 return {...resto,...(formula&&linhas.length>1?{formula}:{}),linhas,caixa:envolver(linhas.map(l=>l.caixa)),
  texto:linhas.map(l=>l.texto).join(bloco.tipo==='codigo'?'\n':' ')};
}

/** @param {Bloco[]} blocos @param {Set<number>} passos */
function juntar(blocos,passos){
 if(passos.size<2)return blocos;
 const inicio=Math.min(...passos);
 return blocos.map(b=>passos.has(b.passo)?{...b,passo:inicio}:b);
}

/** @param {Bloco[]} blocos @param {number} indice @param {number|undefined} linha */
function separar(blocos,indice,linha){
 const bloco=blocos[indice];
 if(!Number.isFinite(linha)||!bloco.linhas)return blocos;
 const corte=indiceDaLinha(bloco.linhas,Number(linha));
 if(!corte)return blocos;
 const alto=bloco.linhas.slice(0,corte),baixo=bloco.linhas.slice(corte);
 return blocos.flatMap((b,i)=>i===indice?[parte(b,alto),{...parte(b,baixo),passo:b.passo+1,exercicio:null}]
  :[b.passo>bloco.passo?{...b,passo:b.passo+1}:b]);
}

/** Aplica uma operação à página, usando caixas do PDF em vez de números de passos.
 * @param {Bloco[]} blocos @param {Operacao} operacao
 * @example const corrigidos=ajustarBlocos(blocos,{pagina:1,tipo:'tirar',alvos:[blocos[0]]});
 */
export function ajustarBlocos(blocos,operacao){
 const indices=new Set(operacao.alvos.map(alvo=>localizar(blocos,alvo)));
 if(!indices.size||indices.has(-1)||indices.size!==operacao.alvos.length)return blocos;
 const {tipo,linha}=operacao,primeiro=[...indices][0];
 const novos=tipo==='juntar'?juntar(blocos,new Set([...indices].map(i=>blocos[i].passo)))
  :tipo==='separar'?separar(blocos,primeiro,linha)
  :blocos.filter((_b,i)=>!indices.has(i));
 if(novos===blocos)return blocos;
 const ordem=new Map();
 return novos.sort((a,b)=>a.passo-b.passo||a.caixa[1]-b.caixa[1]||a.caixa[0]-b.caixa[0]).map(b=>{
  if(!ordem.has(b.passo))ordem.set(b.passo,ordem.size+1);
  return {...b,passo:ordem.get(b.passo)};
 });
}

/** Materializa as correções sem alterar o índice gerado que fica no disco.
 * @template {{blocos:Bloco[],operacoes?:Operacao[]}} I
 * @param {I} indice
 * @returns {I}
 * @example const leitura=indiceCorrigido(indice);
 */
export function indiceCorrigido(indice){
 if(!indice.operacoes?.length)return indice;
 /** @type {Map<number,Bloco[]>} */
 const paginas=new Map();
 for(const b of indice.blocos){
  if(!paginas.has(b.pagina))paginas.set(b.pagina,[]);
  paginas.get(b.pagina)?.push(b);
 }
 for(const op of indice.operacoes)paginas.set(op.pagina,ajustarBlocos(paginas.get(op.pagina)||[],op));
 return {...indice,blocos:[...paginas.values()].flat()};
}

/** Mantém lidos todos os blocos que sobreviveram, mesmo quando mudam de ordem.
 * @param {Ponto} ponto @param {Bloco[]} antes @param {Bloco[]} depois
 * @returns {Ponto}
 * @example const novo=remapearPonto({pagina:1,passo:2},gerados,corrigidos);
 */
export function remapearPonto(ponto,antes,depois){
 const {pagina}=ponto;
 const origens=antes.filter(b=>b.pagina===pagina);
 const ancora=({tipo,caixa})=>JSON.stringify([tipo,caixa]);
 const porCaixa=new Map(origens.map(b=>[ancora(b),b]));
 /** @type {Map<Linha,Bloco>} */
 const porLinha=new Map();
 for(const b of origens)for(const l of b.linhas||[])porLinha.set(l,b);
 const preservados=new Set();
 const alterados=[];
 let passo=0;
 for(const b of depois){
  if(b.pagina!==pagina)continue;
  const linha=b.linhas?.[0];
  const origem=(linha&&porLinha.get(linha))||porCaixa.get(ancora(b));
  if(!origem){alterados.push(b);continue;}
  preservados.add(origem);
  if(origem.passo<=ponto.passo)passo=Math.max(passo,b.passo);
 }
 for(const b of origens){
  if(b.passo>ponto.passo||preservados.has(b))continue;
  for(const n of alterados){
   if(b.tipo===n.tipo&&intersecao(b.caixa,n.caixa)>.7*Math.min(area(b.caixa),area(n.caixa)))passo=Math.max(passo,n.passo);
  }
 }
 return {pagina,passo};
}
