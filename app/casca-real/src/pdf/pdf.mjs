// @ts-check
import {joinMenu} from '../menu-join.mjs';
import {bindPointerDrag} from '../pointer-drag.mjs';
import {loadPdfjs,pdfjsDataUrls,sharedPdfWorker} from './pdfjs-loader.mjs';
import {currentPageAt,pageLanding,pagesInBand,pdfKeyScroll,restoredScrollTop,scrollToRemember,zoomedScrollTop} from './pdf-scroll.mjs';
import {createPdfMeasurer,fillPdfLayout,firstPaintPages,measuredViewport,pageBoxes,reestimate} from './pdf-layout.mjs';
import {icon} from '../../icons.mjs';
import {$,S,toast,save,updateContextSummary,updateWindowTitle,layoutSnapshot,loadCourse,deskLogError} from '../state.mjs';
import {addAttachments,hideQuoteButton,MAX_ATTACH,MAX_ATTACH_BYTES} from '../chat/chat.mjs';
import findCore from '../generated/find.core.js';
import pdfView from '../generated/pdfview.core.js';
import pdfPage from '../generated/pdfpageview.core.js';
import {panelShellNode,printedRowNode,dropHintNode,viewportNode,dividerNode,rotateBtnNode,optionNodes,pageAria,pdfFailKind,markText,rotateToast,printedStatusText,printedCurrentText,printedOwnHint,printedOffsetTitle,printedInvalidText,printedFoundText,printedNotFoundText,printedBadOffsetText,printedNoApiHint,printedSavedOffsetText,dropInvalidText,dropUnavailableText,dropOpenedText,pdfFailText,prepareFailText,renderFailText} from './pdf-page-view.mjs';
import readerSheet from '../generated/readersheet.core.js';
import {applyIcons,build,renderInto,renderChildren} from '../view-host.mjs';
import {holdVisiblePages,showHeldPages} from './pdf-page-hold.mjs';
import {beforeRelayout,installCanvas,refold,releaseFold,unfold} from './page-fold.mjs';
import {navBack,fillPageMenu,fillMarksMenu,markPage,markPageNamed} from '../nav-loader.mjs';
import {openPdfNotes} from './pdf-notes-loader.mjs';
import {menuStep} from '../menu-roving.mjs';
import {overlayScrollbars} from '../overlay-scrollbar.mjs';
import {choosePdfPaper,pdfPaperDark} from './pdf-papers.mjs';
import {offsetFacts,offsetFromRecord,labelsList,readDocLabels} from './pdf-labels.mjs';
import {bindPdfDrop,isPdfFile} from './pdf-drop.mjs';
import {rememberPdfReader} from './pdf-zoom.mjs';
import {text as uiText,t as uiT} from '../ui-text.mjs';
import {message as uiMessage,parseMessage} from '../i18n.mjs';
import {roundNat, toNat} from '../bend-nat.mjs';
import {causeText} from '../error-detail.mjs';
import {translatedPanelLabel} from '../settings/layout-settings.mjs';
import {paintPdfDropHint} from './pdf-reader-labels.mjs';
import {centerFindMark,findAnchorPage,findFacts,findOccurrence,findPattern,findTermFor,highlightLayer,indexedPageText,makeTextLayer,markActiveHit,pageHitsList} from './pdf-find.mjs';
import {pageCanvas,exportPageCanvas,useHardwareCanvas} from './page-canvas.mjs';
import {acquirePageLease,cleanupPageIfIdle,createPageCleanupScheduler} from './pdf-page-cleanup.mjs';
import {openPdfDocumentSource} from './pdf-range.mjs';
import {orderBandPages,snapshotInkedGeometry} from './pdf-render-queue.mjs';
import {normalizeRotation,pdfRotationFor,rememberPdfRotation} from './pdf-rotations.mjs';
import {pdfMemory} from './pdf-memory.mjs';
import {bindCitePeek,renderPeekPage} from './cite-peek.mjs';
import {backPageSeen,backPanelLoads,dismissBack} from './back-point.mjs';
import {fillFilesMenu,readerFocused,readerLoads} from '../tabs.mjs';
import {tempoMark} from '../startup-marks.mjs';
import {watchWidthSteps} from '../width-steps.mjs';
// A moldura do leitor é do aplicador (`pdf-page-view.mjs`, #720/ADR 0003) e o
// chrome (classes do painel, placeholder, rótulos de página/zoom) do
// `core/pdfview.bend`; do `core/pdfpageview.bend` ficam as regras de domínio
// (rotação, numeração impressa, segmentos de destaque). Este arquivo só
// aplica no DOM (`view-host.mjs`), injeta os SVGs e fica com o mundo:
// PDF.js, medição/scroll, virtualização, canvas/textLayer, goto, divisores e IPC.
const pdfCache=new Map(),pdfInflight=new Map();
export const PDF_CACHE_IDLE_MS=60000;
/** Libera documentos PDF em cache que não estão abertos em nenhum painel
 *  ativo, devolvendo memória do worker do PDF.js quando o app fica ocioso.
 *  Fechar um painel não passa por aqui: as outras abas reabrem do cache. */
export function releaseUnusedPdfCache(cache=pdfCache,panels=S.panels){
 let freed=0;
 for(const [key,entry] of [...cache.entries()]){
  if((panels||[]).some(p=>p.doc===entry.doc))continue;
  try{entry.loading.destroy();}catch{}
  cache.delete(key);
  freed+=1;
 }
 return freed;
}
/** Agenda a liberação de PDFs em cache não montados após a janela ficar
 *  escondida por `delayMs`; voltar visível cancela o temporizador. */
export function bindPdfCacheIdleRelease(doc=typeof document!=='undefined'?document:null,release=()=>releaseUnusedPdfCache(),delayMs=PDF_CACHE_IDLE_MS,cache=pdfCache){
 if(!doc||typeof doc.addEventListener!=='function')return()=>{};
 /** @type {ReturnType<typeof setTimeout>|null} */
 let pdfIdleTimer=null;
 const clear=()=>{if(pdfIdleTimer!==null){clearTimeout(pdfIdleTimer);pdfIdleTimer=null;}};
 const onVisibility=()=>{
  clear();
  if(doc.hidden&&cache.size>0){
   pdfIdleTimer=setTimeout(()=>{pdfIdleTimer=null;if(doc.hidden)release();},delayMs);
   /** @type {any} */ (pdfIdleTimer)?.unref?.();
  }
 };
 doc.addEventListener('visibilitychange',onVisibility);
 return()=>{clear();doc.removeEventListener?.('visibilitychange',onVisibility);};
}
bindPdfCacheIdleRelease();
/* Arquivo cuja leitura por faixas falhou (mudou no disco com o livro aberto, o
   pendrive saiu): dali em diante ele abre inteiro, sem tentar faixas de novo. */
const semFaixas=new Set();
function reopenWhole(file,hit){
 if(pdfCache.get(file)===hit)pdfCache.delete(file);
 for(const p of S.panels||[])if(p?.doc===hit.doc&&p.path===file)void p.load(file);
}
async function openPdf(file){
 const desk=semFaixas.has(file)?{readPDF:path=>window.desk.readPDF(path)}:window.desk;
 /* Os bytes iniciais (ou o arquivo todo, se pequeno) e o pdf.js sobem juntos;
    PDFs grandes (> 2 MiB) entram por PDFDataRangeTransport para não copiar o
    arquivo inteiro pelo IPC nem mantê-lo todo no worker antes da 1ª página. */
 const {pdfjs,source,onRangeError}=await openPdfDocumentSource(file,desk,loadPdfjs,()=>tempoMark('summa:pdf-bytes'),()=>tempoMark('summa:pdfjs'));
 // JBIG2/JPEG 2000 e perfis ICC precisam dos decodificadores locais. Sem
 // wasmUrl o PDF.js pode concluir a página omitindo partes da imagem.
 // As pastas partem da base do documento: Vite reescreve `new URL` literal
 // junto de `import.meta.url` e, no build, elas ficam fora do bundle.
 const loading=pdfjs.getDocument({...source,...pdfjsDataUrls(document.baseURI),cMapPacked:true,enableHWA:useHardwareCanvas(),worker:sharedPdfWorker(pdfjs)});
 /** @type {any} */
 let hit=null;
 let broken=false;
 const lost=new Promise(resolve=>onRangeError(()=>{
  if(broken)return;
  broken=true;semFaixas.add(file);
  void Promise.resolve(loading.destroy()).catch(()=>{});
  resolve(null);
  if(hit)reopenWhole(file,hit);
 }));
 const opening=loading.promise.catch(error=>{if(broken)return null;throw error;});
 const doc=await Promise.race([opening,lost]);
 if(broken||!doc)return openPdf(file);
 tempoMark('summa:pdf-doc');
 hit={doc,loading};
 return hit;
}
async function cachedPdf(file){
 if(pdfCache.has(file)){
  const hit=pdfCache.get(file);
  pdfCache.delete(file);pdfCache.set(file,hit);
  return hit;
 }
 if(pdfInflight.has(file))return pdfInflight.get(file);
 const job=(async()=>{
  const hit=await openPdf(file);
  pdfCache.set(file,hit);
  if(pdfCache.size>4){
   for(const [key,entry] of pdfCache){
    if(key===file||S.panels.some(p=>p.doc===entry.doc))continue;
    try{entry.loading.destroy();}catch{}
    pdfCache.delete(key);break;
   }
  }
  return hit;
 })();
 pdfInflight.set(file,job);
 try{return await job;}finally{pdfInflight.delete(file);}
}
// Andaime `data-icon` da moldura vira SVG do host (o aplicador compartilhado
// com o popover de navegação: `view-host.mjs`).
const iconize=root=>applyIcons(root,icon);
// O aplicador não faz diff: a região trocada é substituída pela árvore nova.
function swapInto(oldEl,node,handlers){const next=build(node,handlers);oldEl.replaceWith(next);iconize(next);return next;}
/* A folha "Lista 0" é do leitor sem material de uma MATÉRIA. A aba Livre tem os
   leitores e o vazio dela (importar/gerar PDF), e sem matéria nenhuma não há
   pasta a mostrar. */
const inFreeSpace=()=>S.workspace?.kind==='free'||S.currentCourseId==='mesa-free';
function hasCourseSheet(){return !!S.currentCourseId&&!inFreeSpace();}
/* A pasta da matéria ganhou arquivos enquanto a Mesa estava em segundo plano
   (o usuário os jogou lá a partir da folha): ao voltar o foco, relê a
   biblioteca e dá a cada leitor ainda sem material o PDF que ele preferiria. Só
   age quando há folha na tela — leitor com material nunca é trocado. */
let refreshingLibrary=false;
async function refreshSheetLibrary(){
 if(refreshingLibrary||S.switching||!hasCourseSheet())return;
 const waiting=(S.panels||[]).filter(p=>p.hasSheet?.());
 if(!waiting.length||typeof window.desk?.courseLibrary!=='function')return;
 refreshingLibrary=true;
 try{
  const courseId=S.currentCourseId;
  const fresh=await window.desk.courseLibrary();
  if(!fresh||fresh.courseId!==courseId||S.currentCourseId!==courseId||S.switching)return;
  let added=false;
  for(const item of fresh.library||[])if(item?.path&&!S.library.some(p=>p.path===item.path)){S.library.push({name:item.name,path:item.path,folder:item.folder||''});added=true;}
  if(added)S.panels.forEach(p=>p.populate());
  for(const panel of waiting){
   const path=(fresh.preferred||[])[panel.index];
   if(path&&!panel.doc&&!panel.loading&&S.panels[panel.index]===panel)await panel.load(path);
  }
 }catch{/* sem biblioteca nova: a folha continua e o próximo foco tenta de novo */}
 finally{refreshingLibrary=false;}
}
if(typeof window!=='undefined')window.addEventListener('focus',()=>{refreshSheetLibrary();});
/* Os menus da folha fecham com um clique fora e com Esc, que devolve o foco ao
   botão. O Esc é de camada: `escape-policy.mjs` conta o menu como popover, então
   fechar o menu nunca cancela o turno do tutor. */
document.addEventListener('click',event=>{
 if(/** @type {Element|null} */ (event.target)?.closest?.('.pdf-pop,.pdf-name,.pager,.marks,.more,dialog'))return;
 for(const panel of S.panels||[])panel.setPop('');
});
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape')return;
 for(const panel of S.panels||[])if(panel.openPop)panel.setPop('',{focus:true});
});
/* Sem escolha guardada, o papel do PDF segue o tema, inclusive quando ele troca
   com o app aberto. */
const systemDark=window.matchMedia?.('(prefers-color-scheme: dark)');
const darkTheme=()=>(document.documentElement.dataset.theme||(systemDark?.matches?'dark':'light'))==='dark';
const repaintPapers=()=>{for(const panel of S.panels||[])panel.paintPaper();};
/* Prévia da citação (`cite-peek.mjs`): o mesmo documento, giro e papel do leitor. */
bindCitePeek({doc:document,win:window,
 resolve:ref=>{
  const path=ref.dataset.path||(S.library||[]).find(item=>item.name===ref.dataset.name)?.path;
  const page=Number(ref.dataset.page)||1;
  if(!path)return null;
  return {path,page,key:`${path}#${page}#${pdfRotationFor(path)}`,dark:pdfPaperDark(path,darkTheme()),
   label:uiT('pdf.peek.aria',{name:String(ref.dataset.name||''),page:String(page)})};
 },
 load:async({path,page})=>renderPeekPage((await cachedPdf(path)).doc,page,pdfRotationFor(path),window.devicePixelRatio)});
new MutationObserver(repaintPapers).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
systemDark?.addEventListener?.('change',repaintPapers);
/** Os menus da folha: a caixa e o botão de cada um. @type {Record<string, [string, string]>} */
const POPS={files:['.pdf-files-pop','.pdf-name'],pages:['.pdf-nav-pop','.pager'],marks:['.pdf-marks-pop','.marks'],more:['.pdf-more-pop','.more'],printed:['.pdf-printed','.more']};
/* Política de retenção do leitor. A janela de pintura continua a mesma (±1
   viewport acima, +2 abaixo); o descarte só acontece fora de uma janela maior
   (histerese de 1 viewport por ponta), com orçamento para páginas fora da banda —
   em canvases e em pixels, porque o zoom alto multiplica cada backing store.
   Descartar zera width/height antes de soltar o canvas; o shell e as dimensões
   ficam e o textLayer visível nunca é tocado. Faixa menor não compensou (#252). */
const PDF_RENDER_UP=1,PDF_RENDER_DOWN=2;
const PDF_KEEP_UP=2,PDF_KEEP_DOWN=3;
const PDF_MAX_RETAINED_CANVASES=12;
const PDF_MAX_RETAINED_PIXELS=40*1024*1024;
export class PdfPanel {
 constructor(index,configuredLabel){
  /** @type {number} */ this.index=index;
  /** @type {string} */ this.configuredLabel=configuredLabel;
  /** @type {Map<number, any>} */ this.renderTasks=new Map();
  /** Páginas do pdf.js que este leitor desenhou e ainda não soltou. @type {Map<number, any>} */ this.drawnPages=new Map();
  /** Índices das páginas com desenho ou desenhando: o descarte olha só estas. @type {Set<number>} */ this.inked=new Set();
  /** @type {number} */ this.version=0;
  /** @type {number} */ this._renderSeq=0;
  this._findRevision=0;
  /** @type {import('./pdf-layout.mjs').PdfMeasurer|null} */ this._layout=null;
  /** @type {import('./pdf-layout.mjs').PdfPageEl[]} */ this.pageEls=[];
  Object.assign(this,{page:1,zoom:1,scrollX:0,scrollY:0,invert:false,findOpen:false,loading:false,path:null,doc:null,rotation:0,findTerm:'',findPages:[],findTotal:0,findActive:0,findOcc:null,textDoc:null,textPages:null,pageLabels:[],pageOffset:null,dropHint:null,printedRow:null,_shown:false,_dropping:false,_dropOver:false,_drop:null,_pageH:[],_pageHead:0,_pageGap:0,_gotoPending:null,_scrollWitness:null});
  this.handlers={
   // A última opção do seletor é "Abrir PDF…": ela abre o arquivo e devolve a
   // seleção ao documento atual (o `<select>` não fica preso na sentinela).
   OpenDoc:e=>{
    const select=e.currentTarget;
    if(select.value==='__open__'){select.value=this.path||'';this.openFile();return;}
    this.load(select.value);
   },
   OpenFile:()=>this.openFile(),
   // Atalhos da folha "Lista 0" do leitor sem material.
   RevealFolder:()=>this.revealFolder(),
   AskTutor:()=>this.askTutor(),
   ToggleFind:()=>this.setFind(this.q('.pdf-find').hidden),
   PageShot:()=>this.pageShot(),
   ToggleFiles:()=>this.togglePop('files'),
   TogglePages:()=>this.togglePop('pages'),
   ToggleMarks:()=>this.togglePop('marks'),
   ToggleBeside:()=>window.dispatchEvent(new CustomEvent('desk-beside',{detail:{panel:this}})),
   ToggleMore:()=>this.togglePop('more'),
   MarkPage:()=>markPage(this).catch(error=>toast(error.message)),
   MarkNamed:()=>markPageNamed(this).catch(error=>toast(error.message)),
   Annotate:()=>this.annotate(),
   ToggleInvert:()=>this.toggleInvert(),
   Rotate:()=>this.toggleRotation(),
   Prev:()=>this.goto(this.page-1),
   Next:()=>this.goto(this.page+1),
   // Voltar da citação seguida (`back-point.mjs`), e dispensar a volta.
   NavBack:()=>navBack(this).catch(error=>toast(error.message)),
   BackDismiss:()=>{dismissBack();this.el.focus({preventScroll:true});},
   ZoomOut:()=>this.nudgeZoom(-.2),
   ZoomIn:()=>this.nudgeZoom(.2),
   Fit:()=>this.fitWidth(),
   Find:e=>this.find(e),
   FindPrev:()=>{this._findBackward=true;this.q('.pdf-find').requestSubmit();},
   // Numeração impressa (rótulos do PDF e ajuste pessoal por documento).
   TogglePrinted:()=>this.togglePrinted(),
   GoPrinted:e=>this.goPrinted(e),
   PrintedOffsetSave:()=>this.savePrintedOffset(),
   PrintedOffsetAuto:()=>this.clearPrintedOffset()
  };
  this.el=build(panelShellNode(this.shellFacts()),this.handlers);
  iconize(this.el);
  this.el.addEventListener('pointerdown',()=>{rememberPdfReader(this);readerFocused(this);});
  this.el.addEventListener('focusin',()=>readerFocused(this));
  /* A área de soltar também abre: quem não arrasta clica nela. */
  this.el.addEventListener('click',event=>{if(/** @type {Element} */ (event.target).closest?.('.sheet-drop'))this.openFile();});
  /* Quem recebe o foco é a folha, e quem rola é o miolo dela. */
  this.el.addEventListener('keydown',event=>{
   if(event.target!==this.el||event.ctrlKey||event.metaKey||event.altKey)return;
   const view=this.q('.pdf-viewport'),top=pdfKeyScroll(event.key,event.shiftKey,view);
   if(top===null)return;
   event.preventDefault();view.scrollTop=top;
  });
  this.unwatchWidth=watchWidthSteps(this.el,[520,380,320,300,240,200]);
  $('#pdf-grid').append(this.el);this.q=s=>this.el.querySelector(s);
  this.q('.pdf-find input').addEventListener('input',()=>this.clearFind());
  // Shift+Enter recua uma ocorrência; o submit não diz a tecla (TASK-179).
  this.q('.pdf-find input').addEventListener('keydown',e=>{
   if(e.key==='Enter'&&(e.isComposing||e.keyCode===229)){e.preventDefault();return;}
   this._findBackward=e.key==='Enter'&&e.shiftKey;
  });
  this.failReason='';
  this.paintViewport();
  renderInto(this.q('.zoom-label'),pdfView.zoomLabel(100));
  this.populate();
  /* A numeração impressa abre embaixo da barra; a área alvo do PDF solto cobre
     o palco. */
  this.printedRow=build(printedRowNode(this.label,false),this.handlers);
  iconize(this.printedRow);
  this.q('.pdf-stage').after(this.printedRow);
  for(const [key,[pop]] of Object.entries(POPS))if(key!=='printed')this.bindPop(this.q(pop));
  const goField=this.q('.page-number');
  goField.addEventListener('keydown',event=>{
   if(event.key!=='Enter'||event.isComposing)return;
   event.preventDefault();
   this.goto(Number(goField.value));
   this.setPop('',{focus:true});
  });
  this.dropHint=build(dropHintNode(this.label),{});
  this.q('.pdf-stage').append(this.dropHint);
  this._drop=bindPdfDrop(this.el,{onActive:on=>this.setDropActive(on),onDrop:file=>this.dropPDF(file)});
  this.paintPrinted();
  const box=this.q('.pdf-viewport');
  this._unwatchScroll=overlayScrollbars(box,this.q('.pdf-stage'));
  box.addEventListener('pointerdown',()=>this.el.focus());
  /* Escondido (tela inteira do tutor, painel minimizado) o navegador zera a
     rolagem do viewport: isso não é a pessoa rolando e não pode sobrescrever a
     posição gravada (#98). */
  box.addEventListener('scroll',()=>{if(this._scrollWitness!=null&&Math.abs(this._scrollWitness-box.scrollTop)<1)this._scrollWitness=null;else this._gotoPending=null;if(this._layingOut)return;if(!box.offsetWidth){this._hidden=true;return;}rememberPdfReader(this);this.scrollX=box.scrollLeft;this.scrollY=box.scrollTop;this._pageCleanup?.touch();this.updateCurrentPage();this.renderVisible();hideQuoteButton();save();},{passive:true});
  /* Rolar com a mão põe a folha em foco; a rolagem do próprio app não. */
  box.addEventListener('wheel',()=>readerFocused(this),{passive:true});
  box.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();this.nudgeZoom(e.deltaY>0?-.2:.2);}},{passive:false});
  /* Sem largura o painel está fora do layout (tela inteira do tutor, painel
     minimizado): não redimensiona nem grava rolagem 0 — só marca que voltou, e
     a volta devolve a posição que a pessoa deixou (#98). */
  this.resize=new ResizeObserver(()=>{const w=box.clientWidth;if(!box.offsetWidth){this._hidden=true;return;}if(this._hidden){this._hidden=false;box.scrollLeft=this.scrollX;box.scrollTop=this.scrollY;}if(w===this._width)return;this._width=w;this.rememberScroll();this._pageCleanup?.touch();clearTimeout(this.resizeTimer);this.resizeTimer=setTimeout(()=>{this.resizeTimer=null;this.render();},120);});this.resize.observe(box);
 }
 get label(){return translatedPanelLabel(this.configuredLabel);}
 // Fatos do painel para o aplicador: rótulo, biblioteca, documento atual e os
 // estados de minimizar/busca (a `pinned` é do `state.mjs`, depois do build).
 shellFacts(){return{label:this.label,options:this.optionList(),path:this.path||'',findOpen:!!this.findOpen,rotation:this.rotation};}
 optionList(){return (S.library||[]).map(p=>({name:String(p.name??''),path:String(p.path??'')}));}
 /* Leitor sem material: a folha "Lista 0" diz como pôr algo ali. Na Livre ela é a
    mesma, menos "Abrir pasta", que é da matéria. */
 readerState(){
  if(this.loading)return{$:'PdfLoading'};
  if(this.failReason)return{$:'PdfFailed',reason:this.failReason,missing:this.failKind==='missing',name:this.fileName()};
  if(this.doc)return{$:'PdfReady'};
  if(inFreeSpace())return{$:'PdfSheet',course:uiText(uiMessage('free.tab'))};
  return hasCourseSheet()?{$:'PdfSheet',course:String(S.activeCourseName||'')}:{$:'PdfEmpty'};
 }
 // Estado → miolo (`None` = carregando/erro não mexem no documento, como no Electron).
  paintViewport(){
   const state=this.readerState();
   /* Sem página aberta os controles não têm onde agir (#27 B3). */
   this.el.toggleAttribute('data-free',inFreeSpace());
   this.el.toggleAttribute('data-no-material',state.$==='PdfSheet'||state.$==='PdfEmpty'||state.$==='PdfFailed');
  const frame=viewportNode(state);
  if(!frame)return;
  const box=this.q('.pdf-viewport');
  renderInto(box,frame,this.handlers);
  /* Os três atalhos da folha vazia, na ordem do núcleo: abrir, pasta, pedir ao tutor. */
  box.querySelectorAll('.sheet-link').forEach((link,index)=>{const name=['file','folder','filePen'][index];if(name)link.insertAdjacentHTML('afterbegin',icon(name));});
  iconize(box);
 }
 hasSheet(){return !!this.q('.pdf-viewport .reader-sheet');}
 // "Mostrar a pasta": a pasta da matéria no gerenciador de arquivos do sistema.
 async revealFolder(){
  try{await window.desk.revealCourseFolder();}
  catch(e){toast(e?.message||uiMessage('pdf.err.folder'));}
 }
 // "Pedir ao tutor": abre o pedido de PDF já com a lista de exercícios escrita
 // (o diálogo é do free-study.mjs; aqui só se avisa, sem importar o módulo).
 askTutor(){
  window.dispatchEvent(new CustomEvent('desk-reader-sheet',{detail:{action:'tutor',seed:uiText(readerSheet.tutorSeed(inFreeSpace()?'':String(S.activeCourseName||'')))}}));
 }
  populate(){const selected=this.path;renderChildren(this.q('.pdf-select'),optionNodes(this.optionList(),this.path||''));if(selected)this.q('.pdf-select').value=selected;}
 /** O nome do arquivo aberto, com a extensão. @returns {string} */
 fileName(){return String((S.library||[]).find(p=>p.path===this.path)?.name||(this.path||'').split(/[/\\]/).at(-1)||'');}
 /* ---------- menus da folha: página, marcas e ⋯ ---------- */
 /** O menu aberto, ou ''. */
 get openPop(){return Object.keys(POPS).find(name=>this.q(POPS[name][0])?.hidden===false)||'';}
 /** Abre um menu e fecha os outros, inclusive os do outro leitor.
  * @param {string} name @param {{focus?: boolean}} [options] ao fechar, devolve o foco ao botão */
 setPop(name,{focus=false}={}){
  const before=this.openPop;
  if(name)for(const other of S.panels||[])if(other!==this)other.setPop?.('');
  for(const [key,[pop,button]] of Object.entries(POPS)){
   this.q(pop).hidden=key!==name;
   this.q(button).setAttribute('aria-expanded',String(POPS[name]?.[1]===button));
   if(key===name)joinMenu(this.q(button),this.q(pop));
  }
  /* Na folha estreita o botão das marcas mora no "…", que recebe o foco por ele. */
  if(focus&&before&&!name){const button=this.q(POPS[before][1]);(button.getClientRects().length?button:this.q('.more')).focus();}
 }
 togglePop(name){
  if(this.openPop===name)return this.setPop('',{focus:true});
  this.setPop(name);
  const fail=error=>toast(error.message);
  if(name==='pages'){fillPageMenu(this).catch(fail);this.q('.page-number').focus();this.q('.page-number').select();return;}
  if(name==='marks')fillMarksMenu(this).catch(fail);
  if(name==='files'){fillFilesMenu(this,this.q('.pdf-files-pop'));(this.q('.pdf-files-pop [aria-checked=true]')||this.popItems(name)[0])?.focus();return;}
  /* No ⋯, o foco não cai no "−" do zoom, que abriria a dica dele por cima. */
  (name==='more'?this.q('.fit'):this.popItems(name)[0])?.focus();
 }
 popItems(name){return [...this.q(POPS[name][0]).querySelectorAll('button')].filter(item=>!item.disabled&&item.getClientRects().length);}
 /* Setas andam pelos itens; escolher fecha, menos o que se ajusta aos poucos. */
 bindPop(pop){
  pop.addEventListener('keydown',event=>{
   if(event.key==='Tab'){this.setPop('');return;}
   const items=this.popItems(this.openPop);
   const typing=event.target===this.q('.page-number');
   if(typing&&(event.key==='Home'||event.key==='End'))return;
   const next=menuStep(event.key,items.indexOf(document.activeElement),items.length);
   if(next===null)return;
   event.preventDefault();items[next].focus();
  });
  pop.addEventListener('click',event=>{
   const button=event.target.closest?.('button');
   if(!button||button.matches('.in,.out,.mark,.invert,.nav-bookmark-remove'))return;
   this.setPop('',{focus:pop.contains(document.activeElement)});
  },true);
 }
 annotate(){openPdfNotes({page:this.page,path:this.path,name:this.fileName()}).catch(error=>toast(error.message));}
 /** A marca desta página acende o ícone e o item do menu. */
 paintMark(){
  const marked=(S.bookmarks||[]).some(item=>item?.path===this.path&&Number(item.page)===this.page);
  this.q('.marks').classList.toggle('on',marked);
  const item=this.q('.pdf-marks-pop .mark');
  item.setAttribute('aria-checked',String(marked));
  item.querySelector('span').textContent=uiText(markText(this.page,marked));
 }
 setFind(open){
  this.findOpen=!!open;
  this.setPop('');
  this.el.classList.toggle('finding',this.findOpen);
  const form=this.q('.pdf-find');
  clearTimeout(this._findTimer);
  if(this._findEnd){form.removeEventListener('transitionend',this._findEnd);this._findEnd=null;}
  this.q('.find-toggle').setAttribute('aria-pressed',String(this.findOpen));
  if(open){
   form.classList.remove('closing');form.hidden=false;
   const input=this.q('.pdf-find input');input.focus();input.select();
   return;
  }
  this.clearFind();
  if(form.hidden)return;
  form.classList.add('closing');
  const end=event=>{
   if(event&&event.target!==form)return;
   clearTimeout(this._findTimer);form.removeEventListener('transitionend',end);this._findEnd=null;
   form.hidden=true;form.classList.remove('closing');
  };
  this._findEnd=end;
  form.addEventListener('transitionend',end);
  this._findTimer=setTimeout(end,300);
 }
 async pageText(doc,n){
  if(this.textDoc!==doc){this.textDoc=doc;this.textPages=new Map();}
  if(this.textPages.has(n))return this.textPages.get(n);
  const job=(async()=>{
   const release=acquirePageLease(doc,n);
   try{return indexedPageText(await (await doc.getPage(n)).getTextContent());}
   finally{release();}
  })();
  this.textPages.set(n,job);
  try{return await job;}catch(e){this.textPages.delete(n);throw e;}
 }
 async openFile(){
  const file=await window.desk.openPDF();
  if(!file)return;
  if(!S.library.some(p=>p.path===file.path)){S.library.push(file);S.panels.forEach(p=>p.populate());}
  this.load(file.path);
 }
 /* ---------- numeração impressa (rótulos do PDF e ajuste pessoal) ---------- */
 // Fatos para o núcleo: rótulos próprios do PDF (1-based) e o ajuste pessoal.
 printedLabelsList(){return labelsList(this.pageLabels);}
 printedOffsetFacts(){return offsetFacts(this.pageOffset);}
 printedLabelText(page){const out=pdfPage.printedLabel(this.printedLabelsList(),this.printedOffsetFacts(),toNat(page));return typeof out==='string'?out:'';}
 setPrintedStatus(text){const el=this.q('.printed-status');if(el)el.textContent=uiText(String(text??''));}
 // Status do modo + rótulo da página atual. O input de deslocamento só é
 // tocado fora do foco (quem está digitando não perde o texto).
 paintPrinted(){
  const own=this.pageLabels.length>0;
  const status=this.q('.printed-status');
  if(status)status.textContent=`${uiText(printedStatusText(own,this.printedOffsetFacts()))} · ${uiText(printedCurrentText(this.printedLabelText(this.page)))}`;
  const offsetInput=this.q('.printed-offset');
  if(offsetInput&&document.activeElement!==offsetInput)offsetInput.value=this.pageOffset==null?'':String(this.pageOffset);
  const editor=this.q('.printed-offset-editor');
  if(editor){
   editor.classList.toggle('disabled',own);
   editor.title=uiText(own?printedOwnHint():printedOffsetTitle());
   for(const control of editor.querySelectorAll('input,button'))control.disabled=own;
  }
 }
 togglePrinted(){
  this.setPop(this.openPop==='printed'?'':'printed');
  if(this.openPop){this.paintPrinted();this.q('.printed-input')?.focus();}
 }
 // O alvo é SEMPRE a página física; o rótulo/impressa só escolhe o alvo.
 goPrinted(event){
  if(event)event.preventDefault();
  const input=this.q('.printed-input');
  const text=String(input?.value??'').trim();
  if(!this.doc){this.setPrintedStatus(printedInvalidText());return;}
  const found=pdfPage.resolvePrinted(this.printedLabelsList(),this.printedOffsetFacts(),toNat(this.doc.numPages),toNat(this.page),text);
  if(found.$==='Some'){
   const physical=Number(found.value);
   this.goto(physical);
   if(input)input.value='';
   this.setPrintedStatus(printedFoundText(text,toNat(physical)));
   return;
  }
  this.setPrintedStatus(printedNotFoundText());
  toast(printedNotFoundText());
 }
 savePrintedOffset(){
  const raw=String(this.q('.printed-offset')?.value??'').trim();
  const value=raw===''?null:Number(raw);
  if(value!==null&&(!Number.isInteger(value)||Math.abs(value)>1000000)){this.setPrintedStatus(printedBadOffsetText());return;}
  this.persistPrintedOffset(value);
 }
 clearPrintedOffset(){this.persistPrintedOffset(null);}
 async persistPrintedOffset(offset){
  const write=window.desk?.pdfPageLabelsSave;
  if(typeof write!=='function'){this.setPrintedStatus(printedNoApiHint());toast(printedNoApiHint());return;}
  const path=this.path,id=this.version;
  if(!path)return;
  try{
   const out=await write({path,offset});
   if(id!==this.version||path!==this.path)return;
   this.pageOffset=offsetFromRecord(out&&typeof out==='object'?out:{offset});
   this.paintPrinted();this.updatePageUI();
   toast(printedSavedOffsetText(this.printedOffsetFacts()));
  }catch(e){
   const message=e?.message||String(e);
   this.setPrintedStatus(message);
   toast(message);
  }
 }
 // `{offset: null}` = automático; registro inesperado também cai no automático.
 async loadPageOffset(path,id){
  const read=window.desk?.pdfPageLabelsGet;
  let offset=null;
  if(typeof read==='function'){
   try{offset=offsetFromRecord(await read(path));}catch{offset=null;}
  }
  if(id!==this.version||path!==this.path)return;
  this.pageOffset=offset;this.paintPrinted();this.updatePageUI();
 }
 // Rótulos do próprio PDF. Guarda contra troca de documento no meio do await.
 async capturePageLabels(doc,id){
  const labels=await readDocLabels(doc);
  if(id!==this.version||doc!==this.doc)return;
  this.pageLabels=labels;this.paintPrinted();this.updatePageUI();
 }
 /* ---------- PDF solto no leitor alvo ---------- */
 setDropActive(on){
  this._dropOver=!!on;
  if(this._dropping)return;
  this.el.classList.toggle('pdf-drop-over',this._dropOver);
  if(this.dropHint)this.dropHint.hidden=!this._dropOver;
 }
 // Enquanto o backend prepara o arquivo, a dica vira "Abrindo o PDF…"; no
 // Livre a importação copia o arquivo, então o vão pode ser visível.
 dropOpening(on){
  this.el.classList.toggle('pdf-drop-busy',!!on);
  if(!this.dropHint)return;
  this.dropHint.hidden=!on;
  this.dropHint.classList.toggle('busy',!!on);
  paintPdfDropHint(this.dropHint,this.label,on);
 }
 async dropPDF(file){
  if(!isPdfFile(file)){toast(dropInvalidText());return;}
  const open=window.desk?.openDroppedPDF;
  if(typeof open!=='function'){toast(dropUnavailableText());return;}
  if(this._dropping)return;
  this._dropping=true;this.setDropActive(false);this.dropOpening(true);
  const name=String(file?.name||'');
  const courseId=S.currentCourseId,session=S.currentSession,version=this.version;
  const current=()=>!S.switching&&S.currentCourseId===courseId&&S.currentSession===session&&S.panels[this.index]===this&&this.version===version&&this.el.isConnected;
  try{
   /* No Livre o drop importa uma cópia e devolve a sessão inteira: o estado
      atual dos dois leitores precisa estar no disco ANTES, senão o leitor que
      não recebeu o PDF perde a página/zoom que o backend tinha. */
   if(inFreeSpace())await window.desk.save(layoutSnapshot());
   if(!current())return;
   const out=await open(file,this.index);
   if(!current())return;
   if(!out)return;
   if(out.data){await loadCourse(out.data);return;}
   if(!out.path)return;
   if(!S.library.some(p=>p.path===out.path)){S.library.push({name:out.name||name,path:out.path});S.panels.forEach(p=>p.populate());}
   const opened=await this.load(out.path);
   if(opened)toast(dropOpenedText(String(out.name||name),this.label));
  }catch(e){
   if(current())toast(e?.message||dropInvalidText());
  }finally{
   this._dropping=false;this.dropOpening(false);this.setDropActive(false);
  }
 }
 async pageShot(){
  const n=this.page;
  /** @type {HTMLCanvasElement|null} */let canvas=null;
  try{
   canvas=await this.exportCanvas(n);
   if(!canvas)return;
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(!blob)return;
   if(blob.size>MAX_ATTACH_BYTES){toast(uiMessage('pdf.attach.tooBig'));return;}
   if(S.attachments.length>=MAX_ATTACH){toast(uiMessage('pdf.attach.max',{max:MAX_ATTACH}));return;}
   const name=(this.path.split(/[/\\]/).at(-1)||'').replace(/\.pdf$/i,'')||'pagina';
   if(await addAttachments([new File([blob],`${name}-p${n}.png`,{type:'image/png'})]))toast(uiMessage('pdf.attach.done',{page:n}));
  }catch(e){toast(e.message);}finally{if(canvas){canvas.width=0;canvas.height=0;}}
 }
 /** A página `n` em 2× para o tutor (#252); quem chama zera. @param {number} n @returns {Promise<HTMLCanvasElement|null>} */
 async exportCanvas(n){
  const doc=this.doc;if(!doc)return null;
  const viewport=this.pageEls[n-1]?._viewport||await measuredViewport(this,n).catch(()=>null);
  if(!viewport||this.doc!==doc)return null;
  const release=acquirePageLease(doc,n);
  let page=null;
  try{
   page=await doc.getPage(n);
   return await exportPageCanvas(page,viewport,window.devicePixelRatio||1);
  }finally{
   release();
   const keptByPanel=this.drawnPages?.has(n)||(S.panels||[]).some(p=>p&&p!==this&&p.doc===doc&&p.drawnPages?.has(n));
   if(page&&!keptByPanel)cleanupPageIfIdle(doc,n,page);
  }
 }
 fitWidth(){const ratio=1/this.zoom;this.zoom=1;this.scrollY=zoomedScrollTop(this.scrollY,ratio,this._pageHead);this._pageCleanup?.touch();this.render();save(true);}
 async find(e){
  e.preventDefault();
  if(!this.doc)return;
  const term=findTermFor(this.q('.pdf-find input').value);
  if(!term){this.clearFind();return;}
  const doc=this.doc,button=this.q('.find-next'),version=this.version,revision=this._findRevision;
  button.disabled=true;
  try{
   const pages=[],pattern=findPattern(term);let total=0;
   const limit=Math.min(doc.numPages,400),limited=limit<doc.numPages;
   if(limited)toast(uiMessage('pdf.find.limited',{max:limit}));
   const FIND_BATCH=8;
   for(let start=1;start<=limit;start+=FIND_BATCH){
    const end=Math.min(limit,start+FIND_BATCH-1);
    const batch=[];
    for(let n=start;n<=end;n++)batch.push(this.pageText(doc,n));
    const texts=await Promise.all(batch);
    // A geração da carga invalida a varredura no ato do `load` (o `doc` só
    // troca depois do PDF novo abrir; sem isto a varredura do doc antigo
    // terminava nessa janela e deixava contador/estado presos no doc novo).
    if(version!==this.version||doc!==this.doc||revision!==this._findRevision)return;
    for(let i=0;i<texts.length;i++){
     let count=0;
     for(const _match of texts[i].matchAll(pattern))count++;
     if(count){pages.push({page:start+i,count});total+=count;}
    }
   }
   if(version!==this.version||doc!==this.doc||revision!==this._findRevision)return;
   const cycle=this.findTerm===term&&this.findPages.length>0,forward=!this._findBackward;
   this._findBackward=false;
   this.findTerm=total?term:'';this.findPages=pages;this.findTotal=total;
   // O mesmo termo já está destacado: o passo só troca a ativa, sem repintar.
   if(!cycle)this.refreshFind();
   if(!total){this.findActive=0;this.findOcc=null;this.updateFindCount();toast(limited?uiMessage('pdf.find.noneLimited',{max:limit}):uiMessage('pdf.find.none'));return;}
   // Termo novo entra na primeira ocorrência da página aberta em diante, e dá a volta.
   this.stepFind(findCore.findTarget(cycle||forward,forward,pageHitsList(pages),toNat(this.findAnchor()),toNat(cycle?this.findActive:0)));
   toast(uiMessage(cycle?'pdf.find.cycle':'pdf.find.found',{page:this.findOcc.page}));
   }catch(e){toast(e.message);}
   finally{button.disabled=false;}
 }
 /** O papel da página e dos controles por cima dela: a escolha deste PDF ou o tema. */
 paintPaper(){
  this.invert=pdfPaperDark(this.path,darkTheme());
  this.el.dataset.paper=this.invert?'dark':'light';
  this.q('.pdf-viewport').classList.toggle('inverted',this.invert);
  this.q('.invert').setAttribute('aria-checked',String(this.invert));
 }
 toggleInvert(){
  if(!this.path)return;
  choosePdfPaper(this.path,!this.invert,darkTheme());
  this.paintPaper();save(true);
 }
 // Gira 90° o documento DESTE leitor (ciclo 0→90→180→270→0). A volta entra no
 // viewport do PDF.js somada à rotação nativa da página; fica guardada por
 // caminho (mapa do runtime + snapshot) e o render reancora a página atual
 // depois do novo layout — a chave de render carrega a rotação, então nenhum
 // canvas da orientação antiga sobrevive à troca.
 toggleRotation(){
  if(!this.doc)return;
  this.rememberScroll();
  this.rotation=Number(pdfPage.rotationNext(toNat(this.rotation)));
  rememberPdfRotation(this.path,this.rotation);
  this.paintRotationBtn();
  toast(rotateToast(toNat(this.rotation)));
  save(true);
  this.render();
 }
 // Só o botão de girar muda com a rotação: trocá-lo preserva o foco do teclado.
 paintRotationBtn(){
  const btn=this.q('.rotate');
  if(!btn)return;
  const hadFocus=document.activeElement===btn;
  swapInto(btn,rotateBtnNode(this.label,toNat(this.rotation)),this.handlers);
  if(hadFocus)this.q('.rotate')?.focus();
 }
 nudgeZoom(delta){this.rememberScroll();const before=this.zoom;this.zoom=Math.max(.5,Math.min(4,+(this.zoom+delta).toFixed(2)));this.scrollY=zoomedScrollTop(this.scrollY,this.zoom/before,this._pageHead);this.q('.zoom-label').textContent=`${Math.round(this.zoom*100)}%`;this._pageCleanup?.touch();save(true);clearTimeout(this.zoomTimer);this.zoomTimer=setTimeout(()=>{this.zoomTimer=null;this.render();},50);}
 /** ⌘0: volta a 100%. */
 resetZoom(){this.nudgeZoom(1-this.zoom);}
 rememberScroll(){Object.assign(this,scrollToRemember(this.q('.pdf-viewport')));}
 /** Guarda página, zoom, giro e rolagem do PDF aberto, para qualquer folha. */
 keepPlace(){if(this.path&&this.doc)pdfMemory.set(this.path,{page:this.page,zoom:this.zoom,scrollX:this.scrollX,scrollY:this.scrollY,rotation:this.rotation});}
 async load(path,settings={}){if(!path)return;tempoMark('summa:pdf-request',String(this.index));this.keepPlace();unfold(this);const id=++this.version;this.cancelRenders();this.textDoc=null;this.textPages=null;this.pageLabels=[];this.pageOffset=null;const memo=Object.prototype.hasOwnProperty.call(settings,'zoom')||Object.prototype.hasOwnProperty.call(settings,'page')?null:pdfMemory.get(path);const use=memo||settings;/* Prioridade da orientação: memo do painel > rotação explícita do snapshot
   (0 incluído) > mapa por caminho. O mapa é compartilhado entre leitores; o
   snapshot é de cada painel — com o mesmo PDF nos dois, cada um volta na sua
   orientação. O mapa só decide quando o snapshot é legado (sem o campo). */
const explicitRotation=Object.prototype.hasOwnProperty.call(settings,'rotation');const previous=this.path;this.loading=true;this.failReason='';this.path=path;backPanelLoads(this,path);readerLoads(this,previous);
  if(this.index===0&&inFreeSpace())window.dispatchEvent(new Event('desk-free-reader'));
  this.page=Math.max(1,use.page||1);this.zoom=use.zoom||1;this.rotation=normalizeRotation(memo?memo.rotation:explicitRotation?settings.rotation:pdfRotationFor(path));this.scrollX=use.scrollX||0;this.scrollY=use.scrollY||0;this.findTerm='';this.findPages=[];this.findTotal=0;this.findActive=0;this.findOcc=null;this._revealHit=false;this._gotoPending=null;this.q('.pdf-select').value=path;this.updateFindCount();this.paintPaper();this.paintRotationBtn();this.paintPrinted();this.paintViewport();this.loadPageOffset(path,id);try{const {doc}=await cachedPdf(path);if(id!==this.version)return false;this.dropDrawnPages();this.doc=doc;this._shown=false;this.failReason='';this.page=Math.max(1,Math.min(doc.numPages,this.page));this.capturePageLabels(doc,id);await this.render();tempoMark('summa:pdf-loaded',String(this.index));this.loading=false;updateWindowTitle();save();return true;}catch(e){
   /* Falha ao ler/abrir: o leitor sai do estado de carregamento e mostra o
      motivo no próprio painel (#90). A base só trocava o rodapé; sem ele, o
      toast sozinho deixava o miolo em "carregando" para sempre. */
   if(id!==this.version)return false;
   this.loading=false;
   this.dropDrawnPages();this.doc=null;
   /* A tela mostra a frase classificada do catálogo (#falhas, cenário 4);
      o erro cru (pdf.js/Node) fica no log, sem caminho pessoal. */
   this.failReason=pdfFailText(e);this.failKind=pdfFailKind(e);
   deskLogError(`PDF não abriu: ${causeText(e)}`);
   this.paintViewport();
   this.paintPrinted();
   /* O arquivo invalidado sai do "Vai junto" no ato da falha (rodada 4,
      achado 7): refs() já o exclui pelo failReason; aqui só se repinta. */
   updateContextSummary();
   updateWindowTitle();
   if(!this._shown)toast(pdfFailText(e));/* à vista, a própria folha já diz */
   return false;
  }}
 // Sumário do documento (pdf.js `getOutline` com o destino resolvido): lista
 // de `{title, page, depth}` com a página 1-based. Cache por doc — o teto de 40
 // linhas é o `maxOutline()` do núcleo. Papelão sem `/Outlines` devolve [].
 async outline(){
  if(!this.doc)return [];
  if(this._outlineDoc===this.doc)return this._outline||[];
  const doc=this.doc,out=[];
  const walk=async(nodes,depth)=>{
   for(const node of nodes||[]){
    if(out.length>=40)return;
    let page=1;
    try{
     const dest=typeof node.dest==='string'?await doc.getDestination(node.dest):node.dest;
     if(dest&&dest[0]!=null)page=(await doc.getPageIndex(dest[0]))+1;
    }catch{}
    out.push({title:String(node.title||'').trim(),page,depth});
    if(node.items&&node.items.length)await walk(node.items,depth+1);
   }
  };
  try{await walk(await doc.getOutline(),0);}catch{}
  this._outlineDoc=doc;this._outline=out;
  return out;
 }
 goto(n){if(!this.doc)return;const page=Math.max(1,Math.min(this.doc.numPages,Math.trunc(n)||1));this.page=page;const target=this.pageEls[page-1];if(target&&target._viewport&&target.isConnected&&target.offsetParent){this._gotoPending=null;const box=this.q('.pdf-viewport');box.scrollTo({top:pageLanding(target.offsetTop,this._pageHead),left:0,behavior:'auto'});this.scrollY=box.scrollTop;this.updatePageUI(true);this.renderVisible();save(true);return;}this.updatePageUI(true);this.renderVisible();save(true);if(target){this._gotoPending=page;measuredViewport(this,page).then(viewport=>{if(!viewport){if(this._gotoPending===page)this._gotoPending=null;return;}if(this.doc&&this._gotoPending===page){this._gotoPending=null;this.page=page;const now=this.pageEls[page-1],box=this.q('.pdf-viewport');if(now&&box&&box.offsetWidth){box.scrollTo({top:pageLanding(now.offsetTop,this._pageHead),left:0,behavior:'auto'});this.scrollY=box.scrollTop;this.updatePageUI(true);this.renderVisible();save(true);}}}).catch(()=>{if(this._gotoPending===page)this._gotoPending=null;});}}
 /** Fechou a aba e não há outra para o lugar: guarda onde estava e esvazia. */
 clear(){
  this.keepPlace();backPanelLoads(this,null);
  this.version++;this.releaseRenderedPages();this.clearFind();
  Object.assign(this,{path:null,doc:null,loading:false,failReason:'',textDoc:null,textPages:null,pageLabels:[],pageOffset:null,pageEls:[],_layout:null,page:1,zoom:1,scrollX:0,scrollY:0,rotation:0});
  this.paintPaper();
  this.populate();this.paintViewport();updateContextSummary();updateWindowTitle();
 }
 /** Solta todos os canvases e páginas do pdf.js retidos (painel escondido ou descartado). */
 releaseRenderedPages(){
  this._pageCleanup?.cancel();
  this.cancelRenders();
  cancelAnimationFrame(this._visibleFrame);
  for(const el of this.pageEls)this.releasePageCanvas(el);
  this.inked.clear();
  this.dropDrawnPages();
 }
 /** Encerra o leitor ao trocar de matéria: zera canvases, páginas e observadores. */
 destroy(){
  this.version++;this._renderSeq++;
  this.releaseRenderedPages();
  unfold(this);
  clearTimeout(this.resizeTimer);this.resizeTimer=null;clearTimeout(this._pageTimer);clearTimeout(this._findTimer);clearTimeout(this.zoomTimer);this.zoomTimer=null;
  try{this.resize?.disconnect();}catch{}
  try{this.unwatchWidth?.();}catch{}
  try{this._unwatchScroll?.();}catch{}
  try{this._drop?.destroy();}catch{}
  Object.assign(this,{doc:null,_layout:null,pageEls:[],textDoc:null,textPages:null});
 }
 cancelRenders(){for(const task of this.renderTasks.values())try{task.cancel();}catch{}this.renderTasks.clear();}
 /* Rolando, a cada página só muda o que está em cima da folha; o resto (contexto do
    tutor, título da janela, numeração impressa) espera a rolagem parar. */
 updatePageUI(force=false,scrolling=false){
  clearTimeout(this._pageTimer);
  if(!this.doc)return;
  const page=toNat(this.page),total=toNat(this.doc.numPages);
  const pageInput=this.q('.page-number');
  /* Um render atrasado (janela/ResizeObserver) não sobrescreve a página que o
     usuário está digitando: o valor fica até o Enter/blur confirmar; aí o
     `goto` (force) alinha o campo com a página real. */
  if(force||document.activeElement!==pageInput)pageInput.value=pdfView.pageNumberValue(page);
  const pager=this.q('.pager');
  pager.setAttribute('aria-label',uiText(pageAria(page,total)));
  pager.textContent=uiT('pdf.view.pager',{page:String(page),total:String(total)});
  this.q('.prev').disabled=this.page<=1;this.q('.next').disabled=this.page>=this.doc.numPages;
  this.paintMark();
  if(scrolling){this._pageTimer=setTimeout(()=>this.updatePageUI(),160);return;}
  renderInto(this.q('.zoom-label'),pdfView.zoomLabel(roundNat(this.zoom*100)));
  this.paintPrinted();
  this.updateFindCount();updateContextSummary();updateWindowTitle();backPageSeen(this);
 }
 findAnchor(){return findAnchorPage(this.q('.pdf-viewport'),this.pageEls,this.findOcc,this.page);}
 updateFindCount(){
  const el=this.q('.find-count');
  if(!el)return;
  const facts=findFacts(this.findTerm,this.findPages,this.findTotal,this.findAnchor(),this.findActive);
  const chrome=pdfView.findCountChrome(facts.hidden,facts.shown,facts.index,facts.total);
  el.hidden=chrome.hidden;
  renderInto(el,pdfView.findCountLabel(chrome));
 }
 // Vai à ocorrência `active` (1-based, do `findTarget`): página dela e, já
 // com o texto pintado, a marca dela no centro da área de leitura.
 stepFind(active){
  this.findOcc=findOccurrence(this.findPages,active);this.findActive=this.findOcc?Number(active):0;this._revealHit=!!this.findOcc;
  if(this.findOcc){this.goto(this.findOcc.page);this.paintActiveHit();}
 }
 paintActiveHit(){
  const occ=this.findOcc,mark=markActiveHit(this.el,occ&&this.pageEls[occ.page-1],occ?.nth??0);
  if(!mark||!this._revealHit)return;
  this._revealHit=false;this.scrollY=centerFindMark(this.q('.pdf-viewport'),mark);this.updateFindCount();
 }
 refreshFind(){
  for(const mark of this.el.querySelectorAll('.pdf-hl'))mark.replaceWith(mark.textContent??'');
  if(this.findTerm){
   for(const el of this.pageEls){
    if(el._textView)highlightLayer(el._textView,this.findTerm);
   }
  }
  this.renderVisible();
 }
 clearFind(){
  this._findRevision++;
  if(!this.findTerm)return;
  this.findTerm='';this.findPages=[];this.findTotal=0;this.findActive=0;this.findOcc=null;this._revealHit=false;
  for(const mark of this.el.querySelectorAll('.pdf-hl'))mark.replaceWith(mark.textContent??'');
  this.updateFindCount();
 }
 updateCurrentPage(){if(this.loading||this._gotoPending!=null||!this.pageEls.length||!this.el.isConnected)return;const box=this.q('.pdf-viewport');const page=currentPageAt(this.pageEls,this.page,box,this._pageHead);if(page!==this.page){this.page=page;this.updatePageUI(false,true);}}
 // Primeira pintura progressiva (#835): mede só o lote em volta da página
 // atual e monta todas as caixas (reais no lote, estimadas no resto); o
 // resto é medido em segundo plano (`pdf-layout.mjs`). A rotação efetiva é
 // nativa do PDF mais a volta do usuário: entra na base (fit), no viewport
 // final e na chave de render — o PDF.js cuida da geometria; nada de
 // `transform` CSS na página.
 async render(retry=false){if(!this.doc||!this.el.offsetWidth)return;const seq=++this._renderSeq,doc=this.doc,box=this.q('.pdf-viewport');this.cancelRenders();
  const width=box.clientWidth;const style=getComputedStyle(box),available=width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
  const prevLayout=this._layout;const layout=createPdfMeasurer({doc,available,rotation:this.rotation,zoom:this.zoom,isCurrent:()=>seq===this._renderSeq&&doc===this.doc});this._layout=layout;
  try{const first=firstPaintPages(this.page,doc.numPages);for(const n of first){await layout.measure(n);if(seq!==this._renderSeq||doc!==this.doc)return;}
   const estimate=layout.viewportOf(first[0]);if(!estimate)return;
   beforeRelayout(this);const prevEstimates=prevLayout&&prevLayout.doc===doc?reestimate(this._pageH,this.pageEls.map(el=>el._viewport),this.page,estimate,doc.numPages):undefined;const {boxes,heights}=pageBoxes(layout,doc.numPages,estimate,prevEstimates);this._layingOut=true;const frame=viewportNode({$:'PdfReady'},boxes);
   /* Mesmo documento e mesma volta: a folha à vista espera a nova no lugar dela. */const held=frame&&prevLayout?.doc===doc&&this._heldRotation===this.rotation?holdVisiblePages(box,this.pageEls):new Map();this._heldRotation=this.rotation;if(frame){for(const el of this.pageEls)this.releasePageCanvas(el);renderInto(box,frame);}this.pageEls=[...box.querySelectorAll('.pdf-page')];showHeldPages(this.pageEls,held);this.inked=new Set(held.keys());for(let i=0;i<this.pageEls.length;i++){const vp=layout.viewportOf(i+1);if(vp)this.pageEls[i]._viewport=vp;}
   this._pageH=heights;const docEl=box.querySelector('.pdf-document');this._pageGap=docEl?parseFloat(getComputedStyle(docEl).rowGap)||0:0;this._pageHead=docEl?parseFloat(getComputedStyle(docEl).paddingTop)||0:0;refold(this);box.scrollLeft=this.scrollX;box.scrollTop=this.scrollY;const top=restoredScrollTop(this.pageEls,this.page,box,this._pageHead);if(top!==box.scrollTop){box.scrollTop=top;this.scrollY=box.scrollTop;}
   this.updatePageUI();tempoMark('summa:pdf-layout');this._shown=true;this.renderVisible();requestAnimationFrame(()=>{this._layingOut=false;this.updateCurrentPage();});
   fillPdfLayout(this,layout,seq,doc,(n,e)=>deskLogError(`PDF não mediu a página ${n}: ${causeText(e)}`),()=>{tempoMark('summa:pdf-layout-completo');this.updateCurrentPage();});
  }catch(e){this._layingOut=false;const text=prepareFailText(e);if(text&&seq===this._renderSeq&&doc===this.doc){deskLogError(`PDF não preparou: ${causeText(e)}`);if(this._shown){/* Documento já mostrado (resize/zoom): mantém o que está na tela, tenta de novo uma vez e só então avisa no balão; o painel é só da abertura, sem documento utilizável. */if(!retry)await this.render(true);else toast(text);}else{/* Mesmo estado da falha de abertura (#842): a frase mora no painel com o Abrir outro; sem balão duplicando. */this.loading=false;this.failReason=text;this.paintViewport();this.paintPrinted();updateContextSummary();}}}} releasePageCanvas(el){
  // Zera o backing store antes de soltar o canvas (a memória sai agora, não no
  // GC) e sobe a geração: render em voo não instala canvas atrasado na página.
  el._renderGen=(el._renderGen||0)+1;releaseFold(el);
  delete el.dataset.rendering;delete el.dataset.rendered;
  delete el.dataset.textRendering;delete el.dataset.textRendered;
  el._textView=null;
  const canvas=el.querySelector(':scope > canvas');
  if(canvas){canvas.width=0;canvas.height=0;canvas.remove();}
  for(const pending of el._pendingCanvases||[]){pending.width=0;pending.height=0;}
  el._pendingCanvases?.clear();
  const layer=el.querySelector(':scope > .textLayer');
  if(layer)layer.remove();
 }
 /* O pdf.js guarda a lista de operações e as imagens decodificadas de cada
    página desenhada até alguém chamar `cleanup`. Além do descarte fora da
    banda (`evictPages`), o agendador pós-desenho solta páginas fora da vista
    após curto repouso e páginas visíveis quando a pessoa para de rolar/dar
    zoom, sempre respeitando empréstimos ativos (sem corrida com render, texto,
    busca, dobra ou captura). */
 pageCleanup(){
  return this._pageCleanup??=createPageCleanupScheduler({panel:this,getPanels:()=>S.panels||[]});
 }
 /** @param {Set<number>} [keep] páginas que continuam no leitor @returns {void} */
 dropDrawnPages(keep){
  if(!keep?.size)this._pageCleanup?.cancel();
  for(const [n,page] of this.drawnPages){
   if(keep?.has(n))continue;
   this.drawnPages.delete(n);this._pageCleanup?.forget(n);
   cleanupPageIfIdle(this.doc,n,page);
  }
 }
 renderKey(){return `${this.version}:${this.zoom}:${this.rotation}:${window.devicePixelRatio||1}`;}
 evictPages(box,bandTop,bandBottom,snapshot,extraBandPages){
  if(!this.doc||box.clientHeight<=0)return;
  const keepTop=box.scrollTop-box.clientHeight*PDF_KEEP_UP,keepBottom=box.scrollTop+box.clientHeight*PDF_KEEP_DOWN;
  const center=box.scrollTop+box.clientHeight/2;
  const {stale,retained}=snapshot||snapshotInkedGeometry(this.inked,this.pageEls,{bandTop,bandBottom,keepTop,keepBottom,center});
  for(const i of stale)this.inked.delete(i);
  // A banda pintada é intocável e conta primeiro no orçamento; fora dela,
  // retém do mais perto para o mais longe enquanto couber no orçamento.
  let kept=0,keptPixels=0;
  const keptPages=new Set(extraBandPages||[]);
  for(const item of retained)if(item.inBand){kept++;keptPixels+=item.pixels;keptPages.add(item.n);}
  for(const n of keptPages){
   if(!retained.some(item=>item.n===n))kept++;
  }
  retained.sort((a,b)=>a.distance-b.distance);
  for(const item of retained){
   if(item.inBand)continue;
   if(item.inKeep&&kept<PDF_MAX_RETAINED_CANVASES&&keptPixels+item.pixels<=PDF_MAX_RETAINED_PIXELS){kept++;keptPixels+=item.pixels;keptPages.add(item.n);continue;}
   const task=this.renderTasks.get(item.n);
   if(task){try{task.cancel();}catch{}this.renderTasks.delete(item.n);}
   this.releasePageCanvas(item.el);
  }
  this.dropDrawnPages(keptPages);
 }
 flushDeferredBuffer(){
  const pending=this._deferredBuffer;
  if(!pending||pending.key!==this.renderKey()||pending.doc!==this.doc){this._deferredBuffer=null;return;}
  if(pending.waitFor.size>0)return;
  this._deferredBuffer=null;
  for(const i of pending.buffer){
   const el=this.pageEls[i];
   if(el)this.renderPage(i+1,el,{needText:false});
  }
 }
 renderVisible(){
  if(!this.doc||!this.pageEls.length)return;
  cancelAnimationFrame(this._visibleFrame);
  this._visibleFrame=requestAnimationFrame(()=>{
   if(!this.el.isConnected||!this.doc)return;
   const box=this.q('.pdf-viewport');
   const viewTop=box.scrollTop,viewBottom=viewTop+box.clientHeight;
   const top=viewTop-box.clientHeight*PDF_RENDER_UP,bottom=viewTop+box.clientHeight*PDF_RENDER_DOWN;
   const keepTop=viewTop-box.clientHeight*PDF_KEEP_UP,keepBottom=viewTop+box.clientHeight*PDF_KEEP_DOWN;
   const center=viewTop+box.clientHeight/2;
   // Fase pura de leitura: mede banda, ordem visível->buffer e páginas retidas
   // ANTES de qualquer escrita de data-rendering, evitando layout síncrono forçado.
   const [from,to]=pagesInBand(this.pageEls,top,bottom);
   const {visible,buffer}=orderBandPages(this.pageEls,from,to,viewTop,viewBottom);
   const snapshot=box.clientHeight>0?snapshotInkedGeometry(this.inked,this.pageEls,{bandTop:top,bandBottom:bottom,keepTop,keepBottom,center}):null;
   const key=this.renderKey();
   const bandPages=new Set();
   for(let i=from;i<=to;i++)bandPages.add(i+1);
   this.evictPages(box,top,bottom,snapshot,bandPages);
   const waitFor=new Set();
   for(const i of visible){
    const el=this.pageEls[i];
    if(el&&el.dataset.rendered!==key)waitFor.add(i+1);
   }
   this._deferredBuffer=buffer.length?{doc:this.doc,key,waitFor,buffer}:null;
   for(const i of visible)this.renderPage(i+1,this.pageEls[i],{needText:true});
   if(!waitFor.size)this.flushDeferredBuffer();
  });
 }
 async mountTextLayerForPage(n,el,key,gen,existingPage=null){
  const doc=this.doc,version=this.version;
  if(!doc||!el?.isConnected||el._renderGen!==gen||el.dataset.rendered!==key)return;
  if(el.dataset.textRendered===key||el.dataset.textRendering===key)return;
  const stale=()=>doc!==this.doc||version!==this.version||el._renderGen!==gen||el.dataset.rendered!==key||!el.isConnected;
  el.dataset.textRendering=key;
  const releaseLease=acquirePageLease(doc,n);
  try{
   const page=existingPage||await doc.getPage(n);
   if(stale()||!el._viewport)return;
   const textView=await makeTextLayer(page,el._viewport);
   if(stale())return;
   el._textView=textView;
   if(textView){
    if(this.findTerm)highlightLayer(textView,this.findTerm);
    const prev=el.querySelector(':scope > .textLayer');
    if(prev)prev.remove();
    el.append(textView.layer);
    if(this.findOcc?.page===n)this.paintActiveHit();
    if(this.fold)refold(this,el);
   }
   el.dataset.textRendered=key;
  }finally{
   if(el._renderGen===gen&&el.dataset.textRendering===key)delete el.dataset.textRendering;
   releaseLease();
  }
 }
 async renderPage(n,el,{needText=true}={}){
  if(!this.el.isConnected||!el.isConnected)return;
  const key=this.renderKey();
  if(el.dataset.rendered===key){
   if(needText&&el.dataset.textRendered!==key&&el.dataset.textRendering!==key){
    void this.mountTextLayerForPage(n,el,key,el._renderGen||0);
   }
   return;
  }
  if(el.dataset.rendering===key){
   if(needText)el._wantTextKey=key;
   return;
  }
  // Geração por elemento: descarte/repintura sobe o número e invalida o render
  // em voo mesmo que a chave volte igual — página descartada não recebe canvas
  // atrasado, e o `finally` não apaga a marca de um render novo.
  const gen=(el._renderGen||0)+1;el._renderGen=gen;
  el._wantTextKey=needText?key:'';
  const doc=this.doc,version=this.version;
  const stale=()=>doc!==this.doc||version!==this.version||el._renderGen!==gen||el.dataset.rendering!==key||!el.isConnected;
  el.dataset.rendering=key;this.inked.add(n-1);
  const releaseLease=acquirePageLease(doc,n);
  let page=null,canvas=null,task=null,installed=false;
  try{
   this.pageCleanup().touch();
   if(!el._viewport){await measuredViewport(this,n);if(stale())return;}
   page=await doc.getPage(n);
   if(stale())return;
   this.drawnPages.set(n,page);
   const viewport=el._viewport,drawn=pageCanvas(viewport,window.devicePixelRatio||1);canvas=drawn.canvas;// escala da tela (#252)
   (el._pendingCanvases??=new Set()).add(canvas);
   task=page.render({canvas,viewport,transform:drawn.transform,intent:'display'});
   this.renderTasks.set(n,task);await task.promise;if(this.renderTasks.get(n)===task)this.renderTasks.delete(n);
   if(stale())return;
   const previous=el.querySelector(':scope > canvas');
   if(previous){previous.width=0;previous.height=0;}
   /* Mostra o canvas logo que o raster termina, sem bloquear atrás do
      getTextContent + montagem dos spans do textLayer (diminui folhas em branco
      na rolagem rápida). Páginas de pré-desenho fora da vista adiam o
      textLayer até entrarem na tela. */
   releaseFold(el);installCanvas(el,canvas);installed=true;
   el.dataset.rendered=key;
   refold(this,el);tempoMark('summa:pdf-page-rendered',String(n));
   if(this._deferredBuffer?.key===key&&this._deferredBuffer.waitFor.delete(n)){
    this.flushDeferredBuffer();
   }
   const wantText=needText||el._wantTextKey===key||(this.findTerm&&this.findPages?.some(h=>h.page===n));
   if(wantText){
    await this.mountTextLayerForPage(n,el,key,gen,page);
   }
  }catch(e){const text=renderFailText(e,n);if(text&&!stale()){deskLogError(`PDF não renderizou a página ${n}: ${causeText(e)}`);toast(text);}}  finally{
   if(task&&this.renderTasks.get(n)===task)this.renderTasks.delete(n);
   if(canvas&&!installed){canvas.width=0;canvas.height=0;}
   el._pendingCanvases?.delete(canvas);
   const finishedOk=!stale();
   if(el._renderGen===gen&&el.dataset.rendering===key)delete el.dataset.rendering;
   if(this._deferredBuffer?.key===key&&this._deferredBuffer.waitFor.delete(n)){
    this.flushDeferredBuffer();
   }
   releaseLease();
   if(page){
    if(this.drawnPages.get(n)===page&&finishedOk)this.pageCleanup().markDone(n);
    else if(!this.drawnPages.has(n))cleanupPageIfIdle(doc,n,page);
   }
  }
 }
}
export function pdfSplitValue(){const raw=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pdf-left'));return Number.isFinite(raw)?Math.round(raw*1000)/100000:0.5;}
const pdfSplitClamp=value=>Math.round(Math.max(.2,Math.min(.8,value))*1000)/1000;
export function setPdfSplitPct(value){document.documentElement.style.setProperty('--pdf-left',`${Math.round(pdfSplitClamp(value)*1000)/10}%`);sayPdfSplit(S.pdfDivider);}
/* O separador com foco diz ao leitor de tela quanto da largura é da primeira folha. */
function sayPdfSplit(div){div?.setAttribute('aria-valuenow',String(Math.round(pdfSplitValue()*100)));}
export function makePdfDivider(){
 const div=build(dividerNode(),{});
 const first=$('#pdf-grid').firstElementChild;
 if(first)first.after(div);else $('#pdf-grid').append(div);
 sayPdfSplit(div);
 let split=0;/* a medida só vai para o `html` ao soltar (readers.css, `--pdf-drag`) */
 bindPointerDrag(div,e=>{const grid=$('#pdf-grid').getBoundingClientRect();if(!(grid.width>0))return;split=pdfSplitClamp((e.clientX-grid.left)/grid.width);div.previousElementSibling?.style.setProperty('--pdf-drag',`${split*100}%`);div.setAttribute('aria-valuenow',String(Math.round(split*100)));},()=>{if(split)setPdfSplitPct(split);split=0;div.previousElementSibling?.style.removeProperty('--pdf-drag');save();});
 div.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();setPdfSplitPct(pdfSplitValue()+(e.key==='ArrowLeft'?-.02:.02));save();});
 return div;
}
