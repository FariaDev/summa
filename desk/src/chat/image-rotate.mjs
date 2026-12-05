// @ts-check
import {icon} from '../../icons.mjs';
import {t} from '../ui-text.mjs';

/* Girar a imagem anexada antes de enviar (pedido do Lucas, 2026-12-04): foto
   do celular deitada chega ao tutor de lado. A prévia do anexo ganha dois
   botões, um quarto de volta para cada lado, e a imagem da bandeja é
   redesenhada girada: é ela que vai com a mensagem. Desenhar por cima não
   entra: a escrita à mão mora no Xournal++ e a Summa não tem tela de tinta. */

const ROTATABLE=new Set(['image/png','image/jpeg','image/webp']);

/**
 * Redesenha a imagem girada em quartos de volta (positivo = horário). Mantém
 * PNG, JPEG e WebP; o resto (GIF) sai em PNG, que o canvas sempre grava.
 * @param {string} dataUrl imagem de origem
 * @param {number} turns quartos de volta (1, -1, 2…)
 * @param {Document} [doc] documento onde o canvas nasce
 * @returns {Promise<{dataUrl: string, mimeType: string}>}
 * @example const {dataUrl} = await rotateDataUrl(item.dataUrl, 1);
 */
export function rotateDataUrl(dataUrl,turns,doc=document){
 const quarter=((Math.trunc(turns)%4)+4)%4;
 const mime=/^data:([^;,]+)/.exec(dataUrl)?.[1]||'image/png';
 const out=ROTATABLE.has(mime)?mime:'image/png';
 if(!quarter)return Promise.resolve({dataUrl,mimeType:mime});
 return new Promise((resolve,reject)=>{
  const image=new (doc.defaultView||window).Image();
  image.onload=()=>{
   const w=image.naturalWidth,h=image.naturalHeight;
   const canvas=doc.createElement('canvas');
   const side=quarter%2===1;
   canvas.width=side?h:w;canvas.height=side?w:h;
   const ctx=canvas.getContext('2d');
   if(!ctx){reject(Error(t('image.rotateFailed')));return;}
   ctx.translate(canvas.width/2,canvas.height/2);
   ctx.rotate(quarter*Math.PI/2);
   ctx.drawImage(image,-w/2,-h/2);
   resolve({dataUrl:canvas.toDataURL(out,0.92),mimeType:out});
  };
  image.onerror=()=>reject(Error(t('image.rotateFailed')));
  image.src=dataUrl;
 });
}

/**
 * Põe os botões de girar no começo da fileira de ações da prévia. `rotate`
 * gira o anexo de verdade e devolve a nova imagem (ou null se o anexo saiu
 * da bandeja no meio); a prévia troca na hora e o foco fica no botão.
 * @param {HTMLDialogElement} dialog
 * @param {HTMLImageElement} preview
 * @param {(turns: number) => Promise<string|null>} rotate
 * @returns {void}
 * @example mountRotateButtons(dialog, preview, (turns) => rotateTrayImage('img-0', turns));
 */
export function mountRotateButtons(dialog,preview,rotate){
 const actions=dialog.querySelector('.dialog-actions');
 if(!actions)return;
 const doc=dialog.ownerDocument;
 const group=doc.createElement('div');
 group.className='image-rotate';
 group.setAttribute('role','group');
 group.setAttribute('aria-label',t('image.rotate'));
 const status=dialog.querySelector('.image-copy-status');
 for(const [turns,key,glyph] of /** @type {const} */ ([[-1,'image.rotateLeft','rotateCcw'],[1,'image.rotateRight','rotateCw']])){
  const button=doc.createElement('button');
  button.type='button';
  button.className='icon-btn';
  button.dataset.turns=String(turns);
  button.setAttribute('aria-label',t(key));
  button.title=t(key);
  button.innerHTML=icon(glyph);
  button.addEventListener('click',async()=>{
   for(const other of group.querySelectorAll('button'))/** @type {HTMLButtonElement} */ (other).disabled=true;
   try{
    const next=await rotate(turns);
    if(next&&dialog.open){
     preview.src=next;
     if(status)status.textContent=t('image.rotated');
    }
   }catch(error){if(status)status.textContent=/** @type {Error} */ (error).message;}
   finally{
    for(const other of group.querySelectorAll('button'))/** @type {HTMLButtonElement} */ (other).disabled=false;
    button.focus();
   }
  });
  group.append(button);
 }
 actions.prepend(group);
}
