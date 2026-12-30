// @ts-check
import {joinMenu} from '../menu-join.mjs';
import {$,S,labelBtn,paintSessionTitle,refreshModelCatalog} from '../state.mjs';
import {visibleEngines} from '../visible-engines-ui.mjs';
import {icon} from '../../icons.mjs';
import {build,renderChildren} from '../view-host.mjs';
import {isChatFull,toggleChatFull} from '../chat/chat-full.mjs';
import {miniMenuItem,toggleMiniMode} from '../mini-mode.mjs';
import {resetModelSearch} from '../model-picker-ui.mjs';
import {wireModelChipToggle} from '../model-picker-surface.mjs';
import core from '../generated/tutorheader.core.js';
import boxCore from '../generated/composerbox.core.js';
import {t,text as translate,LANGUAGE_EVENT} from '../ui-text.mjs';
import {engineReady} from '../engine-facts.mjs';
import {initContextDock,openContextDock,closeContextDock,updateContextDock,syncContextDock} from '../context-dock.mjs';
import {createNewSessionMenu} from '../new-session-menu.mjs';
import {initSessionSwitcher,resetSessionSearch} from './session-switcher.mjs';
import {initOfflineState,onOfflineChange,syncOfflineLive} from '../offline-state.mjs';
import {paintModelIndicator} from '../model-chip.mjs';
import {platformKeyText} from '../platform-key-text.mjs';

/* ---------------------------------------------------------------------------
   Cabeçalho do tutor (tickets #13, #14 e #42). Uma linha de --bar: título da
   sessão (abre a lista da matéria), botão do chat lateral, sessão nova e mais
   opções. O indicador de modelo e esforço (com o ponto de conexão; abre o
   popover onde se trocam) mora na fileira da caixa de mensagem, à esquerda do
   Enviar — a ordem e o degrau em caixa estreita vêm do `composerbox`.

   O núcleo (`core/tutorheader.bend` → `tutorheader.core.js`) decide os itens
   dos dois menus; este módulo só aplica a árvore, liga os cliques e cuida do
   que é fato de host: abrir/fechar os popovers, o foco, e espelhar o estado
   vivo (medidor de contexto, interruptor da compactação, chat lateral).

   Não há estado novo: o título vem de `S.sessions`/`S.currentSession`
   (`state.mjs#paintSessionTitle`), o chat lateral é o `supportState` de
   `support.mjs`, a compactação automática é o `#auto-compact` do estado e o
   indicador lê `S.link` (estado e rótulo do ponto) e `S.choice` (modelo e
   esforço em uso) — o texto sai do núcleo (`indicator`/`popNote`). Modelo e
   Esforço são os `<select>` vivos do estado, dentro do popover.
   --------------------------------------------------------------------------- */

const POPS=[
 {pop:'#conversations-pop',trigger:'#session-title',center:true},
 {pop:'#model-pop',trigger:'#model-indicator',anchor:true},
 {pop:'#new-session-pop',trigger:'#new-session'},
 {pop:'#chat-more-pop',trigger:'#chat-more'},
 {pop:'#attach-pop',trigger:'#attach'}
];
const MENUS=['#new-session-pop','#chat-more-pop'];

/* Andaime `data-icon`: o núcleo diz o nome do ícone; o SVG é do host. O rótulo
   entra como texto (nó), nunca por innerHTML, como em header-tabs.mjs: hoje os
   rótulos são do catálogo, mas um nome de fora não pode virar marcação. */
function iconize(root){
 for(const el of root.querySelectorAll('[data-icon]')){
  const name=el.dataset.icon,label=el.textContent;
  el.removeAttribute('data-icon');
  el.innerHTML=icon(name);
  if(label){const text=document.createElement('span');text.textContent=label;el.append(' ',text);}
 }
}

let host=null;
let listing=false;

function isOpen(selector){const el=$(selector);return !!el&&!el.hidden;}

export function closeTutorPops({restoreFocus=false}={}){
 let focusTarget=null;
 for(const {pop,trigger} of POPS){
  const el=$(pop),button=$(trigger);
  if(!el||el.hidden)continue;
  if(el.contains(document.activeElement))focusTarget=button;
  el.hidden=true;
  button?.setAttribute('aria-expanded','false');
 }
 if(restoreFocus&&focusTarget)focusTarget.focus();
}
/* O painel Contexto é no fluxo: clique fora não fecha (Esc, × e o botão fecham). */
function tutorPopOpen(){return POPS.some(({pop})=>isOpen(pop));}
function openPop(selector){
 const entry=POPS.find(item=>item.pop===selector);
 if(!entry)return;
 for(const other of POPS)if(other!==entry){
  const el=$(other.pop);
  if(el&&!el.hidden){el.hidden=true;$(other.trigger)?.setAttribute('aria-expanded','false');}
 }
 const el=$(entry.pop);
 if(!el)return;
 closeContextDock();
 syncMore();
 el.hidden=false;
 $(entry.trigger)?.setAttribute('aria-expanded','true');
 /* A lista de sessões nasce na borda esquerda do título; o resto é do CSS. */
 if(entry.center){
  const host=el.offsetParent?.getBoundingClientRect(),at=$(entry.trigger)?.getBoundingClientRect();
  if(host&&at)el.style.left=`${Math.max(6,Math.round(at.left-host.left))}px`;
  joinMenu($(entry.trigger),el);
  if(selector==='#conversations-pop')resetSessionSearch();return;
 }
 if(entry.anchor)anchorPop(el,$(entry.trigger));
 else{dropBelowHead(el);joinMenu($(entry.trigger),el);}
 fitPop(el);
 if(selector==='#model-pop')resetModelSearch();/* depois de visível: a linha em uso precisa de layout para rolar até ela */
}
/* O popover de modelo mora no `#composer` e abre PARA CIMA do indicador (#42),
   com a borda direita na da caixa de mensagem; os menus do
   cabeçalho seguem presos à borda de cima. No Campo o indicador fica embaixo
   da caixa: o popover nasce acima da caixa, para não cobrir o campo nem o
   Enviar; em janela baixa, onde não há pelo menos 400px acima da caixa
   (o fitPop corta a altura e a lista rola), nasce acima da fileira da caixa
   (cobre o campo, como antes do Campo, mas nunca o Enviar). */
function anchorPop(el,trigger){
 const host=el.offsetParent||el.parentElement;if(!host||!trigger)return;
 const field=trigger.closest('#composer-foot')?$('#composer-box'):null;
 const ceiling=$('#chat .chat-head')?.getBoundingClientRect().bottom??0;
 el.style.maxHeight='';
 const row=field?.querySelector('.composer-actions');
 const base=field?(field.getBoundingClientRect().top-ceiling-12>=400?field:row||trigger):trigger;
 const box=host.getBoundingClientRect(),gutter=8;
 el.style.top='auto';el.style.right='auto';
 el.style.bottom=`${Math.round(box.bottom-base.getBoundingClientRect().top+4)}px`;
 const left=Math.min((field||trigger).getBoundingClientRect().right-box.left-el.offsetWidth,box.width-el.offsetWidth-gutter);
 el.style.left=`${Math.max(gutter,Math.round(left))}px`;
}
/* O menu nasce no pé do cabeçalho medido, não numa borda fixa de `--bar` (r2). */
function dropBelowHead(el){
 const head=$('#chat .chat-head');if(!head||el.offsetParent!==head.offsetParent)return;
 el.style.top=`${head.offsetTop+head.offsetHeight+4}px`;
}
/* O popover cabe na coluna do tutor: a altura máxima é o que sobra entre o
   topo da coluna e o ponto onde ele nasce (embaixo, para os menus do cabeçalho;
   em cima do indicador, para o de modelo); passando disso, rola por dentro. */
function fitPop(el){
 const chat=$('#chat');if(!chat||el.dataset.lifted)return;/* em janela pequena quem mede é o pop-space.mjs */
 el.style.maxHeight='';
 const column=chat.getBoundingClientRect(),at=el.getBoundingClientRect();
 /* O de modelo para no pé do cabeçalho, não no topo da coluna: com a dica de
    entrar em outro provedor (#128) ele crescia por cima do título em 900×650. */
 const ceiling=$('#chat .chat-head')?.getBoundingClientRect().bottom??column.top;
 const room=el.id==='model-pop'?at.bottom-ceiling-8:column.bottom-at.top-8;
 if(Number.isFinite(room)&&room>0)el.style.maxHeight=`${Math.max(120,Math.floor(room))}px`;
}

/* ---------- a fileira da caixa (#42) ---------- */

/* A ordem da fileira é do núcleo (`composerbox.actionIds`): o host só arruma
   os nós vivos do `index.html` nela. */
function orderActions(){
 const row=$('#composer-box .composer-actions');if(!row)return;
 const ids=[];
 for(let c=boxCore.actionIds();c&&c.$==='Con';c=c.tail)ids.push(String(c.head));
 for(const id of ids){const el=row.querySelector(`#${id}`);if(el)row.append(el);}
 const restore=row.querySelector('#chat-restore');if(restore)row.prepend(restore);
 /* Botão fora da lista do núcleo entra logo depois do que ele segue (`data-follows`): Foto do celular depois do Anexar (#36). */
 for(const el of row.querySelectorAll('[data-follows]'))row.querySelector(`#${el.dataset.follows}`)?.after(el);
}
/* Degrau da fileira em caixa estreita (`data-fit` na fileira): o host mede,
   do mais folgado ao mais apertado, se cada degrau cabe; o núcleo
   (`rowFit`) escolhe — o rótulo de Referências cede primeiro, depois o
   esforço, por fim o modelo vira ícone.
   O indicador encolhe com a fileira. Cheio, o nome tem de caber inteiro sem
   contar o corte do teto do CSS: antes de cortar, sai o esforço. No degrau
   "model" as reticências valem até o piso `--mi-model-floor`; abaixo vira
   ícone. Antes o teto do CSS passava por "cabe" e um nome do OpenRouter maior
   que ele mandava tudo para o ícone, com a fileira vazia. */
function modelRoom(model,floor){
 const cap=Number.parseFloat(getComputedStyle(model).maxWidth);
 if(!Number.isFinite(floor))return model.clientWidth+0.5>=model.scrollWidth;
 const whole=Math.min(model.scrollWidth,Number.isFinite(cap)?cap:Infinity);
 return model.clientWidth+1>=Math.min(whole,floor);
}
/* O nome do modelo tem prioridade sobre o resumo do Vai junto (revisão da
   #789 sobre #629): ao encolher, quem ganha reticências é o resumo — o nome
   completo segue no `title` da linha. O indicador só desce de degrau pelo
   espaço do próprio nome (piso `--mi-model-floor`), então o degrau "icon"
   só entra mais estreito do que entrava com o resumo barrando a fileira. */
function rowFits(row,floor){
 if(row.scrollWidth>row.clientWidth+1)return false;
 const model=row.querySelector('#model-indicator .mi-model');
 return !model||modelRoom(model,floor);
}
export function fitIndicator(){
 const button=$('#model-indicator'),row=button?.parentElement;
 if(!button||!row||!row.getClientRects().length)return;
 row.classList.remove('goes-bare');
 const floor=Number.parseFloat(getComputedStyle(button).getPropertyValue('--mi-model-floor'))||0;
 const at=(fit,least)=>{row.dataset.fit=fit;return rowFits(row,least);};
 const full=at('',Infinity),model=at('model',floor);
 row.dataset.fit=String(boxCore.rowFit(full,model));
 /* Sem lugar nem para o começo do resumo, "Vai junto:" ficava sem nada depois. */
 const summary=/** @type {HTMLElement|null} */(row.querySelector('#context-summary'));
 if(summary)row.classList.toggle('goes-bare',!!summary.textContent&&summary.clientWidth<32);
}

function focusModelField(){
 const target=[...$('#model-pop').querySelectorAll('input,select,button')].find(el=>!el.disabled&&!el.hidden&&el.getClientRects().length);
 target?.focus();
}

function menuItems(menu){
 return [...menu.querySelectorAll('button[role^="menuitem"]')].filter(button=>!button.hidden&&!button.disabled&&!button.closest('[hidden]'));
}
function focusFirst(selector){menuItems($(selector)||document.body)[0]?.focus();}

/* ---------- sessão nova e mais opções ---------- */

/* O menu de sessão nova é interface pura (rótulo, ordem e "atual"): mora em
   new-session-menu.mjs, conforme o ADR 0003. Criado sob demanda: este módulo
   pode ser importado no meio do ciclo com state.mjs, quando `S` ainda está em
   TDZ, então nada aqui lê `S` na carga. */
let sessionMenu=null;
function newSessionMenu(){
 if(!sessionMenu)sessionMenu=createNewSessionMenu({state:S,visibleEngines,engineReady,getHost:()=>host,closePops:(options)=>closeTutorPops(options)});
 return sessionMenu;
}

/* A ordem do redesenho: primeiro o que muda o lugar da conversa, depois o que
   se faz com a sessão. Os itens do núcleo são os mesmos; Janela pequena e
   Conversa à parte são do host. Recolher saiu daqui para o cabeçalho, e o
   Contexto só aparece quando a linha "Vai junto" está escondida. */
function arrangeMore(pop){
 const pick=action=>[...pop.children].find(el=>el.id===action||el.dataset.action===action);
 pop.querySelector('#chat-collapse')?.remove();
 const items=[...pop.children].filter(el=>el.matches('button'));
 const full=pick('chat-full'),context=items.find(el=>/context/i.test(el.id));
 const session=items.filter(el=>el!==full&&el!==context);
 const mini=miniMenuItem();mini.addEventListener('click',()=>{closeTutorPops();toggleMiniMode();});
 mini.dataset.state=platformKeyText('⌘⇧M');
 const apart=document.createElement('button');
 apart.type='button';apart.id='sidechat-toggle';apart.setAttribute('role','menuitem');
 apart.innerHTML=`${icon('messageSquare')} <span></span>`;
 apart.addEventListener('click',()=>{closeTutorPops();window.dispatchEvent(new Event('desk-sidechat-open'));});
 apart.querySelector('span:not(.icon)').textContent=t('sidechat.toggle.open');
 const line=document.createElement('span');line.className='menu-sep';line.setAttribute('role','separator');
 if(context)context.classList.add('goes-fallback');
 pop.replaceChildren(...[full,mini,apart,context,line,...session.reverse()].filter(Boolean));
}
function renderMenus(){
 const handlers={
  ExportSession:()=>{closeTutorPops({restoreFocus:true});host.exportSession();},
  OpenEndDay:()=>{closeTutorPops({restoreFocus:true});host.openEndDay();},
  OpenContext:()=>{closeTutorPops();openContextDock({focusReturn:$('#chat-more'),focus:true});},
  ToggleChatFull:()=>{closeTutorPops({restoreFocus:true});toggleChatFull();},
  ToggleTutor:()=>{closeTutorPops();host.toggleTutor();}
 };
 const morePop=$('#chat-more-pop');
 newSessionMenu().render($('#new-session-pop'), $('#new-session'));
 if(morePop){
  renderChildren(morePop,core.moreItems(host.endDayEnabled()),handlers);
  iconize(morePop);
  arrangeMore(morePop);
 }
 syncMore();
 syncChatFullButton();
}

/* O rótulo do recolher é fato vivo: espelha-se no menu a cada render, a cada
   evento do estado e ao abrir. O "Resumir agora" mora no pé do painel Contexto
   (`context-dock.mjs#syncContextDock`). */
function syncMore(){
 const collapse=$('#chat-collapse');
 if(collapse){
  const collapsed=document.body.classList.contains('chat-collapsed');
  collapse.setAttribute('aria-expanded',String(!collapsed));
  collapse.title=platformKeyText(t(collapsed?'more.collapse.show':'more.collapse.hide'));
  collapse.setAttribute('aria-label',collapse.title);
 }
}

/* ---------- indicador de modelo e esforço ---------- */

/* O texto e o aviso do popover saem do núcleo; o host só passa os fatos (estado
   do ponto, escolha em uso, se o motor deixa escolher) e aplica. O botão e os
   dois campos são nós vivos: só os atributos entram no botão e o aviso é
   trocado no lugar. */
function syncIndicator(){
 const button=$('#model-indicator');if(!button)return;
 syncOfflineLive();
 const link=S.link||{state:'',label:''},choice=S.choice||{model:'',level:''};
 const online=link.state==='online',connecting=link.state==='connecting';
 const label=translate(String(link.label||''));
 /* Texto, dica, estado, logo e o aviso sem rede são do `model-chip.mjs`: o
    mesmo ponto de pintura do chip do Livros (#548). */
 /* Sem modelo nem esforço escolhidos, o motor decide: o rótulo diz isso inteiro. */
 const auto=online&&!choice.model&&(!choice.level||choice.level==='default');
 paintModelIndicator(button,{online,status:label,model:auto?t('indicator.auto'):String(choice.model||''),level:auto?'':String(choice.level||''),provider:String(choice.provider||''),id:String(choice.id||'')});
 fitIndicator();
 /* Sem Modelo nem Esforço (motor sem seletor), o popover explica em vez de
    mostrar lista vazia. */
 const canPick=!($('#model-field')?.hidden&&$('#effort-field')?.hidden);
 const pop=$('#model-pop');if(!pop)return;
 const note=build(core.popNote(online,connecting,canPick,label),{
  ConnectTutor:()=>{closeTutorPops();host.connect();}
 });
 const old=$('#model-pop-note');
 if(old)old.replaceWith(note);else pop.prepend(note);
 const fields=$('#pi-settings');
 if(fields)fields.hidden=!note.hidden;
 if(isOpen('#model-pop'))fitPop(pop);
}

/* ---------- chat na tela inteira (#98) ---------- */
/* Desde a rodada 4 é um item marcável do ⋯ (o topo ficou com três ícones):
   marcado quando ligado, com o atalho no título. */
function syncChatFullButton(){
 const item=$('#chat-full');if(!item)return;
 const full=isChatFull();
 item.setAttribute('aria-checked',String(full));
 /* O atalho à direita do rótulo (o `::after` dos itens marcáveis lê o `data-state`). */
 item.dataset.state=platformKeyText('⌘⇧E');
 const glyph=item.querySelector('.icon');
 if(glyph)glyph.outerHTML=icon(full?'minimize':'maximize');
}

/* ---------- popovers e teclado ---------- */

function wire(){
 $('#session-title').addEventListener('click',async()=>{
  if(isOpen('#conversations-pop')){closeTutorPops({restoreFocus:true});return;}
  if(listing)return;
  listing=true;
  try{await host.renderConversations();}finally{listing=false;}
  openPop('#conversations-pop');
 });
 /* O clique e o ArrowDown do indicador são a fiação da superfície (#718);
    abrir/fechar continuam com a orquestração dos seis popovers daqui. */
 wireModelChipToggle({
  chip:$('#model-indicator'),
  isOpen:()=>isOpen('#model-pop'),
  open:()=>{
   openPop('#model-pop');
   /* O catálogo pode ter chegado parcial no connect; relê ao abrir o seletor
      sem esperar nada no connect (#528). */
   if(!S.busy&&!S.uncertain)void refreshModelCatalog();
  },
  close:()=>closeTutorPops({restoreFocus:true}),
  focusField:focusModelField,
 });
 /* Sair do popover com Tab fecha (o foco não fica órfão num popover aberto). */
 $('#model-pop').addEventListener('focusout',event=>{
  const next=event.relatedTarget;
  if(!(next instanceof Element))return;
  if($('#model-pop').contains(next)||next===$('#model-indicator'))return;
  closeTutorPops();
 });
 /* A janela mudou de tamanho com o seletor aberto: o lugar (ancorado no
    indicador) e a altura útil mudam junto; sem isto o popover ficava com a
    altura do tamanho antigo e podia subir por cima do cabeçalho (#567). */
 window.addEventListener('resize',()=>{
  const pop=$('#model-pop');
  if(pop&&!pop.hidden){anchorPop(pop,$('#model-indicator'));fitPop(pop);}
 });
 /* O clique no "+" cria na hora, com o motor da sessão que está aberta; o
    menu "Nova sessão com…" fica no clique direito e na seta para baixo. */
 $('#new-session').addEventListener('click',()=>{
  if(isOpen('#new-session-pop')){closeTutorPops({restoreFocus:true});return;}
  /* O "+" usa o motor da sessão aberta enquanto ele existe e está na vista; se
     o motor sumiu (ou a sessão é de um motor antigo), manda sem motor para o
     host escolher o visível agora. Com um motor só, abre direto (#release OpenCode). */
  const ready=visibleEngines().includes(S.engine)&&engineReady({engine:S.engine,detectedOpenCode:S.detected?.opencode});
  host.newSession(ready?(S.engine||'opencode'):null);
 });
 $('#new-session').addEventListener('contextmenu',event=>{
  event.preventDefault();
  /* Um motor pronto só não tem o que escolher: nada de menu nem no clique direito. */
  if(newSessionMenu().choices().length<=1)return;
  if(!isOpen('#new-session-pop'))openPop('#new-session-pop');
  focusFirst('#new-session-pop');
 });
 $('#chat-more').addEventListener('click',event=>{
  if(isOpen('#chat-more-pop')){closeTutorPops({restoreFocus:true});return;}
  openPop('#chat-more-pop');
  /* Teclado: o foco entra no menu, como no Anexar; com o mouse, fica no gatilho. */
  if(event.detail===0)focusFirst('#chat-more-pop');
 });
 /* Menu aberto por teclado: o foco entra no primeiro item. */
 for(const [trigger,pop] of [['#new-session','#new-session-pop'],['#chat-more','#chat-more-pop']]){
  $(trigger).addEventListener('keydown',event=>{
   if(event.key!=='ArrowDown')return;
    if(pop==='#new-session-pop'&&newSessionMenu().choices().length<=1)return;
   event.preventDefault();if(!isOpen(pop))openPop(pop);focusFirst(pop);
  });
 }
 $('#chat-collapse').addEventListener('click',()=>{closeTutorPops();host.toggleTutor();});
 initSessionSwitcher();
 $('#conv-library').addEventListener('click',()=>{closeTutorPops();host.openLibrary();});
 for(const selector of MENUS){
  const pop=$(selector);
  pop.addEventListener('click',event=>{
   /* Escolher uma ação fecha o menu (o handler do item já rodou). */
   const item=event.target.closest?.('button[role="menuitem"]:not([aria-haspopup])');
   if(item)closeTutorPops({restoreFocus:true});
  });
  pop.addEventListener('keydown',event=>{
   const active=document.activeElement;
   const items=menuItems(pop);
   const at=items.indexOf(active);
   /* Só o item de menu anda com as setas; no campo, setas e Tab são do texto. */
   const item=active?.closest?.('button[role^="menuitem"]');
   if(!item)return;
   if(event.key==='ArrowDown'){event.preventDefault();items[(at+1)%items.length]?.focus();}
   else if(event.key==='ArrowUp'){event.preventDefault();items[(at-1+items.length)%items.length]?.focus();}
   else if(event.key==='Home'){event.preventDefault();items[0]?.focus();}
   else if(event.key==='End'){event.preventDefault();items.at(-1)?.focus();}
   else if(event.key==='Tab')closeTutorPops();
  });
 }
  /* Clique fora fecha. O clique no gatilho é do próprio gatilho (alterna). */
 document.addEventListener('click',event=>{
  if(!tutorPopOpen())return;
  const path=typeof event.composedPath==='function'?event.composedPath():[];
  for(const {pop,trigger} of POPS){
   const el=$(pop),button=$(trigger);
   if((el&&path.includes(el))||(button&&path.includes(button)))return;
  }
  closeTutorPops();
 });
}

export function initTutorHeader(hostApi){
 host=hostApi;
 labelBtn($('#chat-collapse'),'sidebar');
 labelBtn($('#new-session'),'squarePen');
 labelBtn($('#chat-more'),'more');
 /* A seta do título é do host (asset do ícone), fora do texto. */
 const title=$('#session-title');
 if(title&&!title.querySelector('.icon'))title.insertAdjacentHTML('beforeend',icon('chevronDown'));
 const indicator=$('#model-indicator');
 /* O ícone do degrau "só ícone" e a seta são do host (assets do ícone). */
 if(indicator&&!indicator.querySelector('.mi-icon'))indicator.querySelector('#status-dot')?.insertAdjacentHTML('afterend',`<span class="mi-icon" aria-hidden="true">${icon('cpu')}</span>`);
 if(indicator&&!indicator.querySelector('.mi-caret'))indicator.insertAdjacentHTML('beforeend',`<span class="mi-caret" aria-hidden="true">${icon('chevronDown')}</span>`);
 initContextDock({compactNow:()=>host.compactNow()});
 orderActions();
 renderMenus();
 wire();
 initOfflineState();
 onOfflineChange(syncIndicator);
 syncIndicator();
 syncChatFullButton();
 window.addEventListener('desk-tutor-link',()=>{syncIndicator();syncMore();syncContextDock();});
 window.addEventListener('desk-chat-full-changed',syncChatFullButton);
 /* O nome da sessão sem assunto traz a data no idioma da interface ("Sessão de…"/"Session of…"). */
  window.addEventListener('desk-engine-facts',()=>{syncIndicator();syncMore();syncContextDock();renderMenus();});
 /* A caixa muda de largura (coluna arrastada, janela, chat lateral): o degrau
    do indicador é medido de novo. */
 const box=$('#composer-box');
 if(box&&typeof ResizeObserver==='function'){
  let last=-1;
  new ResizeObserver(entries=>{
   const width=Math.round(entries[0]?.contentRect?.width||0);
   if(width===last)return;
   last=width;fitIndicator();
  }).observe(box);
 }
 /* A fonte da interface chega depois do primeiro desenho: o degrau medido
    com a fonte de reserva fica velho. */
 document.fonts?.ready.then(()=>fitIndicator());
 for(const id of ['#check','#send','#stop','#phone-photo']){
  const el=$(id);
  if(el&&typeof MutationObserver==='function')new MutationObserver(()=>fitIndicator()).observe(el,{attributes:true,attributeFilter:['hidden','data-app'],childList:true});
 }
}

export function renderTutorMenus(){if(host)renderMenus();}
export function syncTutorMenus(){if(host){syncIndicator();syncMore();syncContextDock();}}
