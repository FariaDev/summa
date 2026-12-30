// @ts-check
import {S} from '../state.mjs';
import refCore from '../generated/pdfref.core.js';
import {text as uiText} from '../ui-text.mjs';
import {wholeNat} from '../bend-nat.mjs';
import {findRefs} from './ref-find.mjs';

/* Citação → link (pedido 5): `Limites.pdf, p. 7` — o que o "Citar" escreve e o
   que o Pi costuma repetir — vira um botão que abre a página no leitor. Achar a
   citação é do `ref-find.mjs`; aqui é só o DOM. Nada dentro de código, link,
   fórmula ou quiz: ali é o texto do Pi, não citação. */
const NO_REFS='pre,code,a,.codeblock,.katex,.quiz-actions,.quiz-verdict,.quiz-details,.step';
/* Quantas páginas tem cada PDF que a casca já contou. Página além disso não
   existe: a citação fica como texto. A conta pode chegar depois do link. */
const pageTotals=new Map();
/** @param {{path: string, total: number}} fact @param {ParentNode} [root] */
export function setPageTotal({path,total},root=document){
 pageTotals.set(path,total);
 for(const button of root.querySelectorAll('button.pdf-ref')){
  const {path:cited,page}=/** @type {HTMLElement} */ (button).dataset;
  if(cited===path&&Number(page)>total)button.replaceWith(button.textContent||'');
 }
}
globalThis.window?.desk?.onPdfPages?.(setPageTotal);
export function linkifyRefs(root){
 const library=S.library;
 const names=library.map(p=>String(p.name||'')).filter(Boolean);
 if(!names.length)return;
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 const nodes=[];
 while(walker.nextNode()){
  const node=walker.currentNode;
  if(!node.nodeValue||!/\.pdf/i.test(node.nodeValue))continue;
  if(node.parentElement?.closest?.(NO_REFS))continue;
  nodes.push(node);
 }
 for(const node of nodes){
  const text=node.nodeValue;
  const entryOf=name=>library.find(p=>String(p.name||'')===name);
  const found=findRefs(text,names).filter(item=>item.page<=(pageTotals.get(entryOf(item.name)?.path)??Infinity));
  if(!found.length)continue;
  const frag=document.createDocumentFragment();
  let at=0;
  for(const item of found){
   if(item.start>at)frag.append(text.slice(at,item.start));
   const page=wholeNat(item.page);
   const button=document.createElement('button');
   button.type='button';
   button.className='pdf-ref';
   button.dataset.name=item.name;
   button.dataset.page=String(item.page);
   const entry=entryOf(item.name);
   if(entry)button.dataset.path=entry.path;
   button.textContent=refCore.refLabel(item.name,page);
   button.title=uiText(refCore.refTitle(item.name,page));
   button.setAttribute('aria-label',uiText(refCore.refAria(item.name,page)));
   frag.append(button);
   at=item.end;
  }
  if(at<text.length)frag.append(text.slice(at));
  node.replaceWith(frag);
 }
}
