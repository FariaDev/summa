// @ts-check
import {openDialog} from './open-dialog.mjs';
import './composer/composer-field-element.mjs';
import {tempoMark} from './startup-marks.mjs';
import {bindPointerDrag} from './pointer-drag.mjs';
import {xournalMenuAvailable} from './study/xournal-menu.mjs';
import {icon} from '../icons.mjs';
import {$,S,toast,reapplyDeskFlags,updateWindowTitle,toastFailure,conferirAppName,updateCheckButton,applyCaptureAvailability,cancelConnect,connectionState,save,studySnapshot,pageRefs,refs,layoutSnapshot,updateContextSummary,applyStudy,applyTheme,applyAccent,ACCENT_IDS,labelBtn,settings,connect,invalidateConnect,loadCourse,switchCourse,supportsCapability,relabelTutorColumn,relabelFreeCourseName,paintComposerSend} from './state.mjs';
import {visibleEngines,setLegacySession,legacyContinueEngine,relabelLegacySession} from './visible-engines-ui.mjs';
import {conferir,conferirGeogebra,send,hideQuoteButton,doCompact,openChatSearch,closeChatSearch} from './chat/chat.mjs';
import {toggleReferencePanel,supportState} from './support.mjs';import {activeTab,closeTab,cycleTab,openPdfPaths,reopenTab,showPdf} from './tabs.mjs';import {settleTutor} from './side-motion.mjs';import {initDialogOutside} from './dialog-outside.mjs';import {initSelectMenus} from './select-menu.mjs';import {sessionNameOf} from './session-labels.mjs';import {mountSettingsSurface} from './settings/settings-surface.mjs';
import {openStudyDestination} from './study/study-result-destination.mjs';
import {openRef} from './nav-loader.mjs';
import {studyToolHandlers} from './study/study-tools.mjs';
import {createPaletteStudies,pdfLabel} from './palette-studies.mjs';
import {connectSessionSearch} from './tutor/session-switcher.mjs';
import {mountPdfNotesBoot,openPdfNotes} from './pdf/pdf-notes-loader.mjs';
import {mountBackupPanelBoot} from './backup-panel-loader.mjs';
import {mountFreeStudyBoot,openTutorPdfDialog} from './study/free-study-loader.mjs';
import {mountActivityBoot} from './activity-loader.mjs';
import {mountConversationLibraryBoot} from './conversation-library-loader.mjs';
import {setResumeRecord} from './resume.mjs';
import {confirmOpenLink} from './link-confirm.mjs';
import {initTutorState,showTutorState} from './tutor/tutor-state.mjs';import {engineReady} from './engine-facts.mjs';
import {initConferir,closeConferirNote,openConferirSettings} from './conferir.mjs';import {initConferirGlobal} from './conferir-global.mjs';
import {initFreeLimitNote} from './study/free-limit-notice.mjs';
import {mountFreeModelsBoot,confirmPaidModel} from './study/free-models-loader.mjs';import {initOpenCodeProviders} from './opencode-providers-loader.mjs';import {mountReviewBoot} from './review-loader.mjs';import {limparLivroAberto} from './livros/aberto.mjs';
import {openTriage} from './triage-loader.mjs';
import {initModelPicker,noteModelPicked,noteModelUsed,changeModelList} from './model-picker-ui.mjs';import {initEffortStrip} from './effort-strip.mjs';
import conferirCore from './generated/conferir.core.js';
import {createFirstRunBoot} from './setup/first-run-boot.mjs';import {openOpenCodeSetup,openReleaseNotes,showPendingReleaseNotes} from './release-notes-ui.mjs';import {mountAccentOptions} from './accent-picker.mjs';import {initAppearanceSettings} from './settings/settings-appearance.mjs';import {initChoiceStrip,paintChoiceStrip,repaintChoiceStrips} from './settings/choice-strip.mjs';import {initInkSettings} from './settings/settings-ink.mjs';import {createAmbitusPage} from './ambitus-page.mjs';import {showSwitchNote} from './installer-switch.mjs';
import resumeCore from './generated/resume.core.js';

import {sendGgbRect,freezeGgbView,thawGgbView} from './ggb.mjs';
import {initCalculator,relabelCalculator} from './calc.mjs';import {calculatorCommands} from './calc-commands.mjs';
import {initLayoutSurface} from './layout-surface.mjs';
import {handlePdfZoomKey} from './pdf/pdf-zoom.mjs';
import {decideEscape,collectEscapeFacts} from './escape-policy.mjs';
import {relabelGuide} from './guide-loader.mjs';
import {createPaletteLoader,mountPalette} from './palette-boot.mjs';
import {applyLayout,builtinPresets,summaryOf} from './layout-presets.mjs';
import {retranslateTree} from './view-host.mjs';
import {createLazyModule} from './lazy-module.mjs';
import {t,text,setUiLanguage,currentLanguage,LANGUAGE_EVENT,uiTextReady} from './ui-text.mjs';
import {translatedPanelToggle} from './settings/layout-settings.mjs';
import {relabelPdfReader} from './pdf/pdf-reader-labels.mjs';
import {localizeFreeCourse} from './study/free-names.mjs';
import {initTutorHeader,closeTutorPops,syncTutorMenus} from './tutor/tutor-header.mjs';
import {initPhonePhoto,closePhonePop} from './phone/phone-photo.mjs';
import {preparePlanStats} from './study/study-plan-view.mjs';
import {keepReadingPlace} from './chat/chat-scroll-view.mjs';import {initChatFull,setChatFull,isChatFull,toggleChatFull} from './chat/chat-full.mjs';import {initMiniMode,isMiniMode,toggleMiniMode} from './mini-mode.mjs';import {attachTutorNotebook,setTutorNotebookThumb} from './tutor/tutor-notebooks.mjs';
import {clearEndDay,renderAboutLead,renderEndDay} from './dialogs.mjs';
import * as slash from './composer/slash.mjs';
import * as mentions from './composer/mentions.mjs';
import * as queue from './queue/queue.mjs';
import {toggleDensity} from './settings/density.mjs';import './settings/composer-settings.mjs';
import {openEditor as openShortcuts} from './keys.mjs';
import {initKeyHints} from './key-hints.mjs';
import {applyTabChoice,menuHandlers,renderTabsView,renderMenus,selectTab,openReviewToday,moveTabFocus,focusEdgeTab,digitTab,getTabsCourses,setTabsCourses,refreshTabsOnReviewCount,initHeaderTabs,closeLivrosTab,showStagePanel} from './header-tabs.mjs';
import {initUpdateProgress,openAbout,openHelp,paintUpdateNotice,syncUpdateNotice} from './about-update.mjs';
import {initComposerResize} from './composer/composer-resize.mjs';
import {initSideNav,toggleSideNav} from './side-nav.mjs';
import {setNotifyHost} from './notify.mjs';
import {openFromNotice} from './notify-open.mjs';
import {newSession,continueSession,openConversation,renderConversations} from './course-conversations.mjs';
import {readingInline} from './tutor/inline-answer.mjs';
import {initPopSpace} from './tutor/pop-space.mjs';
import {composerField,composerText} from './composer/composer-field.mjs';
import {composerEnterAction} from './composer/composer-enter.mjs';
import {hasMod} from './shortcut-mod.mjs';
import {watchWidthSteps} from './width-steps.mjs';
/* "Pedir PDF ao tutor" é da aba Livre (#desempenho); a falha de carga vira toast. */
function openTutorPdf(seed){return openTutorPdfDialog(seed).catch(error=>toast(error.message));}
/* Configurações (#desempenho): o núcleo `settingsview.core.js` (133 KiB) e o
   aplicador só são necessários quando o diálogo abre. O init (ouvintes da
   lateral e do idioma) roda uma vez, ali; a partida não espera por eles. */
const settingsModule=createLazyModule({importModule:()=>import('./settings/settings.mjs'),prepare:module=>module.initSettings(settingsHost())}),studyStatsModule=createLazyModule({importModule:()=>import('./study/study-stats.mjs'),prepare:module=>module.initStudyStats({state:S})});
/* Primeira abertura (#desempenho): o `firstrun.core.js` (125 KiB) e a tela só
   entram quando os dados dizem que ela vale; o markup do #setup fica no index. */
const firstRunBoot=createFirstRunBoot({importModule:()=>import('./setup/first-run.mjs')});
const syncFirstRun=(data,hooks)=>firstRunBoot.sync(data,hooks);
const isFirstRun=()=>firstRunBoot.isActive();
/* Idioma (#41): o texto estático e o <html lang> seguem antes do primeiro desenho; o catálogo ativo entra sob demanda (#desempenho) e é esperado aqui, antes de montar/pintar texto, para não haver chave crua nem idioma de fallback. O markup do #setup entra antes do primeiro `setUiLanguage` para ser traduzido junto. */
await uiTextReady;
mountAccentOptions();
const inkSettings=initInkSettings({status:()=>window.desk.ambitusInkStatus(),set:p=>window.desk.ambitusInkSet(p)});
/* A página mandada pelo Ambitus vai SEMPRE à bandeja do tutor principal (ambitus-page.mjs). */
window.desk.onAmbitusPage?.(createAmbitusPage({ready:()=>supportState.ready,attachTutor:attachTutorNotebook,toast}));window.desk.onAmbitusPageThumb?.(data=>{setTutorNotebookThumb(data);});window.desk.onCaptureAvailability?.(applyCaptureAvailability);
setUiLanguage(currentLanguage());
const settingsTab=mountSettingsSurface($('#settings-dialog'),{show:()=>showStagePanel('settings'),hide:()=>{void closeTab('settings');}});
const guideTab=mountSettingsSurface($('#help-dialog'),{show:()=>showStagePanel('guide'),hide:()=>{void closeTab('guide');}});
initHeaderTabs({openSettings:(...args)=>openSettings(...args),newCourse:()=>{import('./nova-materia.mjs').then(m=>m.openNewCourse(createFirstCourse));},closeSettings:()=>settingsTab.requestClose(),openGuide:()=>openHelp(),closeGuide:()=>guideTab.requestClose(),syncPaletteField:()=>syncPaletteField(),menu:{ToggleReference:toggleReference,OpenXournal:openXournal,OpenHelp:openHelp,OpenSettings:()=>openSettings(),OpenShortcuts:()=>openShortcuts().catch(err=>toast(err.message)),OpenAbout:openAbout,OpenReleaseNotes:()=>openReleaseNotes().catch(err=>toast(err.message)),OpenTriage:()=>openTriage().catch(error=>toast(error.message)),OpenEndDay:openEndDay}});
function openXournal(){window.desk.openXournal().catch(e=>toast(e.message));}
/* O menu Estudar → Formulário delega à área de apoio (mesma semântica de antes:
   alterna o painel 2; se o Chat lateral está à frente, traz o Formulário). */
function toggleReference(){toggleReferencePanel();}
/* Encerrar por hoje saiu do composer e do menu Estudar: é item do Mais opções
   do tutor (o `hidden` pela flag `endDay` e o rótulo vêm do núcleo
   `tutorheader`) e comando da busca. O diálogo é o mesmo; o miolo é
   do `dialogsview` e o submit à prova de falha segue no `#end-day-form`. */
function openEndDay(){
 if(S.busy){toast(t('session.stopFirstEnd'));return;}
 $('#end-day-dialog').showModal();
}
/* Modo compacto: ⌘⇧D, a busca de comandos e o seletor das Configurações (a
   densidade em si é do `density.mjs`; o `selected` das Configurações acompanha
   pelo `sync` dele). */
function toggleDensityMode(){
 toggleDensity();
}
$('#send').onclick=()=>{queue.submit(composerText());};
/* ⏎ envia; ⇧⏎ quebra linha; ⌘/Ctrl+⏎ interrompe e envia (steer) com o Pi
   ocupado — livre, vale como ⏎. Ocupado, o ⏎ do composer vira fila: quem captura
   antes é o `queue.mjs` (com o menu `/` aberto, o slash consome na janela e passa
   na frente dos dois). Enviar à mão solta a fila segurada (`release`): o usuário
   voltou ao comando. */
composerField()?.addEventListener('keydown',e=>{
 const action=composerEnterAction(e,{busy:S.busy,steers:supportsCapability('steer'),filled:Boolean(composerText().trim()||S.attachments.length||S.pdfAttachments.length)});
 if(action!=='type')e.preventDefault();
 if(action==='queue')queue.enqueueFromComposer();
 else if(action==='steer')queue.submit(composerText(),{steer:true,release:false});
 else if(action==='send')queue.submit(composerText());
});
$('#check').onclick=()=>conferir();$('#stop').onclick=()=>{window.dispatchEvent(new Event('desk-stop'));window.desk.abort(S.sendAttemptId||'').catch(e=>toast(e.message));};
$('#exercise-title').addEventListener('input',()=>{updateContextSummary();save();});
$('#pick-xopp').onclick=async()=>{try{const file=await window.desk.pickXopp();if(file)applyStudy({...studySnapshot(),xopp:file});save(true);}catch(e){toast(e.message);}};
/* O Encerrar por hoje mora no Mais opções do tutor (`OpenEndDay`), decidido pelo
   núcleo com a flag `endDay`. O miolo do `#end-day-dialog` vem do Bend
   (`core/dialogsview.bend`) — rótulos, textareas e ações; o `<form>` e o submit
   continuam aqui. */
renderEndDay();
/* Encerrar por hoje à prova de falha: o registro local é gravado PRIMEIRO — o
   diálogo só fecha se gravou (erro de IO mantém o texto na tela) — e só então o
   Pi é chamado. Sem conexão, sem provedor ou com o Pi recusando, o registro
   fica no disco e o "onde parei" aparece na coluna na próxima abertura. */
$('#end-day-form').addEventListener('submit',async e=>{
 if(e.submitter?.id!=='end-day-save')return;
 e.preventDefault();
 const stopped=$('#end-where').value.trim(),next=$('#end-next').value.trim();
 if(!stopped||!next)return;
 const study=studySnapshot();
 let saved;
 try{
  saved=await window.desk.endDaySave({record:{stopped,next,exercise:study.title,xopp:study.xopp,pages:pageRefs()}});
 }catch(err){
  toast(t('resume.saveFailed',{reason:err.message}));
  return;
 }
 $('#end-day-dialog').close();
 clearEndDay();
 setResumeRecord(saved,{fresh:true});
 if(!(await send(text(resumeCore.endDayDraft(stopped,next)),[])))toast(t('resume.sendFailed'));
});
window.desk.onMenuCheck(()=>conferir());
window.desk.onMenuGeogebra(()=>conferirGeogebra());
window.desk.onMenuStop(()=>{if(S.busy&&!$('#pi-dialog').open){window.dispatchEvent(new Event('desk-stop'));window.desk.abort(S.sendAttemptId||'').catch(e=>toast(e.message));}});
window.desk.onMenuChatToggle(()=>toggleChat());
/* A calculadora é view do Bend (`core/calcview.bend` → `desk/src/calc.mjs`) e
   abre por cima da caixa de mensagem. */
initCalculator();
watchWidthSteps($('#references'),[560]);watchWidthSteps($('#composer-box'),[419]);
initComposerResize({field:composerField(),grip:$('#composer-grip'),column:$('#chat'),save});
/* Divisor focável anuncia o valor: limites no markup, `now` sincronizado
   na seta, no arrasto e na abertura (#819). */
const syncDividers=(chat=parseInt(getComputedStyle(document.documentElement).getPropertyValue('--chat')))=>{
 if(Number.isFinite(chat))$('#divider')?.setAttribute('aria-valuenow',String(chat));
};
let chatDrag=0;/* a medida só vai para o `html` ao soltar (readers.css, `--chat-drag`) */
bindPointerDrag($('#divider'),e=>{chatDrag=Math.round(Math.max(310,Math.min(650,innerWidth-e.clientX)));$('main').style.setProperty('--chat-drag',`${chatDrag}px`);syncDividers(chatDrag);},()=>{if(chatDrag)document.documentElement.style.setProperty('--chat',`${chatDrag}px`);chatDrag=0;$('main').style.removeProperty('--chat-drag');save();thawGgbView();syncDividers();},freezeGgbView);
$('#divider').onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){const w=parseInt(getComputedStyle(document.documentElement).getPropertyValue('--chat'));document.documentElement.style.setProperty('--chat',Math.max(310,Math.min(650,w+(e.key==='ArrowLeft'?20:-20)))+'px');save();syncDividers();}};
syncDividers();
initDialogOutside();initSelectMenus();
let replying=false,chatCollapsed=false,lastChatToggle=0;
function setChatCollapsed(value){
 const moved=chatCollapsed!==!!value;chatCollapsed=!!value;if(chatCollapsed)setChatFull(false);/* #98: a tela inteira exige a coluna à vista */
 document.body.classList.toggle('chat-collapsed',chatCollapsed);
 if(moved)settleTutor(chatCollapsed);
 /* Recolher esconde o #chat: menu ou lista abertos ficariam órfãos (e o Esc os
    consumiria sem se ver). */
 if(chatCollapsed){closeTutorPops();closeConferirNote();closePhonePop();}
 syncTutorMenus();
 if(S.ggbActive)sendGgbRect();
}
function toggleChat(){const now=Date.now();if(now-lastChatToggle<150)return;lastChatToggle=now;setChatCollapsed(!chatCollapsed);}
/* #98: estado global da execução, sem persistir; a tecla mora no módulo. */
initChatFull({expandTutor:()=>setChatCollapsed(false),keepPlace:keepReadingPlace});
initMiniMode({expandTutor:()=>{closeLivrosTab();setChatCollapsed(false);},prepare:()=>{closeTutorPops();closeConferirNote();closePhonePop();},onError:toastFailure});
function visiblePdfPanels(){return S.panels.filter(p=>p.el.getClientRects().length>0&&getComputedStyle(p.el).visibility!=='hidden');}
function focusPdfFind(){const v=visiblePdfPanels();(v.find(p=>p.el.contains(document.activeElement))||v.find(p=>p.doc)||v[0])?.setFind(true);}
/* Fecha a busca do leitor visível com foco, ou de outro visível antes dos ocultos. */
function closePdfSearchLayer(){
 const active=document.activeElement;
 const visible=visiblePdfPanels();
 const panel=visible.find(p=>(p.findOpen||p.findTerm)&&p.el.contains(active))
  ||visible.find(p=>p.findOpen)||visible.find(p=>p.findTerm)
  ||S.panels.find(p=>p.findOpen)||S.panels.find(p=>p.findTerm);
 if(!panel)return false;
 panel.setFind(false);
 if(active?.closest?.('.pdf-find')&&panel.el.contains(active))panel.el.focus();
 return true;
}
$('#chat-restore').onclick=()=>setChatCollapsed(false);
$('#chat-restore').innerHTML=icon('panelRightClose');
/* Recolhido, a caixa segue sobre a folha; quando a resposta termina, a conversa
   abre sozinha para a pessoa ler. */
window.addEventListener('desk-busy',event=>{if(chatCollapsed&&!event.detail?.busy&&replying&&!readingInline())setChatCollapsed(false);replying=!!event.detail?.busy;});
window.addEventListener('desk-ask-pdf',()=>openTutorPdf());
function typingTarget(el){return el?.closest?.('input,textarea,select,[contenteditable]')||['INPUT','TEXTAREA','SELECT'].includes(el?.tagName);}
// Os closers de document (bubble) mudam o DOM antes do handler de window.
// Congela a decisão em capture para o mesmo Esc nunca fechar e abortar.
const escapeDecisions=new WeakMap();
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!e.isComposing)escapeDecisions.set(e,decideEscape(collectEscapeFacts(document,S)));
},true);
window.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing)return;
 /* Guard de modal no topo do handler: com um diálogo aberto, nenhum atalho pode
    abrir outro (⌘, empilhava Configurações sobre a Ajuda). Esc passa: cada
    diálogo se fecha pelo cancelamento nativo/handler próprio. */
 const modal=openDialog();
 if(modal&&e.key!=='Escape')return;
 if(handlePdfZoomKey(e,S.panels))return;
 if(e.key==='Escape'){
  /* A ordem das camadas é do núcleo (`core/mesaqolescape.bend`): a primeira
     aberta decide — modal (nativo) → paleta → menu → popover → citação →
     busca — e o turno SÓ é cancelado quando nenhuma está aberta. Fechar
     camada nunca para o tutor; o botão Parar e o menu continuam a via do
     usuário. */
  const action=escapeDecisions.get(e)??decideEscape(collectEscapeFacts(document,S));
  if(action==='modal')return;
  if(action==='palette'){e.preventDefault();closePalette();return;}
  if(action==='menu'){e.preventDefault();document.querySelectorAll('.row-menu:popover-open').forEach(menu=>/** @type {HTMLElement} */ (menu).hidePopover());return;}
  if(action==='popover'){
   e.preventDefault();
   $('#update-panel:popover-open')?.hidePopover();
   closeConferirNote({restoreFocus:true});closeTutorPops({restoreFocus:true});closePhonePop();
   return;
  }
  if(action==='citation'){e.preventDefault();hideQuoteButton();window.getSelection()?.removeAllRanges();return;}
  if(action==='search'){if(!closeChatSearch())closePdfSearchLayer();return;}
  if(action==='tutor'){e.preventDefault();window.dispatchEvent(new Event('desk-stop'));window.desk.abort(S.sendAttemptId||'').catch(err=>toast(err.message));return;}
  /* Nada aberto e nenhuma resposta em curso: Esc cancela a chamada ao tutor
     que ainda está subindo (o mesmo efeito do Cancelar da coluna). */
  if(S.connecting){e.preventDefault();cancelConnect().catch(()=>{});return;}
  return;
 }
 if(hasMod(e)&&e.key===','){e.preventDefault();openSettings();return;}
 if(hasMod(e)&&e.key==='/'){e.preventDefault();openHelp();return;}
 if(hasMod(e)&&e.shiftKey&&e.key.toLowerCase()==='c'){e.preventDefault();if(!S.busy)conferir();return;}
 if(hasMod(e)&&e.shiftKey&&e.key.toLowerCase()==='g'){e.preventDefault();conferirGeogebra();return;}
 if(hasMod(e)){
  if(e.key==='Tab'){e.preventDefault();cycleTab(e.shiftKey?-1:1);return;}
  if(!e.shiftKey&&e.key.toLowerCase()==='t'){e.preventDefault();openSettings();return;}
  if(e.shiftKey&&e.key.toLowerCase()==='i'){e.preventDefault();const panel=S.panels.find(p=>p.el.contains(document.activeElement))||S.panels[0];if(panel&&panel.doc)panel.toggleInvert();return;}
  if(!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='w'){e.preventDefault();closeTab(activeTab()).catch(err=>toast(err.message));return;}
  if(e.shiftKey&&e.key.toLowerCase()==='t'){e.preventDefault();reopenTab();return;}
  if(e.shiftKey&&e.key.toLowerCase()==='d'){e.preventDefault();toggleDensityMode();return;}
  /* ⌃⌘F é a tela cheia do macOS: fica com o menu. */
  if(e.key.toLowerCase()==='f'&&!(e.ctrlKey&&e.metaKey)){e.preventDefault();if(document.activeElement?.closest?.('#chat'))openChatSearch();else focusPdfFind();return;}
  if(e.key==='\\'){e.preventDefault();toggleChat();return;}
  if(/^[1-9]$/.test(e.key)){e.preventDefault();const tab=digitTab(Number(e.key));if(tab)selectTab(tab.dataset.id);return;}
 }
 if((e.key==='ArrowUp'||e.key==='ArrowDown'||e.key==='Home'||e.key==='End')&&/** @type {HTMLElement|null} */ (e.target)?.closest?.('#course-tabs')){e.preventDefault();if(e.key==='Home'||e.key==='End')focusEdgeTab(e.key==='End'?'last':'first');else moveTabFocus(e.key==='ArrowDown'?1:-1);return;}
 if(typingTarget(e.target)||e.target===document.getElementById('divider')||(e.target instanceof Element&&(e.target.classList.contains('pdf-divider')||e.target.closest('[role="dialog"],:popover-open'))))return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){const panel=document.activeElement?.closest?.('.pdf-panel')||S.panels[0]?.el;const inst=S.panels.find(p=>p.el===panel);if(!inst||!inst.el.getClientRects().length||inst.el.checkVisibility?.({checkVisibilityCSS:true})===false)return;/* com Livros ou o Caderno à vista, a folha escondida não anda */e.preventDefault();inst.goto(inst.page+(e.key==='ArrowRight'?1:-1));}
});
initModelPicker({pick:async({provider,id,zenPaid})=>{
 /* Modelo pago do Zen (#44): a primeira escolha pede confirmação; voltar restaura o que estava em uso. */
 if(zenPaid&&!(await confirmPaidModel())){settings({});return;}
 await settings({model:{provider,id}});
 /* Recentes (#59) e último modelo (#76): só entra o que o host confirmou. */
 const picked=noteModelPicked(provider,id);
 const remembered=S.choice.provider===provider&&S.choice.id===id&&noteModelUsed({provider,id,effort:S.choice.level});
 if(picked||remembered)save(true);
},favoritesChanged:()=>save(true)/* favoritos (estrela): estado de interface, como os recentes */,defaultChanged:()=>save(true)/* modelo padrão da sessão nova: estado de interface, nunca no config.json */
});window.addEventListener('desk-model-list',event=>{changeModelList(/** @type {CustomEvent} */ (event).detail);save(true);});
initEffortStrip({pick:async level=>{
 await settings({level});
 if(S.choice.level===level&&noteModelUsed({provider:S.choice.provider,id:S.choice.id,effort:level}))save(true);
}});
/* Conversa de motor antigo (#release OpenCode): o painel no lugar do composer
   leva a uma sessão nova vazia ou continua no motor visível com o digest (#87). */
$('#legacy-new-session')?.addEventListener('click',()=>newSession(null));
$('#legacy-continue')?.addEventListener('click',()=>{const engine=legacyContinueEngine();if(engine)continueSession(engine);});
/* Biblioteca e busca abrem qualquer conversa: motor fora da vista fica só para
   leitura, sem connect; voltar a uma atual devolve o composer (3ª revisão do release). */
async function connectOpenedConversation(){
 const legacy=!visibleEngines().includes(S.engine);
 setLegacySession(legacy);
 if(legacy)connectionState('');else await connect();
}
const conversationLibrary=mountConversationLibraryBoot({resume:async row=>{
 if(S.busy||S.connecting||S.switching){toast(t('session.waitResume'));return false;}
 try{
  clearTimeout(S.saveTimer);await window.desk.save(layoutSnapshot());
  const data=await window.desk.libraryChatOpen(row.id);
   S.connected=false;invalidateConnect();$('#messages').replaceChildren();await loadCourse(data);
  await connectOpenedConversation();return true;
 }catch(error){toastFailure(error);return false;}
}});
/* Exportar a sessão em Markdown (item de Mais opções do tutor). */
async function exportSession(){try{const r=await window.desk.exportChat();if(r?.saved)toast(t('session.exported',{file:String(r.file).split(/[/\\]/).at(-1)}));}catch(e){toast(e.message);}}
/* Ajustes do Pi: abre as Configurações no campo do caminho do Pi (o motivo da
   falha costuma estar ali). A coluna do tutor e o passo "Tutor" da primeira
   abertura (#64) usam o mesmo. */
initTutorState({
 newSession:()=>newSession().catch(()=>{}),
 openLog:async()=>{try{await window.desk.openLog();}catch(err){toast(err.message);}},
 openOpenCodeSetup:()=>openOpenCodeSetup().catch(err=>toast(err.message)),
 openAbout
});
initTutorHeader({
 newSession,exportSession,
 openEndDay:()=>openEndDay(),
 toggleTutor:()=>toggleChat(),
 renderConversations,
 openLibrary:()=>conversationLibrary.open().catch(error=>toast(error.message)),
 endDayEnabled:()=>(S.appConfig.desk||{}).endDay!==false,
 connect:()=>connect().catch(()=>{}),
 compactNow:()=>doCompact('')
});
initPopSpace(); // depois do cabeçalho, que cria o "Vai junto"

/** @param {any} _destination @param {any} hit @param {{annotate?: boolean}} [options] */ async function openStudyResult(_destination,hit,{annotate=false}={}){
 if(S.busy||S.connecting||S.switching)throw Error(t('study.waitOpen'));
 clearTimeout(S.saveTimer);await window.desk.save(layoutSnapshot());
 const result=await window.desk.studySearchOpen({id:hit.id}),destination=result.destination;
 const changed=result.data.courseId!==S.currentCourseId||result.data.session!==S.currentSession;
 if(changed){S.connected=false;invalidateConnect();$('#messages').replaceChildren();await loadCourse(result.data);await connectOpenedConversation();}
 return openStudyDestination(destination,hit,result.sidechat,{annotate});
}
mountPdfNotesBoot({notify:error=>toast(error),openRef:(name,page,path)=>void openRef(name,page,path).catch(toastFailure)});
const backupIpc={
 status:()=>window.desk.backupStatus(),listar:()=>window.desk.backupList(),curso:()=>window.desk.backupActiveCourse(),
 obterConfig:async()=>(await window.desk.backupStatus()).settings,
 escolherPasta:()=>window.desk.backupPickFolder(),definirConfig:patch=>window.desk.backupConfig(patch),
 rodar:async payload=>{clearTimeout(S.saveTimer);await window.desk.save(layoutSnapshot());return window.desk.backupRun(payload);},
 verificar:id=>window.desk.backupVerify(id),previaRestauracao:id=>window.desk.backupRestorePreview(id),
 aplicarRestauracao:async(id,options)=>{
  const result=await window.desk.backupRestoreApply(id,options);
  if(result?.cancelled)return result;
   S.connected=false;invalidateConnect();connectionState('');$('#messages').replaceChildren();
  await loadCourse(result.data);
  await syncFirstRun(result.data);
  const ready=engineReady(result.data);
  if(!result.data.needsSetup&&!isFirstRun()&&ready)await connect().catch(()=>{}); // connect mostra a falha; a restauração já foi aplicada.
  return result;
 },
 cancelarRestauracao:id=>window.desk.backupRestoreCancel(id),escolherArquivo:()=>window.desk.sharePickFile(),
 exportar:(directory,options)=>window.desk.shareExportCourse({directory,...options}),
 previaImportacao:(file,directory)=>window.desk.shareImportPreview({file,directory}), importar:async(file,directory)=>{const result=await window.desk.shareImportCourse({file,directory});await loadCourse(result.data);await syncFirstRun(result.data);return result;},
 abrirPasta:directory=>window.desk.backupOpenFolder(directory),enviarGit:()=>window.desk.backupGitPush()
};
const studyBackup=mountBackupPanelBoot(document,backupIpc);
window.addEventListener('keydown',event=>{if(hasMod(event)&&event.shiftKey&&['f','n'].includes(event.key.toLowerCase())&&document.querySelector('dialog[open]'))event.preventDefault();},true);
function openStudyStatsPanel(){preparePlanStats();showStagePanel('plan');}
window.addEventListener('desk-plan-stats',event=>{studyStatsModule.load().then(module=>module.showStudyStats(/** @type {CustomEvent} */ (event).detail.host)).catch(error=>toast(error.message));});
Object.assign(menuHandlers,studyToolHandlers({search:()=>openPalette(),reviewToday:()=>openReviewToday(),notes:()=>openPdfNotes(),stats:()=>openStudyStatsPanel(),tutorPdf:()=>openTutorPdf()}));
/* Conferir tem duas redações no mesmo botão: a inteira e a curta. A caixa
   estreita (`data-upto` de `#composer-box`) troca uma pela outra; a oculta
   sai do nome acessível, então o leitor de tela ouve só a que está à vista. */
updateCheckButton();
initConferir();initConferirGlobal();
initFreeLimitNote({currentModel:()=>S.choice.model});
/* Modelos grátis e propostas de revisão (#desempenho): os módulos só importam no uso; os eventos anteriores disparam a carga (ver os *-loader). */
mountFreeModelsBoot({window, toast});mountReviewBoot({desk:window.desk, toast});
/* Rótulos que a Mesa escreve com ícone: refeitos na troca de idioma (#41). */
function paintComposerLabels(){
 /* Só o desenho cabe no botão redondo; o nome vai ao leitor de tela. */
 labelBtn($('#stop'),'square');$('#stop')?.setAttribute('aria-label',t('composer.stop'));
 labelBtn($('#send'),'arrowUp');
 labelBtn($('#attach'),'plus',t('composer.attachAria'));
 labelBtn($('#ask-here-btn'),'messageSquare',t('inline.button'));labelBtn($('#quote-btn'),'quote',t('quote.button'));labelBtn($('#annotate-btn'),'pencil',t('quote.annotate'));
}
paintComposerLabels();
window.addEventListener(LANGUAGE_EVENT,paintComposerLabels);
initPhonePhoto(LANGUAGE_EVENT);
/* A lista de sessões é montada ao abrir o popover; os nomes ("Sessão de…") levam a data no idioma de quando foi montada. */
window.addEventListener(LANGUAGE_EVENT,()=>{if($('#conv-list')?.children.length)renderConversations().catch(()=>{});});
/* Caderno de revisão (pedido 5): acesso visível no cabeçalho com a contagem de
   itens — atualiza com a carga da matéria e quando a barra do caderno (núcleo)
   é redesenhada por salvar/remover. */
function updateReviewBadge(){refreshTabsOnReviewCount();}
const reviewBar=$('#review-bar');
if(reviewBar)new MutationObserver(updateReviewBadge).observe(reviewBar,{childList:true,subtree:true,characterData:true});
window.desk.onMenuHelp(openHelp);
window.desk.onMenuAbout(openAbout);
initUpdateProgress();
window.desk.onUpdateAvailable?.(data=>syncUpdateNotice({status:data?.status||'update',version:data?.version}));
/* O que as Configurações pedem ao resto do app. */
const settingsHost=()=>({
 ink:inkSettings,createCourse:createFirstCourse,
 share:()=>studyBackup.abrirCompartilhar().catch(err=>toast(err.message)),
 backup:{ipc:backupIpc,restore:()=>studyBackup.abrirRestaurar().catch(err=>toast(err.message))},
 presets:{open:options=>layoutPresetsUi?.open(options),all:()=>layoutPresetsUi?.list().presets||[]},
 printed:openPrintedNumbers,openNews:()=>openReleaseNotes().catch(err=>toast(err.message)),
 openReport:()=>openTriage().catch(err=>toast(err.message)),
 busy:()=>!!S.busy,
 /* Uma chave da mesa mudou: a lateral, os menus e a caixa acompanham na hora. */
 adoptDesk:desk=>{
  S.appConfig={...S.appConfig,desk};
  reapplyDeskFlags();updateWindowTitle();renderMenus();
  applyTabChoice().catch(err=>toast(err.message));
  for(const panel of S.panels)relabelPdfReader(panel);
 },
 adopt:async(data,{vaultChanged})=>{
  S.appConfig={...S.appConfig,...data.config};
  if(vaultChanged)limparLivroAberto();
  if(await adoptSavedConfig(data)&&!data.needsSetup&&!isFirstRun())connect().catch(()=>{});
 },
});
/* "Ajustar" da numeração impressa: volta à folha com a linha aberta no leitor. */
function openPrintedNumbers(){
 const panel=S.panels?.find(item=>item.doc);
 if(!panel){toast(t('settings.pdfs.noPdf'));return;}
 selectTab(S.currentCourseId);
 /* Depois do clique, que senão fecharia o menu recém-aberto. */
 setTimeout(()=>{if(panel.openPop!=='printed')panel.togglePrinted();});
}
/* `section`/`focus` levam a aba a um campo (o "Ajustes do tutor" abre em Tutor);
   sem eles, abre onde estava. */
/** @param {{section?: string, focus?: string}} [options] */ async function openSettings({section='',focus=''}={}){
 const surface=$('#settings-dialog'),settings=await settingsModule.load();
 if(surface.open){
  showStagePanel('settings');
  if(section)await settings.prepareSettings({section});
 }else{
  await initOpenCodeProviders();
  await settings.prepareSettings({section});
  if(!surface.open)surface.showModal();
 }
 if(focus){const field=$(focus);field?.scrollIntoView?.({block:'center'});field?.focus();}
}
/* Cor de destaque e tema (#9): valem na hora e ficam lembrados,
   sem esperar o Salvar (nem somem ao cancelar) — estado de interface. */
initAppearanceSettings();
/* Idioma da interface e do tutor (#41): valem na hora e ficam lembrados, como o
   tema — Cancelar/Esc não os desfazem (estado de interface, fora do
   `config.json`). O tutor lê o idioma ao conectar: com o tutor ocioso a Mesa o
   religa na hora; ocupado, a dica ao lado do campo segue valendo ("na próxima
   vez") e a Mesa religa quando a resposta acabar. */
let tutorLanguageWaiting=false;
function paintTutorLanguageNote(key){
 const note=$('#tutor-language-note');
 if(!note)return;
 note.dataset.i18n=key;note.textContent=t(key);
}
async function relinkTutorForLanguage(){
 if(S.connecting)await S.connecting.catch(()=>{});
 const outcome=await window.desk.languageRelink();
 tutorLanguageWaiting=!!outcome.busy;
 if(outcome.busy)return paintTutorLanguageNote('settings.tutorLanguage.note');
 if(!outcome.relinked)return;
 S.connected=false;invalidateConnect();
 paintTutorLanguageNote('settings.tutorLanguage.relinked');
 await connect().catch(()=>{});
}
async function chooseLanguage(request){
 const result=await window.desk.languageSet(request);
 /* O catálogo novo entra sob demanda (#desempenho): espera a pintura antes de religar o tutor. */
 await setUiLanguage(result.ui);
 if(request.tutor!==undefined)await relinkTutorForLanguage();
}
function relinkWaitingLanguage(){
 if(!tutorLanguageWaiting)return;
 tutorLanguageWaiting=false;
 relinkTutorForLanguage().catch(err=>toast(err.message));
}
window.addEventListener('desk-busy',e=>{if(!e.detail?.busy)relinkWaitingLanguage();});
/* A resposta em curso podia ser da conversa à parte ou do livro, que não mexem no desk-busy. */
window.addEventListener('desk-tutor-livre',relinkWaitingLanguage);
/* Faixas de idioma (#625): mesma família do tema e do esforço. O valor
   inicial chega do `languageGet` no `fillSettingsForm`; a troca de idioma
   repinta os textos pelo ouvinte de `desk-language` logo abaixo. */
const languageName=(value)=>value==='pt-BR'?'Português':'English';
initChoiceStrip($('#ui-language'),{
 values:['pt-BR','en'],value:currentLanguage(),labelOf:languageName,
 pick:(value)=>chooseLanguage({ui:value}).catch(err=>toast(err.message)),
});
initChoiceStrip($('#tutor-language'),{
 values:['follow','pt-BR','en'],value:'follow',
 labelOf:(value)=>value==='follow'?t('settings.tutorLanguage.follow'):languageName(value),
 pick:(value)=>chooseLanguage({tutor:value}).catch(err=>toast(err.message)),
});
/* O que o `build` traduziu volta no idioma novo (`retranslateTree`); o que a Mesa
   escreve à mão (linha "Vai junto", medidor, rótulos de esforço, numeração
   impressa dos leitores) é refeito por quem o escreveu (#41). */
window.addEventListener(LANGUAGE_EVENT,()=>{
 repaintChoiceStrips();
 /* A troca pode ter vindo de fora da faixa (primeira abertura, `setUiLanguage`
    direto): a faixa de idioma acompanha o idioma corrente, senão o clique no
    valor certo viraria um re-pick ignorado pela faixa. */
 paintChoiceStrip($('#ui-language'),currentLanguage());
 retranslateTree(document);
 setTabsCourses(localizeFreeCourse(getTabsCourses()));relabelFreeCourseName();
  renderTabsView();renderMenus();updateReviewBadge();paintUpdateNotice();
  relabelTutorColumn();relabelCalculator(); relabelGuide(); renderAboutLead(S.deskVersion);relabelLegacySession();
  for(const panel of S.panels)relabelPdfReader(panel);
});
window.desk.onMenuSettings(()=>openSettings());
/* A ação do aviso "app ausente" do Conferir e a busca de comandos abrem as
   Configurações no campo do programa de escrita (#38). */
window.addEventListener('desk-open-settings',e=>{openSettings(e.detail||{}).catch(err=>toast(err.message));});
/* Depois de salvar a configuração (Configurações ou primeira abertura): a Mesa
   adota a lista de matérias nova, recarrega e deixa o tutor desligado. Devolve
   se há motor para conectar — sem Pi configurado a Mesa não tenta conectar
   sozinha; a conversa Claude segue a mesma regra com o executável detectado (o
   host manda o caminho ou `''` — sem binário, nada de tentativa nem de toast no
   save/boot). */
async function adoptSavedConfig(data){
 S.connected=false;invalidateConnect();
 setTabsCourses(localizeFreeCourse(data.courses));
 await loadCourse(data);
 connectionState('');
 renderTabsView();renderMenus();await applyTabChoice();
 /* Sem matéria (apagou todas) a folha volta; com matéria ela sai. */
 await syncFirstRun(data);
 return engineReady(data);
}
/* Primeira abertura (ticket #21): nome + pasta dos PDFs viram a primeira
   matéria. A pasta de dados confirmada é criada e gravada na configuração local
   (`vaultPath`, o "Pasta do vault / dados" das Configurações) pelo mesmo
   `save-config` das Configurações; depois a Mesa vai para a matéria nova. */
/** @param {{id?: any, name?: any, folder?: any, dataFolder?: any, tools?: Record<string, boolean>, figure?: string}} options */ async function createFirstCourse({id,name,folder,dataFolder,tools,figure}){
 if(dataFolder)await window.desk.firstRunPrepare(dataFolder);
 const info=await window.desk.getConfig();
 const config={...info.config,courses:[...(info.config?.courses||[]),{id,name,path:folder,...(figure?{figure}:{})}],desk:{...info.config?.desk,...tools}};
 if(dataFolder)config.vaultPath=dataFolder;
 const data=await window.desk.saveConfig(config,{keepStarting:true});/* #576: a matéria nova reaproveita a subida em voo */
 const ready=await adoptSavedConfig(data);
 await switchCourse(id,{connect:ready});
 renderTabsView();
}
composerField()?.addEventListener('input',()=>{save();paintComposerSend();});
/* Foco no campo: liga o tutor se ele ainda não está, e no OpenCode adianta o
   texto dos PDFs citados. Não manda mensagem e não gasta resposta do modelo.
   Só o primeiro foco desde que a Mesa abriu liga: quem encerrou a sessão de
   propósito não vê o tutor voltar por clicar no campo. */
let focusConnectUsed=false;
composerField()?.addEventListener('focus',()=>{
 const first=!focusConnectUsed;focusConnectUsed=true;
 if(first&&!S.connected&&!S.connecting&&!isFirstRun()&&S.link?.state!=='error')connect().catch(()=>{});
 if(S.engine==='opencode')window.desk.tutorWarm?.(refs()).catch(()=>{});
});
paintComposerSend();
slash.init();
mentions.init();
/* O tutor pediu o GeoGebra com a aba fechada (#53): abre como se o aluno clicasse; o host espera o applet. */
window.desk.onGgbOpen?.(()=>selectTab('geogebra'));
/* Link externo do applet (#81): o main manda o pedido e espera o diálogo da
   Mesa; sem `Abrir`, o navegador não abre. */
window.desk.onLinkConfirm?.((data)=>{
 const id=typeof data?.id==='string'?data.id:'';
 const url=typeof data?.url==='string'?data.url:'';
 if(!id||!url)return;
 const answer=ok=>window.desk.linkConfirmRespond?.({id,ok});
 Promise.resolve().then(()=>confirmOpenLink(url)).then(answer).catch(()=>answer(false));
});
/* Aba Livre (sessão avulsa): o carregador fica no lugar do módulo desde a partida (#desempenho) e o importa no primeiro estado livre, antes do `window.desk.init()` do rodapé. */
mountFreeStudyBoot({window, state:S, toast});
/* Folha "Lista 0" do leitor vazio (pdf.mjs): "Pedir ao tutor" abre o pedido de
   PDF com a lista de exercícios da matéria já escrita. */
window.addEventListener('desk-reader-sheet',event=>{
 if(event.detail?.action==='tutor')openTutorPdf(event.detail.seed);
});
mountActivityBoot({composer:()=>composerField(),ask:payload=>import('./composer/piece-ask.mjs').then(chip=>chip.setPieceAsk(payload)),getScope:()=>({courseId:S.currentCourseId,conversationId:S.currentSession})});
/* Fila de mensagens + steer da Mesa (feature que veio da Conversa, aposentada na #50, sobre o núcleo
   `core/composerview.bend`): ⏎ ocupado enfileira, ⌘/Ctrl+⏎ interrompe e envia. */
queue.init();
/* O `loadCourse` avisa quando o `desk` normalizado entra: abas e menus são
   aplicados antes do carregamento dos PDFs — o chrome inteiro fica pronto no
   mesmo tick (abas parciais deixariam o #course-tabs vazio no meio do boot). */
window.addEventListener('desk-workspace',event=>{
 if(event.detail?.courseId&&event.detail.courseId!==S.currentCourseId)return;
 if(event.detail?.session&&event.detail.session!==S.currentSession)return;
 if(Array.isArray(event.detail?.courses))setTabsCourses(localizeFreeCourse(event.detail.courses));
 renderTabsView();renderMenus();updateReviewBadge();
});
window.addEventListener('desk-chrome',()=>{renderTabsView();renderMenus();updateReviewBadge();});
/* Qualidade de vida: paleta de ações (⌘K) e layouts pessoais. A superfície
   de layout (`layout-surface.mjs`) é registrada ANTES do boot. */
const layoutPresetsUi=initLayoutSurface({readChatCollapsed:()=>chatCollapsed,setChatCollapsed});
/* Combo exibido na paleta: o remap/plataforma do keys.mjs manda quando existe. */
function paletteKey(id,fallback=''){
 try{const keys=window.mesaKeys;if(keys){const combo=keys.format(keys.effective(id));if(combo)return combo;}}catch{}
 return fallback;
}
/* Ações da paleta — TODAS reutilizam os handlers existentes; a lista resolve
   disponibilidade (matéria/conversa) e o disable (busy, flags, captura). */
function paletteAvailableActions(){
 const busy=!!(S.busy||S.connecting||S.switching);
 const desk=S.appConfig.desk||{};
 const panelNow=()=>S.panels.find(p=>p.el.contains(document.activeElement))||S.panels[0]||null;
 const actions=[];
 const openFile=panelNow();
 const waitReply=t('palette.reason.busy');
 const conferirReason=busy?waitReply:desk.conferir===false?t('palette.reason.conferirOff'):t('palette.reason.noCapture');
 /* O ícone fica com quem o usa em menu; a busca mostra só o nome. */
 const command=(id,label,_icon,extra={})=>actions.push({id,label,section:'commands',...extra});
 command('pdf-open',t('palette.openPdf'),'plus',{disabled:!openFile,reason:t('palette.reason.noReader'),run:async()=>{const panel=panelNow();if(panel)await panel.openFile();}});
 command('conferir',text(conferirCore.buttonLabel(conferirAppName())),'scan',{kbd:paletteKey('check','⌘⇧C'),disabled:busy||desk.conferir===false||!S.captureOk,reason:conferirReason,run:()=>conferir()});
 command('conferir-pick',text(conferirCore.pickLabel()),'scan',{search:t('palette.search.conferirPick'),disabled:busy||desk.conferir===false||!S.captureOk,reason:conferirReason,run:()=>openConferirSettings()});
 command('review-today',t('study.reviewToday'),'book',{run:()=>openReviewToday()});
 command('notes',t('study.notes'),'textQuote',{run:()=>openPdfNotes()});
 /* Tudo que saiu da tela principal (menus Estudar e Ajustes, Caderno,
    GeoGebra, tema e densidade) se acha aqui pelo nome. Itens desligados no
    `config.json` ficam de fora, como nos menus. */
 command('study-stats',t('study.stats'),'graph',{run:()=>openStudyStatsPanel()});
 command('study-backup',t('study.backup'),'download',{run:()=>openSettings({section:'dados'})});
 command('study-share',t('study.share'),'upload',{run:()=>studyBackup.abrirCompartilhar()});
 command('tutor-pdf',t('study.tutorPdf'),'filePen',{run:()=>openTutorPdf()});
 if(xournalMenuAvailable(S.appConfig))command('xournal',t('palette.openXournal'),'external',{run:()=>openXournal()});
 if(desk.endDay!==false)command('end-day',t('palette.endDay'),'moon',{disabled:!!S.busy,reason:t('palette.reason.stopFirst'),run:()=>openEndDay()});
 {
  const panelsCfg=Array.isArray(desk.panels)?desk.panels:[];
  /* O nome personalizado do painel de apoio vem do config.json e não é traduzido. */
  const toggleName=translatedPanelToggle(String(panelsCfg[1]?.toggle||''))||t('tabs.referenceToggle');
  command('reference-toggle',t(S.refVisible?'palette.refToggle.hide':'palette.refToggle.show',{name:toggleName}),'columns',{search:t('palette.refToggle.search',{name:toggleName}),run:()=>toggleReference()});
 }
 if(desk.notebookTab!==false)command('review-open',t('palette.reviewNotebook'),'book',{run:()=>selectTab('review')});/* aba escondida (#326) sai da busca */
 if(desk.geogebraTab!==false)command('geogebra-open','GeoGebra','graph',{disabled:busy,reason:waitReply,run:()=>selectTab('geogebra')});
 command('help',t('menu.help'),'help',{run:()=>openHelp()});
 command('shortcuts',t('menu.shortcuts'),'keyboard',{run:()=>openShortcuts().catch(err=>toast(err.message))});
 command('about',t('menu.about'),'help',{run:()=>openAbout()});command('release-notes',t('menu.releaseNotes'),'history',{run:()=>openReleaseNotes()});command('report-problem',t('triage.menu'),'alert',{run:()=>openTriage().catch(error=>toast(error.message))});
 for(const theme of ['light','dark','auto']){
  const label=t(`palette.theme.${theme}`);
  command(`theme-${theme}`,label,theme==='light'?'sun':theme==='dark'?'moon':'contrast',{search:t('palette.theme.search',{label}),check:S.currentTheme===theme,run:()=>{applyTheme(theme);save(true);toast(`${label}.`);}});
 }
 for(const accent of ACCENT_IDS){
  const label=t('palette.accent',{name:t(`settings.accent.${accent}`)});
  command(`accent-${accent}`,label,'contrast',{search:t('palette.accent.search',{label}),check:S.currentAccent===accent,run:()=>{applyAccent(accent);save(true);toast(`${label}.`);}});
 }
 command('density',t('palette.density'),'unfold',{kbd:paletteKey('density','⌘⇧D'),search:t('palette.density.search'),run:()=>toggleDensityMode()});
 command('reopen-tab',t('palette.reopenTab'),'undo',{kbd:paletteKey('reopen-tab','⌘⇧T'),run:()=>reopenTab()});
 command('settings',t('menu.settings'),'settings',{kbd:paletteKey('settings','⌘,'),run:()=>openSettings()});
 /* Uma ação só para sessão nova: o host escolhe o motor instalado e a sessão
    atual fica salva. */
 command('new-session',t('palette.newSession'),'squarePen',{search:t('palette.newSession.search'),disabled:busy,reason:waitReply,run:()=>newSession()});
 command('export-chat',t('palette.exportSession'),'download',{search:t('palette.exportSession.search'),run:()=>exportSession()});
 command('session-library',t('palette.sessionLibrary'),'search',{search:t('palette.sessionLibrary.search'),run:()=>conversationLibrary.open().catch(error=>toast(error.message))});
 command('side-nav',t('palette.sideNav'),'sidebar',{kbd:paletteKey('side-nav','⌘.'),run:()=>toggleSideNav()});
 command('chat-toggle',t(chatCollapsed?'palette.tutor.show':'palette.tutor.hide'),'columns',{kbd:paletteKey('chat-toggle','⌘\\'),run:()=>toggleChat()});
 command('chat-full',t(isChatFull()?'palette.chatFull.leave':'palette.chatFull'),'maximize2',{kbd:paletteKey('chat-full','⌘⇧E'),run:()=>toggleChatFull()});
 calculatorCommands(command);
 command('mini-mode',t(isMiniMode()?'palette.miniMode.leave':'palette.miniMode'),isMiniMode()?'maximize2':'pictureInPicture2',{kbd:paletteKey('mini-mode','⌘⇧M'),search:t('palette.miniMode.search'),run:()=>toggleMiniMode()});
 actions.push({id:'layout-save',label:t('palette.layoutSave'),section:'layouts',disabled:!layoutPresetsUi,reason:t('palette.reason.noLayout'),run:()=>layoutPresetsUi?.open({naming:true})});
 const presets=[...builtinPresets(),...(layoutPresetsUi?.list().presets||[])];
 for(const preset of presets){
  const summary=summaryOf(preset.layout);
  actions.push({id:`layout-${preset.id}`,label:preset.name,section:'layouts',search:`layout ${preset.name} ${summary}`,when:summary,run:()=>applyLayout(preset.layout)});
 }
 for(const course of getTabsCourses()){
  if(!course?.id||course.id===S.currentCourseId)continue;
  actions.push({id:`course-${course.id}`,label:String(course.name||course.id),section:'courses',search:String(course.name||course.id),disabled:busy,reason:waitReply,run:()=>selectTab(course.id)});
 }
 if(S.workspace?.kind!=='free'){
  const open=openPdfPaths();
  for(const item of S.library)if(item.path)actions.push({id:`pdf-${item.path}`,label:pdfLabel(item.name),section:'pdfs',when:String(S.activeCourseName||''),recent:open.includes(item.path)&&open.indexOf(item.path)<3,run:()=>showPdf(item.path)});
 }
 let recent=0;
 for(const session of S.sessions){
  if(!session.path||session.path===S.currentSession)continue;
  const title=sessionNameOf(session);
  actions.push({id:`session-${session.path}`,label:title,recent:recent++<3,section:'sessions',search:`${title} ${session.label||''} ${session.preview||''}`,disabled:busy,reason:waitReply,run:()=>openConversation(session.path)});
 }
 return actions;
}
const paletteStudies=createPaletteStudies({
 search:payload=>window.desk.studySearch(payload),
 cancel:()=>{void window.desk.studySearch({query:''}).catch(()=>{});},
 open:(hit,options)=>openStudyResult(null,hit,options),
 courses:()=>getTabsCourses().filter(course=>course?.id&&course.id!=='mesa-free').map(course=>({id:course.id,name:String(course.name||course.id)})),
 currentCourseId:()=>String(S.currentCourseId||''),
 blocked:()=>S.busy||S.connecting||S.switching?t('palette.reason.busy'):'',
});
/* A lista de sessões acha pelo texto com a mesma busca da ⌘K e abre pelo mesmo caminho. */
connectSessionSearch({
 search:payload=>window.desk.studySearch(payload),
 cancel:()=>{void window.desk.studySearch({query:''}).catch(()=>{});},
 open:hit=>openStudyResult(null,hit).catch(error=>toast(error.message)),
 courseId:()=>String(S.currentCourseId||''),
 onError:error=>{window.desk.logError?.(`conversations search: ${error?.message||error}`)?.catch?.(()=>{});},
});
const paletteOptions={actions:paletteAvailableActions,studies:paletteStudies,canOpen:()=>!document.querySelector('dialog[open]'),onError:error=>{if(error?.message)toast(error.message);}};
const {open:openPalette,close:closePalette}=mountPalette({loader:createPaletteLoader({options:paletteOptions}),window,document,toast});
/* Campo da barra superior: abre a mesma paleta (⌘K). O combo exibido segue o
   remap do keys.mjs. */
function syncPaletteField(){
 const field=$('#palette-field');
 if(!field)return;
 if(!field.querySelector('.icon'))field.insertAdjacentHTML('afterbegin',icon('search'));
 const kbd=$('#palette-field-kbd');
 if(kbd)kbd.textContent=paletteKey('command-palette','⌘K');
}
{
 const field=$('#palette-field');
 if(field)field.addEventListener('click',e=>{
  e.stopPropagation();
  if(!document.querySelector('dialog[open]'))openPalette();
 });
}
syncPaletteField();
initKeyHints();
setNotifyHost({
 context:()=>({course:S.currentCourseId,name:S.activeCourseName,session:S.currentSession}),
 open:openFromNotice,
});
initSideNav({courses:getTabsCourses,selectCourse:selectTab,openSession:openConversation,newSession,openSettings:()=>openSettings(),openHelp:()=>openHelp()});
/* Menu nativo (root liga `preload.onMenuPalette`) — vale com o WebContentsView
   do GeoGebra focado, quando o keydown do renderer não chega. */
window.desk.onMenuPalette?.(()=>{if(!document.querySelector('dialog[open]'))openPalette();});
try{
 const data=await window.desk.init(),firstRunReady=firstRunBoot.prepare(data);tempoMark('summa:init-data');
 /* A primeira abertura entra ANTES dos leitores: a aba Livre pinta no
    `loadCourse` e, sem isto, a tela chegava depois dela (corrida que os testes
    de janela viam como clique interceptado). */
 await firstRunReady;await syncFirstRun(data,{createCourse:createFirstCourse});
 await layoutPresetsUi.refresh();
 setTabsCourses(localizeFreeCourse(data.courses));
 await loadCourse(data);
 renderTabsView();renderMenus();updateReviewBadge();await applyTabChoice();tempoMark('summa:interactive',composerField()?'composer-focusable':'composer-missing');requestAnimationFrame(()=>requestAnimationFrame(()=>tempoMark('summa:first-paint')));
 if(!isFirstRun()&&engineReady(data))connect().catch(()=>{});
 showTutorState();if(data.corruptConfigBackup&&!isFirstRun())toast(t(data.corruptConfigRecovered?'config.corruptRecovered':'config.corruptBackedUp',{file:data.corruptConfigBackup}));await showPendingReleaseNotes(data,{firstRun:isFirstRun()});showSwitchNote({firstRun:isFirstRun()});/* #664/#684: na primeira abertura o aviso mora no slot dela (first-run.mjs), não no toast */
}catch(e){toast(e.message);showTutorState();}
