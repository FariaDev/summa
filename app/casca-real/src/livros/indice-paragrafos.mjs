// @ts-check
import {envolver} from './indice-caixas.mjs';
import {tipoLinha} from './indice-tipos.mjs';
import {juntarLinhas} from './hifenizacao.mjs';
import {juntarItens,reunirFormulas,textoDaFormula} from './indice-formulas.mjs';

const novoItem=/^\s*\d+\.\d+(?=\s|[.):]|$)/;
/* Item de lista numerada ("1. Look carefully…") abre parágrafo quando a linha
   de cima fechou a frase; senão é número no meio do texto ("in Fig.\n3. …"). */
const itemDeLista=/^\s*\d{1,2}[.)]\s+\p{Lu}/u;
const FRASE_FECHADA=/[.!?:;]["”’)\]]?$/u;

function podeJuntar(ant, linha) {
 if(!ant||linha.base<=ant.base||novoItem.test(linha.texto))return false;
 if(itemDeLista.test(linha.texto)&&FRASE_FECHADA.test(ant.texto))return false;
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

/* A linha de baixo na mesma coluna começa em minúscula? (frase que continua) */
function continuaEmMinuscula(linhas,i) {
 const linha=linhas[i];
 const proxima=linhas.slice(i+1).find(l=>!l.mono&&l.base>linha.base&&l.base-linha.base<=linha.corpo*2.2
  &&Math.abs(l.caixa[0]-linha.caixa[0])<=Math.max(24,linha.corpo*2));
 return Boolean(proxima&&/^\p{Ll}/u.test(proxima.texto));
}

/* A linha de cima na mesma coluna fechou a frase? "…following steps:" e a
   linha partida de um item ("everything else") não fecham: o número abaixo é
   item de lista, não seção (#517). Numa lista curta o item de baixo não começa
   em minúscula, então o sinal tem de vir de cima. */
function abreEmLista(linhas,i) {
 const linha=linhas[i];
 const acima=linhas.slice(0,i).reverse().find(l=>!l.mono&&l.base<linha.base&&linha.base-l.base<=linha.corpo*2.2
  &&Math.abs(l.caixa[0]-linha.caixa[0])<=Math.max(24,linha.corpo*2));
 return Boolean(acima&&!/[.!?]["”’)\]]?$/u.test(acima.texto.trimEnd()));
}

/* Lista curta ("1. Read the conclusions" logo abaixo de "2. …") tem itens que
   nem continuam em minúscula nem vêm de linha aberta. Três números seguidos no
   mesmo corpo da página e na mesma coluna são lista, não seções: seção de
   verdade tem parágrafo entre uma e outra (#517). */
const NUMERO_DO_ITEM=/^\s*(\d{1,2})[.)]\s+\p{Lu}/u;
function mesmaColuna(a,b) {
 return Math.abs(a.caixa[0]-b.caixa[0])<=Math.max(24,a.corpo*2);
}
function itensEmCadeia(linhas,corpoTexto) {
 const candidatas=[];
 linhas.forEach((linha,i)=>{
  const numero=Number(NUMERO_DO_ITEM.exec(linha.texto)?.[1]);
  if(numero&&linha.corpo<=corpoTexto*1.15)candidatas.push({i,numero});
 });
 const proxima=new Map();
 for(const atual of candidatas){
  /* A candidata seguinte é a mais próxima abaixo na mesma coluna: item 1 não
     pula por cima do item 2 para achar um "3." num parágrafo adiante. */
  const abaixo=candidatas.filter(x=>x.i!==atual.i&&linhas[x.i].base>linhas[atual.i].base
   &&mesmaColuna(linhas[atual.i],linhas[x.i])).sort((a,b)=>linhas[a.i].base-linhas[b.i].base)[0];
  if(!abaixo||abaixo.numero!==atual.numero+1)continue;
  const passo=linhas[abaixo.i].base-linhas[atual.i].base;
  if(passo>linhas[atual.i].corpo*4)continue;
  /* Entre um item e o próximo só pode haver a continuação do item (linha em
     minúscula): parágrafo começando em maiúscula no meio é seção. */
  const entre=linhas.filter(l=>!l.mono&&l.base>linhas[atual.i].base&&l.base<linhas[abaixo.i].base
   &&mesmaColuna(linhas[atual.i],l));
  if(entre.some(l=>!/^\p{Ll}/u.test(l.texto)))continue;
  proxima.set(atual.i,abaixo.i);
 }
 const temAnterior=new Set(proxima.values()),emCadeia=new Set();
 for(const inicio of proxima.keys()){
  if(temAnterior.has(inicio))continue;
  const cadeia=[inicio];
  for(let atual=inicio;proxima.has(atual);)atual=proxima.get(atual),cadeia.push(atual);
  if(cadeia.length>=3)for(const i of cadeia)emCadeia.add(i);
 }
 return emCadeia;
}

/**
 * Quebra parágrafos acima de 1,4 corpos e conserva as quebras do código.
 * @param {Array<{base:number,corpo:number,mono:boolean,caixa:number[],texto:string,desce?:number,sobe?:number}>} linhas
 * @param {{formulas?:boolean|2}} [opcoes] `formulas` junta num bloco a fórmula em
 *  destaque que o PDF partiu e, em 2, também a da linha de um item; muda a
 *  numeração dos trechos (ver `montarIndice`)
 * @example const blocos=agruparParagrafos(linhas);
 */
export function agruparParagrafos(linhas,{formulas=false}={}) {
 const corpoTexto=corpoDoTexto(linhas),grupos=[];
 if(formulas===2)linhas=juntarItens(linhas);
 const emLista=itensEmCadeia(linhas,corpoTexto);
 const reunidas=formulas?reunirFormulas(linhas,corpoTexto):[],naFormula=new Set(reunidas.flat());
 for(const [i,linha] of linhas.entries()){
  if(naFormula.has(linha))continue;
  const tipo=tipoLinha(linha,corpoTexto,emLista.has(i)||continuaEmMinuscula(linhas,i)||abreEmLista(linhas,i));
  /* Em duas colunas as linhas chegam intercaladas pela altura (esquerda,
     direita, esquerda…): cada uma procura o parágrafo aberto da sua coluna,
     não só o último do mesmo tipo. */
  const grupo=grupos.findLast(g=>g.tipo===tipo&&podeJuntar(g.linhas.at(-1),linha));
  if(grupo) grupo.linhas.push(linha);
  else grupos.push({tipo,linhas:[linha]});
 }
 /* Linhas mais juntas que o corpo da letra são fração ou limite de soma: em
    texto corrido, numerador e denominador perdem a barra. */
 const incerta=linhas=>linhas.some((l,i)=>l.incerta||i>0&&Math.abs(l.base-linhas[i-1].base)<.95*Math.max(l.corpo,linhas[i-1].corpo));
 const blocos=reunidas.map(formula=>({tipo:'texto',caixa:envolver(formula.map(l=>l.caixa)),
  texto:textoDaFormula(formula,corpoTexto),exercicio:null,incerta:true,formula:true,
  linhas:formula.map(l=>({caixa:l.caixa,texto:l.texto}))}));
 return [...blocos,...grupos.map(({tipo,linhas})=>{
  const textos=tipo==='codigo'?textoCodigo(linhas).split('\n'):linhas.map(l=>l.texto);
  return {tipo,caixa:envolver(linhas.map(l=>l.caixa)),
   texto:tipo==='codigo'?textos.join('\n'):juntarLinhas(textos),exercicio:null,...(tipo!=='codigo'&&incerta(linhas)?{incerta:true}:{}),...(linhas.some(l=>l.formula)?{formula:true}:{}),
   ...(linhas.length>1?{linhas:linhas.map((l,i)=>({caixa:l.caixa,texto:textos[i]}))}:{})};
 })];
}
