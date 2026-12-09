// @ts-check
import {icon} from '../icons.mjs';
import {createLayoutSaver} from './layout-save.mjs';
import {noteOwnScroll} from './chat/chat-scroll-view.mjs';
export {distanceFromEnd,revealInChat,applyChatScroll} from './chat/chat-scroll-view.mjs';
import {showHistory,historyIdentityShown,resetAttachments,restoreAttachments} from './chat/chat.mjs';
import {setPassivityEnabled,settlePassivity} from './chat/passivity-notice.mjs';
import {adopt as adoptQueue} from './queue/queue.mjs';
import {setResumeRecord} from './resume.mjs';
import {PdfPanel,makePdfDivider,setPdfSplitPct,pdfSplitValue} from './pdf/pdf.mjs';
import {pdfRotationsSnapshot,restorePdfRotations} from './pdf/pdf-rotations.mjs';
import {deactivateGeogebra} from './ggb.mjs';
import {initCalculator} from './calc.mjs';
import {beginCourse as beginSupport,attachPanels as attachSupport,formOpen} from './support.mjs';
import toastCore from './generated/toastview.core.js';
import statusCore from './generated/statusview.core.js';
import tutorHeaderCore from './generated/tutorheader.core.js';
import deskFlagsCore from './generated/deskflags.core.js';
import conferirCore from './generated/conferir.core.js';
import boxCore from './generated/composerbox.core.js';
import {build} from './view-host.mjs';
import {applyHelpFlags} from './dialogs.mjs';
import deliveryCore from './generated/agentdelivery.core.js';
import {captureViewLayout} from './layout-presets.mjs';
import {t,text as translate,formatDate,currentLanguage} from './ui-text.mjs';
import {displayFreeTitle} from './study/free-names.mjs';
import {updateContextDock,contextDockOpen} from './context-dock.mjs';
import {message} from './i18n.mjs';
import {applyAttrs,applyAttrsOn,applyView} from './live-view.mjs';
import {updateMeter,renderAutoCompact,refreshMeter,installContextMeter} from './context-meter.mjs';
export {refreshMeter};
import {applyEngineVisibility,setLegacySession} from './visible-engines-ui.mjs';
import {loadReleaseNotesSeen,releaseNotesSeen} from './release-notes.mjs';import {loadMaterialFolders,materialFoldersSnapshot} from './material-picker-ui.mjs';import {shortModelName} from './model-picker.mjs';import {renderModelPicker,setModelPickerDisabled,loadModelRecents,modelRecentsSnapshot,loadModelFavorites,modelFavoritesSnapshot,loadModelDefault,modelDefaultSnapshot,loadModelLast,modelLastSnapshot} from './model-picker-ui.mjs';import {renderEffortStrip,setEffortStripDisabled,effortLevelText} from './effort-strip.mjs';import {knownEngine,sessionEngine,isNativeEngine,defaultEffort,defaultCapability} from './engine-facts.mjs';
import {detachConnectFlight,createConnectRunner} from './connect-flight.mjs';
import {applyDisplayState} from './settings/display-preferences.mjs';import {applyAccessibility,DEFAULT_ACCESSIBILITY} from './settings/accessibility-preferences.mjs';import {paintChoiceStrip} from './settings/choice-strip.mjs';
import {normalizeComposerPins} from './composer/composer-pins.mjs';
import {loadStudyPlan,studyPlanSnapshot} from './study/study-plan.mjs';
import {applyComposerHeight} from './composer/composer-resize.mjs';import {composerField,composerText,setComposerText} from './composer/composer-field.mjs';
import {tutorNotebookCount} from './tutor/tutor-notebooks.mjs';

/* Quem chama sabe o tipo do elemento (input, select, dialog...), por isso `any`. */
/** @param {string} s @returns {any} */
export function $(s){return document.querySelector(s);}
export const S={supportsImages:true,switching:false,modelCatalog:[],library:/** @type {{name: string, path: string, folder?: string}[]} */ ([]),panels:/** @type {import('./pdf/pdf.mjs').PdfPanel[]} */ ([]),pdfDivider:null,connected:false,connecting:null,busy:false,connectCancelled:false,busySince:0,busyStall:0,healthFails:0,refVisible:true,saveTimer:0,currentSession:'',sessions:[],captureOk:false,windowCaptureOk:false,ambitusLink:false,includeRefs:true,appConfig:{},dialogPending:false,activeCourseName:'',currentTheme:'auto',currentAccent:'graphite',readingSize:'normal',readingWidth:'normal',codeSize:'normal',pdfDark:'invert',a11y:{...DEFAULT_ACCESSIBILITY},composerPins:/** @type {string[]} */ ([]),composerAlong:true,webSearch:false,ggbActive:false,currentCourseId:'',workspace:null,autoCompact:false,sendAttemptId:'',bookmarks:/** @type {{name: string, path: string, page: number}[]} */ ([]),reviewItems:[],reviewActive:false,attachments:/** @type {any[]} */ ([]),pdfAttachments:/** @type {any[]} */ ([]),attachGen:0,deskVersion:'',usesSystemNode:true,engine:'opencode',detected:{},capabilities:null,conversationStatus:null,uncertain:false,turnCancelled:false,effortLevels:[],effortLevel:'',visibleEngines:null,legacySession:false};
/* Fatos do indicador de modelo e esforço (ticket #14): o estado de conexão
   (`state` + rótulo que o host já usa no ponto) e a escolha em uso. Quem mostra
   é o `tutor-header.mjs`; o evento `desk-tutor-link` evita o ciclo de imports.
   `reason` é o motivo que o motor devolveu quando o estado é `error` (ticket
   #17): quem o diz na coluna é o `tutor-state.mjs`. */
S.link={state:'',label:'',reason:''};
S.choice={model:'',level:'',provider:'',id:''};
function announceLink(){try{window.dispatchEvent(new Event('desk-tutor-link'));}catch{}}
/* `provider` e `id` só escolhem o logo do indicador (2026-10-21). */
export function setTutorChoice(model,level,provider='',id=''){S.choice={model:String(model||''),level:String(level||''),provider:String(provider||''),id:String(id||'')};announceLink();}
/* O motor recusou a escolha no turno: o indicador e a faixa passam a mostrar
   a seleção que o aviso carrega — o padrão aplicado à sessão ou, sem padrão
   aplicado, o recusado que continua na sessão (#528/#652). */
export function applyModelFallback(model,level=''){
 S.effortLevel=String(level||'');
 if(!model){setTutorChoice('','');renderModelPicker({selected:null,effort:''});paintEffortStrip();return;}
 setTutorChoice(shortModelName(translate(model.name||model.id)),S.effortLevel,model.provider,model.id);
 renderModelPicker({selected:[model.provider,model.id],effort:S.effortLevel});
 paintEffortStrip();
}
/* Motor da conversa corrente e capacidades do transporte (contrato do host:
   `engine`, `capabilities` vêm em initialData/connect/troca de
   conversa). Sem metadados, vale o comportamento do motor nativo — a UI não pode
   esconder recurso de um motor só porque o host é mais antigo. A escolha do
   motor da PRÓXIMA sessão é o item do menu de sessão nova (cabeçalho do tutor);
   o título e o status seguem a sessão aberta, nunca o menu. */
const CAP_KEYS=['images','permissions','steer','compact','autoCompaction','modelSelection','effort','reviewDraft','commands','geogebra','quiz','contextUsage'];
/* `retryLastTurn` (#164) é uma capacidade do TRANSPORTE: nasce fechada em
   qualquer motor e só abre quando o host diz `true` (hoje, o OpenCode). */
function defaultCapabilities(engine){const out={};for(const key of CAP_KEYS)out[key]=defaultCapability(engine);out.retryLastTurn=false;return out;}
function normalizeCapabilities(raw,engine){
 const source=raw&&typeof raw==='object'?raw:null;
 const out={};
 for(const key of CAP_KEYS)out[key]=source&&Object.prototype.hasOwnProperty.call(source,key)?source[key]===true:defaultCapability(engine);
 out.retryLastTurn=source!==null&&source.retryLastTurn===true;
 return out;
}
export function capabilities(){return S.capabilities||defaultCapabilities(S.engine);}
export function supportsCapability(key){return capabilities()[key]===true;}
/* A fila só avança com a decisão provada do núcleo (`core/agentdelivery.bend` →
   `mayAdvanceQueue`): sem turno aberto, sem pedido de permissão pendente, sem
   entrega incerta e sem cancelamento recente. Os fatos são reais — `busy` do
   turno, `dialogPending` do diálogo aberto/fila, a incerteza fixada pela
   conversa e o cancelamento do último turno. */
export function mayAdvanceQueue(){return deliveryCore.mayAdvanceQueue(!!S.busy,!!S.dialogPending,!!S.uncertain,!!S.turnCancelled);}
/* Metadados do motor chegam em initialData/connect/new-session/open-session/
   switch-course. `capabilities` é o nome congelado; `caps` é aceito por
   compatibilidade com o serviço em transição. */
export function applyEngineData(data){
 if(!data||typeof data!=='object'||!knownEngine(data.engine))return false;S.engine=data.engine;if(!S.detected)S.detected={};
 /* Presença de cada motor vem no mesmo payload (initialData e connect); o connect não repete `detectedClaude`, então o anterior fica. */
 if(typeof data.detectedClaude==='string')S.detected.claude=data.detectedClaude;if(typeof data.detectedOpenCode==='string')S.detected.opencode=data.detectedOpenCode;
 /* Claude fora da vista some de Configurações e dos créditos. */
 applyEngineVisibility();
 /* O motor da sessão aberta fica num atributo do título (sem texto visível). */
 const engineMark=$('#session-title');if(engineMark)engineMark.dataset.engine=S.engine;
 S.capabilities=normalizeCapabilities(data.capabilities||data.caps,S.engine);
 if(data.conversationStatus!==undefined)S.conversationStatus=data.conversationStatus&&typeof data.conversationStatus==='object'?data.conversationStatus:null;
 else if(typeof data.session==='string')S.conversationStatus=null;
 /* Fatos da fila por conversa: a incerteza vem do registro (o host a mantém
    até outra conversa) e o cancelamento é do turno, não da conversa — some na
    troca e no primeiro turno novo. */
 S.uncertain=!!(S.conversationStatus&&S.conversationStatus.uncertain);
 if(typeof data.session==='string'&&data.session!==S.currentSession)S.turnCancelled=false;
 applyEngineFacts();
 return true;
}
/* O que o motor permite esconde/mostra na interface viva. Idempotente: pode ser
   chamado no boot, em cada troca e a cada connect. */
function applyEngineFacts(){
 const caps=capabilities();
 const prompt=composerField();
 if(prompt)prompt.setAttribute('aria-label',t('composer.messageAria'));
 const modelField=$('#model-field');if(modelField)modelField.hidden=caps.modelSelection!==true;
 /* Esforço fica à vista: no Claude sem modelo explícito ele aparece
    desligado em "Padrão do Claude", dizendo como ajustar. */
 const effortField=$('#effort-field');if(effortField)effortField.hidden=caps.effort!==true&&!(isNativeEngine(S.engine)&&caps.modelSelection===true);
 if(caps.modelSelection!==true)setModelPickerDisabled(true);
 if(caps.effort!==true)setEffortStripDisabled(true);
 const auto=$('#auto-compact');if(auto&&caps.autoCompaction!==true)auto.hidden=true;
 /* "Resumir contexto" manual: só existe onde o motor compacta; a explicação é
    real (Claude experimental não oferece a compactação pela Mesa — nada de
    chamar o motor no lugar). O item vive em Mais opções (tutor-header). */
 if(caps.contextUsage!==true)updateMeter(null);
 /* Avisa o cabeçalho do tutor (indicador, popover e Mais opções) para
    re-sincronizar o que depende do motor; o evento evita o ciclo de imports
    state ↔ tutor-header. */
 try{window.dispatchEvent(new Event('desk-engine-facts'));}catch{}
}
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
 const next=toastCore.toastPush(asList,translate(String(text)));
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
export function activity(text){const box=$('#activity');if(box)applyView(box,toastCore.activityView(translate(String(text||''))));}
/* Passo ao vivo no lugar da linha simples: ponto pulsante + rótulo curto. */
export function activityLive(text){const box=$('#activity');if(box)applyView(box,toastCore.activityLiveView(translate(String(text||''))));}
/* Rolagem: seguir só quando o usuário já está no fim (medido antes da mutação).
   Em janelas baixas (media query `max-height:700px`) o `#chat` vira o scroller
   e o `#messages` cresce com o conteúdo; nos tamanhos normais o `#messages`
   continua sendo o scroller — até que o conteúdo deixe de caber (calculadora
   grande, anexos…). Aí o host liga `body.chat-scroll` e a
   conversa entra no MESMO modo da janela baixa: o `#chat` rola, o `#messages`
   cresce; nesse modo adaptativo o composer fica ao fim, sem cobrir mensagens.
   O que decide é o overflow real da coluna,
   não a altura da janela: o composer nunca mais vaza por cima da calculadora. */
export function messageScroller(){
 const chat=$('#chat'),messages=$('#messages');
 if(chat&&messages&&chat.scrollHeight>chat.clientHeight+1)return chat;
 return messages;
}
/* Mede se a coluna precisa do modo de rolagem e liga/desliga
   `body.chat-scroll`. Em coluna normal o #messages encolhe sozinho (flex) — o
   overflow real só aparece quando nem o piso dele basta; aí o modo rolagem
   liga. No modo rolagem o #messages cresce com o conteúdo, então o modo sai
   quando o normal caberia de novo com o #messages nos 84px mínimos — os dois
   modos medem o mesmo composer, então a conta fecha sem piscar. Entrar leva a
   conversa ao fim quando ela já estava no fim (o composer não deve nascer
   escondendo a última mensagem). Em `max-height:700px` quem manda é a media
   query — a classe não é usada. */
export function syncChatScrollMode(){
 const chat=$('#chat');if(!chat)return;
 const compact=window.matchMedia?.('(max-height:700px)')?.matches===true;
 const on=document.body.classList.contains('chat-scroll');
 if(compact){
  if(on)document.body.classList.remove('chat-scroll');
  /* Sem mensagens ou com o conteúdo já cabendo não há posição a preservar:
     o deslocamento preso esconderia o topo atrás do cabeçalho sticky (model-indicator-ui). */
  if(!$('#messages')?.querySelector('.message')||chat.scrollHeight<=chat.clientHeight+1)chat.scrollTop=0;
  return;
 }
 const messages=$('#messages');
 if(on&&messages){
  const chrome=chat.scrollHeight-messages.getBoundingClientRect().height;
  if(chrome+84>chat.clientHeight+1)return;
  document.body.classList.remove('chat-scroll');
 }
 if(chat.scrollHeight>chat.clientHeight+1){
  const stick=!messages||messages.scrollHeight-messages.scrollTop-messages.clientHeight<=80;
  document.body.classList.add('chat-scroll');
  /* O painel Contexto cresce no topo da coluna: puxar a conversa ao fim aqui
     esconderia o próprio painel sob o cabeçalho sticky (#180). */
  if(stick&&!contextDockOpen())chat.scrollTop=chat.scrollHeight;
 }else if(chat.scrollTop){
  /* Sem overflow, um `scrollTop` herdado esconderia o topo atrás do cabeçalho. */
  chat.scrollTop=0;
 }
}
let chatScrollWatch=null,chatScrollFrame=0;
/* O ResizeObserver entrega no meio do próprio layout: ligar/desligar
   `body.chat-scroll` ali dentro re-dispara notificações ainda na mesma entrega
   ("ResizeObserver loop completed with undelivered notifications"). O sync do
   observador vai para o próximo frame (singular); as chamadas explícitas
   (histórico) continuam síncronas, que é o contrato delas. */
function scheduleChatScrollMode(){
 cancelAnimationFrame(chatScrollFrame);
 chatScrollFrame=requestAnimationFrame(()=>{chatScrollFrame=0;syncChatScrollMode();});
}
/* A coluna muda de tamanho por causa dela mesma (janela/divisória) ou do que
   entra nela (estudo, anexos, fila, mensagens). Observar o #chat e os
   filhos cobre os dois: o RO avisa quando qualquer um desses caixas muda. */
function watchChatScroll(){
 const chat=$('#chat');if(!chat||chatScrollWatch)return;
 chatScrollWatch=new ResizeObserver(scheduleChatScrollMode);
 chatScrollWatch.observe(chat);
 for(const el of [chat.querySelector('.chat-top'),$('#messages'),$('#activity'),$('#composer')]){
  if(el)chatScrollWatch.observe(el);
 }
 syncChatScrollMode();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watchChatScroll,{once:true});else watchChatScroll();
export function atBottom(threshold=80){
 const el=messageScroller();
 if(!el)return true;
 return el.scrollHeight-el.scrollTop-el.clientHeight<=threshold;
}
export function followBottom(stick){
 if(!stick)return;
 const el=messageScroller();
 if(!el)return;
 const before=el.scrollTop;
 el.scrollTop=el.scrollHeight;
 /* Sem mudança não houve rolagem do código; marcar engoliria o scroll do aluno. */
 if(el.scrollTop!==before)noteOwnScroll(el.scrollTop);
}
function pdfSnapshot(){return S.panels.map(p=>({path:p.path,page:p.page,zoom:p.zoom,rotation:p.rotation||0,scrollX:p.scrollX||0,scrollY:p.scrollY||0,invert:!!p.invert,minimized:!!p.minimized}));}
export function calcHeightPx(){return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--calc'))||220;}
export function studySnapshot(){return {title:$('#exercise-title').value.trim(),xopp:$('#pick-xopp').dataset.path||''};}
/* Páginas abertas (caminho + página) para o registro do Encerrar: os PDFs da
   mesa na ordem dos painéis — a forma e o teto saem do núcleo (`core/resume.bend`). */
export function pageRefs(){return S.panels.filter(p=>p.path).map(p=>({path:p.path,page:p.page}));}
/** Primeira página visível na ordem dos leitores.
 * @returns {{path: string, page: number} | null}
 * @example const ref = visiblePageRef();
 */
export function visiblePageRef(){
 const panels=/** @type {{path: string | null, page: number, minimized: boolean, el: HTMLElement}[]} */ (S.panels);
 const panel=panels.find(p=>p.path&&!p.minimized&&p.el.checkVisibility({visibilityProperty:true}));
 return panel?.path?{path:panel.path,page:panel.page}:null;
}
export function layoutSnapshot(){return {draft:composerText(),study:studySnapshot(),pdfs:pdfSnapshot(),pdfRotations:pdfRotationsSnapshot(),materialFolders:materialFoldersSnapshot(),pdfSplit:pdfSplitValue(),referenceVisible:formOpen(),chatWidth:parseInt(getComputedStyle(document.documentElement).getPropertyValue('--chat')),calcHeight:calcHeightPx(),theme:S.currentTheme,accent:S.currentAccent,readingSize:S.readingSize,readingWidth:S.readingWidth,codeSize:S.codeSize,pdfDark:S.pdfDark,a11y:S.a11y,composerPins:S.composerPins,composerAlong:S.composerAlong,composerHeight:Math.round(composerField()?.getBoundingClientRect().height??0),viewLayout:captureViewLayout(),modelRecents:modelRecentsSnapshot(),modelFavorites:modelFavoritesSnapshot(),modelDefault:modelDefaultSnapshot(),modelLast:modelLastSnapshot(),releaseNotesSeen:releaseNotesSeen(),studyPlan:studyPlanSnapshot()};}
/* A seta de Enviar só acende quando há o que enviar: texto (sem só espaços),
   imagem, PDF ou página do Ambitus na bandeja. A fila não conta: o botão envia o composer, e a
   fila tem o "Enviar agora" da própria faixa. O estado de Parar não muda. */
/** @example if (composerHasDraft()) sendDraft(); */
export function composerHasDraft(){return Boolean(composerText().trim()||S.attachments.length||S.pdfAttachments.length||tutorNotebookCount());}
export function paintComposerSend(){
 const send=$('#send');
 if(!send)return;
 send.classList.toggle('primary',composerHasDraft());
}
const layoutSaver=createLayoutSaver({state:S,desk:window.desk,snapshot:layoutSnapshot,onError:e=>toast(e.message)});
export function save(immediate=false){paintComposerSend();layoutSaver.save(immediate);}
/* O 2º leitor recolhido só pela largura (#578) continua aberto para o tutor:
   o que tira da contexto é o recolher de propósito, não o transitório. */
export function refs(){return S.includeRefs?S.panels.filter((p,i)=>p.path&&(i===0||formOpen())).map(p=>({path:p.path,page:p.page})):[];}
/* A linha de baixo do cabeçalho (r2): o PDF e a página que vão com a mensagem,
   mais a questão ativa. O desenho e o painel Contexto moram em
   `context-dock.mjs`; aqui só se pede a repintura nos fatos que mudam. */
export function updateContextSummary(){updateContextDock();}
/** Na aba Livre o nome da "matéria" é o da língua atual (o host manda o gravado); chamado na troca de idioma. */
export function relabelFreeCourseName(){
 if(S.workspace?.kind!=='free')return;
 S.activeCourseName=t('free.tab');
 updateWindowTitle();
}
export function updateWindowTitle(){document.title=[S.appConfig.desk?.title||'Summa',S.activeCourseName,S.panels[0]?.doc?`p. ${S.panels[0].page}`:''].filter(Boolean).join(' — ');}
/* Medidor de contexto e compactação automática: context-meter.mjs (#43 fase 2). */
installContextMeter();
/* O título da sessão no cabeçalho do tutor: o rótulo que o host monta
   (`courseSessions`) leva o prefixo do motor ("Claude Code · ") quando a sessão
   é do Claude Code; o cabeçalho mostra só o título e guarda o motor em
   `data-engine`. Sem rótulo conhecido, cai para "Sessão". */
const ENGINE_PREFIX=/^(?:Claude Code|OpenCode) · /;
export function sessionTitleOf(session){
 const label=String(session?.label||'').trim();
 /* O host prefixa o motor no rótulo; o cabeçalho mostra o assunto, não o
    motor. Sem tirar o do OpenCode, a data e o prefixo viravam "assunto" e o
    título repetia o motor (#57/#23). */
 const bare=label.replace(ENGINE_PREFIX,'').trim();
 return bare||t('session.untitled');
}
/* O nome que o cabeçalho e a lista mostram (#23, #27): o rótulo do host abre com
   a data ("10/10, 13:27 · assunto"), e a data já mora na linha de meta da lista
   de sessões. Aqui o rótulo se separa em data e assunto (fatos) e o núcleo
   (`tutorheader.sessionName`) escolhe o texto: o assunto, ou, sem assunto,
   "Sessão de <data e hora>" — duas sessões sem assunto não ficam iguais. O
   rótulo que vai ao disco e à busca de comandos não muda de formato. */
/* O núcleo `sessions` grava o preview do `/conferir` em português; a exibição traduz (#41). */
const STORED_CONFERIR_LABEL='Conferir Xournal++';
const DATE_PREFIX=/^(\d{2}\/\d{2},\s\d{2}:\d{2})(?:\s·\s)?/;
/** @type {Intl.DateTimeFormatOptions} */
const WHEN_FORMAT={day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'};
/* A data da sessão sai de `started` no idioma da interface; o prefixo do rótulo
   (sempre em português, é o que vai ao disco) só serve quando falta o horário. */
function sessionWhen(session,prefix){
 const started=Number(session?.started||0);
 return started>0?formatDate(started,WHEN_FORMAT):prefix;
}
export function sessionNameParts(session){
 const bare=sessionTitleOf(session);
 const found=DATE_PREFIX.exec(bare);
 const when=found?sessionWhen(session,found[1]):'';
 /* O rótulo do host já limpa o bloco interno do preview (`desk/lib.cjs`
    passa o preview pelo corte do núcleo antes de montar a nota). Aqui só se
    separam data e assunto; `displayUserText` não entra porque vale para todo
    texto do aluno e cortaria um "[Desk context]" no meio da fala. */
 const subject=bare.replace(DATE_PREFIX,'').trim().replace(/\s+/g,' ').trim();
 /* Sem data e sem assunto o título já é "Sessão"; ele próprio vira o assunto. */
 const shown=subject===STORED_CONFERIR_LABEL?t('conferir.sessionLabel'):subject;
 const text=translate(tutorHeaderCore.sessionName(shown||(when?'':t('session.untitled')),when));
 return {name:text,subject:!!subject,when};
}
export function sessionNameOf(session){return sessionNameParts(session).name;}
export function paintSessionTitle(){
 const title=$('#session-title');if(!title)return;
 const current=S.sessions.find(s=>s.path===S.currentSession);
 /* Na aba Livre o campo ao lado já mostra o título da sessão; repetir o padrão
    "Sessão livre" no cabeçalho gasta a linha com a mesma palavra duas vezes. */
 const named=sessionNameOf(current);
 const text=S.workspace?.kind==='free'&&displayFreeTitle(named)===t('free.title.placeholder')?t('session.untitled'):named;
 title.dataset.session=S.currentSession||'';
 title.dataset.engine=current?.engine||S.engine;
 const span=title.querySelector('.session-title-text');
 if(span)span.textContent=text;
 updateContextSummary();
 title.setAttribute('aria-label',t('session.aria',{name:text}));
}
export function fillSessions(data){
 /* Metadados do motor (engine/capabilities) entram ANTES do
    connect: o título, o menu de sessão nova e os controles gated dependem da
    sessão que está abrindo. */
 if(data&&typeof data==='object')applyEngineData(data);
 if(!data||typeof data!=='object')return;
 if(Array.isArray(data.sessions))S.sessions=data.sessions.filter(s=>s&&typeof s.path==='string'&&s.path).map(s=>({path:s.path,label:String(s.label||s.path),engine:sessionEngine(s.engine),preview:String(s.preview||''),started:Number(s.started||0),...(s.origin?{origin:s.origin}:{}),...(s.handoff?{handoff:s.handoff}:{})}));
 const previousSession=S.currentSession;
 S.currentSession=data.session||S.currentSession;
 if(previousSession!==S.currentSession)window.dispatchEvent(new Event('desk-conversation-changed'));
 paintSessionTitle();
}
export function applyStudy(study={}){$('#exercise-title').value=study.title||'';$('#pick-xopp').dataset.path=study.xopp||'';paintPickXopp();updateContextSummary();}
/* Sem arquivo o seletor diz o que faz, em --faint; com arquivo, o nome dele
   (#41: o texto padrão segue o idioma). O rótulo é um nó próprio para a seta ›
   do painel Contexto não sumir a cada repintura. */
export function paintPickXopp(){const button=$('#pick-xopp'),file=button.dataset.path||'';const label=button.querySelector('.pick-label');const text=file?file.split(/[/\\]/).at(-1):t('composer.pickXoppDefault');if(label)label.textContent=text;else button.textContent=text;button.toggleAttribute('data-empty',!file);button.title=file||t('composer.pickXoppTitle');}
/* O requisito de visão saiu daqui: anexar a captura não exige modelo com
   imagem — o aviso fica no `addAttachments`/envio. disabled/title do #check são
   só deste applier; o hidden é do `core/deskflags.bend` (flag conferir). */
function conferirEnabled(){return S.captureOk&&!S.busy;}
/* O Conferir captura o Xournal++ ou o programa que a pessoa escolheu (#35). O
   nome vem de `S.conferirApp` (`{app,key}` ou nulo = Xournal++); o texto do
   botão e a dica são do `core/conferir.bend`. */
export function conferirAppName(){return S.conferirApp?.app||(S.ambitusLink?AMBITUS_APP:conferirCore.defaultApp());}
/* Com o Ambitus pendurado na ponte e nenhum outro programa escolhido, o Conferir pede a página a ele (conferir-host.cjs). */
const AMBITUS_APP='Ambitus';
export function conferirViaAmbitus(){return !S.conferirApp&&S.ambitusLink;}
/* A dica do botão: pelo Ambitus a imagem é a página, não a janela (o núcleo só conhece a janela). */
export function conferirHintText(busy,app){
 if(!busy&&conferirViaAmbitus())return t('check.hint.ambitus',{shortcut:conferirShortcut()});
 return translate(conferirCore.hintFor(!!busy,app,conferirShortcut()));
}
/* O Ambitus (des)conectou na ponte: a disponibilidade do Conferir e o nome do botão acompanham. */
export function applyCaptureAvailability(data){
 S.captureOk=!!data?.captureAvailable;
 S.windowCaptureOk=!!data?.windowCaptureAvailable;
 S.ambitusLink=!!data?.ambitusLinked;
 updateCheckButton();
 window.dispatchEvent(new Event('desk-capture-availability'));
}
export function conferirShortcut(){return `${IS_MAC?'⌘':'Ctrl+'}⇧C`;}
function paintCheckLabel(el,app){
 const paintedAs=`${currentLanguage()}|${app}`;
 if(el.dataset.app===paintedAs&&el.querySelector('.label-full'))return;
 el.dataset.app=paintedAs;
 const full=document.createElement('span'),short=document.createElement('span');
 full.className='label-full';full.textContent=translate(conferirCore.buttonLabel(app));
 short.className='label-short';short.textContent=translate(conferirCore.shortLabel());
 el.innerHTML=icon('scan')+' ';
 el.append(full,short);
}
export function updateCheckButton(){
 const el=$('#check');if(!el)return;
 el.disabled=!conferirEnabled();
 const app=conferirAppName();
 paintCheckLabel(el,app);
 /* Em degrau `compact` o botão fica só com o ícone: o nome acessível segue completo (#43 ajustes pós-41). */
 el.setAttribute('aria-label',translate(conferirCore.buttonLabel(app)));
 /* Durante a resposta o botão segue travado, mas legível e com o motivo (#42). */
 el.title=S.captureOk?conferirHintText(!!S.busy,app):t('check.unavailable',{label:translate(conferirCore.buttonLabel(app))});
 el.classList.toggle('waiting',!!S.busy&&!!S.captureOk);
 paintWritingProgramLabels();
}
/* Configurações > Recursos: os dois rótulos seguem o programa escolhido no Conferir;
   sem escolha dizem "programa de escrita", como os prompts do tutor (#41, fase 1). */
function paintWritingProgramLabels(){
 const chosen=S.conferirApp?.app||'';
 const label=(id,named,generic)=>{const el=document.getElementById(id);if(el)el.textContent=chosen?t(named,{app:chosen}):t(generic);};
 label('cfg-desk-xournal-label','settings.features.xournal','settings.features.xournalGeneric');
 label('cfg-desk-conferir-label','settings.features.conferir','settings.features.conferirGeneric');
}
export function setBusy(value){S.busy=value;if(value){if(!S.busySince)S.busySince=Date.now();}else{S.busySince=0;S.busyStall=0;}setTabsDisabled(value||!!S.connecting||S.switching);const locked=value||!!S.connecting||S.switching;const title=$('#session-title');if(title)title.disabled=locked;setModelPickerDisabled(value||S.uncertain||!S.connected||capabilities().modelSelection!==true);setEffortStripDisabled(value||S.uncertain||!S.connected||capabilities().effort!==true);applyAttrsOn('#send',boxCore.sendButton(value));applyAttrsOn('#stop',boxCore.stopButton(value));$('#attach').disabled=value;$('#send').disabled=value;updateCheckButton();if(value)activity(message('tutor.thinking'));else if(S.connected)activity('');paintComposerSend();window.dispatchEvent(new CustomEvent('desk-busy',{detail:{busy:!!value}}));}
/* A trava das abas de matéria é árvore do núcleo (`core/tabsview.bend`,
   `courseTabsAt`: a matéria atual fica livre, as outras travam com a dica —
   #42); aqui só se registra o fato e o `main.mjs` re-renderiza as abas. O
   título da sessão e a sessão nova continuam travados direto. */
function setTabsDisabled(value){
 S.tabsLocked=!!value;
 for(const control of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('#session-title,#new-session')))control.disabled=!!value;
 window.dispatchEvent(new Event('desk-tabs-lock'));
}
const IS_MAC=typeof navigator!=='undefined'&&navigator.userAgent.includes('Mac');
function updateSettings(result){
 if(result?.engine)applyEngineData(result);
 if(Array.isArray(result?.models))S.modelCatalog=result.models;
 const current=result?.state?.model;
 /* Imagem: a capacidade do motor é estrutural (Claude transporte) e o modelo,
    quando conhecido, ainda precisa listar `image` — nunca dizemos "visão
    validada". A escolha do OpenCode chega sem capacidades (`{provider, id,
    name}`); o `input` sai do catálogo. Sem modelo conhecido (ex.: Claude),
    vale a capacidade. */
 const catalogInput=current?S.modelCatalog.find(m=>m.provider===current.provider&&m.id===current.id)?.input:null;
 const modelInput=Array.isArray(catalogInput)?catalogInput:(Array.isArray(current?.input)?current.input:null);
 S.supportsImages=capabilities().images===true&&(!modelInput||modelInput.includes('image'));
 updateMeter(result?.contextUsage||result?.state?.contextUsage);
 renderAutoCompact(result?.state);
 updateCheckButton();
 const claudeModel=result?.state?.selection?.model;
 renderModelPicker({catalog:S.modelCatalog,engine:S.engine,selected:S.engine==='claude'&&result?.state?.selection?['anthropic',claudeModel&&claudeModel!=='default'?claudeModel:'']:(current?[current.provider,current.id]:null),effort:result?.state?.thinkingLevel||defaultEffort(S.engine)});
  const levels=result?.levels||[];
 const level=result?.state?.thinkingLevel||defaultEffort(S.engine);
 S.effortLevels=levels.length||!isNativeEngine(S.engine)?levels:['default'];
 S.effortLevel=level;
 const picked=current?S.modelCatalog.find(m=>m.provider===current.provider&&m.id===current.id):null;
 /* O catálogo pode ainda não ter chegado; o modelo em uso continua vindo do
    estado da sessão, nunca some do indicador por causa de lista parcial (#528). */
 const shown=picked||current;
 /* O indicador mostra o nome curto: "DeepSeek: DeepSeek V4.1 Flash" vira "DeepSeek V4.1 Flash" (ajustes do indicador). */
 const source=S.engine==='claude'?{provider:'anthropic',id:''}:(shown||{provider:'',id:''});
 setTutorChoice(shown?shortModelName(translate(shown.name||shown.id)):'',level,source.provider,source.id);
 paintEffortStrip();/* depois da escolha: a frase de um nível só depende de haver modelo */
 setModelPickerDisabled(S.busy||S.uncertain||capabilities().modelSelection!==true);
 setEffortStripDisabled(S.busy||S.uncertain||capabilities().effort!==true);
}
const effortLabel=level=>effortLevelText(level,S.engine,t);
/* A faixa de esforço (acabamento da #59) com os níveis do motor; travada no Claude sem modelo, ela diz como ajustar. */
function paintEffortStrip(){renderEffortStrip({levels:S.effortLevels||[],value:S.effortLevel||'',label:effortLabel,title:isNativeEngine(S.engine)&&capabilities().effort!==true?t('effort.pickModel'):'',lone:t(S.choice?.model?'effort.fixed':'effort.pickModel')});}
/* A troca de idioma (#41) refaz o que a coluna do tutor escreveu por JS: os
   rótulos de esforço, o medidor, a compactação automática e a linha "Vai junto".
   O que a coluna pinta sozinha (estado, cabeçalho) escuta o evento por conta. */
/* A divisória dos leitores nasce no boot; a troca de idioma refaz o título. */
function paintReadersDividerTitle(){if(S.pdfDivider)S.pdfDivider.title=t('layout.readersResizeTitle');}
export function relabelTutorColumn(){
 applyEngineFacts();
 paintReadersDividerTitle();
 paintSessionTitle();
 paintPickXopp();
 updateContextSummary();
 updateCheckButton();
 paintEffortStrip();
 renderModelPicker();
 if(S.lastUsage!==undefined)updateMeter(S.lastUsage);
 renderAutoCompact({autoCompactionEnabled:S.autoCompact});
}
/* Relê o catálogo sem travar o seletor: abrir o popover pede uma atualização
   silenciosa, e o `settings` normal (troca) continua desabilitando os campos. */
export async function refreshModelCatalog(){
 try{updateSettings(await window.desk.settings({}));}catch{/* seletor segue com o último catálogo */}
}
export async function settings(change){
 if(S.uncertain&&(change?.model||change?.level)){toast(message('controls.uncertain'));return;}
 if(change?.model&&capabilities().modelSelection!==true){toast(message('controls.noModel'));return;}
 if(change?.level&&capabilities().effort!==true){toast(message('controls.noEffort'));return;}
 setModelPickerDisabled(true);setEffortStripDisabled(true);
 try{updateSettings(await window.desk.settings(change));}catch(e){toast(e.message);try{updateSettings(await window.desk.settings({}));}catch{}}
 finally{setModelPickerDisabled(S.busy||S.uncertain||capabilities().modelSelection!==true);setEffortStripDisabled(S.busy||S.uncertain||capabilities().effort!==true);}
}
export const THEME_LABELS={auto:'Tema: auto',light:'Tema: claro',dark:'Tema: escuro'};
/* O glifo do item de tema acompanha o estado (mesmo mapa do `themeIcon` do
   núcleo): auto = contraste, claro = sol, escuro = lua. */
export const THEME_ICONS={auto:'contrast',light:'sun',dark:'moon'};
export function applyTheme(value){
 S.currentTheme=['light','dark'].includes(value)?value:'auto';
 if(S.currentTheme==='auto')delete document.documentElement.dataset.theme;
 else document.documentElement.dataset.theme=S.currentTheme;
 /* A faixa de tema das Configurações acompanha a troca pela busca de comandos; a troca pela própria faixa vale na hora (o `pick` aplica e salva). */
 paintChoiceStrip($('#theme-mode'),S.currentTheme);
}
/* Cor de acento (ticket #9): estado de interface, como o tema. O nome do
   acento é o que o `desk.json` grava (núcleo `core/accent.bend`), nunca no
   `config.json`. O aplicador mora em `accent-state.mjs`, para este arquivo
   continuar no teto de linhas. */
import {ACCENTS, applyAccentState} from './accent-state.mjs';
export {ACCENTS};
export const applyAccent=(value)=>applyAccentState(S,value);
export function labelBtn(el,name,text){if(!el)return;el.innerHTML=`${icon(name)}${text?` <span>${text}</span>`:''}`;}
/* Cancelar a chamada (ticket #17): o host derruba o processo que está subindo
   e o `connect()` pendente rejeita; o catch dele lê `S.connectCancelled` para
   voltar a "desligado" em vez de "sem resposta". */
/* Falha de quem chama o tutor (sessão nova, abrir sessão, /compact, enviar):
   se o `connect()` não atendeu, a coluna já escreve o motivo com as saídas —
   um aviso flutuante repetiria o mesmo texto (#27). Outras falhas seguem como
   aviso. */
export function toastFailure(error){
 if(error&&error.connectFailure===true)return;
 toast(error&&error.message?error.message:String(error));
}
export async function cancelConnect(){
 if(!S.connecting)return false;
 S.connectCancelled=true;
 try{await window.desk.connectCancel();}catch{}
 return true;
}
/* Ligar/ligando/sem resposta moram na coluna (`tutor-state.mjs`, bloco
   `#tutor-state`): o estado e o motivo seguem por `S.link`; a linha
   `#activity` não repete "Chamando o tutor…" nem o erro de conexão. O voo tem
   identidade própria (`connect-flight.mjs`): só o corrente escreve em `S.*`. */
export const connect=createConnectRunner({S,setTabsDisabled,connectionState,applyEngineData,updateSettings,fillSessions,updateWindowTitle,showHistory,historyIdentityShown,message,toast});
/* Quem para a ponte (save-config, troca de matéria/sessão, relink de provedor)
   invalida o voo corrente: o `connect()` seguinte abre um voo novo mesmo na
   mesma sessão, e o resultado tardio do antigo é ignorado (#r5-D). */
export function invalidateConnect(){detachConnectFlight(S);}
/* O main parou a ponte de propósito (`tutor-relink.cjs`, promoção Livre,
   atualização de componente): o voo corrente não vale mais e a sessão corrente
   religa pelo motor dela — o host roteia o connect pelo motor da conversa, e
   religar só no OpenCode deixava a sessão Claude presa em "conectando" ou num
   "online" falso (revisão connect-parar, achado 2). */
/**
 * Invalida o voo corrente e religa a sessão corrente, para qualquer motor.
 * @returns {Promise<unknown>|undefined} o voo novo (ou nada, com o tutor ligado)
 * @example reconnectAfterBridgeStop().catch(()=>{});
 */
export function reconnectAfterBridgeStop(){invalidateConnect();S.connected=false;return connect();}
export function markCourseTab(id){
 for(const t of document.querySelectorAll('#course-tabs button[role="tab"]')){
  const active=t.dataset.id===id;t.classList.toggle('active',active);t.setAttribute('aria-selected',String(active));
 }
 /* O seletor da janela estreita acompanha a aba marcada (main.mjs). */
 window.dispatchEvent(new CustomEvent('desk-tab-marked',{detail:{id}}));
 updateWindowTitle();
}
/* Fatos das abas de matéria: a árvore é do `core/tabsview.bend` (o `main.mjs`
   aplica com o view-host); aqui ficam só os fatos que o resto do host usa — o
   nome da matéria ativa (título da janela e resumo de contexto), o id (aba
   ativa) e o "desabilitado" de conexão/troca. */
function updateCourseFacts(data){
 S.activeCourseName=data.workspace?.kind==='free'?t('free.tab'):(data.course||'');
 S.currentCourseId=data.courseId||'';
 setTabsDisabled(S.busy||!!S.connecting||S.switching);
}
/** A flag `desk` mudou sem reler a matéria (calculadora pelo ⌘K): reaplica as visibilidades. @returns {void} @example reapplyDeskFlags() */
export function reapplyDeskFlags(){applyDesk(S.appConfig.desk);}
function applyDesk(desk){
 const title=desk?.title||'Summa';
 /* Os padrões do núcleo vêm em português; o leitor e os menus os traduzem
    ao pintar (auditoria rodada 5). O digitado passa direto. */
 const specs=desk?.panels?.length?desk.panels:[{label:'Enunciado'},{label:'Formulário & apoio',toggle:'Formulário'}];
 const two=specs.length>1;
 /* `#reference-toggle` (hidden e rótulo) e `#xournal` (hidden) são decididos
    pelo `core/tabsview.bend` e aplicados no `renderMenus` do `main.mjs` — o
    mesmo fato do `desk` normalizado. O `aria-pressed` do toggle continua no
    host: o clique o atualiza sem re-render. */
 const flags={refsToggle:desk?.refsToggle!==false,endDay:desk?.endDay!==false,studyContext:desk?.studyContext!==false,conferir:desk?.conferir!==false};
 if(!flags.refsToggle)S.includeRefs=true;
 /* Os controles vivos do composer/sidebar (botão de referências, contexto de
    estudo, Conferir e o divisor da calculadora) são view do
    `core/deskflags.bend`: a flag vira `hidden` e, sem o botão de referências,
    o `aria-pressed` fica forçado em true (as referências seguem ligadas). Só
    atributos entram — texto, ícone e handlers são do index.html. O `#end-day`
    saiu daqui: virou item do menu Estudar, decidido pelo `core/tabsview.bend`
    com o fato `endDay` do `menuFactsOf`. */
 const facts={$:'DeskFlags',refsToggle:flags.refsToggle,includeRefs:!!S.includeRefs,studyContext:flags.studyContext,conferir:desk?.conferir!==false,calculator:desk?.calculator!==false};
 applyAttrsOn('#include-refs',deskFlagsCore.includeRefsButton(facts));
 applyAttrsOn('#study-context',deskFlagsCore.studyContextRow(facts));
 applyAttrsOn('#check',deskFlagsCore.conferirButton(facts));
 applyAttrsOn('#calc-divider',deskFlagsCore.calcDivider(facts));
 /* Itens do texto da ajuda: a decisão (`hidden`) vem do Bend (dialogsview). */
 applyHelpFlags(flags);
 /* A visibilidade da calculadora é decisão do `core/calcview.bend`; o render
    de boot do adaptador acontece antes do config, então re-aplicamos a view
    aqui com o fato já resolvido. */
 initCalculator();
 return {title,specs,two,flags};
}
let courseLoadGeneration=0;
/** @param {any} data @param {{publishWorkspace?: boolean}} [options] */
export async function loadCourse(data,{publishWorkspace=true}={}){
 const loadGeneration=++courseLoadGeneration;
 const previousCourseId=S.currentCourseId;
 const previousSession=S.currentSession;
 S.workspace=data.workspace||{kind:data.courseId==='mesa-free'?'free':'course',id:data.courseId||''};
 updateCourseFacts(data);
 resetAttachments();
 S.visibleEngines=Array.isArray(data.visibleEngines)?data.visibleEngines:null;S.captureOk=!!data.captureAvailable;S.windowCaptureOk=data.windowCaptureAvailable===undefined?S.captureOk:!!data.windowCaptureAvailable;S.ambitusLink=!!data.ambitusLinked;S.conferirApp=data.state?.conferirApp||null;S.appConfig={...(data.config||S.appConfig),platform:data.platform||S.appConfig.platform};
 S.deskVersion=data.deskVersion||S.deskVersion;
 if(typeof data.usesSystemNode==='boolean')S.usesSystemNode=data.usesSystemNode;
 const desk=applyDesk(S.appConfig.desk);
 fillSessions(data);
 /* Matéria diferente com a MESMA sessão (promoção Livre→matéria transfere a
    conversa): o `fillSessions` avisa na troca de sessão; aqui o escopo também
    mudou para quem congela matéria+sessão (chat lateral/avisos). */
 if(previousCourseId!==S.currentCourseId&&previousSession===S.currentSession)window.dispatchEvent(new Event('desk-conversation-changed'));
 settlePassivity(false);
 setPassivityEnabled(data.state.passivityNotice!==false);
 S.webSearch=data.state.webSearch===true;
 setComposerText(data.state.draft||'');
 paintComposerSend();
 applyTheme(data.state.theme);
 applyAccent(data.state.accent);applyDisplayState(S,data.state);S.a11y=applyAccessibility(data.state.a11y);
 S.composerPins=normalizeComposerPins(data.state.composerPins);S.composerAlong=data.state.composerAlong!==false;
 window.dispatchEvent(new Event('desk-composer-pins'));
 loadModelRecents(data.state.modelRecents);loadModelFavorites(data.state.modelFavorites);loadModelDefault(data.state.modelDefault);loadModelLast(data.state.modelLast);loadReleaseNotesSeen(data.state.releaseNotesSeen);
 // Esconder o recurso não apaga a questão nem o arquivo associado.
 applyStudy(data.state.study);
 /* Fila e bandeja guardadas da conversa: a faixa volta com o que ainda não foi
    aceito pelo tutor e os anexos pendentes voltam para a bandeja. Fila de outra
    execução nasce segurada — nada é enviado sozinho. */
 adoptQueue(data.pending);
 restoreAttachments(data.pending);
 for(const p of S.panels){p.version++;p.resize.disconnect();clearTimeout(p.resizeTimer);clearTimeout(p.zoomTimer);cancelAnimationFrame(p._visibleFrame);p.cancelRenders();}
 $('#pdf-grid').replaceChildren();S.library=data.library||[];
 /* Orientação por caminho: o mapa da matéria volta antes dos painéis, então o
    `load` de cada leitor já encontra a volta salva (legado sem mapa = 0). */
 restorePdfRotations(data.state.pdfRotations);
 loadMaterialFolders(data.state.materialFolders);
 /* Plano da matéria (#110): o Livre não tem plano; o da matéria anterior não pode ficar. */
 loadStudyPlan(S.workspace?.kind==='course'?data.state.studyPlan:null);window.dispatchEvent(new Event('desk-study-plan-changed'));
 /* Histórico Claude cacheado no descritor: o `init`/troca de conversa já o
    entrega e ele NÃO depende do connect ter dado certo — offline ou sem login,
    o que já foi conversado continua na tela (nunca um fallback para outro motor). O
    connect bem-sucedido reaplica a mesma lista depois. */
 if(Array.isArray(data.messages)||data.cards?.length)showHistory(Array.isArray(data.messages)?data.messages:[],data.cards||[],data.historyIdentity);
 /* Favoritos nomeados da matéria (popover do leitor): a lista inteira vem do
    main a cada troca de matéria — o nav.mjs monta as linhas do popover com isto. */
 S.bookmarks=Array.isArray(data.bookmarks)?data.bookmarks:[];
 S.reviewItems=Array.isArray(data.review)?data.review:[];
 S.panels=desk.specs.map((spec,i)=>new PdfPanel(i,spec.label));
 S.pdfDivider=desk.two?makePdfDivider():null;
 paintReadersDividerTitle();
 if(desk.two)S.panels[0].el.classList.add('pinned');
 /* Visibilidade do 2º painel ANTES do primeiro await: junto com o chrome
    (desk-chrome) o boot fica visível inteiro de uma vez — teste e usuário não
    leem o layout pela metade enquanto os PDFs carregam. */
 if(desk.two){
  S.refVisible=data.state.referenceVisible!==false;S.panels[1].el.hidden=!S.refVisible;if(S.pdfDivider)S.pdfDivider.hidden=!S.refVisible;$('#pdf-grid').classList.toggle('single',!S.refVisible);$('#reference-toggle')?.setAttribute('aria-pressed',String(S.refVisible));
  if(Number.isFinite(Number(data.state.pdfSplit)))setPdfSplitPct(Number(data.state.pdfSplit));
 }else{
  S.refVisible=false;$('#pdf-grid').classList.add('single');
 }
 updateCheckButton();
 updateCourseFacts(data);
 updateWindowTitle();
 /* Registro do "Encerrar por hoje" (Retomar/Esquecer) no bloco da coluna, acima do resumo de
    contexto: o título do cartão leva a matéria, então só depois dos fatos da
    matéria — e nada é enviado aqui. */
 setResumeRecord(data.resume);
 /* O chrome da matéria (abas + menus) é do `core/tabsview.bend`, aplicado no
    `renderTabsView`/`renderMenus` do main.mjs: avisar aqui fecha o vão antes do
    carregamento dos PDFs — abas e itens de menu ficam prontos no mesmo tick que
    os controles do composer (chrome pela metade deixa o #course-tabs vazio). */
 /* Publicar antes dos awaits invalida resultados da conversa anterior e
    atualiza as abas junto com os fatos do host. Ações livres publicam depois
    de aplicar, para não invalidar a própria geração que as protege. */
 if(publishWorkspace)window.dispatchEvent(new CustomEvent('desk-workspace',{detail:data}));
 window.dispatchEvent(new Event('desk-chrome'));
 const preferred=data.preferred||[];
 const loads=[];
 for(let i=0;i<S.panels.length;i++){
  const saved=data.state.pdfs?.[i];
  if(saved?.path&&!S.library.some(p=>p.path===saved.path)){S.library.push({path:saved.path,name:saved.path.split(/[/\\]/).at(-1),folder:''});S.panels[i].populate();}
  const path=saved?.path||preferred[i];
  if(saved?.minimized)S.panels[i].toggleMinimized(true);
  if(path)loads.push(S.panels[i].load(path,saved||{}));
 }
 /* A área de apoio entra depois dos painéis (e com os caminhos já definidos):
    por matéria ela decide Formulário×Chat lateral e move o painel 2 para o slot
    — o estado do leitor vive no painel, nenhum PDF recarrega por causa disso. */
 beginSupport({courseId:S.currentCourseId,two:desk.two,formLabel:desk.specs[1]?.label,referenceVisible:S.refVisible,sidechatDetached:data.state?.sidechatDetached===true,sidechatAlwaysOnTop:data.state?.sidechatAlwaysOnTop===true});
 attachSupport(S.panels,S.pdfDivider);
 await Promise.all(loads);
 if(loadGeneration!==courseLoadGeneration)return false;
 updateContextSummary();
 document.documentElement.style.setProperty('--chat',(data.state.chatWidth||390)+'px');
 document.documentElement.style.setProperty('--calc',(data.state.calcHeight||220)+'px');
 applyComposerHeight(composerField(),$('#chat'),data.state.composerHeight);
 window.dispatchEvent(new CustomEvent('desk-layout-ready',{detail:{layout:data.state.viewLayout??null}}));
 save();
 return true;
}
/* O tutor esperando resposta (`#pi-dialog` aberto) não é ocioso mesmo com o
   `busy` solto: trocar de matéria embora abandonaria a pergunta. */
function promptPending(){return !!S.dialogPending;}
async function waitIdle(){for(let i=0;i<80;i++){if(!S.busy&&!S.connecting&&!promptPending())return true;await new Promise(r=>setTimeout(r,150));}return !S.busy&&!S.connecting&&!promptPending();}
/* `{connect:false}`: a primeira matéria criada na primeira abertura não liga o
   tutor sozinha quando o motor não foi encontrado (o aviso da coluna já diz). */
/** @param {any} id @param {{connect?: boolean, load?: () => Promise<any>}} [options] `load` troca por outro IPC que também navega (#228) */
export async function switchCourse(id,{connect:autoConnect=true,load}={}){
 if(S.switching)return;
 /* Com o turno aberto a troca é recusada pelo host; avisar antes do `waitIdle`
    evita 12 s de silêncio no atalho (⌘2) até o toast de recusa. */
 if(S.busy){toast(message('course.stopFirst'));return;}
 if(promptPending()){toast(message('course.answerFirst'));return;}
 await waitIdle();
 deactivateGeogebra();
 const tab=document.querySelector(`#course-tabs button[data-id="${CSS.escape(id)}"]`);
 if(!tab||tab.classList.contains('active'))return;
 S.switching=true;setTabsDisabled(true);invalidateConnect();
 try{
  await layoutSaver.write();
  const data=await (load?load():window.desk.switchCourse(id));
  /* A matéria troca junto com a conversa ativa dela: metadados do motor antes
     do vazio e do connect para o rótulo e as capacidades já serem os novos. */
  applyEngineData(data);
  setLegacySession(false);S.connected=false;connectionState('');$('#messages').replaceChildren();
  /* Fatos da matéria e aba ativos antes dos PDFs montarem (o `loadCourse`
     antigo chamava `renderTabs(data); updateWindowTitle()` logo depois do IPC);
     o `loadCourse` abaixo refaz os mesmos fatos com a biblioteca pronta. */
  updateCourseFacts(data);
  markCourseTab(id);
  renderModelPicker({catalog:[],selected:null});S.effortLevels=[];S.effortLevel='';setTutorChoice('','');paintEffortStrip();
  setBusy(false);await loadCourse(data);if(autoConnect)connect().catch(()=>{});
 }catch(e){toast(e.message);}finally{S.switching=false;setTabsDisabled(S.busy||!!S.connecting);}
}
function deskLogError(line){try{window.desk.logError(String(line??'').slice(0,4000)).catch(()=>{});}catch{}}
window.addEventListener('error',e=>deskLogError(e?.error?.stack||e?.message||e));
window.addEventListener('unhandledrejection',e=>{const reason=e?.reason;deskLogError(reason&&(reason.stack||reason.message)||reason||'rejeição sem motivo');});
