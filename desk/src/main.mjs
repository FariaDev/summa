// @ts-check
import './composer/composer-field-element.mjs';
import {bindPointerDrag} from './pointer-drag.mjs';
import {xournalMenuAvailable} from './study/xournal-menu.mjs';
import {icon} from '../icons.mjs';
import {$,S,toast,toastFailure,conferirAppName,updateCheckButton,applyCaptureAvailability,cancelConnect,connectionState,save,calcHeightPx,studySnapshot,pageRefs,refs,layoutSnapshot,updateContextSummary,sessionTitleOf,applyStudy,applyTheme,applyAccent,ACCENTS,labelBtn,settings,connect,invalidateConnect,loadCourse,switchCourse,supportsCapability,relabelTutorColumn,relabelFreeCourseName,paintComposerSend} from './state.mjs';
import {visibleEngines,setLegacySession,legacyContinueEngine,relabelLegacySession} from './visible-engines-ui.mjs';
import {conferir,conferirGeogebra,send,hideQuoteButton,doCompact,openChatSearch,closeChatSearch} from './chat/chat.mjs';
import {fillPassivitySetting,passivitySettingDirty,saveSettingsFields} from './settings/passivity-settings.mjs';
import {fillWebSearchSetting,webSearchSettingDirty,saveWebSearchSetting} from './settings/web-search-settings.mjs';
import {toggleReferencePanel,mostrarFormulario,selectTab as selectSupportTab,supportState,setOpen as setSupportOpen} from './support.mjs';
import {openStudyDestination} from './study/study-result-destination.mjs';
import {studyToolHandlers} from './study/study-tools.mjs';
import {mountStudySearchBoot,openStudySearch,closeStudySearch} from './study/study-search-loader.mjs';
import {mountPdfNotesBoot,openPdfNotes} from './pdf/pdf-notes-loader.mjs';
import {mountBackupPanelBoot} from './backup-panel-loader.mjs';
import {mountFreeStudyBoot,openTutorPdfDialog} from './study/free-study-loader.mjs';
import {mountActivityBoot} from './activity-loader.mjs';
import {mountConversationLibraryBoot} from './conversation-library-loader.mjs';
import {setResumeRecord} from './resume.mjs';
import {confirmOpenLink} from './link-confirm.mjs';
import {initTutorState,showTutorState} from './tutor/tutor-state.mjs';import {engineReady} from './engine-facts.mjs';
import {initConferir,closeConferirNote,paintConferirField,openConferirSettings} from './conferir.mjs';import {initConferirGlobal} from './conferir-global.mjs';
import {initFreeLimitNote} from './study/free-limit-notice.mjs';
import {mountFreeModelsBoot,paintFreeSettings,confirmPaidModel} from './study/free-models-loader.mjs';import {initOpenCodeProviders} from './opencode-providers-loader.mjs';import {mountReviewBoot} from './review-loader.mjs';import {limparLivroAberto} from './livros/aberto.mjs';
import {mountTriageBoot,openTriage} from './triage-loader.mjs';
import {initModelPicker,noteModelPicked,noteModelUsed} from './model-picker-ui.mjs';import {initEffortStrip} from './effort-strip.mjs';
import conferirCore from './generated/conferir.core.js';
import {createFirstRunBoot} from './setup/first-run-boot.mjs';import {openReleaseNotes,showPendingReleaseNotes} from './release-notes-ui.mjs';import {mountSetupMarkup} from './setup/setup-markup.mjs';import {mountAccentOptions} from './accent-picker.mjs';import {initAppearanceSettings} from './settings/settings-appearance.mjs';import {initChoiceStrip,paintChoiceStrip,repaintChoiceStrips} from './settings/choice-strip.mjs';import {mountReadingSettings} from './settings/settings-reading.mjs';import {mountInkSettings,initInkSettings} from './settings/settings-ink.mjs';import {createAmbitusPage} from './ambitus-page.mjs';import {showSwitchNote} from './installer-switch.mjs';
import resumeCore from './generated/resume.core.js';

import {sendGgbRect,freezeGgbView,thawGgbView} from './ggb.mjs';
import {initCalculator,getCalculatorCollapsed,setCalculatorCollapsed,fitCalculator,relabelCalculator} from './calc.mjs';import {calculatorCommands} from './calc-commands.mjs';
import {pdfSplitValue,setPdfSplitPct} from './pdf/pdf.mjs';
import {handlePdfZoomKey} from './pdf/pdf-zoom.mjs';
import {decideEscape,collectEscapeFacts} from './escape-policy.mjs';
import {relabelGuide} from './guide-loader.mjs';
import {createPaletteLoader,mountPalette} from './palette-boot.mjs';
import {registerLayoutSurface,applyViewLayout,initLayoutPresetsUI,applyLayout,builtinPresets,summaryOf} from './layout-presets.mjs';
import {retranslateTree} from './view-host.mjs';
import {createLazyModule} from './lazy-module.mjs';
import {t,text,setUiLanguage,currentLanguage,LANGUAGE_EVENT,uiTextReady} from './ui-text.mjs';
import {translatedPanelToggle} from './settings/layout-settings.mjs';
import {relabelPdfReader} from './pdf/pdf-reader-labels.mjs';
import {localizeFreeCourse} from './study/free-names.mjs';
import {initTutorHeader,closeTutorPops,syncTutorMenus} from './tutor/tutor-header.mjs';
import {initPhonePhoto,closePhonePop} from './phone/phone-photo.mjs';
import {initChatFull,setChatFull} from './chat/chat-full.mjs';import {initMiniMode,isMiniMode,toggleMiniMode} from './mini-mode.mjs';import {attachTutorNotebook,setTutorNotebookThumb} from './tutor/tutor-notebooks.mjs';
import {relabelCourseRows,clearEndDay,renderAboutLead,renderCourseRows,renderEndDay,renderHelpVersion} from './dialogs.mjs';
import {initToolNotices,noticesOpened} from './tool-notices.mjs';
import * as slash from './composer/slash.mjs';
import * as mentions from './composer/mentions.mjs';
import * as queue from './queue/queue.mjs';
import {toggleDensity} from './settings/density.mjs';import {mountTabsSettings,paintTabsPreview} from './settings/tabs-settings.mjs';
import {openEditor as openShortcuts} from './keys.mjs';
import {closeMenus,initNavMenus} from './nav-menus.mjs';
import {applyTabChoice,menuHandlers,renderTabsView,renderMenus,selectTab,openReviewToday,moveTabFocus,digitTab,cycleToTab,getTabsCourses,setTabsCourses,refreshTabsOnReviewCount,initHeaderTabs,closeLivrosTab} from './header-tabs.mjs';
import {aboutHandlers,initUpdateProgress,openAbout,openHelp,paintUpdateNotice,syncUpdateNotice} from './about-update.mjs';
import {installComposerAlign} from './composer/composer-align.mjs';
import {initComposerResize} from './composer/composer-resize.mjs';
import {newSession,continueSession,openConversation,renderConversations} from './course-conversations.mjs';
import {composerField,composerText} from './composer/composer-field.mjs';
import {composerEnterAction} from './composer/composer-enter.mjs';
/* "Pedir PDF ao tutor" é da aba Livre (#desempenho); a falha de carga vira toast. */
function openTutorPdf(seed){return openTutorPdfDialog(seed).catch(error=>toast(error.message));}
/* Configurações (#desempenho): o núcleo `settingsview.core.js` (133 KiB) e o
   aplicador só são necessários quando o diálogo abre. O init (ouvintes da
   lateral e do idioma) roda uma vez, ali; a partida não espera por eles. */
const settingsModule=createLazyModule({importModule:()=>import('./settings/settings.mjs'),prepare:module=>{module.initSettings();module.setSettingsDirtyNow(()=>settingsDirty());}}),studyStatsModule=createLazyModule({importModule:()=>import('./study/study-stats.mjs'),prepare:module=>module.initStudyStats({state:S})});
function setSettingsFooter(facts){settingsModule.current()?.setSettingsFooter(facts);}
function showSaveError(message){settingsModule.current()?.showSaveError(message);}
/* Primeira abertura (#desempenho): o `firstrun.core.js` (125 KiB) e a tela só
   entram quando os dados dizem que ela vale; o markup do #setup fica no index. */
const firstRunBoot=createFirstRunBoot({importModule:()=>import('./setup/first-run.mjs')});
const syncFirstRun=(data,hooks)=>firstRunBoot.sync(data,hooks);
const isFirstRun=()=>firstRunBoot.isActive();
/* Idioma (#41): o texto estático e o <html lang> seguem antes do primeiro desenho; o catálogo ativo entra sob demanda (#desempenho) e é esperado aqui, antes de montar/pintar texto, para não haver chave crua nem idioma de fallback. O markup do #setup entra antes do primeiro `setUiLanguage` para ser traduzido junto. */
await uiTextReady;
mountSetupMarkup();mountTabsSettings();mountAccentOptions();mountReadingSettings();mountInkSettings();
const inkSettings=initInkSettings({status:()=>window.desk.ambitusInkStatus(),set:p=>window.desk.ambitusInkSet(p)});
/* A página mandada pelo Ambitus vai SEMPRE à bandeja do tutor principal (ambitus-page.mjs). */
window.desk.onAmbitusPage?.(createAmbitusPage({ready:()=>supportState.ready,attachTutor:attachTutorNotebook,toast}));window.desk.onAmbitusPageThumb?.(data=>{setTutorNotebookThumb(data);});window.desk.onCaptureAvailability?.(applyCaptureAvailability);
setUiLanguage(currentLanguage());
initNavMenus();
initHeaderTabs({openSettings:(...args)=>openSettings(...args),syncPaletteField:()=>syncPaletteField(),menu:{ToggleReference:toggleReference,OpenXournal:openXournal,OpenHelp:openHelp,OpenSettings:()=>openSettings(),OpenShortcuts:()=>openShortcuts().catch(err=>toast(err.message)),OpenAbout:openAbout,OpenReleaseNotes:()=>openReleaseNotes().catch(err=>toast(err.message)),OpenTriage:()=>openTriage().catch(error=>toast(error.message)),OpenEndDay:openEndDay}});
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
$('#include-refs').onclick=()=>{S.includeRefs=!S.includeRefs;$('#include-refs').setAttribute('aria-pressed',String(S.includeRefs));updateContextSummary();};
/* A calculadora é view do Bend (`core/calcview.bend` → `desk/src/calc.mjs`):
   colapso, ângulo, avaliação, histórico e guia saem de lá; a alça abaixo
   continua aqui (arrasto/medição são fatos de host). Ela só existe com o painel
   expandido (o CSS a esconde na linha recolhida): arrastar nunca precisa
   reabrir a calculadora. */
initCalculator();
initComposerResize({field:composerField(),grip:$('#composer-grip'),column:$('#chat'),save});
bindPointerDrag($('#divider'),e=>{document.documentElement.style.setProperty('--chat',Math.max(310,Math.min(650,innerWidth-e.clientX))+'px');},()=>{save();thawGgbView();},freezeGgbView);
$('#divider').onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){const w=parseInt(getComputedStyle(document.documentElement).getPropertyValue('--chat'));document.documentElement.style.setProperty('--chat',Math.max(310,Math.min(650,w+(e.key==='ArrowLeft'?20:-20)))+'px');save();}};
bindPointerDrag($('#calc-divider'),e=>{const side=$('#sidebar').getBoundingClientRect();const height=Math.max(72,Math.min(side.height*0.7,side.bottom-e.clientY));document.documentElement.style.setProperty('--calc',Math.round(height)+'px');},save);
$('#calc-divider').onkeydown=e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){const h=calcHeightPx();document.documentElement.style.setProperty('--calc',Math.max(72,Math.min(700,h+(e.key==='ArrowUp'?20:-20)))+'px');save();}};
let chatCollapsed=false,lastChatToggle=0;
function setChatCollapsed(value){
 chatCollapsed=!!value;if(chatCollapsed)setChatFull(false);/* #98: a tela inteira exige a coluna à vista */
 document.body.classList.toggle('chat-collapsed',chatCollapsed);
 $('#chat-restore').hidden=!chatCollapsed;
 /* Recolher esconde o #chat: menu ou lista abertos ficariam órfãos (e o Esc os
    consumiria sem se ver). */
 if(chatCollapsed){closeTutorPops();closeConferirNote();closePhonePop();}
 syncTutorMenus();
 if(S.ggbActive)sendGgbRect();
}
function toggleChat(){const now=Date.now();if(now-lastChatToggle<150)return;lastChatToggle=now;setChatCollapsed(!chatCollapsed);}
/* #98: estado global da execução, sem persistir; a tecla mora no módulo. */
initChatFull({expandTutor:()=>setChatCollapsed(false)});
initMiniMode({expandTutor:()=>{closeLivrosTab();setChatCollapsed(false);},prepare:()=>{closeTutorPops();closeConferirNote();closePhonePop();},onError:toastFailure});
function visiblePdfPanels(){return S.panels.filter(p=>!p.minimized&&p.el.getClientRects().length>0&&getComputedStyle(p.el).visibility!=='hidden');}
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
/* Recolher é item do menu Mais opções do tutor (`#chat-collapse`), no mesmo
   caminho do atalho ⌘\; o botão de restaurar flutua com o chat recolhido. */
function typingTarget(el){return el?.closest?.('input,textarea,select')||['INPUT','TEXTAREA','SELECT'].includes(el?.tagName);}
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
 const modal=document.querySelector('dialog[open]');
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
  if(action==='menu'){closeMenus({blur:true});return;}
  if(action==='popover'){
   e.preventDefault();
   $('#update-panel:popover-open')?.hidePopover();
   closeConferirNote({restoreFocus:true});closeTutorPops({restoreFocus:true});closePhonePop({restoreFocus:true});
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
 if((e.metaKey||e.ctrlKey)&&e.key===','){e.preventDefault();openSettings();return;}
 if((e.metaKey||e.ctrlKey)&&e.key==='/'){e.preventDefault();openHelp();return;}
 if((e.metaKey||e.ctrlKey)&&e.shiftKey&&e.key.toLowerCase()==='c'){e.preventDefault();if(!S.busy)conferir();return;}
 if((e.metaKey||e.ctrlKey)&&e.shiftKey&&e.key.toLowerCase()==='g'){e.preventDefault();conferirGeogebra();return;}
 if((e.metaKey||e.ctrlKey)&&!e.altKey){
  if(e.key==='Tab'){e.preventDefault();cycleToTab(e.shiftKey?-1:1);return;}
  if(e.key.toLowerCase()==='t'){e.preventDefault();openSettings();return;}
  if(e.shiftKey&&e.key.toLowerCase()==='i'){e.preventDefault();const panel=S.panels.find(p=>p.el.contains(document.activeElement))||S.panels[0];if(panel&&panel.doc)panel.toggleInvert();return;}
  if(e.shiftKey&&e.key.toLowerCase()==='d'){e.preventDefault();toggleDensityMode();return;}
  if(e.key.toLowerCase()==='f'){e.preventDefault();if(document.activeElement?.closest?.('#chat'))openChatSearch();else focusPdfFind();return;}
  if(e.key==='\\'){e.preventDefault();toggleChat();return;}
  if(/^[1-9]$/.test(e.key)){e.preventDefault();const tab=digitTab(Number(e.key));if(tab)selectTab(tab.dataset.id);return;}
 }
 if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&/** @type {HTMLElement|null} */ (e.target)?.closest?.('#course-tabs')){e.preventDefault();moveTabFocus(e.key==='ArrowRight'?1:-1);return;}
 if(typingTarget(e.target)||e.target===document.getElementById('divider')||e.target===document.getElementById('calc-divider')||(e.target instanceof Element&&(e.target.classList.contains('pdf-divider')||e.target.closest('[role="dialog"],:popover-open'))))return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){const panel=document.activeElement?.closest?.('.pdf-panel')||S.panels[0]?.el;const inst=S.panels.find(p=>p.el===panel);if(!inst)return;e.preventDefault();inst.goto(inst.page+(e.key==='ArrowRight'?1:-1));}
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
});initEffortStrip({pick:async level=>{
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
 continueSession:engine=>continueSession(engine).catch(()=>{}),
 openLog:async()=>{try{await window.desk.openLog();}catch(err){toast(err.message);}},
 openReleaseNotes:()=>openReleaseNotes().catch(err=>toast(err.message)),
 /* Claude Code fora da faixa (#51): o Sobre, já na confirmação do comando que o atualiza. */
 updateClaude:()=>openAbout({ask:'claude'}).catch(err=>toast(err.message)),
 openAbout:()=>openAbout().catch(err=>toast(err.message))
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
mountTriageBoot(document,toast);

/** @param {any} _destination @param {any} hit @param {{annotate?: boolean}} [options] */ async function openStudyResult(_destination,hit,{annotate=false}={}){
 if(S.busy||S.connecting||S.switching)throw Error(t('study.waitOpen'));
 clearTimeout(S.saveTimer);await window.desk.save(layoutSnapshot());
 const result=await window.desk.studySearchOpen({id:hit.id}),destination=result.destination;
 const changed=result.data.courseId!==S.currentCourseId||result.data.session!==S.currentSession;
 if(changed){S.connected=false;invalidateConnect();$('#messages').replaceChildren();await loadCourse(result.data);await connectOpenedConversation();}
 closeStudySearch();
 return openStudyDestination(destination,hit,result.sidechat,{annotate});
}
mountStudySearchBoot({onOpenResult:openStudyResult,onAnnotate:async(_destination,hit)=>{try{await openStudyResult(null,hit,{annotate:true});}catch(error){toast(error.message);}},notify:error=>toast(error)});
mountPdfNotesBoot({notify:error=>toast(error)});
const studyBackup=mountBackupPanelBoot(document,{
 status:()=>window.desk.backupStatus(),listar:()=>window.desk.backupList(),curso:()=>window.desk.backupActiveCourse(),
 obterConfig:async()=>(await window.desk.backupStatus()).settings,
 escolherPasta:()=>window.desk.backupPickFolder(),definirConfig:patch=>window.desk.backupConfig(patch),
 rodar:async payload=>{clearTimeout(S.saveTimer);await window.desk.save(layoutSnapshot());return window.desk.backupRun(payload);},
 verificar:id=>window.desk.backupVerify(id),previaRestauracao:id=>window.desk.backupRestorePreview(id),
 aplicarRestauracao:async(id,options)=>{
  const result=await window.desk.backupRestoreApply(id,options);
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
},{confirmar:text=>window.confirm(text)});
window.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.shiftKey&&['f','n'].includes(event.key.toLowerCase())&&document.querySelector('dialog[open]'))event.preventDefault();},true);
async function openStudyStatsPanel(){const module=await studyStatsModule.load();module.openStudyStats();}
Object.assign(menuHandlers,studyToolHandlers({search:()=>openStudySearch(),reviewToday:()=>openReviewToday(),notes:()=>openPdfNotes(),stats:()=>openStudyStatsPanel(),backup:()=>studyBackup.abrirBackup(),share:()=>studyBackup.abrirCompartilhar(),tutorPdf:()=>openTutorPdf()}));
/* Conferir tem duas redações no mesmo botão: a inteira e a curta. A caixa
   estreita (container query de `#composer-box`) troca uma pela outra; a oculta
   sai do nome acessível, então o leitor de tela ouve só a que está à vista. */
updateCheckButton();
initConferir();initConferirGlobal();
initFreeLimitNote({currentModel:()=>S.choice.model});
/* Modelos grátis e propostas de revisão (#desempenho): os módulos só importam no uso; os eventos anteriores disparam a carga (ver os *-loader). */
mountFreeModelsBoot({window, toast});mountReviewBoot({desk:window.desk, toast});
/* Rótulos que a Mesa escreve com ícone: refeitos na troca de idioma (#41). */
function paintComposerLabels(){
 labelBtn($('#stop'),'square',t('composer.stop'));
 labelBtn($('#send'),'arrowUp');
 labelBtn($('#include-refs'),'book',t('composer.refs'));
 labelBtn($('#attach'),'paperclip',t('composer.attach'));
 labelBtn($('#quote-btn'),'textQuote',t('quote.button'));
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
initToolNotices(aboutHandlers);
/* "Ver no Sobre" da linha nas Configurações (#52): o Sobre abre por cima, sem fechar nem descartar o que a pessoa editou. */
aboutHandlers.OpenAboutFromNotice=()=>openAbout().catch(err=>toast(err.message));
initUpdateProgress();
window.desk.onUpdateAvailable?.(data=>syncUpdateNotice({status:data?.status||'update',version:data?.version}));
const DESK_SETTINGS=['endDay','studyContext','calculator','xournal','conferir','refsToggle','notebookTab','geogebraTab','booksTab','freeTab','planTab'];
/* Layout (pedido 9): o módulo é do outro agente (`src/settings/layout-settings.mjs`).
   Import dinâmico: o resto das Configurações funciona mesmo antes do módulo
   existir, e nada do `desk` é sobrescrito sem o ler/editar dele. */
let layoutSettings=null;
const layoutSettingsReady=(async()=>{
 try{
  const module=await import('./settings/layout-settings.mjs');
  module.mountLayoutSettings?.($('#cfg-layout'), {onPrinted:i=>{const panel=S.panels?.[i];if(!panel)return;const open=!!panel.printedOpen;panel.togglePrinted();toast(t(open?'settings.layout.printedClosed':'settings.layout.printedOpen',{n:i+1}));}});
  layoutSettings=module;
  return module;
 }catch{
  const box=$('#cfg-layout');
  if(box)box.textContent=t('settings.layout.unavailable');
  return null;
 }
})();
async function fillSettingsForm(cfg,visibleCourses=cfg.courses){
 $('#cfg-title').value=cfg.desk?.title||'';fillPassivitySetting();fillWebSearchSetting();
 for(const key of DESK_SETTINGS)$('#cfg-desk-'+key).checked=cfg.desk?.[key]!==false;paintTabsPreview();
 $('#cfg-vault').value=cfg.vaultPath||'';
 $('#cfg-claude').value=cfg.claudePath||'';
 $('#cfg-xournal').value=cfg.xournalPath||'';
 paintChoiceStrip($('#theme-mode'),S.currentTheme);
 const language=await window.desk.languageGet();
 paintChoiceStrip($('#ui-language'),language.ui);
 paintChoiceStrip($('#tutor-language'),language.tutor);
 paintConferirField();
 paintFreeSettings().catch(()=>{});
 // campo do Xournal++ fica sempre à mostra: sem caminho no Windows é para configurar
 /* As linhas de matéria vêm do Bend (`core/dialogsview.bend`); o casco da
    seção (título, lead, "+") continua no `index.html`. */
 const layout=await layoutSettingsReady;
 if(layout?.fillLayoutSettings)layout.fillLayoutSettings(cfg.desk||{});
 renderCourseRows(visibleCourses);
}
function readSettingsForm(){
 const courses=[...$('#cfg-courses').querySelectorAll('.cfg-course')].map(row=>{
  const name=row.querySelector('.cfg-name').value.trim();
  const folder=row.querySelector('.cfg-path').value.trim();
  if(!folder)return null;
  const id=row.dataset.id||name||folder.split(/[/\\]/).filter(Boolean).at(-1);
  /* A cor não tem campo nas Configurações (#166): ela vem do config.json e
     precisa voltar no Salvar, senão o config em memória a perde até reabrir. */
  const color=S.appConfig.courses?.find(course=>course.id===id)?.color;
  return {id,name:name||id,path:folder,...(color?{color}:{})};
 }).filter(Boolean);
 let desk={...S.appConfig.desk,title:$('#cfg-title').value.trim()};
 /* O layout lê/edita o `desk` antes das flags: as flags não mexem em `panels` e
    o módulo nunca sobrescreve o que ele não edita. */
 if(layoutSettings?.readLayoutSettings)desk=layoutSettings.readLayoutSettings(desk)||desk;
 for(const key of DESK_SETTINGS)desk[key]=$('#cfg-desk-'+key).checked;
 /* `opencodePath` não tem campo nas Configurações: a escolha manual é do passo
    do tutor (#102) e precisa sobreviver ao Salvar das outras seções. */
 return {vaultPath:$('#cfg-vault').value.trim(),runtimePath:S.appConfig.runtimePath||'',piPath:String(S.appConfig.piPath||''),claudePath:$('#cfg-claude').value.trim(),xournalPath:$('#cfg-xournal').value.trim(),opencodePath:S.appConfig.opencodePath||'',courses,desk};
}
/* `section`/`focus` levam o diálogo a um campo (o "Ajustes do tutor" abre em
   Pastas e programas com o campo do motor focado); sem eles abre em Matérias. */
/** @param {{section?: string, focus?: string}} [options] */ async function openSettings({section='',focus=''}={}){
 await initOpenCodeProviders();
 const [settings,info]=await Promise.all([settingsModule.load(),window.desk.getConfig()]);
 S.appConfig={...S.appConfig,...info.config,platform:info.platform};
 await fillSettingsForm(info.config||{},Array.isArray(info.visibleCourses)?info.visibleCourses:undefined);
 settingsBaseline=JSON.stringify(readSettingsForm());
 settings.prepareSettings({section});
 void inkSettings.refresh();
 settings.setSettingsFooter({busy:!!S.busy,dirty:false});
 /* Dica do campo Claude: o caminho detectado quando o host manda um; senão o
    placeholder padrão continua. Nada de login/credencial na UI. */
 const claudeField=$('#cfg-claude');
 if(claudeField)claudeField.placeholder=info.detectedClaude||t('settings.detectAuto');
 if(!$('#settings-dialog').open){$('#settings-dialog').showModal();noticesOpened('settings');}
 if(focus){const field=$(focus);field?.scrollIntoView?.({block:'center'});field?.focus();}
}
$('#cfg-vault-browse').onclick=async()=>{const folder=await window.desk.pickFolder();if(folder)$('#cfg-vault').value=folder;};
/* #83: o caminho do Claude Code, do Xournal++ e do OpenCode (#102) sai do diálogo do main (`pickExecutable`);
   o campo só mostra o que o main devolveu, e Limpar volta ao automático. O `save-config` recusa o resto. */
const pickExecutableInto=(kind,id)=>async()=>{const file=await window.desk.pickExecutable(kind);if(file){$(id).value=file;syncSettingsFooter();}};
$('#cfg-xournal-browse').onclick=pickExecutableInto('xournal','#cfg-xournal');
$('#cfg-claude-browse').onclick=pickExecutableInto('claude','#cfg-claude');
for(const id of ['#cfg-claude','#cfg-xournal'])$(`${id}-clear`).onclick=()=>{$(id).value='';syncSettingsFooter();};
/* Cor de acento e tema (#9): valem na hora e ficam lembrados,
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
window.addEventListener('desk-busy',e=>{
 if(!e.detail?.busy&&tutorLanguageWaiting)relinkTutorForLanguage().catch(err=>toast(err.message));
});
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
  renderTabsView();renderMenus();updateReviewBadge();paintUpdateNotice();relabelCourseRows();
  relabelTutorColumn();relabelCalculator(); relabelGuide(); renderHelpVersion(S.deskVersion); renderAboutLead(S.deskVersion);relabelLegacySession();
  for(const panel of S.panels)relabelPdfReader(panel);
});
$('#about-credits-toggle').onclick=()=>{
 const box=$('#about-credits'),open=box.hidden;
 box.hidden=!open;
 $('#about-credits-toggle').setAttribute('aria-expanded',String(open));
};
$('#about-log').onclick=()=>aboutHandlers.OpenLog();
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
/** @param {{id?: any, name?: any, folder?: any, dataFolder?: any, tools?: Record<string, boolean>}} options */ async function createFirstCourse({id,name,folder,dataFolder,tools}){
 if(dataFolder)await window.desk.firstRunPrepare(dataFolder);
 const info=await window.desk.getConfig();
 const config={...info.config,courses:[...(info.config?.courses||[]),{id,name,path:folder}],desk:{...info.config?.desk,...tools}};
 if(dataFolder)config.vaultPath=dataFolder;
 const data=await window.desk.saveConfig(config,{keepStarting:true});/* #576: a matéria nova reaproveita a subida em voo */
 const ready=await adoptSavedConfig(data);
 await switchCourse(id,{connect:ready});
 renderTabsView();
}
let settingsSaving=false;
/* Mudança pendente (#42): o formulário lido ao abrir é a base; Salvar sem
   mudança só fecha, e com o tutor respondendo e mudança pendente o Salvar
   espera o fim da resposta (o rodapé diz isso — `settings.mjs`). */
let settingsBaseline='';
function settingsDirty(){
 if(!$('#settings-dialog')?.open||!settingsBaseline)return false;
 try{return JSON.stringify(readSettingsForm())!==settingsBaseline||passivitySettingDirty()||webSearchSettingDirty();}catch{return true;}
}
function syncSettingsFooter(){
 if(!$('#settings-dialog')?.open)return;
 setSettingsFooter({busy:!!S.busy,dirty:settingsDirty()});
}
async function saveSettings(){
 if(settingsSaving)return;
 settingsSaving=true;
 try{
  const settings=await settingsModule.load();
  showSaveError('');
  /* Erro de matéria impede o Salvar: o aviso fica ao lado do campo e o
     diálogo vai para a seção dele (o núcleo decide; ver `settings.mjs`). */
  if(!settings.validateSettings())return;
  if(!settingsDirty()){$('#settings-dialog').close('ok');return;}
  syncSettingsFooter();
  if(settings.saveBlockedNow())return;
  const nextSettings=readSettingsForm(),vaultChanged=String(nextSettings.vaultPath||'')!==String(S.appConfig.vaultPath||'');
  const data=await saveSettingsFields(nextSettings,settingsBaseline);await saveWebSearchSetting(data);
  if(vaultChanged)limparLivroAberto();
  $('#settings-dialog').close('ok');
  if(data&&await adoptSavedConfig(data)&&!data.needsSetup&&!isFirstRun())connect().catch(()=>{});
 }catch(err){
  /* Recusa do main (ex.: a resposta começou entre o clique e o pedido): o
     aviso fica dentro do diálogo, ao lado do Salvar; o diálogo segue aberto. */
  if($('#settings-dialog').open)showSaveError(text(err?.message||String(err)));else toast(err?.message||String(err));
 }
 finally{settingsSaving=false;}
}
$('#settings-form').addEventListener('input',()=>{showSaveError('');syncSettingsFooter();});
$('#settings-form').addEventListener('change',syncSettingsFooter);
$('#settings-form').addEventListener('click',()=>queueMicrotask(syncSettingsFooter));
window.addEventListener('desk-busy',syncSettingsFooter);
/* Enter num campo salva: o `<form method="dialog">` herdado ativava o "×"
   (primeiro submit do form, `value=cancel`) e a edição era descartada. O submit
   é sempre interceptado e só o botão Salvar salva; os botões de cancelar
   fecham explicitamente. Esc cancela pelo nativo, menos com o IME compondo. */
$('#settings-form').addEventListener('keydown',e=>{
 if(e.key!=='Enter'){if(e.key==='Escape'&&e.isComposing)e.preventDefault();return;}
 const field=e.target;
 /* Faixas `radiogroup` (#625) entram junto: Enter nelas salvava quando eram
    `<select>`/rádios, e continua salvando. */
 if(!field?.matches?.('input,select,[role="radiogroup"] [role="radio"]'))return;
 e.preventDefault();
 if(e.isComposing)return;
 saveSettings();
});
$('#settings-form').addEventListener('submit',e=>{
 e.preventDefault();
 if(e.submitter?.id==='settings-save'||e.submitter?.value==='ok'){saveSettings();return;}
 $('#settings-dialog').close('cancel');
});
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
installComposerAlign({root:document.documentElement,composer:$('#composer'),calculator:$('#calculator'),column:$('#sidebar')});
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
/* ---------------------------------------------------------------------------
   Qualidade de vida: paleta de ações (⌘K) e layouts pessoais.
   A superfície de layout é registrada ANTES do boot: o `layoutSnapshot()` do
   `state.mjs` (root) pode capturar o `viewLayout` já na primeira gravação, e o
   `applyViewLayout` do evento `desk-layout-ready` reaplica chat recolhido/
   calculadora recolhida/minimizados depois de os leitores e o apoio
   recomorem (troca de matéria/sessão ou boot).
   --------------------------------------------------------------------------- */
let layoutPresetsUi=null;
const layoutSurface={
 save:()=>save(true),
 panelCount:()=>S.panels.length,
 calculatorEnabled:()=>S.appConfig.desk?.calculator!==false,
 referenceFacts:()=>({two:!!supportState.two,tabIsForm:supportState.tab==='form',open:!!supportState.open}),
 readChatWidth:()=>parseInt(getComputedStyle(document.documentElement).getPropertyValue('--chat'))||390,
 readCalcHeight:()=>calcHeightPx(),
 readPdfSplit:()=>pdfSplitValue(),
 readChatCollapsed:()=>chatCollapsed,
 readCalculatorCollapsed:()=>getCalculatorCollapsed(),
 readReferenceVisible:()=>supportState.tab==='form'&&supportState.open,
 readMinimized:()=>S.panels.map(p=>!!p.minimized),
 setChatWidth:px=>document.documentElement.style.setProperty('--chat',Math.round(px)+'px'),
 setCalcHeight:px=>document.documentElement.style.setProperty('--calc',Math.round(px)+'px'),
 setPdfSplit:value=>setPdfSplitPct(value),
 setChatCollapsed:value=>setChatCollapsed(value===true),
 setCalculatorCollapsed:value=>setCalculatorCollapsed(value===true),
 showReference:()=>selectSupportTab('form'), insistReference:()=>mostrarFormulario(),
 hideReference:()=>setSupportOpen(false),
 setMinimized:(index,value)=>S.panels[index]?.toggleMinimized(value===true),
}; registerLayoutSurface(layoutSurface); layoutPresetsUi=initLayoutPresetsUI({});
/* O root dispara depois de leitores/apoio carregados; sem `layout` é no-op. */
window.addEventListener('desk-layout-ready',event=>{
 const layout=event?.detail?.layout;
 if(layout)applyViewLayout(layout);
 fitCalculator();
});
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
 const command=(id,label,icon,extra={})=>actions.push({id,label,icon,section:'commands',...extra});
 command('pdf-open',t('palette.openPdf'),'plus',{disabled:!openFile,reason:t('palette.reason.noReader'),run:async()=>{const panel=panelNow();if(panel)await panel.openFile();}});
 command('conferir',text(conferirCore.buttonLabel(conferirAppName())),'scan',{kbd:paletteKey('check','⌘⇧C'),disabled:busy||desk.conferir===false||!S.captureOk,reason:conferirReason,run:()=>conferir()});
 command('conferir-pick',text(conferirCore.pickLabel()),'scan',{search:t('palette.search.conferirPick'),disabled:busy||desk.conferir===false||!S.captureOk,reason:conferirReason,run:()=>openConferirSettings()});
 command('study-search',t('study.search')+'…','search',{run:()=>openStudySearch()});
 command('review-today',t('study.reviewToday'),'book',{run:()=>openReviewToday()});
 command('notes',t('study.notes'),'textQuote',{run:()=>openPdfNotes()});
 /* Tudo que saiu da tela principal (menus Estudar e Ajustes, Caderno,
    GeoGebra, tema e densidade) se acha aqui pelo nome. Itens desligados no
    `config.json` ficam de fora, como nos menus. */
 command('study-stats',t('study.stats'),'graph',{run:()=>openStudyStatsPanel()});
 command('study-backup',t('study.backup'),'download',{run:()=>studyBackup.abrirBackup()});
 command('study-share',t('study.share'),'upload',{run:()=>studyBackup.abrirCompartilhar()});
 command('tutor-pdf',t('study.tutorPdf'),'filePen',{run:()=>openTutorPdf()});
 if(xournalMenuAvailable(S.appConfig))command('xournal',t('palette.openXournal'),'external',{run:()=>openXournal()});
 if(desk.endDay!==false)command('end-day',t('palette.endDay'),'moon',{disabled:!!S.busy,reason:t('palette.reason.stopFirst'),run:()=>openEndDay()});
 const panelsCfg=Array.isArray(desk.panels)?desk.panels:[];
 if(panelsCfg.length>1){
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
 for(const [accent] of ACCENTS){
  const label=t('palette.accent',{name:t(`settings.accent.${accent}`)});
  command(`accent-${accent}`,label,'contrast',{search:t('palette.accent.search',{label}),check:S.currentAccent===accent,run:()=>{applyAccent(accent);save(true);toast(`${label}.`);}});
 }
 command('density',t('palette.density'),'unfold',{kbd:paletteKey('density','⌘⇧D'),search:t('palette.density.search'),run:()=>toggleDensityMode()});
 command('settings',t('menu.settings'),'settings',{kbd:paletteKey('settings','⌘,'),run:()=>openSettings()});
 command('new-session',t('header.newSession'),'plus',{search:t('palette.newSession.search'),disabled:busy,reason:waitReply,run:()=>newSession()});
 const shown=visibleEngines();if(shown.includes('claude'))command('new-session-claude',t('palette.newSessionClaude'),'plus',{search:t('palette.newSessionClaude.search'),disabled:busy,reason:waitReply,run:()=>newSession('claude')});if(shown.includes('opencode'))command('new-session-opencode',t('palette.newSessionOpenCode'),'plus',{search:t('palette.newSessionOpenCode.search'),disabled:busy,reason:waitReply,run:()=>newSession('opencode')});
 command('export-chat',t('palette.exportSession'),'download',{search:t('palette.exportSession.search'),run:()=>exportSession()});
 command('session-library',t('palette.sessionLibrary'),'search',{search:t('palette.sessionLibrary.search'),run:()=>conversationLibrary.open().catch(error=>toast(error.message))});
 command('chat-toggle',t(chatCollapsed?'palette.tutor.show':'palette.tutor.hide'),'columns',{kbd:paletteKey('chat-toggle','⌘\\'),run:()=>toggleChat()});
 calculatorCommands(command);
 command('mini-mode',t(isMiniMode()?'palette.miniMode.leave':'palette.miniMode'),isMiniMode()?'maximize2':'pictureInPicture2',{kbd:paletteKey('mini-mode','⌘⇧M'),search:t('palette.miniMode.search'),run:()=>toggleMiniMode()});
 actions.push({id:'layout-save',label:t('palette.layoutSave'),icon:'download',section:'layouts',disabled:!layoutPresetsUi,reason:t('palette.reason.noLayout'),run:()=>layoutPresetsUi?.open()});
 const presets=[...builtinPresets(),...(layoutPresetsUi?.list().presets||[])];
 for(const preset of presets){
  const summary=summaryOf(preset.layout);
  actions.push({id:`layout-${preset.id}`,label:t('palette.layout',{name:preset.name}),icon:'columns',section:'layouts',search:`layout ${preset.name} ${summary}`,when:summary,run:()=>applyLayout(preset.layout)});
 }
 for(const course of getTabsCourses()){
  if(!course?.id||course.id===S.currentCourseId)continue;
  actions.push({id:`course-${course.id}`,label:t('palette.course',{name:course.name||course.id}),icon:'chevronRight',section:'courses',search:String(course.name||course.id),disabled:busy,reason:waitReply,run:()=>selectTab(course.id)});
 }
 for(const session of S.sessions){
  if(!session.path||session.path===S.currentSession)continue;
  const title=sessionTitleOf(session);
  actions.push({id:`session-${session.path}`,label:t('palette.session',{title}),icon:'chevronRight',section:'sessions',search:`${title} ${session.preview||''}`,disabled:busy,reason:waitReply,run:()=>openConversation(session.path)});
 }
 return actions;
}
const paletteOptions={actions:paletteAvailableActions,canOpen:()=>!document.querySelector('dialog[open]'),onError:error=>{if(error?.message)toast(error.message);}};
const {open:openPalette,close:closePalette}=mountPalette({loader:createPaletteLoader({options:paletteOptions}),window,document,toast});
/* Campo da barra superior: abre a mesma paleta (⌘K). O combo exibido segue o
   remap do keys.mjs. */
function syncPaletteField(){
 const field=$('#palette-field');
 if(!field)return;
 if(!field.querySelector('.icon'))field.insertAdjacentHTML('afterbegin',icon('search'));
 const kbd=$('#palette-field-kbd');
 if(kbd)kbd.textContent=paletteKey('command-palette','⌘K');
 const trigger=$('#settings-trigger');
 if(trigger&&!trigger.querySelector('.icon'))trigger.innerHTML=icon('settings');
}
{
 const field=$('#palette-field');
 if(field)field.addEventListener('click',e=>{
  e.stopPropagation();
  closeMenus({animate:false});
  if(!document.querySelector('dialog[open]'))openPalette();
 });
}
syncPaletteField();
/* Menu nativo (root liga `preload.onMenuPalette`) — vale com o WebContentsView
   do GeoGebra focado, quando o keydown do renderer não chega. */
window.desk.onMenuPalette?.(()=>{if(!document.querySelector('dialog[open]'))openPalette();});
try{
 const data=await window.desk.init(),firstRunReady=firstRunBoot.prepare(data);
 /* A primeira abertura entra ANTES dos leitores: a aba Livre pinta no
    `loadCourse` e, sem isto, a tela chegava depois dela (corrida que os testes
    de janela viam como clique interceptado). */
 await firstRunReady;await syncFirstRun(data,{createCourse:createFirstCourse});
 await layoutPresetsUi.refresh();
 setTabsCourses(localizeFreeCourse(data.courses));
 await loadCourse(data);
 renderTabsView();renderMenus();updateReviewBadge();await applyTabChoice();
 if(!isFirstRun()&&engineReady(data))connect().catch(()=>{});
 showTutorState();if(data.corruptConfigBackup&&!isFirstRun())toast(t('config.corruptBackedUp',{file:data.corruptConfigBackup}));await showPendingReleaseNotes(data,{firstRun:isFirstRun()});showSwitchNote({firstRun:isFirstRun()});/* #664: na primeira abertura o aviso mora no slot dela (first-run.mjs), não no toast */
}catch(e){toast(e.message);showTutorState();}
