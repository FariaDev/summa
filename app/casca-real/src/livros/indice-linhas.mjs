// @ts-check
import {envolver} from './indice-caixas.mjs';

function trecho(item, styles, viewport) {
 const [a,b,c,d,x,y]=item.transform;
 const origem=viewport.convertToViewportPoint(x,y);
 const corpo=Math.hypot(c,d)*viewport.scale;
 const fonte=styles[item.fontName]||{};
 const norma=Math.hypot(a,b)||1;
 const fim=viewport.convertToViewportPoint(x+a*item.width/norma,y+b*item.width/norma);
 const asc=Number.isFinite(fonte.ascent)?fonte.ascent:.8;
 const topo=viewport.convertToViewportPoint(x+c*asc,y+d*asc);
 const [ox,oy]=origem,[tx,ty]=topo,[fx,fy]=fim;
 const dx=tx-ox,dy=ty-oy;
 const caixa=envolver([[ox-dx*.25,oy-dy*.25,0,0],[tx,ty,0,0],[fx-dx*.25,fy-dy*.25,0,0],[fx+dx,fy+dy,0,0]]);
 return {texto:item.str,caixa,corpo,base:oy,mono:/monospace|courier/i.test(fonte.fontFamily||'')};
}

/* Índice e expoente (x_t, λ_max, x²) vêm em letra menor, com a base um pouco
   abaixo ou acima da linha. Sem esta folga cada um virava uma linha própria e
   partia o parágrafo em pedaços (um passo do Revelar por linha). */
function mesmaLinha(a, b) {
 const [maior,menor]=a.corpo>=b.corpo?[a,b]:[b,a];
 const desce=menor.base-maior.base;
 if(Math.abs(desce)<=Math.max(1,menor.corpo*.18))return true;
 return menor.corpo<=maior.corpo*.85&&desce>=-maior.corpo*.55&&desce<=maior.corpo*.4;
}

function novoGrupo(grupos, item) {
 const grupo=grupos.at(-1);
 const referencia=grupo?.reduce((a,b)=>b.corpo>a.corpo?b:a);
 if(referencia&&mesmaLinha(referencia,item)) grupo.push(item);
 else grupos.push([item]);
}

const ALTOS={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','+':'⁺','-':'⁻','−':'⁻','=':'⁼','(':'⁽',')':'⁾',n:'ⁿ',i:'ⁱ'};
const BAIXOS={'0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉','+':'₊','-':'₋','−':'₋','=':'₌','(':'₍',')':'₎'};

/* O corpo da linha é o da letra maior; capitular (muito maior que o resto) não
   conta, senão a linha inteira ao lado dela viraria expoente. */
function corpoDaLinha(linha) {
 const maior=linha.reduce((a,b)=>b.corpo>a.corpo?b:a);
 const resto=linha.filter(t=>t!==maior);
 const longo=resto.length?resto.reduce((a,b)=>b.texto.length>a.texto.length?b:a):maior;
 return maior.corpo>longo.corpo*1.6&&longo.texto.trim().length>8?longo:maior;
}

/** 1 expoente, -1 índice, 0 corpo da linha. */
function altura(item,corpo) {
 if(item.corpo>corpo.corpo*.85)return 0;
 const sobe=corpo.base-item.base;
 return Math.abs(sobe)<=Math.max(1,item.corpo*.18)?0:Math.sign(sobe);
}

/** Escreve o expoente ou o índice sem mudar a conta: x², a₁, 2^(k+1), λ_max. */
function escrever(texto,lado,antes) {
 const s=texto.trim();
 if(!s||!/[\p{L}\p{N}]/u.test(s))return texto;
 if(lado>0&&/\d$/.test(antes)&&/^(?:st|nd|rd|th|er|os|as|[oaºª])$/i.test(s))return texto;
 const mapa=lado>0?ALTOS:BAIXOS,sinais=[...s.replace(/\s+/g,'')];
 if(sinais.every(c=>mapa[c]))return sinais.map(c=>mapa[c]).join('');
 return (lado>0?'^':'_')+(sinais.length===1||lado<0&&/^\p{L}+$/u.test(s)?s:`(${s})`);
}

/* Trechos vizinhos do mesmo lado são um expoente só. */
function juntarAltos(linha) {
 const corpo=corpoDaLinha(linha),saida=[];
 let incerta=false;
 for(const item of linha){
  const lado=altura(item,corpo),ant=saida.at(-1);
  if(lado&&item.corpo<corpo.corpo*.58)incerta=true;
  if(ant?.lado&&lado&&ant.lado!==lado&&item.caixa[0]<ant.caixa[0]+ant.caixa[2]-1)incerta=true;
  if(lado&&ant?.lado===lado){
   const espaco=item.caixa[0]-ant.caixa[0]-ant.caixa[2]>item.corpo*.14?' ':'';
   saida[saida.length-1]={...ant,texto:ant.texto+espaco+item.texto,caixa:envolver([ant.caixa,item.caixa])};
  }else saida.push({...item,lado});
 }
 return {partes:saida,incerta};
}

function unirLinha(linha) {
 const {partes,incerta}=juntarAltos(linha);
 const texto=partes.reduce((texto,item,i)=>{
  const ant=partes[i-1];
  if(item.lado&&texto&&!/\s$/.test(texto))return texto+escrever(item.texto,item.lado,texto);
  const espaco=ant&&item.caixa[0]-ant.caixa[0]-ant.caixa[2]>item.corpo*.14&&!/\s$/.test(ant.texto)&&!/^\s/.test(item.texto);
  return texto+(espaco?' ':'')+item.texto;
 },'').trimEnd();
 const maior=linha.reduce((a,b)=>b.corpo>a.corpo||b.corpo===a.corpo&&b.texto.length>a.texto.length?b:a);
 /* Quanto o índice desce e o expoente sobe: a linha seguinte vem mais longe. */
 const desce=Math.max(0,...linha.map(t=>t.base-maior.base)),sobe=Math.max(0,...linha.map(t=>maior.base-t.base));
 return {...maior,texto,caixa:envolver(linha.map(t=>t.caixa)),desce,sobe,...(incerta?{incerta}:{})};
}

function colunas(grupo) {
 const segmentos=[];
 for(const item of grupo.sort((a,b)=>a.caixa[0]-b.caixa[0])){
  const segmento=segmentos.at(-1),ant=segmento?.at(-1);
  /* A folga sai do corpo menor: no artigo do Keshav a linha de corpo 9 e o
     título de coluna 12 caem na mesma base, e a medida do título (24) juntava
     as duas colunas num título só (#517). */
  const folga=ant?Math.max(20,Math.min(item.corpo,ant.corpo)*2):0;
  if(ant&&item.caixa[0]-ant.caixa[0]-ant.caixa[2]<=folga) segmento.push(item);
  else segmentos.push([item]);
 }
 return segmentos.map(unirLinha);
}

/**
 * Agrupa itens pela linha de base, sem fundir uma nota de margem com o corpo.
 * @param {{items:Array,styles:object}} texto camada de texto do pdf.js
 * @param {Pick<import('pdfjs-dist').PageViewport,'height'|'scale'|'convertToViewportPoint'>} viewport viewport de escala 1
 * @example const {linhas, mascaras}=extrairLinhas(await page.getTextContent(), page.getViewport({scale:1}));
 */
export function extrairLinhas({items,styles},viewport) {
 const trechos=items.filter(item=>item.str?.trim()).map(item=>trecho(item,styles,viewport));
 const grupos=[];
 for(const item of trechos.sort((a,b)=>a.base-b.base)){
  if(item.base>=viewport.height*.07&&item.base<=viewport.height*.94) novoGrupo(grupos,item);
 }
 return {linhas:grupos.flatMap(colunas),mascaras:trechos.map(t=>t.caixa)};
}
