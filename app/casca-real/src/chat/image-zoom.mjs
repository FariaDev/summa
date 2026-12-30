// @ts-check
import {t} from '../ui-text.mjs';

/* Zoom da prévia de imagem (rodada 4): a imagem abre cabendo na caixa; um
   clique nela, ou no botão de zoom, passa a 100% e depois a 200% do tamanho
   real, centrado onde se clicou, e volta a caber. Com zoom, arrastar anda pela
   imagem. Pelo teclado: + e − mudam o nível e 0 volta a caber. Nível que não
   passa do tamanho que já cabe é pulado: numa imagem pequena, 100% seria
   encolher. Recortar sempre parte da imagem inteira (`fitImage`). */

const LEVELS=[1,2];
/** @type {WeakMap<HTMLDialogElement,()=>void>} */
const fits=new WeakMap();
/** @type {WeakMap<HTMLDialogElement,HTMLButtonElement>} */
const buttons=new WeakMap();

/**
 * Volta a imagem a caber na caixa (o recorte mede a imagem inteira).
 * @param {HTMLDialogElement} dialog
 * @returns {void}
 * @example fitImage(dialog)
 */
export function fitImage(dialog){fits.get(dialog)?.();}

/**
 * Liga o zoom à prévia uma vez por diálogo; cada imagem nova abre cabendo.
 * Chame depois de montar a fileira de ações: o botão de zoom vai para o começo dela.
 * @param {HTMLDialogElement} dialog
 * @param {HTMLImageElement} preview
 * @returns {void}
 * @example mountImageZoom(dialog, dialog.querySelector('#image-preview'))
 */
export function mountImageZoom(dialog,preview){
 const parent=preview.parentElement,actions=dialog.querySelector('.dialog-actions');
 if(!parent||!actions)return;
 const known=buttons.get(dialog);
 if(known){if(known.parentElement!==actions)actions.prepend(known);fits.get(dialog)?.();return;}
 const frame=/** @type {HTMLElement} */ (parent);
 const button=dialog.ownerDocument.createElement('button');
 button.type='button';
 button.className='image-zoom';
 actions.prepend(button);
 buttons.set(dialog,button);
 /** Zoom atual (0 = cabendo) e a largura da imagem cabendo, medida antes de ampliar. */
 let zoom=0,fitWidth=0;
 const cropping=()=>dialog.dataset.cropping!==undefined;
 /** Os níveis em ordem: cabendo e os que ampliam além disso. */
 function order(){
  if(!zoom)fitWidth=preview.getBoundingClientRect().width;
  return [0,...LEVELS.filter(n=>preview.naturalWidth*n>fitWidth+1)];
 }
 function paint(){
  if(zoom){dialog.dataset.zoom=String(zoom);preview.style.width=preview.naturalWidth*zoom+'px';}
  else{delete dialog.dataset.zoom;preview.style.removeProperty('width');}
  button.textContent=zoom?t('image.zoomLevel',{n:zoom*100}):t('image.zoom');
  button.setAttribute('aria-label',zoom?t('image.zoomNext',{n:zoom*100}):t('image.zoomIn'));
 }
 /**
  * Vai a um nível mantendo sob o ponteiro o ponto clicado (ou o centro).
  * @param {number} next @param {{x:number,y:number}} [at]
  */
 function set(next,at){
  if(next===zoom)return;
  const before=preview.getBoundingClientRect();
  zoom=next;paint();
  if(!zoom)return;
  const after=preview.getBoundingClientRect(),box=frame.getBoundingClientRect();
  const fx=at&&before.width?(at.x-before.left)/before.width:0.5,fy=at&&before.height?(at.y-before.top)/before.height:0.5;
  frame.scrollLeft=fx*after.width-box.width/2;
  frame.scrollTop=fy*after.height-box.height/2;
 }
 /** @param {{x:number,y:number}} [at] */
 function cycle(at){
  if(cropping()||!preview.naturalWidth)return;
  const levels=order();
  set(levels[(levels.indexOf(zoom)+1)%levels.length],at);
 }
 /** @param {number} dir */
 function step(dir){
  const levels=order(),i=Math.max(0,levels.indexOf(zoom));
  set(levels[Math.min(levels.length-1,Math.max(0,i+dir))]);
 }
 const fit=()=>{zoom=0;paint();};

 button.addEventListener('click',()=>cycle());
 /** @type {{x:number,y:number,left:number,top:number,moved:boolean}|null} */
 let drag=null,dragged=false;
 frame.addEventListener('pointerdown',e=>{
  dragged=false;
  if(!zoom||e.button!==0||cropping())return;
  drag={x:e.clientX,y:e.clientY,left:frame.scrollLeft,top:frame.scrollTop,moved:false};
  frame.setPointerCapture(e.pointerId);
 });
 frame.addEventListener('pointermove',e=>{
  if(!drag)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.abs(dx)+Math.abs(dy)>4){drag.moved=true;dialog.dataset.panning='';}
  frame.scrollLeft=drag.left-dx;frame.scrollTop=drag.top-dy;
 });
 const end=()=>{dragged=!!drag?.moved;drag=null;delete dialog.dataset.panning;};
 frame.addEventListener('pointerup',end);
 frame.addEventListener('pointercancel',end);
 /* Com zoom a caixa captura o ponteiro (para arrastar), então o clique chega
    à caixa e não à imagem. */
 frame.addEventListener('click',e=>{
  if(dragged){dragged=false;return;}
  if(!zoom&&e.target!==preview)return;
  cycle({x:e.clientX,y:e.clientY});
 });
 dialog.addEventListener('keydown',e=>{
  if(cropping()||e.metaKey||e.ctrlKey||e.altKey)return;
  if(/** @type {HTMLElement} */ (e.target).closest('input,textarea,[contenteditable="true"]'))return;
  if(e.key==='+'||e.key==='='){e.preventDefault();step(1);}
  else if(e.key==='-'){e.preventDefault();step(-1);}
  else if(e.key==='0'){e.preventDefault();fit();}
 });
 preview.addEventListener('load',fit);
 dialog.addEventListener('close',fit);
 fits.set(dialog,fit);
 paint();
}
