// @ts-check
import {$,toast} from '../state.mjs';
import {copyPng,copyText} from '../copy.mjs';
import talkCore from '../generated/talkview.core.js';
import {build,renderChildren} from '../view-host.mjs';
import {assetLocalPath} from '../markdown.mjs';
import {renderImageChrome} from '../dialogs.mjs';
import {message} from '../i18n.mjs';
import {applyStaticText,t} from '../ui-text.mjs';
import {copiedMark,flashMark} from '../icon-motion.mjs';
import {mountImageTools,unmountImageTools} from './image-tools.mjs';
import {mountImageZoom} from './image-zoom.mjs';

/* Imagens geradas, cópia e pré-visualização (extraído de chat.mjs, #29). */
function assetFallback(source){return build(talkCore.assetFallback(source));}
/* Fronteira dos assets: `markup` continua dono do HTML do Markdown — a figura
   nasce como placeholder (`figure.asset[data-asset]`) e o `<pre>` realçado sai
   do CODEPLACEHOLDER. A **forma** hidratada (img.plot + figcaption, o `code` de
   fallback e a moldura `.codeblock`) vem do `core/talkview.bend`; ler a imagem
   (IPC `readImage`), o overlay de cópia (clipboard) e os cliques delegados em
   `#messages` ficam aqui. */
function assetRow(source,src,alt,caption){return {$:'AssetRow',src,path:source,alt,caption};}
export function hydrateAssets(root){
 for(const figure of root.querySelectorAll('figure.asset[data-asset]')){
  const source=figure.dataset.asset||'',caption=figure.dataset.caption||'';
  if(!source)continue;
  window.desk.readImage(source).then(hit=>{
   if(!figure.isConnected)return;
   if(!hit){figure.replaceWith(assetFallback(source));return;}
   renderChildren(figure,talkCore.assetKids(assetRow(source,hit.dataUrl,caption||hit.name||t('dialogs.image.generated'),caption||hit.name||'')));
   const img=figure.querySelector('img.plot');
   if(img)wrapCopy(img);
  }).catch(()=>{if(figure.isConnected)figure.replaceWith(assetFallback(source));});
 }
 for(const code of root.querySelectorAll('code')){
  if(code.closest('pre'))continue;
  const source=assetLocalPath(code.textContent);
  if(!source)continue;
  window.desk.readImage(source).then(hit=>{
   if(!hit||!code.isConnected)return;
   const figure=build(talkCore.assetFigure(assetRow(source,hit.dataUrl,hit.name||t('dialogs.image.generated'),hit.name||'')));
   const img=figure.querySelector('img.plot');
   if(img)wrapCopy(img);
   code.replaceWith(figure);
  }).catch(()=>{/* imagem ilegível: o código fica como texto */});
 }
}
export function bendList(items){let out={$:'Nil'};for(let i=items.length-1;i>=0;i--)out={$:'Con',head:items[i],tail:out};return out;}
function dataUrlToBlob(dataUrl){
 const head=dataUrl.slice(0,dataUrl.indexOf(',')),body=dataUrl.slice(dataUrl.indexOf(',')+1);
 const bin=atob(body),bytes=new Uint8Array(bin.length);
 for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
 return new Blob([bytes],{type:head.slice(5,head.indexOf(';'))||'image/png'});
}
function toPngBlob(src){
 return new Promise((resolve,reject)=>{
  const image=new Image();
  image.onload=()=>{
   try{
    const canvas=document.createElement('canvas');
    canvas.width=image.naturalWidth||image.width;canvas.height=image.naturalHeight||image.height;
    const ctx=canvas.getContext('2d');
    if(!ctx)throw Error(message('image.convertFailed'));
    ctx.drawImage(image,0,0);
    canvas.toBlob(blob=>blob?resolve(blob):reject(Error(message('image.convertFailed'))),'image/png');
   }catch(err){reject(err);}
  };
  image.onerror=()=>reject(Error(message('attach.unreadable')));
  image.src=src;
 });
}
async function copyImageElement(img){
 const src=img?.src||'';
 if(!src)throw Error(message('image.unavailable'));
 const png=src.startsWith('data:image/png')?Promise.resolve(dataUrlToBlob(src)):toPngBlob(src);
 await copyPng(png,img.ownerDocument.defaultView);
}
export function wrapCopy(img){
 if(img.closest('.img-wrap'))return img;
 const wrap=document.createElement('span');wrap.className='img-wrap';
 img.replaceWith(wrap);wrap.append(img);
  /* O rótulo do hover vem do catálogo (`common.copy`, E9 da auditoria EN,
     rodada 8): fixar 'Copiar' vazava PT em toda imagem do tutor em EN. */
  const copy=document.createElement('button');copy.type='button';copy.className='img-copy';copy.dataset.i18n='common.copy';copy.textContent=t('common.copy');
 copy.addEventListener('click',async e=>{e.stopPropagation();try{await copyImageElement(img);toast(message('toast.imageCopied'));}catch(err){toast(err.message);}});
 wrap.append(copy);
 return wrap;
}
const boundImageDialogs=new WeakSet();
function imageDialogFor(doc){
 const existing=/** @type {HTMLDialogElement|null} */ (doc.getElementById('image-dialog'));
 if(existing)return existing;
 const dialog=doc.importNode($('#image-dialog'),true);
 dialog.removeAttribute('open');
 clearImagePreview(dialog);
 doc.body.append(dialog);
 return dialog;
}

/**
 * Abre a prévia no documento que recebeu a ação, inclusive na janela do lateral.
 * @param {string} file caminho opcional para abrir a imagem fora da Mesa
 * @param {string} source URL da imagem
 * @param {string} alt descrição da imagem
 * @param {Document} [doc] documento da janela de origem
 * @param {{tools?: import('./image-tools.mjs').ImageTools}} [options] `tools`: o anexo ainda na bandeja pode ser ajustado
 * @example openImageDialog('', thumbnail.src, thumbnail.alt, thumbnail.ownerDocument)
 */
export function openImageDialog(file,source,alt,doc=document,{tools}={}){
 if(!source)return;
 const dialog=imageDialogFor(doc);
 if(dialog.open)return;
 if(doc!==document)applyStaticText(dialog);
 const preview=/** @type {HTMLImageElement} */ (dialog.querySelector('#image-preview'));
 bindImagePreview(dialog,preview);
 preview.src=source;
 preview.alt=alt||t('dialogs.image.fallback');
 renderImageChrome({file:file||'',hasFile:!!file},{
  ImageCopy:()=>copyImagePreview(dialog,preview),
  ImageOpen:()=>{if(file)window.desk.openImage(file).catch(e=>toast(e.message));}
 },dialog);
 mountImageZoom(dialog,preview);
 unmountImageTools(dialog);
 if(tools)mountImageTools(dialog,preview,tools);
 dialog.showModal();
}

/**
 * Faz da miniatura (inclusive de caderno) um botão separado de Remover.
 * @param {HTMLElement} tray bandeja recém-renderizada
 * @param {{edit?: (key: string, op: import('./image-edit.mjs').EditOp) => Promise<import('./image-edit.mjs').EditResult|null>, facts?: (key: string) => {edited: boolean, enhance: boolean}}} [options] ajusta a imagem da bandeja pela chave (`img-N`)
 * @example addAttachmentPreviews(document.querySelector('#attachments'))
 */
export function addAttachmentPreviews(tray,{edit,facts}={}){
 for(const img of tray.querySelectorAll(':scope > .attachment > img')){
  const image=/** @type {HTMLImageElement} */ (img);
  const button=image.ownerDocument.createElement('button');
  button.type='button';
  button.className='attachment-preview';
  button.setAttribute('aria-label',t('attach.preview',{image:image.alt||t('attach.altImage')}));
  button.setAttribute('aria-haspopup','dialog');
  const key=/** @type {HTMLElement|null} */ (image.closest('.attachment'))?.dataset.key||'';
  const editable=!!edit&&key.startsWith('img-');
  button.addEventListener('click',()=>{
   const tools=editable?{tools:{edit:(/** @type {import('./image-edit.mjs').EditOp} */ op)=>edit(key,op),facts:facts?.(key)||{edited:false,enhance:false}}}:{};
   openImageDialog('',image.src,image.alt,image.ownerDocument,tools);
   /* Ajustar redesenha a bandeja e este botão sai do DOM: ao fechar, o foco
      volta à miniatura nova do mesmo anexo. */
   if(editable)image.ownerDocument.getElementById('image-dialog')?.addEventListener('close',()=>{
    if(!button.isConnected)/** @type {HTMLElement|null} */ (tray.querySelector(`.attachment[data-key="${key}"] .attachment-preview`))?.focus();
   },{once:true});
  });
  image.replaceWith(button);
  button.append(image);
 }
}

function clearImagePreview(dialog){
 const preview=dialog.querySelector('#image-preview');
 preview.removeAttribute('src');
 preview.parentElement.style.removeProperty('--ar');
 dialog.querySelector('.image-copy-status').textContent='';
}

async function copyImagePreview(dialog,preview){
 const status=dialog.ownerDocument===document?null:dialog.querySelector('.image-copy-status');
 if(status)status.textContent='';
 let feedback;
 try{await copyImageElement(preview);feedback=t('toast.imageCopied');}
 catch(error){feedback=error.message;}
 if(!status)toast(feedback);
 else if(dialog.open)status.textContent=feedback;
}

function bindImagePreview(dialog,preview){
 if(boundImageDialogs.has(dialog))return;
 boundImageDialogs.add(dialog);
 /* A caixa toma a proporção da imagem ao carregar (#52). */
 const frame=preview.parentElement;
 preview.addEventListener('load',()=>{if(preview.naturalWidth>0&&preview.naturalHeight>0)frame.style.setProperty('--ar',(preview.naturalWidth/preview.naturalHeight).toFixed(4));});
 dialog.addEventListener('close',()=>{if(!dialog.open)clearImagePreview(dialog);});
}

/** O botão de copiar dos blocos de código, na conversa principal e na do livro. @param {HTMLElement} box */
export function installCodeCopy(box){
 box.addEventListener('click',async e=>{const button=e.target.closest?.('.code-copy');
  if(!button)return;
  e.stopPropagation();
  const pre=button.closest('.codeblock')?.querySelector('pre');
  if(!pre)return;
  try{await copyText(pre.textContent);
   flashMark(button,copiedMark(),'',{ms:1500});}catch(err){toast(err.message);}});
}

export function installAssetListeners(){
 installCodeCopy($('#messages'));
 $('#messages').addEventListener('click',e=>{const img=e.target.closest?.('img.plot,img.shot');if(img)openImageDialog(img.dataset.path||'',img.src,img.alt);});
}
