// @ts-check
import {loadPdfjs} from './pdfjs-loader.mjs';
import pdfPage from '../generated/pdfpageview.core.js';
import {renderChildren} from '../view-host.mjs';

// Minúsculas + acentos pt-BR → letra base.
const FOLD_MAP={á:'a',à:'a',â:'a',ã:'a',ä:'a',å:'a',é:'e',è:'e',ê:'e',ë:'e',í:'i',ì:'i',î:'i',ï:'i',ó:'o',ò:'o',ô:'o',õ:'o',ö:'o',ú:'u',ù:'u',û:'u',ü:'u',ç:'c',ñ:'n',ý:'y',ÿ:'y'};
export function foldSearch(text){return String(text??'').toLowerCase().replace(/[áàâãäåéèêëíìîïóòôõöúùûüçñýÿ]/g,ch=>FOLD_MAP[ch]||ch);}
const textItems=content=>content.items.filter(item=>typeof item.str==='string').map(item=>item.str);
export const indexedPageText=content=>textItems(content).map(foldSearch).join(' ');
export const findTermFor=query=>foldSearch(query).trim().replace(/\s+/g,' ');
export function findPattern(term){
 const pattern=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/ /g,'\\s+');
 return new RegExp(pattern,'g');
}
function originalOffset(text,index,end){
 let original=0,folded=0;
 for(const char of text){
  const next=folded+foldSearch(char).length;
  if(index===folded||(!end&&index<next))return original;
  original+=char.length;
  if(index<=next)return original;
  folded=next;
 }
 return original;
}
function paintFindSpan(span,text,foldedLength,ranges){
 const nodes=[],node=pdfPage['hlNode.go'];
 let cursor=0;
 for(const [from,to] of ranges){
  const start=Math.max(cursor,foldedLength===text.length?from:originalOffset(text,from,false));
  const end=foldedLength===text.length?to:originalOffset(text,to,true);
  if(end<=start)continue;
  if(start>cursor)nodes.push(node(text.slice(cursor,start),false));
  nodes.push(node(text.slice(start,end),true));
  cursor=end;
 }
 if(cursor<text.length)nodes.push(node(text.slice(cursor),false));
 renderChildren(span,nodes);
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
 const spans=textLayer.textDivs,items=textItems(textContent),folded=items.map(foldSearch);
 const matches=folded.join(' ').matchAll(findPattern(term));
 let match=matches.next().value,offset=0;
 // O PDF.js mantém um span por item, inclusive os vazios fora do DOM.
 for(let i=0;match&&i<spans.length;i++){
  const length=folded[i].length,end=offset+length,ranges=[];
  while(length&&match&&match.index<end){
   const matchEnd=match.index+match[0].length;
   if(matchEnd>offset)ranges.push([Math.max(match.index,offset)-offset,Math.min(matchEnd,end)-offset]);
   if(matchEnd>end)break;
   match=matches.next().value;
  }
  if(ranges.length)paintFindSpan(spans[i],items[i],length,ranges);
  offset=end+1;
 }
}
