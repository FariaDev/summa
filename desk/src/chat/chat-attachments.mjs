// @ts-check
import {$,S,toast,save,conferirAppName,paintComposerSend} from '../state.mjs';
import {t,LANGUAGE_EVENT} from '../ui-text.mjs';
import {icon} from '../../icons.mjs';
import {closeTutorPops,fitIndicator} from '../tutor/tutor-header.mjs';
import attachview from '../generated/attachview.core.js';
import attachCore from '../generated/attachments.core.js';
import {MAX_CHAT_PDFS} from './chat-pdf.mjs';
import {isPdfFile} from '../pdf/pdf-drop.mjs';
import {renderChildren,patchTree} from '../view-host.mjs';
import {addAttachmentPreviews,bendList} from './chat-assets.mjs';
import {PIN_IDS,PIN_LIMIT,normalizeComposerPins,toggleComposerPin} from '../composer/composer-pins.mjs';
import {imageFacts} from '../attach-image-facts.mjs';
import {editAttachment,editFacts} from './image-edit.mjs';
import {appendTutorNotebookCards,tutorNotebookCount,onTutorNotebooksChange,onTutorNotebooksPersist,clearTutorNotebooks,restoreTutorNotebooks,tutorNotebooksForSave} from '../tutor/tutor-notebooks.mjs';

/* Bandeja de anexos de imagem do composer (extraído de chat.mjs, #29): estado
   vivo em `S.attachments`, compressão, persistência por conversa, colar e
   soltar. O envio, a captura do Xournal++ e o rascunho continuam no chat. */
const ATTACH_TYPES=new Set(['image/png','image/jpeg','image/webp','image/gif']);
/* Números do núcleo (`core/attachments.bend`), não literais: MAX_ATTACH é a
   contagem por mensagem e MAX_ATTACH_BYTES é o teto de bytes crus do envio
   aplicado já ao anexar — a mesma recusa que o main faria depois, um passo
   antes. (maxImages é Nat: em JS chega como BigInt.) */
export const MAX_ATTACH=Number(attachCore.maxImages()),MAX_ATTACH_BYTES=attachCore.maxRawBytes();
const ATTACH_MAX_EDGE=1568;
/* Devolve o blob reduzido, ou `null` quando não precisa reduzir (GIF, imagem
   pequena, redução que não alivia). Falha de canvas na redução LANÇA
   `image.convertFailed` (#690-2), como os irmãos (`chat-assets`/`chat-quote`):
   `null` silencioso anexava o original grande como se tivesse sido reduzido.
   Sem bitmap (imagem ilegível) não reduz e o original segue para o teto. */
async function prepareAttachment(file){
 const type=file.type||'image/png';
 if(type==='image/gif')return null;
 const bmp=await createImageBitmap(file).catch(()=>null);
 if(!bmp)return null;
 try{
  if(Math.max(bmp.width,bmp.height)<=ATTACH_MAX_EDGE)return null;
  const scale=ATTACH_MAX_EDGE/Math.max(bmp.width,bmp.height);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bmp.width*scale));
  canvas.height=Math.max(1,Math.round(bmp.height*scale));
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error(t('image.convertFailed'));
  if(type==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);}
  ctx.drawImage(bmp,0,0,canvas.width,canvas.height);
  const mime=type==='image/jpeg'?'image/jpeg':(type==='image/webp'?'image/webp':'image/png');
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime));
  if(!blob)throw Error(t('image.convertFailed'));
  return blob.size<file.size?blob:null;
 }finally{bmp.close?.();}
}
function imageFiles(list){return [...(list||[])].filter(file=>file&&ATTACH_TYPES.has(file.type));}
function pdfFiles(list){return [...(list||[])].filter(file=>file&&isPdfFile(file));}
/* A lista de anexos vem de `core/attachview.bend` (a Conversa, aposentada na #50, usava o mesmo
   núcleo); o host resolve os fatos (alt/rótulo/key/handler) e guarda o estado
   vivo — FileReader/compressão, remoção e o `hidden` da caixa. */
const attachmentHandlers={
 RemoveAttachment(e){
  const key=e.currentTarget?.closest?.('.attachment')?.dataset?.key||'';
  if(key.startsWith('pdf-'))S.pdfAttachments=S.pdfAttachments.filter((_item,at)=>at!==Number(key.slice(4)));
  else if(key.startsWith('img-'))S.attachments=S.attachments.filter((_item,at)=>at!==Number(key.slice(4)));
  else return;
  renderAttachments();
  persistTray();
 }
};
function attachmentFacts(){return imageFacts(S.attachments);}
function pdfFacts(){
 return bendList(S.pdfAttachments.map((item,at)=>({
  $:'AttachFile',key:`pdf-${at}`,name:t('chatpdf.chip',{name:item.name,count:item.pages}),
  removeLabel:t('attach.remove',{name:item.name}),removeTitle:'',handler:'RemoveAttachment'
 })));
}
function renderAttachmentItems(box){
  renderChildren(box,attachview.attachmentViews(attachmentFacts(),pdfFacts()),attachmentHandlers);
  /* Cartões de caderno (a página do Ambitus no modo mini): estado e nó em tutor-notebooks.mjs, no fim da bandeja. */
  appendTutorNotebookCards(box);
  addAttachmentPreviews(box,{edit:editTrayImage,facts:key=>editFacts(S.attachments[Number(key.slice(4))]||{})});
}
/* Ajustar na prévia (girar, recortar, realçar) troca a imagem da bandeja:
   é ela que segue com a mensagem. O anexo que saiu no meio (enviado,
   removido) não volta. */
async function editTrayImage(key,op){
 const at=Number(key.slice(4)),item=S.attachments[at];
 if(!item)return null;
 const next=await editAttachment(item,op);
 if(S.attachments[at]!==item)return null;
 S.attachments[at]=next.item;
 renderAttachments();
 persistTray();
 return next.result;
}
function renderAttachments(){
  const box=$('#attachments');
  renderAttachmentItems(box);
  box.hidden=!S.attachments.length&&!S.pdfAttachments.length&&!tutorNotebookCount();
  paintComposerSend();
}
/* Troca de idioma ao vivo: atualiza texto e atributos dos chips no lugar com
   `patchTree`, mantendo os nós vivos (foco atual e retorno de `<dialog>` ao
   fechar Configurações), anexos e rascunho. */
function relabelAttachments(){
  if(!S.attachments.length&&!S.pdfAttachments.length&&!tutorNotebookCount())return;
  const box=$('#attachments');
  if(!box)return;
  const fresh=/** @type {HTMLElement} */ (box.cloneNode(false));
  renderAttachmentItems(fresh);
  patchTree(box,fresh);
}
onTutorNotebooksChange(renderAttachments);
onTutorNotebooksPersist(persistTray);
/* A bandeja sobrevive ao fechamento: as imagens pendentes são guardadas por
   conversa (`desk/pending.cjs`, núcleo `core/pending.bend`) e voltam no boot.
   Quem esvazia a bandeja (enfileirar, enviar, remover) também persiste — o
   arquivo não pode ficar com um anexo que já foi para um item da fila. */
export function persistTray(){
 window.desk.traySave({images:S.attachments,pdfs:S.pdfAttachments,notebooks:tutorNotebooksForSave()}).catch(e=>toast(e.message));
}
/* Lê UMA imagem para a bandeja: reduz se for grande, confere o teto de bytes e vira data URL. Devolve
   o anexo, `null` quando a imagem foi recusada (o aviso já saiu) ou `undefined` quando `stale()` diz que a
   bandeja mudou no meio. A bandeja do chat lateral usa a mesma leitura (`sidechat-attach.mjs`). */
export async function loadImageAttachment(file,stale){
 const name=file.name||'imagem';
 let blob=file,mime=file.type||'image/png';
 /** @type {Blob|null} */ let prepared=null;
 try{prepared=await prepareAttachment(file);}
 catch(e){if(stale())return undefined;toast(/** @type {Error} */ (e)?.message||t('image.convertFailed'));return null;}
 if(stale())return undefined;
 if(prepared){blob=prepared;mime=prepared.type||mime;}
 if(blob.size>MAX_ATTACH_BYTES){toast(t('attach.tooBig',{mb:Math.round(MAX_ATTACH_BYTES/1024/1024),name:file.name||t('attach.imageFallbackName')}));return null;}
 const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();
  reader.onload=()=>resolve(reader.result);
  reader.onerror=()=>reject(reader.error||Error(t('attach.readFailed')));
  reader.readAsDataURL(blob);}).catch(()=>'');
 if(stale())return undefined;
 if(typeof dataUrl!=='string'||!dataUrl.startsWith('data:image/')){toast(t('attach.unreadable'));return null;}
 return {dataUrl,mimeType:mime,name};
}
/* `provenance` marca de onde o anexo veio (captura do Xournal++: horário e
   exercício do momento). O main usa isso para avisar que a captura não é do
   exercício ativo, em vez de deixá-la passar por tentativa de agora. */
export async function addAttachments(list,provenance){
 const gen=S.attachGen;let added=0,imagesAdded=0;
 const images=imageFiles(list),pdfs=pdfFiles(list);
 for(const file of images){
  const item=await loadImageAttachment(file,()=>gen!==S.attachGen);
  if(item===undefined)return 0;
  if(!item)continue;
  if(S.attachments.length>=MAX_ATTACH){toast(t('pdf.attach.max',{max:MAX_ATTACH}));break;}
  S.attachments.push({...item,capturedAt:provenance?.capturedAt,exercise:provenance?.exercise,app:provenance?.app});added++;imagesAdded++;
 }
 for(const file of pdfs){
  if(S.pdfAttachments.length>=MAX_CHAT_PDFS){toast(t('chatpdf.max',{max:MAX_CHAT_PDFS}));break;}
  try{
   const info=await window.desk.attachChatPDF(file);
   if(gen!==S.attachGen)return 0;
   if(!info?.path){toast(t('chatpdf.unreadable',{name:file.name||'PDF'}));continue;}
   if(S.pdfAttachments.some(item=>item.path===info.path))continue;
   if(S.pdfAttachments.length>=MAX_CHAT_PDFS){toast(t('chatpdf.max',{max:MAX_CHAT_PDFS}));break;}
   S.pdfAttachments.push({name:info.name||file.name||'PDF',path:info.path,pages:Math.max(1,Math.trunc(Number(info.pages))||1)});added++;
  }catch(e){if(gen!==S.attachGen)return 0;toast(e.message||t('chatpdf.unreadable',{name:file.name||'PDF'}));}
 }
 if(gen!==S.attachGen)return 0;
 const skipped=[...(list||[])].filter(file=>file&&!images.includes(file)&&!pdfs.includes(file));
 if(skipped.length)toast(t('chatpdf.onlyPdfOrImage'));
 renderAttachments();
 persistTray();
 if(imagesAdded&&S.connected&&!S.supportsImages)toast(t('attach.noVision'));
 return added;
}
export function clearAttachments(items,pdfs){
 const drop=(value,gone)=>value.filter(item=>!gone.includes(item));
 if(items===undefined&&pdfs===undefined){S.attachments=[];S.pdfAttachments=[];}
 else{
  if(items)S.attachments=drop(S.attachments,items);
  if(pdfs)S.pdfAttachments=drop(S.pdfAttachments,pdfs);
 }
 renderAttachments();persistTray();
}
export function resetAttachments(){S.attachGen++;S.attachments=[];S.pdfAttachments=[];clearTutorNotebooks();renderAttachments();}
/* Anexos guardados de uma conversa (o payload `pending` do main): entram na
   bandeja depois do `resetAttachments` do boot/troca — sem regravar. */
export function restoreAttachments(pending){
 const list=(Array.isArray(pending?.attachments)?pending.attachments:[]).map(item=>({
  dataUrl:typeof item?.dataUrl==='string'?item.dataUrl:'',
  mimeType:typeof item?.mimeType==='string'?item.mimeType:'',
  name:typeof item?.name==='string'?item.name:'',
  capturedAt:item?.capturedAt,
  exercise:item?.exercise,
  app:typeof item?.app==='string'?item.app:undefined,
 })).filter(item=>item.dataUrl);
 const pdfs=(Array.isArray(pending?.pdfs)?pending.pdfs:[]).map(item=>({
  name:typeof item?.name==='string'&&item.name?item.name:'PDF',
  path:typeof item?.path==='string'?item.path:'',
  pages:Math.max(1,Math.trunc(Number(item?.pages))||1),
 })).filter(item=>item.path);
 const notebooks=Array.isArray(pending?.notebooks)?pending.notebooks:[];
 if(!list.length&&!pdfs.length&&!notebooks.length)return;
 S.attachGen++;
 S.attachments=list;
 S.pdfAttachments=pdfs;
 restoreTutorNotebooks(notebooks);
}
/* Os listeners entram na mesma posição em que o chat sempre os registrou
   (depois do handler de eventos do composer): o chat chama esta função. */
/* ---------- menu Anexar (#90) ---------- */

/* Anexar deixou de abrir o seletor nativo direto: abre um menu com imagem/PDF,
   foto do celular e a captura do Conferir. Só a fileira fica com quatro
   controles; os três jeitos de anexar continuam a um clique. */
const attachPop=()=>$('#attach-pop');
function attachMenuOpen(){const pop=attachPop();return !!pop&&!pop.hidden;}
function attachItems(){return [...(attachPop()?.querySelectorAll('button[role="menuitem"]')||[])].filter(el=>!el.hidden&&!el.disabled);}
function placeAttachMenu(){
 const pop=attachPop(),button=$('#attach');
 if(!pop||pop.hidden||!button)return;
 const host=pop.offsetParent||pop.parentElement;
 if(!host)return;
 const box=host.getBoundingClientRect(),at=button.getBoundingClientRect();
 pop.style.bottom=`${Math.round(box.bottom-at.top+4)}px`;
 pop.style.left=`${Math.max(8,Math.round(at.left-box.left))}px`;
}
/** @param {{restoreFocus?: boolean}} [options] */
function closeAttachMenu({restoreFocus=false}={}){
 if(!attachMenuOpen())return;
 const hadFocus=attachPop().contains(document.activeElement);
 attachPop().hidden=true;
 $('#attach')?.setAttribute('aria-expanded','false');
 if(restoreFocus&&hadFocus)$('#attach')?.focus();
}
function openAttachMenu(){
 const pop=attachPop();
 if(!pop)return;
 closeTutorPops();
 closeAttachMenu();
 pop.hidden=false;
 $('#attach')?.setAttribute('aria-expanded','true');
 placeAttachMenu();
 attachItems()[0]?.focus();
}
/* ---------- fixos no composer (#99) ---------- */

/* O clique direito no Anexar abre a escolha de fixos; Shift+F10 e a tecla Menu
   fazem o mesmo pelo teclado. Até duas ações saem do menu e ficam na fileira,
   com ícone e nome acessível; o resto continua no menu do clipe. */
const attachPinPop=()=>$('#attach-pin-pop');
function attachPinOpen(){const pop=attachPinPop();return !!pop&&!pop.hidden;}
function attachPinItems(){return [...(attachPinPop()?.querySelectorAll('button[data-pin-action]')||[])].filter(el=>!el.hidden);}
function pinActionFor(id){return document.getElementById(id);}
/** Nome da ação fixável, o mesmo do menu Anexar (também nas Configurações). @param {string} id @returns {string} @example composerPinLabel('check') */
export function composerPinLabel(id){return pinLabel(id);}
function pinLabel(id){
 if(id==='attach-file')return t('composer.attachFile');
 if(id==='phone-photo')return t('phone.button');
 return t('check.label',{app:conferirAppName()});
}
function orderAttachMenu(){
 const pop=attachPop();
 if(!pop)return;
 for(const id of PIN_IDS){
  const el=pinActionFor(id);
  if(el&&el.parentElement===pop)pop.append(el);
 }
}
function paintAttachPinLabels(){
 for(const item of attachPinPop()?.querySelectorAll('button[data-pin-action]')||[]){
  const id=item.dataset.pinAction;
  if(PIN_IDS.some(pin=>pin===id))item.textContent=pinLabel(id);
  /* Ação desligada (config ou recurso ausente) não ocupa vaga de fixo (#99). */
  item.hidden=!!pinActionFor(id)?.hidden&&!normalizeComposerPins(S.composerPins).includes(id);
 }
 paintAttachPinState();
}
function paintAttachPinState(){
 const pins=normalizeComposerPins(S.composerPins);
 for(const item of attachPinItems()){
  const id=item.dataset.pinAction;
  const pinned=pins.includes(id);
  item.setAttribute('aria-checked',String(pinned));
  item.setAttribute('aria-label',t(pinned?'composer.pins.unpin':'composer.pins.pin',{name:pinLabel(id)}));
 }
}
function applyComposerPins(){
 const row=$('#composer-box .composer-actions');
 if(!row)return;
 const pins=normalizeComposerPins(S.composerPins);
 let anchor=$('#attach');
 for(const id of PIN_IDS){
  const node=pinActionFor(id);
  if(!node)continue;
  if(pins.includes(id)){
   anchor?.after(node);
   anchor=node;
   node.dataset.pinned='true';
   node.removeAttribute('role');
  }else{
   node.removeAttribute('data-pinned');
   node.setAttribute('role','menuitem');
   if(node.parentElement!==attachPop())attachPop()?.append(node);
  }
 }
 orderAttachMenu();
 paintAttachPinState();
 fitIndicator();
}
function togglePin(id){
 const result=toggleComposerPin(S.composerPins,id);
 if(result.refused){toast(t('composer.pins.limit',{max:PIN_LIMIT}));return;}
 if(!result.changed)return;
 S.composerPins=result.pins;
 applyComposerPins();
 save(true);
}
function placeAttachPinMenu(){
 const pop=attachPinPop(),button=$('#attach');
 if(!pop||pop.hidden||!button)return;
 const host=pop.offsetParent||pop.parentElement;
 if(!host)return;
 const box=host.getBoundingClientRect(),at=button.getBoundingClientRect();
 pop.style.bottom=`${Math.round(box.bottom-at.top+4)}px`;
 pop.style.left=`${Math.max(8,Math.round(at.left-box.left))}px`;
}
/** @param {{restoreFocus?: boolean}} [options] */
function closeAttachPinMenu({restoreFocus=false}={}){
 if(!attachPinOpen())return;
 const hadFocus=attachPinPop().contains(document.activeElement);
 attachPinPop().hidden=true;
 $('#attach')?.setAttribute('aria-expanded','false');
 if(restoreFocus&&hadFocus)$('#attach')?.focus();
}
function openAttachPinMenu(){
 const pop=attachPinPop();
 if(!pop)return;
 closeTutorPops();
 closeAttachMenu();
 paintAttachPinLabels();
 pop.hidden=false;
 $('#attach')?.setAttribute('aria-expanded','true');
 placeAttachPinMenu();
 attachPinItems()[0]?.focus();
}
function paintAttachLabels(){
 const file=$('#attach-file');
 if(file){
  file.innerHTML=`${icon('image')} <span>${t('composer.attachFile')}</span>`;
  file.setAttribute('aria-label',t('composer.attachFile'));
  file.title=t('composer.attachFile');
 }
}
function initAttachMenu(){
 $('#attach')?.addEventListener('click',()=>{
  closeAttachPinMenu();
  if(attachMenuOpen())closeAttachMenu({restoreFocus:true});else openAttachMenu();
 });
 $('#attach')?.addEventListener('contextmenu',event=>{
  event.preventDefault();
  if(attachPinOpen())closeAttachPinMenu({restoreFocus:true});else openAttachPinMenu();
 });
 $('#attach')?.addEventListener('keydown',event=>{
  if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){event.preventDefault();openAttachPinMenu();return;}
  if(event.key==='ArrowDown'){event.preventDefault();openAttachMenu();}
 });
 $('#attach-file')?.addEventListener('click',()=>{closeAttachMenu();$('#attach-input')?.click();});
 /* A captura do Conferir e a Foto do celular fecham o menu antes de agir. */
 $('#check')?.addEventListener('click',()=>closeAttachMenu());
 $('#phone-photo')?.addEventListener('click',()=>closeAttachMenu());
 attachPop()?.addEventListener('keydown',event=>{
  const items=attachItems();
  if(!items.length)return;
  const at=items.indexOf(document.activeElement);
  if(event.key==='Escape'){event.preventDefault();closeAttachMenu({restoreFocus:true});return;}
  if(event.key==='Tab'){closeAttachMenu();return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  event.preventDefault();
  const next=event.key==='Home'?0:event.key==='End'?items.length-1:(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
  items[next]?.focus();
 });
 attachPinPop()?.addEventListener('click',event=>{
  const item=event.target?.closest?.('[data-pin-action]');
  if(item)togglePin(item.dataset.pinAction);
 });
 attachPinPop()?.addEventListener('keydown',event=>{
  const items=attachPinItems();
  if(!items.length)return;
  const at=items.indexOf(document.activeElement);
  if(event.key==='Escape'){event.preventDefault();closeAttachPinMenu({restoreFocus:true});return;}
  if(event.key==='Tab'){closeAttachPinMenu();return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  event.preventDefault();
  const next=event.key==='Home'?0:event.key==='End'?items.length-1:(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
  items[next]?.focus();
 });
 document.addEventListener('click',event=>{
  if(!attachMenuOpen())return;
  if(/** @type {HTMLElement} */ (event.target)?.closest?.('#attach-pop, #attach'))return;
  closeAttachMenu();
 });
 document.addEventListener('click',event=>{
  if(!attachPinOpen())return;
  if(/** @type {HTMLElement} */ (event.target)?.closest?.('#attach-pin-pop, #attach'))return;
  closeAttachPinMenu();
 });
 window.addEventListener('resize',()=>{if(attachMenuOpen())placeAttachMenu();if(attachPinOpen())placeAttachPinMenu();});
 window.addEventListener(LANGUAGE_EVENT,()=>{paintAttachLabels();paintAttachPinLabels();relabelAttachments();});
 paintAttachLabels();
}

export function installAttachmentListeners(){
 window.addEventListener('desk-composer-pins',applyComposerPins);
 initAttachMenu();
 $('#attach-input').onchange=()=>{addAttachments($('#attach-input').files);$('#attach-input').value='';};
 document.addEventListener('paste',e=>{
  /* Colar durante a resposta entra na bandeja como o texto digitado: o envio
     com o tutor ocupado enfileira (followUp) pelo caminho do texto, levando o
     anexo no item da fila. */
  const files=[...(e.clipboardData?.items||[])].filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);
  if(files.length){e.preventDefault();addAttachments(files);}
 });
 document.addEventListener('dragover',e=>{if([...(e.dataTransfer?.types||[])].includes('Files'))e.preventDefault();});
 document.addEventListener('drop',e=>{if([...(e.dataTransfer?.types||[])].includes('Files'))e.preventDefault();});
 const chatEl=$('#chat');
 chatEl.addEventListener('dragover',e=>{if([...(e.dataTransfer?.types||[])].includes('Files')){e.preventDefault();chatEl.classList.add('dropping');}});
 chatEl.addEventListener('dragleave',e=>{if(!chatEl.contains(e.relatedTarget))chatEl.classList.remove('dropping');});
 chatEl.addEventListener('drop',e=>{chatEl.classList.remove('dropping');const files=[...(e.dataTransfer?.files||[])];if(files.length){e.preventDefault();addAttachments(files);}});
}
