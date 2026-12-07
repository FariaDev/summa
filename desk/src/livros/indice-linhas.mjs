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

function unirLinha(linha) {
 const texto=linha.reduce((texto,item,i)=>{
  const ant=linha[i-1];
  const espaco=ant&&item.caixa[0]-ant.caixa[0]-ant.caixa[2]>item.corpo*.14&&!/\s$/.test(ant.texto)&&!/^\s/.test(item.texto);
  return texto+(espaco?' ':'')+item.texto;
 },'').trimEnd();
 const maior=linha.reduce((a,b)=>b.corpo>a.corpo||b.corpo===a.corpo&&b.texto.length>a.texto.length?b:a);
 /* Quanto o índice desce e o expoente sobe: a linha seguinte vem mais longe. */
 const desce=Math.max(0,...linha.map(t=>t.base-maior.base)),sobe=Math.max(0,...linha.map(t=>maior.base-t.base));
 return {...maior,texto,caixa:envolver(linha.map(t=>t.caixa)),desce,sobe};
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
