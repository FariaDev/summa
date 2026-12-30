// @ts-check
import {icon} from '../icons.mjs';
import {createLayoutSaver} from './layout-save.mjs';
import {noteOwnScroll} from './chat/chat-scroll-view.mjs';
export {distanceFromEnd,revealInChat,applyChatScroll} from './chat/chat-scroll-view.mjs';
import {drawAfterPdf} from './history/history-after-pdf.mjs';
import {showHistory,historyIdentityShown,resetAttachments,restoreAttachments} from './chat/chat.mjs';
import {setPassivityEnabled,settlePassivity} from './chat/passivity-notice.mjs';
import {adopt as adoptQueue} from './queue/queue.mjs';
import {setResumeRecord} from './resume.mjs';
import {PdfPanel,makePdfDivider,setPdfSplitPct,pdfSplitValue} from './pdf/pdf.mjs';
import {pdfRotationsSnapshot,restorePdfRotations} from './pdf/pdf-rotations.mjs';
import {pdfPaperChosenDark,pdfPapersSnapshot,restorePdfPapers} from './pdf/pdf-papers.mjs';
import {beginTabs,hiddenPdfSnapshot,tabsSnapshot} from './tabs.mjs';import {restoreTabs} from './tabs-model.mjs';import {resetPdfMemory} from './pdf/pdf-memory.mjs';
import {deactivateGeogebra} from './ggb.mjs';
import {initCalculator} from './calc.mjs';
import {beginCourse as beginSupport,attachPanels as attachSupport,formOpen,savedSupport} from './support.mjs';import {setAlwaysOnTop} from './sidechat/sidechat-detach.mjs';
import deskFlagsCore from './generated/deskflags.core.js';
import conferirCore from './generated/conferir.core.js';
import boxCore from './generated/composerbox.core.js';
import {applyHelpFlags} from './dialogs.mjs';
import deliveryCore from './generated/agentdelivery.core.js';
import {captureViewLayout} from './layout-presets.mjs';
import {t,text as translate,currentLanguage} from './ui-text.mjs';
import {updateContextDock,contextDockOpen} from './context-dock.mjs';
import {message} from './i18n.mjs';
import {applyAttrsOn} from './live-view.mjs';import {turnWait} from './chat/turn-wait.mjs';
import {updateMeter,renderAutoCompact,refreshMeter,installContextMeter} from './context-meter.mjs';
export {refreshMeter};
import {toast,connectionState,activity,activityLive} from './toast-queue.mjs';
export {toast,connectionState,activity,activityLive};
import {sessionTitleOf,sessionNameParts,sessionNameOf,paintSessionTitle,fillSessions} from './session-labels.mjs';
export {sessionTitleOf,sessionNameParts,sessionNameOf,paintSessionTitle,fillSessions};
import {setLegacySession} from './visible-engines-ui.mjs';
import {loadReleaseNotesSeen,releaseNotesSeen} from './release-notes.mjs';import {loadMaterialFolders,materialFoldersSnapshot} from './material-picker-ui.mjs';import {shortModelName} from './model-picker.mjs';import {renderModelPicker,setModelPickerDisabled,loadModelRecents,modelRecentsSnapshot,loadModelFavorites,modelFavoritesSnapshot,loadModelDefault,modelDefaultSnapshot,loadModelLast,modelLastSnapshot} from './model-picker-ui.mjs';import {renderEffortStrip,setEffortStripDisabled,effortLevelText} from './effort-strip.mjs';import {knownEngine,isNativeEngine,defaultEffort,defaultCapability} from './engine-facts.mjs';
import {detachConnectFlight,createConnectRunner} from './connect-flight.mjs';
import {applyDisplayState} from './settings/display-preferences.mjs';import {applyAccessibility,DEFAULT_ACCESSIBILITY} from './settings/accessibility-preferences.mjs';import {paintChoiceStrip} from './settings/choice-strip.mjs';
import {visibleRefs,refGoes,flipRef,clearRefs,chosenChatWidth} from './tutor/tutor-prefs.mjs';
import {normalizeComposerPins} from './composer/composer-pins.mjs';
import {loadStudyPlan,studyPlanSnapshot} from './study/study-plan.mjs';
import {applyComposerHeight,composerHeightToSave} from './composer/composer-resize.mjs';import {chosenComposerHeight} from './composer/composer-height.mjs';import {composerField,composerText,setComposerText} from './composer/composer-field.mjs';
import {tutorNotebookCount} from './tutor/tutor-notebooks.mjs';
import {tempoMark} from './startup-marks.mjs';
import {platformKeyText} from './platform-key-text.mjs';

/* Quem chama sabe o tipo do elemento (input, select, dialog...), por isso `any`. */
/** @param {string} s @returns {any} */
export function $(s){return document.querySelector(s);}
export const S={supportsImages:true,switching:false,trayMoving:false,modelCatalog:[],library:/** @type {{name: string, path: string, folder?: string}[]} */ ([]),panels:/** @type {import('./pdf/pdf.mjs').PdfPanel[]} */ ([]),pdfDivider:/** @type {HTMLElement|null} */ (null),connected:false,connecting:null,busy:false,connectCancelled:false,busySince:0,busyStall:0,healthFails:0,refVisible:true,saveTimer:0,currentSession:'',sessions:/** @type {{path: string, label: string, engine: string, preview: string, started: number, origin?: any, handoff?: any}[]} */ ([]),captureOk:false,windowCaptureOk:false,ambitusLink:false,includeRefs:true,appConfig:{},dialogPending:false,activeCourseName:'',currentTheme:'auto',currentAccent:'graphite',readingSize:'normal',readingWidth:'normal',codeSize:'normal',pdfDark:'invert',a11y:{...DEFAULT_ACCESSIBILITY},composerPins:/** @type {string[]} */ ([]),composerAlong:true,offlineNotice:true,webSearch:false,ggbActive:false,currentCourseId:'',workspace:/** @type {{kind: string, id?: string, title?: string}|null} */ (null),autoCompact:false,sendAttemptId:'',bookmarks:/** @type {{name: string, path: string, page: number}[]} */ ([]),reviewItems:[],reviewActive:false,attachments:/** @type {any[]} */ ([]),pdfAttachments:/** @type {any[]} */ ([]),attachGen:0,deskVersion:'',usesSystemNode:true,engine:'opencode',detected:{},capabilities:null,conversationStatus:null,uncertain:false,turnCancelled:false,effortLevels:[],effortLevel:'',visibleEngines:null,legacySession:false};
/* Fatos do indicador de modelo e esforço (ticket #14): o estado de conexão
   (`state` + rótulo que o host já usa no ponto) e a escolha em uso. Quem mostra
   é o `tutor-header.mjs`; o evento `desk-tutor-link` evita o ciclo de imports.
   `reason` é o motivo que o motor devolveu quando o estado é `error` (ticket
   #17): quem o diz na coluna é o `tutor-state.mjs`. */
S.link={state:'',label:'',reason:''};
S.choice={model:'',level:'',provider:'',id:''};
export function announceLink(){try{window.dispatchEvent(new Event('desk-tutor-link'));}catch{}}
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
 /* Presença do OpenCode vem no mesmo payload (initialData e connect); o connect não repete `detectedOpenCode`, então o anterior fica. */
 if(typeof data.detectedOpenCode==='string')S.detected.opencode=data.detectedOpenCode;
 /* Claude fora da vista some de Configurações e dos créditos. */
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
/* Os dois leitores primeiro; depois as abas fora de vista, no mesmo formato. */
function pdfSnapshot(){return [...S.panels.map(p=>({path:p.path,page:p.page,zoom:p.zoom,rotation:p.rotation||0,scrollX:p.scrollX||0,scrollY:p.scrollY||0,invert:pdfPaperChosenDark(p.path),minimized:false})),...hiddenPdfSnapshot()];}
export function calcHeightPx(){return parseInt(getComputedStyle(document.documentElement).getPropertyValue('--calc'))||220;}
export function studySnapshot(){return {title:$('#exercise-title').value.trim(),xopp:$('#pick-xopp').dataset.path||''};}
/* Páginas abertas (caminho + página) para o registro do Encerrar: os PDFs da
   mesa na ordem dos painéis — a forma e o teto saem do núcleo (`core/resume.bend`). */
export function pageRefs(){return S.panels.filter(p=>p.path).map(p=>({path:p.path,page:p.page}));}
/** A página aberta: a do primeiro leitor com PDF à vista. Com uma ferramenta na
 * frente (o Plano ligando uma tarefa), vale a que está atrás dela.
 * @returns {{path: string, page: number} | null}
 * @example const ref = visiblePageRef();
 */
export function visiblePageRef(){
 const panels=/** @type {{path: string | null, page: number}[]} */ (S.panels);
 const panel=panels.find((p,i)=>p.path&&(i===0||S.refVisible));
 return panel?.path?{path:panel.path,page:panel.page}:null;
}
export function layoutSnapshot(){return {draft:composerText(),study:studySnapshot(),pdfs:pdfSnapshot(),tabs:tabsSnapshot(),pdfRotations:pdfRotationsSnapshot(),pdfPapers:pdfPapersSnapshot(),materialFolders:materialFoldersSnapshot(),pdfSplit:pdfSplitValue(),referenceVisible:formOpen(),chatWidth:parseInt(getComputedStyle(document.documentElement).getPropertyValue('--chat')),calcHeight:calcHeightPx(),theme:S.currentTheme,accent:S.currentAccent,readingSize:S.readingSize,readingWidth:S.readingWidth,codeSize:S.codeSize,pdfDark:S.pdfDark,a11y:S.a11y,composerPins:S.composerPins,composerAlong:S.composerAlong,offlineNotice:S.offlineNotice,composerHeight:composerHeightToSave(composerField()),viewLayout:captureViewLayout(),modelRecents:modelRecentsSnapshot(),modelFavorites:modelFavoritesSnapshot(),modelDefault:modelDefaultSnapshot(),modelLast:modelLastSnapshot(),releaseNotesSeen:releaseNotesSeen(),studyPlan:studyPlanSnapshot()};}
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
   o que tira da contexto é o recolher de propósito, não o transitório. O
   leitor que invalidou o PDF (failReason) também sai: o painel já diz a
   falha e o "Vai junto" não pode continuar prometendo o arquivo quebrado
   (auditoria rodada 4, achado 7). */
export function refs(){return openRefs().filter(ref=>refGoes(ref.path));}
/** Os PDFs à vista que podem ir com a mensagem, ligados ou não em "Vai junto". @returns {{path: string, page: number}[]} @example openRefs() */
export function openRefs(){return visibleRefs(S.panels,S.refVisible);}
/** Liga ou desliga um PDF em "Vai junto". @param {string} path @example toggleRef('/a.pdf') */
export function toggleRef(path){if(S.appConfig.desk?.refsToggle===false)return;flipRef(path);updateContextSummary();}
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
/* A letra de cada degrau na 1.5.3, que gravava a altura padrão da caixa como escolhida. */
const LEGACY_READING_PX=/** @type {Record<string,number>} */({small:14,large:16,larger:17});
export function conferirShortcut(){return platformKeyText('⌘⇧C');}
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
export function setBusy(value){S.busy=value;if(value){if(!S.busySince)S.busySince=Date.now();}else{S.busySince=0;S.busyStall=0;}setTabsDisabled(value||!!S.connecting||S.switching);const locked=value||!!S.connecting||S.switching;const title=$('#session-title');if(title)title.disabled=locked;setModelPickerDisabled(value||S.uncertain||!S.connected||capabilities().modelSelection!==true);setEffortStripDisabled(value||S.uncertain||!S.connected||capabilities().effort!==true);applyAttrsOn('#send',boxCore.sendButton(value));applyAttrsOn('#stop',boxCore.stopButton(value));$('#attach').disabled=value;$('#send').disabled=value;updateCheckButton();if(value)activity(message('tutor.thinking'));else if(S.connected)activity('');turnWait(!!value,{since:S.busySince||undefined});paintComposerSend();window.dispatchEvent(new CustomEvent('desk-busy',{detail:{busy:!!value}}));}
/* A trava das abas de matéria é árvore do núcleo (`core/tabsview.bend`,
   `courseTabsAt`: a matéria atual fica livre, as outras travam com a dica —
   #42); aqui só se registra o fato e o `main.mjs` re-renderiza as abas. O
   título da sessão e a sessão nova continuam travados direto. */
function setTabsDisabled(value){
 S.tabsLocked=!!value;
 for(const control of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('#session-title,#new-session')))control.disabled=!!value;
 window.dispatchEvent(new Event('desk-tabs-lock'));
}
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
 renderModelPicker({catalog:S.modelCatalog,engine:S.engine,selected:current?[current.provider,current.id]:null,effort:result?.state?.thinkingLevel||defaultEffort(S.engine)});
  const levels=result?.levels||[];
 const level=result?.state?.thinkingLevel||defaultEffort(S.engine);
 S.effortLevels=levels.length||!isNativeEngine(S.engine)?levels:['default'];
 S.effortLevel=level;
 const picked=current?S.modelCatalog.find(m=>m.provider===current.provider&&m.id===current.id):null;
 /* O catálogo pode ainda não ter chegado; o modelo em uso continua vindo do
    estado da sessão, nunca some do indicador por causa de lista parcial (#528). */
 const shown=picked||current;
 /* O indicador mostra o nome curto: "DeepSeek: DeepSeek V4.1 Flash" vira "DeepSeek V4.1 Flash" (ajustes do indicador). */
 const source=shown||{provider:'',id:''};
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
/* Cor de destaque: estado de interface, como o tema. O nome do
   acento é o que o `desk.json` grava (núcleo `core/accent.bend`), nunca no
   `config.json`. O aplicador mora em `accent-state.mjs`, para este arquivo
   continuar no teto de linhas. */
import {ACCENT_IDS, applyAccentState} from './accent-state.mjs';
export {ACCENT_IDS};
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
 const padrao=[{label:'Enunciado'},{label:'Formulário & apoio',toggle:'Formulário'}];
 /* São sempre dois leitores: quem configurou um só começa com uma aba à vista e
    pode pôr outra ao lado. */
 const specs=desk?.panels?.length?[...desk.panels,...padrao.slice(desk.panels.length)]:padrao;
 /* `#reference-toggle` (hidden e rótulo) e `#xournal` (hidden) são decididos
    pelo `core/tabsview.bend` e aplicados no `renderMenus` do `main.mjs` — o
    mesmo fato do `desk` normalizado. O `aria-pressed` do toggle continua no
    host: o clique o atualiza sem re-render. */
 const flags={refsToggle:desk?.refsToggle!==false,endDay:desk?.endDay!==false,studyContext:desk?.studyContext!==false,conferir:desk?.conferir!==false};
 if(!flags.refsToggle)clearRefs();
 /* Os controles vivos do composer/sidebar (botão de referências, contexto de
    estudo, Conferir e o divisor da calculadora) são view do
    `core/deskflags.bend`: a flag vira `hidden` e, sem o botão de referências,
    o `aria-pressed` fica forçado em true (as referências seguem ligadas). Só
    atributos entram — texto, ícone e handlers são do index.html. O `#end-day`
    saiu daqui: virou item do menu Estudar, decidido pelo `core/tabsview.bend`
    com o fato `endDay` do `menuFactsOf`. */
 const facts={$:'DeskFlags',refsToggle:flags.refsToggle,includeRefs:true,studyContext:flags.studyContext,conferir:desk?.conferir!==false,calculator:desk?.calculator!==false};
 applyAttrsOn('#study-context',deskFlagsCore.studyContextRow(facts));
 applyAttrsOn('#check',deskFlagsCore.conferirButton(facts));
 /* Itens do texto da ajuda: a decisão (`hidden`) vem do Bend (dialogsview). */
 applyHelpFlags(flags);
 /* A visibilidade da calculadora é decisão do `core/calcview.bend`; o render
    de boot do adaptador acontece antes do config, então re-aplicamos a view
    aqui com o fato já resolvido. */
 initCalculator();
 return {title,specs,flags};
}
let courseLoadGeneration=0;
/** @param {any} data @param {Promise<any>[]} loads @param {number} generation */
async function drawSavedHistory(data,loads,generation){
 const messages=Array.isArray(data.messages)?data.messages:[],cards=data.cards||[];
 if(!messages.length&&!cards.length)return;
 await drawAfterPdf({loads,pageDrawn:()=>!!document.querySelector('#pdf-grid [data-rendered]'),readerVisible:()=>!!$('#pdf-grid').offsetParent,
  isCurrent:()=>generation===courseLoadGeneration,listEmpty:()=>!$('#messages').childElementCount,draw:()=>showHistory(messages,cards,data.historyIdentity)});
}
/* Aplica o `initialData` ao `S` de forma síncrona — todas as atribuições de
   estado da troca de matéria moram aqui, num lugar só (#722). O
   `loadCourse` é o orquestrador fino: publica o workspace, carrega os
   leitores e fecha o layout; nada aqui espera rede nem PDF. */
/** @param {any} data */
function applyCourseData(data){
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
 S.composerPins=normalizeComposerPins(data.state.composerPins);S.composerAlong=data.state.composerAlong!==false;S.offlineNotice=data.state.offlineNotice!==false;
 window.dispatchEvent(new Event('desk-composer-along'));
 loadModelRecents(data.state.modelRecents);loadModelFavorites(data.state.modelFavorites);loadModelDefault(data.state.modelDefault);loadModelLast(data.state.modelLast);loadReleaseNotesSeen(data.state.releaseNotesSeen);
 // Esconder o recurso não apaga a questão nem o arquivo associado.
 applyStudy(data.state.study);
 /* Fila e bandeja guardadas da conversa: a faixa volta com o que ainda não foi
    aceito pelo tutor e os anexos pendentes voltam para a bandeja. Fila de outra
    execução nasce segurada — nada é enviado sozinho. */
 adoptQueue(data.pending);
 restoreAttachments(data.pending);
 for(const p of S.panels){p.version++;p.resize.disconnect();p.unwatchWidth?.();clearTimeout(p._pageTimer);clearTimeout(p.resizeTimer);clearTimeout(p.zoomTimer);cancelAnimationFrame(p._visibleFrame);p.cancelRenders();}
 $('#pdf-grid').replaceChildren();S.library=data.library||[];
 /* Orientação por caminho: o mapa da matéria volta antes dos painéis, então o
    `load` de cada leitor já encontra a volta salva (legado sem mapa = 0). */
 restorePdfRotations(data.state.pdfRotations);restorePdfPapers(data.state.pdfPapers,data.state.pdfs||[]);
 loadMaterialFolders(data.state.materialFolders);
 /* Plano da matéria (#110): o Livre não tem plano; o da matéria anterior não pode ficar. */
 loadStudyPlan(S.workspace?.kind==='course'?data.state.studyPlan:null);window.dispatchEvent(new Event('desk-study-plan-changed'));
 /* Histórico Claude cacheado no descritor: o `init`/troca de conversa já o
    entrega e ele NÃO depende do connect ter dado certo — offline ou sem login,
    o que já foi conversado continua na tela (nunca um fallback para outro motor). O
    connect bem-sucedido reaplica a mesma lista depois. Aqui a lista só esvazia:
    quem desenha é o `drawSavedHistory`, depois da primeira página do PDF. */
 if(Array.isArray(data.messages)||data.cards?.length)showHistory([]);
 /* Favoritos nomeados da matéria (popover do leitor): a lista inteira vem do
    main a cada troca de matéria — o nav.mjs monta as linhas do popover com isto. */
 S.bookmarks=Array.isArray(data.bookmarks)?data.bookmarks:[];
 S.reviewItems=Array.isArray(data.review)?data.review:[];
 for(const old of S.panels||[])(old.destroy?old.destroy():old.dropDrawnPages?.());
 S.panels=desk.specs.map((spec,i)=>new PdfPanel(i,spec.label));
 S.pdfDivider=makePdfDivider();
 paintReadersDividerTitle();
 S.panels[0].el.classList.add('pinned');
 /* Visibilidade do 2º painel ANTES do primeiro await: junto com o chrome
    (desk-chrome) o boot fica visível inteiro de uma vez — teste e usuário não
    leem o layout pela metade enquanto os PDFs carregam. */
 /* As abas da matéria: o que foi salvo, ou o que a 1.5.3 deixou nos dois leitores. */
 const segundo=savedSupport(S.currentCourseId);
 S.restored=restoreTabs({pdfs:data.state.pdfs||[],tabs:data.state.tabs,preferred:data.preferred||[],
  secondVisible:(S.appConfig.desk?.panels?.length??2)>1&&(segundo?segundo.tab==='form'&&segundo.open:data.state.referenceVisible!==false),
  sidechat:segundo?.tab==='chat'&&segundo.open});
 S.refVisible=S.restored.beside;S.panels[1].el.hidden=!S.refVisible;S.pdfDivider.hidden=!S.refVisible;$('#pdf-grid').classList.toggle('single',!S.refVisible);
 if(Number.isFinite(Number(data.state.pdfSplit)))setPdfSplitPct(Number(data.state.pdfSplit));
 updateCheckButton();
 updateCourseFacts(data);
 updateWindowTitle();
 /* Registro do "Encerrar por hoje" (Retomar/Esquecer) no bloco da coluna, acima do resumo de
    contexto: o título do cartão leva a matéria, então só depois dos fatos da
    matéria — e nada é enviado aqui. */
 setResumeRecord(data.resume);
 return desk;
}
/** @param {any} data @param {{publishWorkspace?: boolean}} [options] */
export async function loadCourse(data,{publishWorkspace=true}={}){
 tempoMark('summa:loadcourse-start',String(data?.courseId||''));
 const loadGeneration=++courseLoadGeneration;
 const desk=applyCourseData(data);
 /* O chrome da matéria (abas + menus) é do `core/tabsview.bend`, aplicado no
    `renderTabsView`/`renderMenus` do main.mjs: avisar aqui fecha o vão antes do
    carregamento dos PDFs — abas e itens de menu ficam prontos no mesmo tick que
    os controles do composer (chrome pela metade deixa o #course-tabs vazio). */
 /* Publicar antes dos awaits invalida resultados da conversa anterior e
    atualiza as abas junto com os fatos do host. Ações livres publicam depois
    de aplicar, para não invalidar a própria geração que as protege. */
 if(publishWorkspace)window.dispatchEvent(new CustomEvent('desk-workspace',{detail:data}));
 window.dispatchEvent(new Event('desk-chrome'));
 const {pdfs,order,active,beside}=S.restored;
 resetPdfMemory(pdfs);
 for(const saved of pdfs)if(!S.library.some(p=>p.path===saved.path))S.library.push({path:String(saved.path),name:String(saved.path).split(/[/\\]/).at(-1)||'',folder:''});
 /* A área de apoio entra antes de os PDFs abrirem: lado a lado ou uma folha só,
    e o segundo leitor vai para o lugar dele. */
 beginSupport(beside);setAlwaysOnTop(data.state?.sidechatAlwaysOnTop===true);
 attachSupport(S.panels);
 const loads=S.panels.flatMap((panel,i)=>{panel.populate();return pdfs[i]?.path?[panel.load(pdfs[i].path,pdfs[i])]:[];});
 beginTabs(order,active);
 const history=drawSavedHistory(data,loads,loadGeneration);
 await Promise.all(loads);tempoMark('summa:loadcourse-pdfs-done',String(data?.courseId||''));
 if(loadGeneration!==courseLoadGeneration)return false;
 updateContextSummary();
 const chatWidth=chosenChatWidth(data.state.chatWidth);
 if(chatWidth===null)document.documentElement.style.removeProperty('--chat');
 else document.documentElement.style.setProperty('--chat',chatWidth+'px');
 document.documentElement.style.setProperty('--calc',(data.state.calcHeight||220)+'px');
 applyComposerHeight(composerField(),$('#chat'),chosenComposerHeight(data.state.composerHeight,LEGACY_READING_PX[String(S.readingSize)]||15));
 window.dispatchEvent(new CustomEvent('desk-layout-ready',{detail:{layout:data.state.viewLayout??null}}));
 save();
 await history;
 return loadGeneration===courseLoadGeneration;
}
/* O tutor esperando resposta (`#pi-dialog` aberto) não é ocioso mesmo com o
   `busy` solto: trocar de matéria embora abandonaria a pergunta. */
function promptPending(){return !!S.dialogPending;}
async function waitIdle(){for(let i=0;i<80;i++){if(!S.busy&&!S.connecting&&!promptPending())return true;await new Promise(r=>setTimeout(r,150));}return !S.busy&&!S.connecting&&!promptPending();}
/* `{connect:false}`: a primeira matéria criada na primeira abertura não liga o
   tutor sozinha quando o motor não foi encontrado (o aviso da coluna já diz). */
/** @param {any} id @param {{connect?: boolean, load?: () => Promise<any>}} [options] `load` troca por outro IPC que também navega (#228) */
export async function switchCourse(id,{connect:autoConnect=true,load}={}){
 if(S.switching)return;tempoMark('summa:course-request',String(id));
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
  setBusy(false);await loadCourse(data);tempoMark('summa:course-ready',String(id));if(autoConnect)connect().catch(()=>{});
 }catch(e){toast(e.message);}finally{S.switching=false;setTabsDisabled(S.busy||!!S.connecting);window.dispatchEvent(new Event('desk-tray-changed'));}
}
export function deskLogError(line){try{window.desk.logError(String(line??'').slice(0,4000)).catch(()=>{});}catch{}}
window.addEventListener('error',e=>deskLogError(e?.error?.stack||e?.message||e));
window.addEventListener('unhandledrejection',e=>{const reason=e?.reason;deskLogError(reason&&(reason.stack||reason.message)||reason||'rejeição sem motivo');});
