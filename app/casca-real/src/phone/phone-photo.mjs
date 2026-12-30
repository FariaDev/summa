// @ts-check
import {$,S,toast} from '../state.mjs';
import {t} from '../ui-text.mjs';
import {icon} from '../../icons.mjs';
import {addAttachments,MAX_ATTACH} from '../chat/chat-attachments.mjs';
import {photoInView} from '../chat/photo-in-view.mjs';
import {subjectOf} from '../subject.mjs';
import {closeTutorPops} from '../tutor/tutor-header.mjs';
import {orientationSize,orientationMatrix} from './phone-orientation.mjs';
import {createPhoneQueue} from './phone-queue.mjs';

/* Foto do celular (#36), no renderer: o item do menu Anexar, o diálogo com o QR
   code e a entrada das fotos na bandeja de anexos.

   Abrir o diálogo liga o servidor (`phoneStart`) e fechar não o desliga: as
   fotos seguem chegando. Quem desliga é o Parar, 2 horas sem uso, a troca de
   rede ou o fim do app. Enquanto está de pé, a linha `#phone-live` da lateral e
   o ponto no clipe dizem, e a linha reabre o diálogo.

   Cada foto chega sem EXIF e com a rotação à parte (`phone-host.cjs`); aqui ela
   é desenhada já em pé, no máximo com `MAX_EDGE` de lado, e entregue a
   `addAttachments`, que persiste por conversa e nunca envia. A que já vem em pé
   e no tamanho certo, como a página do celular manda, segue com os bytes que
   chegaram: comprimir de novo borraria a letra miúda. Ela entra
   na conversa que está aberta quando chega. Com a bandeja cheia ela espera lugar
   nessa mesma conversa (o celular já disse "enviada"), sem ir para outra. */

/* Acima do lado da bandeja (1568) de propósito: a página inteira do caderno cabe na foto, e a letra
   miúda e o lápis só se leem com mais pontos. É o maior lado que o OpenCode entrega sem reduzir, e o
   mesmo `LADO_ENVIO` da página do celular (`src-tauri/src/phone/revisao.js`). */
const MAX_EDGE=2000;
const ISOLATION_MS=30000;
const QR_QUIET=4;

/** @type {{status: any, isolation: ReturnType<typeof setTimeout>|null, starting: boolean}} */
const phone={status:null,isolation:null,starting:false};
/** Região só para leitor de tela. @type {HTMLElement|null} */
let said=null;

/** @returns {HTMLDialogElement} */
const dialog=()=>/** @type {HTMLDialogElement} */ (/** @type {unknown} */ ($('#phone-pop')));
const isOpen=()=>dialog().open;

/* ---------- QR ---------- */

/** SVG do QR code (preto no branco nos dois temas: o leitor do celular precisa do contraste). */
function paintQr(qr){
 const box=$('#phone-qr');
 box.replaceChildren();
 if(!qr)return;
 const side=qr.size+2*QR_QUIET;
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox',`0 0 ${side} ${side}`);
 svg.setAttribute('shape-rendering','crispEdges');
 svg.setAttribute('aria-hidden','true');
 const back=document.createElementNS(ns,'rect');
 back.setAttribute('width',String(side));back.setAttribute('height',String(side));back.setAttribute('fill','#fff');
 let d='';
 qr.rows.forEach((row,y)=>{for(let x=0;x<row.length;x++)if(row[x]==='1')d+=`M${x+QR_QUIET} ${y+QR_QUIET}h1v1h-1z`;});
 const path=document.createElementNS(ns,'path');
 path.setAttribute('d',d);path.setAttribute('fill','#000');
 svg.append(back,path);
 box.append(svg);
}

/* ---------- estado ---------- */

const isLive=(status=phone.status)=>status?.state==='waiting'||status?.state==='received';

function stateText(status){
 if(phone.starting||!status)return t('phone.state.starting');
 if(status.state==='received')return t('phone.state.received',{count:status.count});
 if(status.state==='waiting')return t(status.seen?'phone.state.seen':'phone.state.waiting');
 if(status.state==='expired')return t('phone.state.expired');
 if(status.state==='error')return t('phone.state.error');
 return t('phone.state.stopped');
}

function paintNetworks(status){
 const select=$('#phone-network');
 const list=status?.candidates||[];
 $('#phone-network-field').hidden=list.length<2;
 select.replaceChildren(...list.map(item=>{
  const option=document.createElement('option');
  option.value=item.address;option.textContent=`${item.name} · ${item.address}`;
  option.selected=item.address===status.address;
  return option;
 }));
}

function paint(){
 const status=phone.status,live=isLive(status);
 $('#phone-state').textContent=stateText(status);
 paintQr(live?status.qr:null);
 $('#phone-qr').hidden=!live;
 $('#phone-address-row').hidden=!live;
 $('#phone-address').textContent=live?status.short||status.url:'';
 const code=live&&status.code?`${status.code.slice(0,3)} ${status.code.slice(3)}`:'';
 $('#phone-code').textContent=code?t(status.locked?'phone.codeLocked':'phone.code',{code}):'';
 $('#phone-code').hidden=!code;
 paintNetworks(status);
 $('#phone-restart').hidden=live||phone.starting;
 $('#phone-hint').hidden=!(live&&!status.seen&&status.isolated);
 for(const id of ['#phone-keep','#phone-stop','#phone-renew'])$(id).hidden=!live;
 paintLive(live);
}

/* O aviso de que o servidor está de pé: a linha da lateral e o ponto no clipe. */
function paintLive(live){
 const waiting=held.size(),heldText=waiting?t('phone.held',{count:waiting}):'';
 $('#phone-held').textContent=heldText;$('#phone-held').hidden=!waiting;
 const row=$('#phone-live'),label=document.createElement('span'),count=document.createElement('span');
 row.hidden=!live&&!waiting;
 label.textContent=t(live?'phone.live':'phone.button');
 count.className='phone-live-count';count.textContent=waiting?String(waiting):'';
 row.innerHTML=icon('phone');row.append(label,count);
 row.classList.toggle('on',live);
 const title=[live?t('phone.liveTitle'):'',heldText].filter(Boolean).join(' ');
 row.title=title;row.setAttribute('aria-label',`${label.textContent}. ${title}`);
 $('#attach').classList.toggle('phone-on',live);
 $('#phone-photo').classList.toggle('phone-on',live);
}

/* Sem nenhum celular em 30 s, a rede pode estar isolando os aparelhos (eduroam). */
function armIsolationHint(){
 clearTimeout(phone.isolation);
 phone.isolation=setTimeout(()=>{if(phone.status&&!phone.status.seen){phone.status={...phone.status,isolated:true};paint();}},ISOLATION_MS);
}

/* O celular mostra no alto o nome e a cor da matéria aberta, e só isso. */
let told='';
function tellSubject(){
 if(!isLive()&&!phone.starting)return;
 const course=S.appConfig?.courses?.find(entry=>entry.id===S.currentCourseId);
 const {figure,tones}=subjectOf(course),own=S.currentAccent!=='graphite';
 const subject=course&&course.kind!=='free'?{name:String(course.name||''),figure:own?figure:'',light:own&&tones?.light||'',dark:own&&tones?.dark||'',fill:own&&tones?.fill||''}:null;
 const key=JSON.stringify(subject);
 if(key===told)return;
 told=key;
 window.desk.phoneSubject?.(subject)?.catch(()=>{told='';});
}

async function start(address){
 phone.starting=true;phone.status=null;paint();tellSubject();
 try{phone.status=await window.desk.phoneStart(address?{address}:{});}
 catch(error){phone.status={state:'error',candidates:[]};toast(error.message);}
 finally{phone.starting=false;}
 armIsolationHint();
 paint();
}

function stop(){
 clearTimeout(phone.isolation);
 window.desk.phoneStop().then(status=>{phone.status=status;paint();}).catch(error=>toast(error.message));
}

/* ---------- diálogo ---------- */

/** Abre o diálogo; o servidor que já está de pé segue com o mesmo código. */
export function openPhonePop(){
 if(isOpen())return;
 closeTutorPops();
 dialog().showModal();
 if(isLive()||phone.starting)paint();else start('');
}

/** Fecha o diálogo; o servidor segue ligado. */
export function closePhonePop(){
 if(isOpen())dialog().close();
}

/* ---------- foto → bandeja ---------- */

/** A foto em pé, no máximo com `MAX_EDGE`; a que já está assim não é comprimida de novo. PNG segue PNG (texto nítido); o resto vira JPEG. */
async function uprightFile(photo){
 const blob=new Blob([photo.bytes],{type:photo.mimeType});
 const bitmap=await createImageBitmap(blob);
 try{
  const upright=orientationSize(photo.orientation,bitmap.width,bitmap.height);
  const scale=Math.min(1,MAX_EDGE/Math.max(upright.width,upright.height));
  const named=(data,type)=>new File([data],`${photo.name}.${type==='image/png'?'png':'jpg'}`,{type});
  if(scale===1&&photo.orientation===1&&['image/jpeg','image/png'].includes(photo.mimeType))return named(blob,photo.mimeType);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(upright.width*scale));
  canvas.height=Math.max(1,Math.round(upright.height*scale));
  const ctx=canvas.getContext('2d');
  const type=photo.mimeType==='image/png'?'image/png':'image/jpeg';
  if(type==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);}
  ctx.scale(scale,scale);
  ctx.transform(...orientationMatrix(photo.orientation,bitmap.width,bitmap.height));
  ctx.drawImage(bitmap,0,0);
  const out=await new Promise(resolve=>canvas.toBlob(resolve,type,0.9));
  if(!out)throw Error(t('phone.unreadable'));
  return named(out,type);
 }finally{bitmap.close?.();}
}

const hasRoom=()=>S.attachments.length<MAX_ATTACH;

/** @returns {Promise<boolean>} `false` devolve a foto à fila: a conversa mudou no meio ou a bandeja encheu */
async function attachPhoto(entry){
 if(!entry.file){
  try{entry.file=await uprightFile(entry.photo);entry.photo=null;}catch{toast(t('phone.unreadable'));return true;}
 }
 if(!canAttach(entry))return false;
 const gen=S.attachGen,added=await addAttachments([entry.file],undefined,MAX_EDGE);
 /* Com o diálogo aberto o toast ficaria atrás dele; ali o `#phone-state` já confirma ("N fotos recebidas"). */
 if(added&&!isOpen()){
  /* À vista na bandeja, o aviso por escrito fica só para o leitor de tela. */
  if(photoInView({tray:'#attachments',src:S.attachments.at(-1)?.dataUrl}))said?.replaceChildren(t('phone.attached'));
  else toast(t('phone.attached'));
 }
 return added>0||(gen===S.attachGen&&hasRoom());
}

const settled=()=>!S.switching&&!S.trayMoving;
/* No meio de uma troca a foto ainda não tem conversa: fica com a que abrir. */
function canAttach(entry){
 if(!settled())return false;
 entry.session??=S.currentSession;
 return entry.session===S.currentSession&&hasRoom();
}
/* Uma foto de cada vez, na ordem de chegada. */
const held=createPhoneQueue({run:attachPhoto,canRun:canAttach,changed:()=>paintLive(isLive())});

function onPhoneEvent(event){
 if(event?.status){
  const isolated=!!phone.status?.isolated&&!event.status.seen;
  const was=isLive();
  phone.status={...event.status,isolated};
  if(was&&!isLive()&&!isOpen()&&!phone.starting){
   if(event.status.state==='error')toast(t('phone.lost'));
   else if(event.status.state==='expired')toast(t('phone.expiredToast'));
  }
  if(event.status.seen)clearTimeout(phone.isolation);
  paint();
 }
 if(event?.photo){
  if(!hasRoom()&&!isOpen())toast(t('phone.heldToast',{max:MAX_ATTACH}));
  held.push({photo:event.photo,file:null,session:settled()?S.currentSession:null});
 }
}

/* ---------- ligação ---------- */

function paintLabels(){
 const button=$('#phone-photo');
 button.innerHTML=`${icon('phone')} <span>${t('phone.button')}</span>`;
 button.setAttribute('aria-label',t('phone.button'));
 paint();
}

export function initPhonePhoto(languageEvent){
 if(!window.desk?.phoneStart)return;
 $('#phone-photo').hidden=false;
 said=document.createElement('p');said.className='sr-only';said.setAttribute('role','status');document.body.append(said);
 paintLabels();
 window.addEventListener(languageEvent,paintLabels);
 $('#phone-photo').onclick=openPhonePop;
 $('#phone-live').onclick=openPhonePop;
 $('#phone-close').onclick=closePhonePop;
 $('#phone-stop').onclick=stop;
 $('#phone-renew').onclick=()=>start(phone.status?.address||'');
 dialog().addEventListener('close',()=>$('#prompt')?.focus());
 $('#phone-restart').onclick=()=>start($('#phone-network').value);
 $('#phone-network').onchange=()=>start($('#phone-network').value);
 window.desk.onPhoneEvent(onPhoneEvent);
 window.addEventListener('desk-tray-changed',()=>held.release());
 for(const change of ['desk-courses-painted','desk-workspace'])window.addEventListener(change,tellSubject);
 if(typeof MutationObserver==='function')new MutationObserver(tellSubject).observe(document.documentElement,{attributes:true,attributeFilter:['data-accent']});
}
