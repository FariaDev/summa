// @ts-check
import {diskErrorText} from './disk-error.mjs';
import {$,S,announceLink} from './state.mjs';
import {build} from './view-host.mjs';
import {applyAttrs,applyView} from './live-view.mjs';
import toastCore from './generated/toastview.core.js';
import statusCore from './generated/statusview.core.js';
import tutorHeaderCore from './generated/tutorheader.core.js';
import {t,text as translate} from './ui-text.mjs';

/* Fila de toasts, ponto de estado e faixa de atividade (#722: saíram de
   state.mjs, que reexporta o bloco). O import de volta de state.mjs só é
   lido dentro das funções, então o ciclo não pesa (como context-meter). */
/* Fila de toasts e faixa de atividade desenhadas pelo núcleo provado
   (`core/toastview.bend` → `toastview.core.js`). O host mantém os elementos
   vivos e os timers: a saída é uma transição no nó que já está no DOM, e
   recriá-lo cortaria a animação e o `transitionend`. */
const toastQueue=[];

function toastNode(item){return toastCore.toastItem(toastItemFact(item));}
/* Um aviso por vez: quem decide é `toastPush` (núcleo). O host só aplica o
   resultado — o aviso que estava na tela sai na hora (repetido ou não) e o
   tempo conta a partir do novo. */
export function toast(text){
 if(!text||text==='stopped')return;
 const box=$('#toast');if(!box)return;
 const asList=toastQueue.reduceRight((tail,it)=>({$:'Con',head:toastItemFact(it),tail}),{$:'Nil'});
 const next=toastCore.toastPush(asList,translate(diskErrorText(text)));
 for(const old of toastQueue.splice(0)){clearTimeout(old.timer);old.el.remove();}
 const item={text:next.head.text,closing:next.head.closing};
 toastQueue.push(item);
 const el=item.el=build(toastNode(item));
 box.append(el);
 raiseToast(box);
 const remove=()=>{clearTimeout(item.timer);el.remove();const at=toastQueue.indexOf(item);if(at>=0)toastQueue.splice(at,1);if(!box.childElementCount)lowerToast(box);};
 el.addEventListener('transitionend',remove,{once:true});
 item.timer=setTimeout(()=>{
  item.closing=true;
  applyAttrs(el,toastNode(item));
  item.timer=setTimeout(remove,600);
 },3200);
}
function toastItemFact(item){return{$:'Toast',text:item.text,closing:item.closing};}
/* Nenhum aviso atrás de diálogo aberto (#42): o `#toast` é um popover manual e
   vai para o topo da camada superior a cada aviso — mostrar de novo o põe
   acima de um `<dialog>` modal aberto depois dele. Sem aviso, sai da camada. */
function raiseToast(box){
 box.toggleAttribute?.('data-over-dialog',!!document.querySelector('dialog[open]'));
 if(typeof box.showPopover!=='function')return;
 try{if(box.matches(':popover-open'))box.hidePopover();box.showPopover();}catch{}
}
function lowerToast(box){
 try{if(box.matches?.(':popover-open'))box.hidePopover();}catch{}
}
/* Diálogo aberto com um aviso já na tela: o aviso volta para cima dele. */
if(typeof MutationObserver==='function'&&typeof document!=='undefined'){
 new MutationObserver(records=>{
  if(!records.some(r=>/** @type {HTMLDialogElement} */ (r.target)?.tagName==='DIALOG'&&/** @type {HTMLDialogElement} */ (r.target).open))return;
  const box=$('#toast');
  if(box?.childElementCount)raiseToast(box);
 }).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['open']});
}
/* O ponto de conexão é árvore do núcleo (`core/statusview.bend` → `statusDot`):
   classe, `data-tip` e `aria-label` vêm dos fatos. O elemento do index.html
   continua o mesmo (o tooltip delega por identidade) e o `title` que o
   tooltip.mjs devolve ao sair do hover não sobrevive à troca de estado. */
function connStateOf(state){
 if(state==='connecting')return{$:'ConnConnecting'};
 if(state==='online')return{$:'ConnOnline'};
 if(state==='error')return{$:'ConnError'};
 return{$:'ConnOff'};
}
/* Sem rótulo, o texto de ligado × desligado vem do núcleo (`tutorheader`
   → `linkLabel`); o host só passa o que é dele ("Chamando o tutor", "Tutor sem
   resposta"). O núcleo `statusview` é compartilhado com a Conversa e cairia em
   "Tutor desconectado" — por isso o rótulo nunca chega vazio. */
export function connectionState(state,label,reason){
 const dot=$('#status-dot');if(!dot)return;
 const text=String(label||tutorHeaderCore.linkLabel(state==='online'));
 applyAttrs(dot,statusCore.statusDot(connStateOf(state),text),['class','hidden','data-tip','title']);
 /* O ponto mora dentro do indicador de modelo e esforço: o estado e o rótulo
    seguem para ele pelo evento (o `connect()` e a saúde passam por aqui). */
 S.link={state:String(state||''),label:text,reason:state==='error'?String(reason||''):''};
 announceLink();
}
export function activity(text){
 const box=$('#activity');if(!box)return;
 const shown=translate(String(text||''));
 /* "Pensando…" já está no fim da conversa: aqui ela fica só para o leitor de tela. */
 box.toggleAttribute?.('data-quiet',shown===t('tutor.thinking')&&!!$('#messages')?.querySelector('.turn-wait'));
 applyView(box,toastCore.activityView(shown));
}
/* Passo ao vivo no lugar da linha simples: ponto pulsante + rótulo curto. */
export function activityLive(text){const box=$('#activity');box?.removeAttribute?.('data-quiet');if(box)applyView(box,toastCore.activityLiveView(translate(String(text||''))));}
