// @ts-check
import {envolver} from './indice-caixas.mjs';

/* O PDF entrega uma fórmula em destaque aos pedaços: o limite da soma, o
   numerador e o denominador têm cada um a sua linha de base. Aqui os pedaços
   voltam a ser um bloco. Só junta quem está colado e não tem palavra de texto
   corrido; o que estiver dentro de um parágrafo continua com ele. */

/** @typedef {{base:number,corpo:number,mono:boolean,caixa:number[],texto:string,desce?:number,sobe?:number,incerta?:boolean}} Linha */

const LETRA_MATEMATICA=/[\u{1D400}-\u{1D7FF}]/gu;
const FUNCAO=/^(?:mol|rad|atm|kPa|MPa|kHz|MHz|GHz|keV|MeV|GeV|const|cte|sgn|rank|span|curl|lim|sup|inf|limsup|liminf|max|min|máx|mín|sen|sin|cos|tan|cot|sec|csc|cossec|cotg|arcsen|arcsin|arccos|arctan|arctg|senh|sinh|cosh|tanh|log|exp|det|dim|ker|mod|mdc|mmc|gcd|lcm|deg|arg|argmax|argmin|div|rot|grad|var|cov|d\p{L}(?:d\p{L})+)$/iu;
/* Ligações de uma definição por casos; sozinhas são texto. */
const LIGACAO=/^(?:caso|contrário|senão|para|todo|quando|when|if|for|all|otherwise|else)$/iu;
const OPERADOR=/[=<>≤≥≠≈∼≡∝±×÷→↦⇒⇔∑∏∫∬∮√∂∇∈∉⊂⊆∪∩+−∞]|\blim\b/u;
/* Sinal colado ao número ("−2") não basta para ser conta: é valor de tabela ou de eixo. */
const SINAL=/(^|\s)[+−]\d+(?:[.,]\d+)?(?=\s|$)/gu;
const temOperador=(/** @type {string} */ texto)=>OPERADOR.test(texto.replace(SINAL,'$1').replace(SINAL,'$1'));
/* "1.2 …", "30. …", "b) …", "• …": abre um item e não é pedaço da fórmula de cima. */
const ITEM=/^\s*(?:\d+\.\d+(?=\s|[.):]|$)|\d{1,3}[.)]\s|\(?[a-z]\)\s|[•◦▪‣])/iu;
/* "2.5" ou "9.8 − 0.5" longe da margem é número com ponto, não item. */
const DECIMAL=/^\s*\d+\.\d+\s*(?:$|[+−×·=<>≤≥])/u;
/* "Se x = 0," e "if x < 0:" são frase ou código, mesmo com palavras curtas. */
const FRASE=/^\s*(?:Se|If|Ou|Or|So|We|By|Em|Para|For|Quando|When|Todo|Caso)\s|:\s*$/u;
const NUMERO_DA_EQUACAO=/^\s*[([]\s*\p{Lu}?\d+(?:[.–-]\d+)*\s*\p{Ll}?\s*[)\]]\s*$/u;

/** @param {string} texto */
function palavras(texto){
 return texto.replace(LETRA_MATEMATICA,' ').match(/\p{L}{3,}/gu)||[];
}
/** Sem palavra de texto corrido. @param {Linha} linha */
function soFormula({texto}){
 const ditas=palavras(texto),ligacoes=ditas.filter(p=>LIGACAO.test(p));
 return ditas.every(p=>FUNCAO.test(p)||LIGACAO.test(p))&&(!ligacoes.length||/[^\p{L}\s.,;:]/u.test(texto));
}

/** Só a condição de um caso, sem conta: "caso contrário", "x otherwise". @param {Linha} linha */
function soCondicao({texto}){
 const ditas=palavras(texto);
 return ditas.length>0&&ditas.every(p=>LIGACAO.test(p))&&texto.trim().split(/\s+/u).length<=4&&!soFormula(/** @type {Linha} */ ({texto}));
}

/** Distância entre dois intervalos; negativa quando se cruzam.
 * @param {number} a @param {number} la @param {number} b @param {number} lb */
const vao=(a,la,b,lb)=>Math.max(a,b)-Math.min(a+la,b+lb);
/** @param {number[]} a @param {number[]} b */
const vaoX=(a,b)=>vao(a[0],a[2],b[0],b[2]);
/** @param {number[]} a @param {number[]} b */
const vaoY=(a,b)=>vao(a[1],a[3],b[1],b[3]);

/** O corredor entre duas colunas de texto, se a página tiver.
 * @param {Linha[]} prosa @returns {number|null} */
function corredor(prosa){
 const corridas=prosa.filter(l=>palavras(l.texto).length>=3);
 if(corridas.length<4)return null;
 const [x,,largura]=envolver(corridas.map(l=>l.caixa)),meio=x+largura/2,folga=largura*.02;
 const esquerda=corridas.filter(l=>l.caixa[0]+l.caixa[2]<=meio+folga).length;
 const direita=corridas.filter(l=>l.caixa[0]>=meio-folga).length;
 return esquerda>=2&&direita>=2&&esquerda+direita>=corridas.length/2?meio:null;
}

/** A linha é do parágrafo: continua a de cima ou segue na de baixo, na mesma margem.
 * @param {Linha} linha @param {Linha[]} prosa */
function doParagrafo(linha,prosa){
 return prosa.some(p=>{
  const [cima,baixo]=p.base<linha.base?[p,linha]:[linha,p];
  const passo=baixo.base-cima.base;
  return passo>0&&passo<=1.4*cima.corpo+(cima.desce||0)+(baixo.sobe||0)&&Math.abs(p.caixa[0]-linha.caixa[0])<=3
   &&Math.abs(p.corpo-linha.corpo)<1;
 });
}

/** @param {Linha} linha @param {Linha[]} linhas */
function abreItem(linha,linhas){
 if(!ITEM.test(linha.texto))return false;
 if(!DECIMAL.test(linha.texto))return true;
 const margens=linhas.filter(l=>palavras(l.texto).length>=3&&vaoX(l.caixa,linha.caixa)<0).map(l=>l.caixa[0]);
 return !margens.length||linha.caixa[0]-Math.min(...margens)<=3*linha.corpo;
}

/** Limite ou fração escritos no meio de uma linha de texto.
 * @param {Linha} linha @param {Linha[]} prosa */
function dentroDoTexto(linha,prosa){
 const area=linha.caixa[2]*linha.caixa[3];
 return prosa.some(p=>{
  const x=-vaoX(linha.caixa,p.caixa),y=-vaoY(linha.caixa,p.caixa);
  return x>0&&y>0&&x*y>.3*area;
 });
}

/** Linha do tamanho do texto que faz conta: é ela que torna o grupo uma fórmula.
 * @param {Linha} linha @param {number} corpoTexto */
const principal=(linha,corpoTexto)=>linha.corpo>=corpoTexto*.85&&temOperador(linha.texto);

/** @param {Linha} a @param {Linha} b @param {number|null} meio */
function coladas(a,b,meio){
 if(meio!==null){
  const lado=(/** @type {Linha} */ l)=>l.caixa[0]+l.caixa[2]/2<meio;
  if(lado(a)!==lado(b))return false;
 }
 const corpo=Math.max(a.corpo,b.corpo),x=vaoX(a.caixa,b.caixa),y=vaoY(a.caixa,b.caixa);
 return y<0?x<=corpo*2.5:y<=corpo*.5&&x<=corpo*.5;
}

/* "e)" sozinho: a conta do item é só uma fração, com linhas de base próprias. */
const MARCADOR=/^\s*(?:\(?[a-z]\)|\d{1,3}[.)])\s*$/iu;

/**
 * Devolve à linha do item ("c) ∫ x dx") os limites e as frações que o PDF pôs
 * em outra linha de base. Quem está entre dois itens fica com o mais perto.
 * @param {Linha[]} linhas de cima para baixo
 * @returns {(Linha & {formula?:boolean})[]} as mesmas linhas, com as do item reunidas
 * @example const inteiras=juntarItens(linhas);
 */
export function juntarItens(linhas){
 const dePartida=linhas.filter(l=>!l.mono);
 const itens=dePartida.filter(l=>MARCADOR.test(l.texto)||abreItem(l,dePartida));
 if(!itens.length)return linhas;
 const centro=(/** @type {Linha} */ l)=>l.caixa[1]+l.caixa[3]/2;
 const fora=(/** @type {Linha} */ l,/** @type {Linha} */ item)=>Math.abs(l.base-item.base)>item.corpo*.3;
 const texto=dePartida.filter(l=>!itens.includes(l)&&(!soFormula(l)||FRASE.test(l.texto)));
 /** @type {Map<Linha,Linha[]>} */
 const partes=new Map(itens.map(item=>[item,[]]));
 for(const linha of dePartida){
  if(itens.includes(linha))continue;
  const dist=(/** @type {Linha} */ l)=>Math.abs(centro(l)-centro(linha));
  const item=itens.filter(i=>i.caixa[0]<linha.caixa[0]+linha.caixa[2]&&linha.corpo<=i.corpo*1.15
   &&!itens.some(o=>Math.abs(o.base-i.base)<i.corpo*.5&&o.caixa[0]>i.caixa[0]&&o.caixa[0]<=linha.caixa[0]+1))
   .sort((a,b)=>dist(a)-dist(b))[0];
  if(!item||dist(item)>item.corpo*(linha.corpo<item.corpo*.85?1.7:1.1))continue;
  if(fora(linha,item)&&(texto.includes(linha)||texto.some(t=>vaoX(t.caixa,linha.caixa)<0&&dist(t)<dist(item))))continue;
  partes.get(item)?.push(linha);
 }
 /** @type {Map<Linha,Linha>} */
 const inteiras=new Map();
 const usadas=new Set();
 for(const [item,perto] of partes){
  let fim=item.caixa[0]+item.caixa[2],empilhada=false;
  const minhas=[item];
  for(const linha of perto.sort((a,b)=>a.caixa[0]-b.caixa[0])){
   const pequena=linha.corpo<item.corpo*.85,vao=linha.caixa[0]-fim;
   if(vao>item.corpo*(pequena?1:2.5))continue;
   /* Na mesma base, só o que vem depois de uma fração: senão é outra célula da tabela. */
   if(!fora(linha,item)&&!pequena&&!empilhada)continue;
   if(!pequena)empilhada=fora(linha,item);
   minhas.push(linha);
   fim=Math.max(fim,linha.caixa[0]+linha.caixa[2]);
  }
  if(minhas.length<2)continue;
  for(const l of minhas)usadas.add(l);
  inteiras.set(item,{...item,texto:emOrdem(minhas,item.corpo).map(l=>l.texto.trim()).join(' '),
   caixa:envolver(minhas.map(l=>l.caixa)),incerta:true,formula:true});
 }
 return linhas.flatMap(l=>inteiras.has(l)?[/** @type {Linha} */ (inteiras.get(l))]:usadas.has(l)?[]:[l]);
}

/**
 * Reúne as linhas de cada fórmula em destaque partida em mais de uma linha.
 * @param {Linha[]} linhas @param {number} corpoTexto corpo do texto da página
 * @returns {Linha[][]} cada fórmula com as suas linhas, de cima para baixo
 * @example const formulas=reunirFormulas(linhas,11);
 */
export function reunirFormulas(linhas,corpoTexto){
 const dePartida=linhas.filter(l=>!l.mono);
 const candidatas=dePartida.filter(l=>soFormula(l)&&!FRASE.test(l.texto)&&!abreItem(l,dePartida)&&l.corpo<Math.max(13,corpoTexto*1.3));
 const condicoes=dePartida.filter(l=>!candidatas.includes(l)&&soCondicao(l));
 const prosa=dePartida.filter(l=>!candidatas.includes(l)&&!condicoes.includes(l));
 const meio=corredor(prosa);
 const numeros=candidatas.filter(l=>NUMERO_DA_EQUACAO.test(l.texto));
 const destaque=(/** @type {Linha} */ l)=>!doParagrafo(l,prosa)&&!dentroDoTexto(l,prosa);
 const ramos=new Set(condicoes.filter(destaque));
 const pedacos=candidatas.filter(l=>!numeros.includes(l)&&destaque(l));
 /** @type {Linha[][]} */
 const grupos=[];
 const livres=new Set(pedacos);
 for(const inicio of pedacos){
  if(!livres.has(inicio))continue;
  livres.delete(inicio);
  const grupo=[inicio];
  for(const atual of grupo){
   for(const outra of livres)if(coladas(atual,outra,meio)){livres.delete(outra);grupo.push(outra);}
   /* A condição só entra ao lado da conta; embaixo dela é texto. */
   for(const ramo of ramos)if(vaoY(atual.caixa,ramo.caixa)<0&&coladas(atual,ramo,meio)){ramos.delete(ramo);grupo.push(ramo);}
  }
  if(grupo.some(l=>principal(l,corpoTexto)))grupos.push(grupo);
 }
 /* O número da equação fica na margem, na altura da fórmula, e é só da mais próxima. */
 const caixas=grupos.map(g=>envolver(g.map(l=>l.caixa)));
 for(const numero of numeros){
  const altura=numero.caixa[1]+numero.caixa[3]/2;
  const donos=grupos.map((grupo,i)=>({grupo,caixa:caixas[i]})).filter(({grupo,caixa})=>{
   if(altura<caixa[1]||altura>caixa[1]+caixa[3])return false;
   if(meio!==null&&(numero.caixa[0]<meio)!==(caixa[0]+caixa[2]/2<meio))return false;
   return !dePartida.some(l=>l!==numero&&!grupo.includes(l)&&vaoY(l.caixa,numero.caixa)<0
    &&l.caixa[0]>=Math.min(caixa[0],numero.caixa[0])&&l.caixa[0]<Math.max(caixa[0],numero.caixa[0]));
  });
  /* À direita da fórmula é o lugar comum; à esquerda, só se não houver outra. */
  const longe=(/** @type {{caixa:number[]}} */ {caixa})=>vaoX(caixa,numero.caixa)+(caixa[0]>numero.caixa[0]?1e4:0);
  donos.sort((a,b)=>longe(a)-longe(b))[0]?.grupo.push(numero);
 }
 return grupos.filter(g=>g.length>1).map(g=>g.sort((a,b)=>a.base-b.base||a.caixa[0]-b.caixa[0]));
}

/** Uma fileira da esquerda para a direita. Linhas de tamanho normal empilhadas são
 * fração ou coluna de matriz: ficam juntas, de cima para baixo.
 * @param {Linha[]} fileira @param {number} corpoTexto */
function emOrdem(fileira,corpoTexto){
 /** @type {Linha[][]} */
 const pilhas=[];
 for(const linha of [...fileira].sort((a,b)=>a.caixa[0]-b.caixa[0]||b.base-a.base)){
  const pilha=linha.corpo<corpoTexto*.85?undefined:pilhas.find(p=>p.every(l=>l.corpo>=corpoTexto*.85
   &&vaoX(l.caixa,linha.caixa)<0&&vaoY(l.caixa,linha.caixa)>-.3*Math.min(l.caixa[3],linha.caixa[3])));
  if(pilha)pilha.push(linha);else pilhas.push([linha]);
 }
 return pilhas.flatMap(p=>p.sort((a,b)=>a.base-b.base));
}

/**
 * Texto da fórmula na ordem de leitura: cada igualdade da esquerda para a
 * direita, com os limites depois do trecho a que pertencem.
 * @param {Linha[]} formula @param {number} corpoTexto
 * @example textoDaFormula(formula,11); // 'S_n = ∑ f(x_i) i=1 n b − a n'
 */
export function textoDaFormula(formula,corpoTexto){
 const numeros=formula.filter(l=>NUMERO_DA_EQUACAO.test(l.texto));
 const partes=formula.filter(l=>!numeros.includes(l));
 const principais=partes.filter(l=>principal(l,corpoTexto));
 /** @type {Linha[][]} */
 const fileiras=[];
 for(const linha of principais){
  const vizinhas=fileiras.filter(f=>f.some(l=>vaoY(l.caixa,linha.caixa)<-1&&vaoX(l.caixa,linha.caixa)>=-1));
  const nova=[...vizinhas.flat(),linha];
  for(const f of vizinhas)fileiras.splice(fileiras.indexOf(f),1);
  fileiras.push(nova);
 }
 const centro=(/** @type {Linha} */ l)=>l.caixa[1]+l.caixa[3]/2;
 const alturas=fileiras.map(f=>centro(f.reduce((a,b)=>b.caixa[2]>a.caixa[2]?b:a)));
 for(const linha of partes)if(!principais.includes(linha)){
  const perto=alturas.reduce((melhor,y,i)=>Math.abs(y-centro(linha))<Math.abs(alturas[melhor]-centro(linha))?i:melhor,0);
  fileiras[perto].push(linha);
 }
 const ordem=fileiras.map((f,i)=>({f,y:alturas[i]})).sort((a,b)=>a.y-b.y);
 return [...ordem.flatMap(({f})=>emOrdem(f,corpoTexto)),...numeros].map(l=>l.texto).join(' ');
}

/**
 * Tira as figuras que são só o traço da fração ou da raiz de uma fórmula.
 * @template {{caixa:number[]}} F
 * @param {F[]} figuras @param {{caixa:number[],formula?:boolean,linhas?:{caixa:number[],texto:string}[]}[]} blocos
 * @returns {F[]}
 * @example const figuras=semTracos(detectarFiguras(imagem,mascaras),blocos);
 */
export function semTracos(figuras,blocos){
 /* A figura vem arredondada para a grade de 8 px (10,7 pt). */
 const folga=11,formulas=blocos.filter(b=>b.formula).map(b=>{
  /* Entre a conta e o número dela na margem pode haver uma figura de verdade. */
  const conta=(b.linhas||[]).filter(l=>!NUMERO_DA_EQUACAO.test(l.texto));
  return conta.length?envolver(conta.map(l=>l.caixa)):b.caixa;
 });
 return figuras.filter(({caixa:[x,y,w,h]})=>!formulas.some(([a,b,c,d])=>
  x>=a-folga&&y>=b-folga&&x+w<=a+c+folga&&y+h<=b+d+folga));
}
