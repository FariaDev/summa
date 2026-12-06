// @ts-check
import {loadPdfjs} from './pdfjs-loader.mjs';
import pdfPage from '../generated/pdfpageview.core.js';
import findCore from '../generated/find.core.js';
import {toNat} from '../bend-nat.mjs';
import {renderChildren} from '../view-host.mjs';

// Minúsculas + acentos pt-BR → letra base.
const FOLD_MAP={á:'a',à:'a',â:'a',ã:'a',ä:'a',å:'a',é:'e',è:'e',ê:'e',ë:'e',í:'i',ì:'i',î:'i',ï:'i',ó:'o',ò:'o',ô:'o',õ:'o',ö:'o',ú:'u',ù:'u',û:'u',ü:'u',ç:'c',ñ:'n',ý:'y',ÿ:'y'};
export function foldSearch(text){return String(text??'').toLowerCase().replace(/[áàâãäåéèêëíìîïóòôõöúùûüçñýÿ]/g,ch=>FOLD_MAP[ch]||ch);}
const foldPdfText=text=>foldSearch(String(text??'').normalize('NFC'));
const graphemes=new Intl.Segmenter();
const lineHyphen='[-\u2010\u00ad]';
const hyphenAtEnd=new RegExp('\\p{L}\\p{M}*'+lineHyphen+'$','u');
const hyphenOnly=new RegExp('^'+lineHyphen+'$','u');
const lineContinuation=new RegExp('^'+lineHyphen+'?\\p{L}','u');
const queryBoundary=new RegExp('(?:\\p{L}\\p{M}*|'+lineHyphen+')(?=\\p{L})','gu');
function pageSearchIndex(content){
 const items=content.items.filter(item=>typeof item.str==='string');
 const folded=items.map(item=>foldPdfText(item.str)),separators=items.slice(1).map(()=>' ');
 for(let i=0;i<items.length-1;i++){
  const atEnd=hyphenAtEnd.test(folded[i]);
  const separate=i>0&&hyphenOnly.test(folded[i])&&!items[i-1].hasEOL&&/\p{L}\p{M}*$/u.test(folded[i-1]);
  if(!atEnd&&!separate)continue;
  let next=i+1,breaks=Number(!!items[i].hasEOL);
  while(items[next]?.str===''){
   breaks+=Number(!!items[next].hasEOL);
   next++;
  }
  if(breaks!==1||!lineContinuation.test(folded[next]??''))continue;
  // Cada separador mantém o mesmo comprimento para os offsets do destaque.
  separators.fill('\n',separate?i-1:i,next);
 }
 const text=folded.map((part,i)=>part+(separators[i]??'')).join('');
 return{items,folded,text};
}
export const indexedPageText=content=>pageSearchIndex(content).text;
export const findTermFor=query=>foldPdfText(query).trim().replace(/\s+/g,' ');
export function findPattern(term){
 const wrapped='\\n?'+lineHyphen+'\\n+';
 const pattern=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/ /g,'\\s+')
  .replace(queryBoundary,part=>/^\p{L}/u.test(part)?part+'(?:'+wrapped+')?':'(?:'+wrapped+lineHyphen+'?|'+part+')');
 return new RegExp(pattern,'g');
}
function originalOffset(text,index,end){
 let folded=0;
 for(const {segment,index:original} of graphemes.segment(text)){
  const length=foldPdfText(segment).length,next=folded+length;
  if(index<=next){
   if(length===segment.length)return original+index-folded;
   if(index===folded||(!end&&index<next))return original;
   return original+segment.length;
  }
  folded=next;
 }
 return text.length;
}
function paintFindSpan(span,text,foldedLength,ranges){
 const nodes=[],nths=[],node=pdfPage['hlNode.go'];
 const aligned=foldedLength===text.length&&text===text.normalize('NFC');
 let cursor=0;
 for(const [from,to,nth] of ranges){
  const start=Math.max(cursor,aligned?from:originalOffset(text,from,false));
  const end=aligned?to:originalOffset(text,to,true);
  if(end<=start)continue;
  if(start>cursor)nodes.push(node(text.slice(cursor,start),false));
  nodes.push(node(text.slice(start,end),true));nths.push(nth);
  cursor=end;
 }
 if(cursor<text.length)nodes.push(node(text.slice(cursor),false));
 renderChildren(span,nodes);
 // A posição da ocorrência na página (`FindOcc.nth`, ordem do texto) acha a
 // ativa entre as marcas; uma ocorrência partida entre spans repete o número.
 span.querySelectorAll('.pdf-hl').forEach((mark,k)=>{mark.dataset.findNth=String(nths[k]);});
}
export async function makeTextLayer(page,viewport){
 try{
  const pdfjs=await loadPdfjs(),textContent=await page.getTextContent();
  const layer=document.createElement('div');layer.className='textLayer';layer.style.setProperty('--total-scale-factor',String(viewport.scale));
  const textLayer=new pdfjs.TextLayer({textContentSource:textContent,container:layer,viewport});await textLayer.render();
  return layer.querySelector('span')?{layer,textLayer,textContent}:null;
 }catch{return null;}
}
export function highlightLayer({textLayer,textContent},term){
 const spans=textLayer.textDivs,{items,folded,text}=pageSearchIndex(textContent);
 const matches=text.matchAll(findPattern(term));
 let match=matches.next().value,offset=0,nth=0;
 // O PDF.js mantém um span por item, inclusive os vazios fora do DOM.
 for(let i=0;match&&i<spans.length;i++){
  const length=folded[i].length,end=offset+length,ranges=[];
  while(length&&match&&match.index<end){
   const matchEnd=match.index+match[0].length;
   if(matchEnd>offset)ranges.push([Math.max(match.index,offset)-offset,Math.min(matchEnd,end)-offset,nth]);
   if(matchEnd>end)break;
   match=matches.next().value;nth++;
  }
  if(ranges.length)paintFindSpan(spans[i],items[i].str,length,ranges);
  offset=end+1;
 }
}
/**
 * Marca a ocorrência ativa da busca (TASK-179): tira `current` das outras
 * marcas do leitor e põe nas da posição `nth` da página `pageEl`.
 * @param {ParentNode} root leitor inteiro
 * @param {Element|null|undefined} pageEl página da ocorrência ativa
 * @param {number} nth posição na página (0-based), como `FindOcc.nth`
 * @returns {HTMLElement|null} primeira marca da ativa, se a página já tem texto
 * @example markActiveHit(panel.el, panel.pageEls[2], 1) // 2ª ocorrência da pág. 3
 */
export function markActiveHit(root,pageEl,nth){
 for(const mark of root.querySelectorAll('.pdf-hl.current'))mark.classList.remove('current');
 if(!pageEl)return null;
 const marks=pageEl.querySelectorAll(`.pdf-hl[data-find-nth="${nth}"]`);
 for(const mark of marks)mark.classList.add('current');
 return /** @type {HTMLElement|null} */(marks[0]||null);
}
// Páginas com ocorrências no formato do artefato Bend (`PageHits{page,count}`).
export const pageHitsList=hits=>hits.reduceRight((tail,{page,count})=>({$:'Con',head:{page:toNat(page),count:toNat(count)},tail}),{$:'Nil'});
export function findFacts(term,pages,total,page,active){
 if(!term||!total)return{hidden:true,shown:false,index:0,total:0};
 const out=findCore.activeCount(pageHitsList(pages),toNat(page),toNat(active));
 const hidden=out.$==='Hidden',shown=out.$==='Shown';
 return{hidden,shown,index:shown?out.index:0,total:hidden?0:out.total};
}
/**
 * Página e posição da ocorrência `active` (1-based), como `FindOcc` do núcleo.
 * @param {{page:number,count:number}[]} pages páginas com ocorrências
 * @param {number} active ocorrência 1-based (o que `findTarget` devolve)
 * @returns {{page:number,nth:number}|null} null fora de 1..total
 * @example findOccurrence([{page:2,count:3}],2) // {page:2,nth:1}
 */
export function findOccurrence(pages,active){
 const occ=findCore.occAt(pageHitsList(pages),toNat(active));
 return occ.$==='Some'?{page:Number(occ.value.page),nth:Number(occ.value.nth)}:null;
}
// Põe a marca ativa no meio da área de leitura; devolve o novo `scrollTop`.
export function centerFindMark(box,mark){
 const at=mark.getBoundingClientRect(),view=box.getBoundingClientRect();
 box.scrollTo({top:box.scrollTop+at.top-view.top-(box.clientHeight-at.height)/2,left:box.scrollLeft,behavior:'auto'});
 return box.scrollTop;
}

/**
 * Página de onde o próximo passo do Find parte: a da ocorrência ativa enquanto
 * a marca dela cruza a área visível; senão, a página que o leitor rolou.
 * Centrar uma ocorrência no pé de uma página alta pode pôr a página seguinte
 * no centro do leitor e prender o Enter na primeira ocorrência (#320).
 * @param {HTMLElement} box viewport do PDF
 * @param {Element[]|undefined} pageEls páginas do leitor, em ordem
 * @param {{page:number,nth:number}|null|undefined} occ ocorrência ativa
 * @param {number} [page] página atual (1-based) pelo scroll
 * @returns {number}
 * @example findAnchorPage(viewport, pages, {page: 1, nth: 2}, 2) // 1 se a marca está à vista
 */
export function findAnchorPage(box,pageEls,occ,page=1){
 const mark=occ&&pageEls?.[occ.page-1]?.querySelector('.pdf-hl.current');
 if(!mark)return page;
 const at=mark.getBoundingClientRect(),view=box.getBoundingClientRect();
 return at.bottom>view.top&&at.top<view.bottom?occ.page:page;
}
