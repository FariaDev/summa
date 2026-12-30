// @ts-check
import {icon} from '../../icons.mjs';
import {t} from '../ui-text.mjs';
import {fitImage} from './image-zoom.mjs';

/* Fileira de ajustes da prévia do anexo (image-edit.mjs faz a imagem):
   girar para cada lado, recortar, realçar a escrita e, depois de qualquer
   ajuste, voltar à original. Recortar troca a fileira por "Cancelar" e
   "Recortar" e põe uma moldura sobre a imagem: arrastar desenha a área,
   arrastar a moldura a move, os cantos mudam o tamanho; pelo teclado, setas
   movem e Shift+setas mudam o tamanho, Enter recorta e Esc desiste. */

/** @typedef {import('./image-edit.mjs').EditOp} EditOp */
/** @typedef {import('./image-edit.mjs').EditResult} EditResult */
/** @typedef {import('./image-edit.mjs').Rect} Rect */
/** @typedef {{edit:(op:EditOp)=>Promise<EditResult|null>,facts:{edited:boolean,enhance:boolean}}} ImageTools */

const MIN=0.05,STEP=0.02;
const clamp=(/** @type {number} */ v,/** @type {number} */ lo,/** @type {number} */ hi)=>Math.min(hi,Math.max(lo,v));
/** @type {WeakMap<HTMLDialogElement,()=>void>} */
const cleanups=new WeakMap();

/**
 * Tira a fileira e a moldura de recorte de uma abertura anterior.
 * @param {HTMLDialogElement} dialog
 * @returns {void}
 * @example unmountImageTools(dialog)
 */
export function unmountImageTools(dialog){
 cleanups.get(dialog)?.();
 cleanups.delete(dialog);
 for(const el of dialog.querySelectorAll('.image-tools,.image-use,.image-restore,.image-crop,.image-crop-bar'))el.remove();
 delete dialog.dataset.cropping;
}

/**
 * Põe os ajustes no começo da fileira de ações da prévia. `edit` ajusta o
 * anexo de verdade e devolve a imagem nova (ou null se o anexo saiu da
 * bandeja no meio); a prévia troca na hora.
 * @param {HTMLDialogElement} dialog
 * @param {HTMLImageElement} preview
 * @param {ImageTools} tools
 * @returns {void}
 * @example mountImageTools(dialog, preview, {edit: op => editTrayImage('img-0', op), facts: {edited:false, enhance:false}})
 */
export function mountImageTools(dialog,preview,{edit,facts}){
 unmountImageTools(dialog);
 const foundActions=dialog.querySelector('.dialog-actions'),foundFrame=preview.parentElement;
 if(!foundActions||!foundFrame)return;
 const actions=/** @type {HTMLElement} */ (foundActions),frame=/** @type {HTMLElement} */ (foundFrame);
 const doc=dialog.ownerDocument;
 const status=dialog.querySelector('.image-copy-status');
 const say=(/** @type {string} */ text)=>{if(status)status.textContent=text;};
 /** @param {string} cls @returns {HTMLElement} */
 const el=(cls,tag='div')=>{const node=doc.createElement(tag);node.className=cls;return node;};
 /** @param {string} key @param {string} glyph @param {()=>void} onClick */
 const tool=(key,glyph,onClick)=>{
  const button=/** @type {HTMLButtonElement} */ (el('','button'));
  button.type='button';
  button.setAttribute('aria-label',t(key));
  button.title=t(key);
  button.innerHTML=icon(glyph);
  const label=el('image-tool-label','span');
  label.textContent=t(`${key}Short`);
  button.append(label);
  button.addEventListener('click',onClick);
  return button;
 };

 const group=el('image-tools');
 group.setAttribute('role','group');
 group.setAttribute('aria-label',t('image.tools'));
 const left=tool('image.rotateLeft','rotateCcw',()=>run({turns:-1},'image.rotated',left));
 const right=tool('image.rotateRight','rotateCw',()=>run({turns:1},'image.rotated',right));
 const crop=tool('image.crop','crop',()=>startCrop());
 const enhance=tool('image.enhance','contrast',()=>{
  const on=enhance.getAttribute('aria-pressed')!=='true';
  run({enhance:on},on?'image.enhanced':'image.enhanceOff',enhance);
 });
 const restore=tool('image.restore','undo',()=>run({restore:true},'image.restored',left));
 const paintFacts=(/** @type {{edited:boolean,enhance:boolean}} */ f)=>{
  enhance.setAttribute('aria-pressed',String(f.enhance));
  restore.hidden=!f.edited;
 };
 paintFacts(facts);
 group.append(left,right,crop,enhance);
 actions.before(group);
 const use=/** @type {HTMLButtonElement} */ (el('primary image-use','button'));
 use.type='button';use.textContent=t('image.use');
 use.addEventListener('click',()=>dialog.close());
 restore.replaceChildren(t('image.restore'));
 restore.classList.add('image-restore');
 actions.prepend(use,restore);
 const heading=dialog.querySelector('h2');
 if(heading)heading.textContent=t('image.tools');

 /** @param {EditOp} op @param {string} done @param {HTMLElement} focusAfter */
 async function run(op,done,focusAfter){
  const buttons=/** @type {HTMLButtonElement[]} */ ([...group.querySelectorAll('button'),restore,use]);
  for(const b of buttons)b.disabled=true;
  try{
   const next=await edit(op);
   if(next&&dialog.open){preview.src=next.dataUrl;paintFacts(next);say(t(done));}
  }catch(error){say(/** @type {Error} */ (error).message);}
  finally{
   for(const b of buttons)b.disabled=false;
   if(dialog.open)focusAfter.focus();
  }
 }

 function startCrop(){
  if(dialog.dataset.cropping!==undefined)return;
  fitImage(dialog);
  dialog.dataset.cropping='';
  say('');
  /** @type {Rect} */
  let r={x:0.06,y:0.06,w:0.88,h:0.88};
  const layer=el('image-crop');
  const box=el('image-crop-box');
  const hint=el('image-crop-hint','span');
  hint.id='image-crop-hint';
  hint.textContent=t('image.cropHint');
  box.tabIndex=0;
  box.setAttribute('role','group');
  box.setAttribute('aria-label',t('image.cropArea'));
  box.setAttribute('aria-describedby',hint.id);
  for(const corner of ['nw','ne','sw','se']){const handle=el('image-crop-handle','span');handle.dataset.corner=corner;box.append(handle);}
  layer.append(box);
  frame.append(layer);
  const bar=el('image-crop-bar');
  const cancel=/** @type {HTMLButtonElement} */ (el('','button'));
  cancel.type='button';cancel.textContent=t('common.cancel');
  const apply=/** @type {HTMLButtonElement} */ (el('primary','button'));
  apply.type='button';apply.textContent=t('image.cropApply');
  bar.append(apply,cancel,hint);
  actions.prepend(bar);
  const paint=()=>{Object.assign(box.style,{left:`${r.x*100}%`,top:`${r.y*100}%`,width:`${r.w*100}%`,height:`${r.h*100}%`});};
  paint();

  /** @param {PointerEvent} e @returns {{x:number,y:number}} */
  const point=e=>{const b=layer.getBoundingClientRect();return {x:clamp((e.clientX-b.left)/b.width,0,1),y:clamp((e.clientY-b.top)/b.height,0,1)};};
  /** @param {{x:number,y:number}} a @param {{x:number,y:number}} p @returns {Rect} */
  const span=(a,p)=>{
   const x=Math.min(a.x,p.x),y=Math.min(a.y,p.y);
   const w=Math.max(MIN,Math.abs(p.x-a.x)),h=Math.max(MIN,Math.abs(p.y-a.y));
   return {x:clamp(x,0,1-w),y:clamp(y,0,1-h),w,h};
  };
  /** @type {null|{mode:'span',anchor:{x:number,y:number}}|{mode:'move',dx:number,dy:number}} */
  let drag=null;
  layer.addEventListener('pointerdown',e=>{
   if(e.button!==0)return;
   e.preventDefault();
   const p=point(e),target=/** @type {HTMLElement} */ (e.target);
   const corner=target.dataset.corner;
   if(corner)drag={mode:'span',anchor:{x:corner.includes('w')?r.x+r.w:r.x,y:corner.includes('n')?r.y+r.h:r.y}};
   else if(target===box)drag={mode:'move',dx:p.x-r.x,dy:p.y-r.y};
   else{drag={mode:'span',anchor:p};r=span(p,p);}
   layer.setPointerCapture(e.pointerId);
   box.focus({preventScroll:true});
   paint();
  });
  layer.addEventListener('pointermove',e=>{
   if(!drag)return;
   const p=point(e);
   if(drag.mode==='move')r={...r,x:clamp(p.x-drag.dx,0,1-r.w),y:clamp(p.y-drag.dy,0,1-r.h)};
   else r=span(drag.anchor,p);
   paint();
  });
  const drop=()=>{drag=null;};
  layer.addEventListener('pointerup',drop);
  layer.addEventListener('pointercancel',drop);
  box.addEventListener('keydown',e=>{
   const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
   if(dir){
    e.preventDefault();
    const [dx,dy]=dir;
    if(e.shiftKey){const w=clamp(r.w+dx*STEP,MIN,1-r.x),h=clamp(r.h+dy*STEP,MIN,1-r.y);r={...r,w,h};}
    else r={...r,x:clamp(r.x+dx*STEP,0,1-r.w),y:clamp(r.y+dy*STEP,0,1-r.h)};
    paint();
   }else if(e.key==='Enter'){e.preventDefault();finish(true);}
  });
  /* Esc durante o recorte desiste do recorte, não fecha a prévia. */
  const onCancel=(/** @type {Event} */ e)=>{e.preventDefault();finish(false);};
  dialog.addEventListener('cancel',onCancel);
  const onClose=()=>unmountImageTools(dialog);
  dialog.addEventListener('close',onClose,{once:true});
  cleanups.set(dialog,()=>{dialog.removeEventListener('cancel',onCancel);dialog.removeEventListener('close',onClose);});
  cancel.addEventListener('click',()=>finish(false));
  apply.addEventListener('click',()=>finish(true));
  group.hidden=true;
  box.focus();

  /** @param {boolean} keep */
  function finish(keep){
   cleanups.get(dialog)?.();
   cleanups.delete(dialog);
   layer.remove();bar.remove();
   delete dialog.dataset.cropping;
   group.hidden=false;
   const whole=r.x<=0.001&&r.y<=0.001&&r.w>=0.999&&r.h>=0.999;
   if(keep&&!whole)run({crop:r},'image.cropped',crop);
   else crop.focus();
  }
 }
}
