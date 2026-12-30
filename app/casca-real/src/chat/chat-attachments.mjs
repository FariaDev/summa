// @ts-check
import {joinMenu} from '../menu-join.mjs';
import {$,S,toast,save,paintComposerSend} from '../state.mjs';
import {t,LANGUAGE_EVENT} from '../ui-text.mjs';
import {icon} from '../../icons.mjs';
import {closeTutorPops} from '../tutor/tutor-header.mjs';
import {askTool,canAskTool} from '../composer/mentions.mjs';
import {openConferirWindows} from '../conferir.mjs';
import {platformKeyText} from '../platform-key-text.mjs';
import attachview from '../generated/attachview.core.js';
import attachCore from '../generated/attachments.core.js';
import {MAX_CHAT_PDFS} from './chat-pdf.mjs';
import {isPdfFile} from '../pdf/pdf-drop.mjs';
import {pastedImages,hidesPaste,readHiddenPaste} from '../paste-image.mjs';
import {renderChildren,patchTree} from '../view-host.mjs';
import {addAttachmentPreviews,bendList} from './chat-assets.mjs';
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
async function prepareAttachment(file,maxEdge){
 const type=file.type||'image/png';
 if(type==='image/gif')return null;
 const bmp=await createImageBitmap(file).catch(()=>null);
 if(!bmp)return null;
 try{
  if(Math.max(bmp.width,bmp.height)<=maxEdge)return null;
  const scale=maxEdge/Math.max(bmp.width,bmp.height);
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
  window.dispatchEvent(new Event('desk-tray-changed'));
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
export async function loadImageAttachment(file,stale,maxEdge=ATTACH_MAX_EDGE){
 const name=file.name||'imagem';
 let blob=file,mime=file.type||'image/png';
 /** @type {Blob|null} */ let prepared;
 try{prepared=await prepareAttachment(file,maxEdge);}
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
   exercício ativo, em vez de deixá-la passar por tentativa de agora. `maxEdge` é o maior lado das
   imagens; a foto do celular pede um maior. */
export async function addAttachments(list,provenance,maxEdge=ATTACH_MAX_EDGE){
 const gen=S.attachGen;let added=0,imagesAdded=0;
 const images=imageFiles(list),pdfs=pdfFiles(list);
 for(const file of images){
  const item=await loadImageAttachment(file,()=>gen!==S.attachGen,maxEdge);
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
/* Entre o host trocar de conversa e a tela receber a bandeja dela, nada entra:
   a imagem iria para a bandeja que está saindo e seria gravada na conversa nova. */
export function holdTray(moving){
 S.trayMoving=moving;
 if(moving)S.attachGen++;
 else window.dispatchEvent(new Event('desk-tray-changed'));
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

/* O + junta o que entra na mensagem (imagem, PDF, foto do celular), o que
   se pede ao tutor, a calculadora e a escolha da janela do Conferir. O Conferir em si fica à
   vista, na fileira. */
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
 /* A borda é a da caixa de mensagem, não a do +. */
 pop.style.left=`${Math.max(8,Math.round((button.closest('#composer-box')??button).getBoundingClientRect().left-box.left))}px`;
 joinMenu(button,pop);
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
 $('#ask-graph').hidden=!canAskTool('geogebra');
 $('#ask-activity').hidden=!canAskTool('atividade');
 $('#check-window').hidden=!!$('#check')?.hidden;
 const noTools=$('#check-window').hidden&&!!$('#calc-open')?.hidden;
 for(const id of ['#attach-tools-sep','#attach-tools-label'])$(id)?.toggleAttribute('hidden',noTools);
 pop.hidden=false;
 $('#attach')?.setAttribute('aria-expanded','true');
 placeAttachMenu();
 attachItems()[0]?.focus();
}
/* [id, ícone, chave do texto, atalho] na ordem do menu; a foto do celular é do `phone-photo.mjs`. */
const ATTACH_ITEMS=[
 ['attach-file','image','composer.attachFile','⌘V'],
 ['ask-pdf','filePen','composer.ask.pdf',''],
 ['ask-graph','graph','composer.ask.graph',''],
 ['ask-activity','pencil','composer.ask.activity',''],
 ['check-window','scan','composer.checkWindow','']
];
function paintAttachLabels(){
 for(const [id,glyph,key,kbd] of ATTACH_ITEMS){
  const item=$(`#${id}`);if(!item)continue;
  const label=t(key);
  item.innerHTML=`${icon(glyph)} <span>${label}</span>${kbd?`<kbd>${platformKeyText(kbd)}</kbd>`:''}`;
  item.setAttribute('aria-label',label);
 }
}
function initAttachMenu(){
 $('#attach')?.addEventListener('click',()=>{
  if(attachMenuOpen())closeAttachMenu({restoreFocus:true});else openAttachMenu();
 });
 $('#attach')?.addEventListener('keydown',event=>{
  if(event.key==='ArrowDown'){event.preventDefault();openAttachMenu();}
 });
 $('#attach-file')?.addEventListener('click',()=>{closeAttachMenu();$('#attach-input')?.click();});
 /* A captura do Conferir e a Foto do celular fecham o menu antes de agir. */
 $('#check')?.addEventListener('click',()=>closeAttachMenu());
 $('#ask-pdf')?.addEventListener('click',()=>{closeAttachMenu();window.dispatchEvent(new Event('desk-ask-pdf'));});
 $('#ask-graph')?.addEventListener('click',()=>{closeAttachMenu();askTool('geogebra');});
 $('#ask-activity')?.addEventListener('click',()=>{closeAttachMenu();askTool('atividade');});
 $('#check-window')?.addEventListener('click',()=>{closeAttachMenu();openConferirWindows().catch(error=>toast(error.message));});
 $('#phone-photo')?.addEventListener('click',()=>closeAttachMenu());
 $('#calc-open')?.addEventListener('click',()=>closeAttachMenu());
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
 document.addEventListener('click',event=>{
  if(!attachMenuOpen())return;
  if(/** @type {HTMLElement} */ (event.target)?.closest?.('#attach-pop, #attach'))return;
  closeAttachMenu();
 });
 window.addEventListener('resize',()=>{if(attachMenuOpen())placeAttachMenu();});
 window.addEventListener(LANGUAGE_EVENT,()=>{paintAttachLabels();relabelAttachments();});
 paintAttachLabels();
}

export function installAttachmentListeners(){
 initAttachMenu();
 $('#attach-input').onchange=()=>{addAttachments($('#attach-input').files);$('#attach-input').value='';};
 document.addEventListener('paste',e=>{
  /* Colar durante a resposta entra na bandeja como o texto digitado: o envio
     com o tutor ocupado enfileira (followUp) pelo caminho do texto, levando o
     anexo no item da fila. */
  const files=pastedImages(e.clipboardData);
  if(files.length){e.preventDefault();addAttachments(files);return;}
  if(!hidesPaste(e.clipboardData))return;
  const gen=S.attachGen,field=/** @type {any} */ (/** @type {HTMLElement} */ (e.target)?.closest?.('summa-composer'));
  readHiddenPaste().then(({text,files:found})=>{
   if(gen!==S.attachGen)return;
   if(text)field?.insertText(text);
   else if(found.length)addAttachments(found);
  });
 });
 document.addEventListener('dragover',e=>{if([...(e.dataTransfer?.types||[])].includes('Files'))e.preventDefault();});
 document.addEventListener('drop',e=>{if([...(e.dataTransfer?.types||[])].includes('Files'))e.preventDefault();});
 const chatEl=$('#chat');
 chatEl.addEventListener('dragover',e=>{if([...(e.dataTransfer?.types||[])].includes('Files')){e.preventDefault();chatEl.classList.add('dropping');}});
 chatEl.addEventListener('dragleave',e=>{if(!chatEl.contains(e.relatedTarget))chatEl.classList.remove('dropping');});
 chatEl.addEventListener('drop',e=>{chatEl.classList.remove('dropping');const files=[...(e.dataTransfer?.files||[])];if(files.length){e.preventDefault();addAttachments(files);}});
}
