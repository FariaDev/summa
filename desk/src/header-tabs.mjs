// @ts-check
import {icon} from '../icons.mjs';
import {$,S,toast,markCourseTab,switchCourse} from './state.mjs';
import {activateGeogebra,deactivateGeogebra} from './ggb.mjs';
import {activateReview,deactivateReview} from './review-loader.mjs';
import {abrirEstante,fecharEstante,estanteAberta} from './livros-estante.mjs';
import tabsCore from './generated/tabsview.core.js';
import {renderChildren} from './view-host.mjs';
import {t,LANGUAGE_EVENT} from './ui-text.mjs';
import {initTitleBar} from './title-bar.mjs';
import {renderTutorMenus} from './tutor/tutor-header.mjs';
import {initStudyPlanView} from './study/study-plan-view.mjs';
import {xournalMenuAvailable} from './study/xournal-menu.mjs';
import {setChatFull} from './chat/chat-full.mjs';
import {translatedPanelToggle} from './settings/layout-settings.mjs';
import {courseTabsOnly,tabShown,toolTabsFacts} from './tab-choice.mjs';
import {FREE_COURSE_ID} from './study/free-names.mjs';
import {tempoMark} from './startup-marks.mjs';

/* Abas de matéria e menus Estudar/Ajustes (#43 fase 2: saiu do main.mjs). As
   ações dos itens moram no main e entram por `initHeaderTabs`. */
/** @type {{openSettings: Function, syncPaletteField: Function}} */
const headerActions={openSettings:()=>{},syncPaletteField:()=>{}};

/* Abas e menus vêm do Bend (`core/tabsview.bend`): este arquivo só aplica a
   árvore (view-host) e injeta os ícones do host (icons.mjs). Fatos: matérias
   resolvidas pelo main, flags do `desk` normalizado e o tema corrente. */
/** @type {Array<{id?:string,name?:string,kind?:string}>} */
let tabsCourses=[];
function toCoreCourses(courses){
 let out={$:'Nil'};
 for(let i=(courses||[]).length-1;i>=0;i--){
  const c=courses[i]||{};
  out={$:'Con',head:{$:'Tab',id:String(c.id??''),name:String(c.name??'')},tail:out};
 }
 return out;
}
function menuFactsOf(){
 const desk=S.appConfig.desk||{};
 const panels=Array.isArray(desk.panels)?desk.panels:[];
 return {$:'MenuFacts',twoPanels:panels.length>1,toggle:translatedPanelToggle(String(panels[1]?.toggle||'')),refVisible:!!S.refVisible,xournal:xournalMenuAvailable(S.appConfig),win32:S.appConfig.platform==='win32',hasXournalPath:!!S.appConfig.xournalPath};
}
const LIVROS_TAB_ID='/livros';
const tabsHandlers={SelectCourse:e=>selectTab(e.currentTarget.dataset.id),OpenGeoGebra:()=>selectTab('geogebra'),OpenReview:()=>selectTab('review'),OpenLivros:()=>selectTab(LIVROS_TAB_ID),NewCourse:()=>headerActions.openSettings()};
/* As ferramentas de estudo (Buscar estudos, Anotações…) entram aqui quando os
   módulos de domínio montam (`studyToolHandlers`, mais abaixo). */
/* Preenchido pelo main em `initHeaderTabs` (as ações moram lá). */
const menuHandlers={};
/* Andaime `data-icon`: o núcleo diz o nome do ícone; o SVG é deste arquivo. O
   rótulo entra como nó de texto, nunca por innerHTML: a matéria ativa sai no
   seletor com `data-icon="check"` e o nome vem da pasta (revisão de segurança:
   `<img src=x>` como nome de pasta executava). */
function iconize(root){
 for(const el of root.querySelectorAll('[data-icon]')){
  /* A tecla do item (`.menu-kbd`, #27 B8) é irmã do rótulo: sai antes de o texto virar <span> e volta depois. */
  const keys=[...el.querySelectorAll(':scope>.menu-kbd')];
  for(const key of keys)key.remove();
  const name=el.dataset.icon,tight=el.hasAttribute('data-icon-tight'),label=el.textContent;
  el.removeAttribute('data-icon');el.removeAttribute('data-icon-tight');
  el.innerHTML=icon(name);
  if(label){const text=document.createElement('span');text.textContent=label;el.append(...(tight?[]:[' ']),text);}
  el.append(...keys);
 }
}
/* O Caderno mostra a contagem de revisar hoje; o `activeId` "review" o marca
   como aba aberta (nenhuma matéria fica ativa). */
let renderedReviewCount=-1;
let dueReviews=0,dueRequest=0;
function reviewCount(){return dueReviews;}
window.addEventListener('desk-layout-ready',()=>{
 const request=++dueRequest;
 dueReviews=0;refreshTabsOnReviewCount();
 void window.desk?.studyReviewToday?.().then(result=>{
  if(request===dueRequest){dueReviews=Number(result?.summary?.due)||0;refreshTabsOnReviewCount();}
 }).catch(()=>{});
});
window.addEventListener('desk-review-summary',event=>{
 dueRequest++;
 dueReviews=Number((/** @type {CustomEvent} */ (event)).detail?.due)||0;
 refreshTabsOnReviewCount();
});
function activeTabId(){return estanteAberta()?LIVROS_TAB_ID:S.reviewActive?'review':(S.currentCourseId||'');}
/* Abas travadas (resposta, ligação, troca): o fato vem do `setTabsDisabled`
   do estado; antes do primeiro, o que o estado já diz. */
function tabsLocked(){return typeof S.tabsLocked==='boolean'?S.tabsLocked:!!(S.busy||S.connecting||S.switching);}
function renderTabsView(){
 const box=$('#course-tabs');if(!box)return;
 const busy=tabsLocked();
 renderedReviewCount=reviewCount();
 /* A trava re-renderiza as abas (#42): a aba que tinha o foco (setas do
    tablist) continua com ele, se ainda puder recebê-lo. */
 const focused=box.contains(document.activeElement)?/** @type {HTMLElement|null} */ (document.activeElement)?.dataset?.id||'':'';
 renderChildren(box,tabsCore.courseTabsAt(toCoreCourses(courseTabsOnly(tabsCourses)),activeTabId(),String(S.currentCourseId||''),!!S.ggbActive,busy,String(renderedReviewCount),toolTabsFacts(S.appConfig.desk,t('free.tab'))),tabsHandlers);
 iconize(box);
 if(focused){const again=box.querySelector(`button[data-id="${CSS.escape(focused)}"]`);if(again&&!again.disabled&&document.activeElement!==again)again.focus();}
 renderCourseMenu();
 fitTabs();
}
/** Fecha a estante ao abrir outra superfície de estudo. @example closeLivrosTab(); */
export function closeLivrosTab(){
 if(!estanteAberta())return;
 fecharEstante();
 renderTabsView();
}
/* Janela estreita: o seletor único (`#course-menu`) lista as matérias e a
   barra mostra só ele, o "+" e as ferramentas (Caderno, GeoGebra, Livros e
   Livre, #326). O `tabs-compact` do
   header liga em janela estreita ou quando as abas de matéria não cabem na
   linha; é medido na janela e re-medido a cada mudança de tamanho ou de
   conteúdo. */
function renderCourseMenu(){
 const pop=$('#course-pop'),label=$('#course-menu-label');
 if(!pop)return;
 renderChildren(pop,tabsCore.courseMenuItemsAt(toCoreCourses(courseTabsOnly(tabsCourses)),activeTabId(),String(S.currentCourseId||''),!!S.ggbActive,tabsLocked()),tabsHandlers);
 iconize(pop);
 labelCourseOptions(pop);
 /* #618: com o lugar atual na Livre, o cabeçalho esconde a aba homônima no
    modo compacto (o CSS decide; aqui só o fato entra na barra). */
 document.querySelector('header')?.classList.toggle('free-current',S.currentCourseId===FREE_COURSE_ID);
 const current=tabsCourses.find(c=>c?.id===S.currentCourseId);
 const courseName=String(current?.name||current?.id||t('tabs.course'));
 if(label&&label.textContent!==courseName){
  label.textContent=courseName;
  const trigger=label.parentElement;
  if(trigger&&!trigger.querySelector('.icon'))trigger.insertAdjacentHTML('beforeend',icon('chevronDown'));
 }
}
/* Nome longo de matéria corta com reticências dentro do seletor (só um
   <span> encolhe no flex do botão; a opção sem o check vinha como texto solto)
   e aparece inteiro na dica; a dica do núcleo (opção travada, #42) prevalece. */
function labelCourseOptions(pop){
 for(const item of pop.querySelectorAll('button[data-id]')){
  const name=item.textContent.trim();
  if(!item.querySelector('span')){const text=document.createElement('span');text.textContent=name;item.replaceChildren(text);}
  if(!item.title)item.title=name;
 }
}
const TABS_COMPACT_MAX=1100;
function fitTabs(){
 const header=document.querySelector('header'),tabs=$('#course-tabs'),nav=header?.querySelector('.header-nav');
 if(!header||!tabs||!nav)return;
 header.classList.remove('tabs-compact');
 /* Janela estreita (≤1100px) usa o seletor sempre; mais larga, só quando as
    matérias não cabem na linha. */
 const overflow=window.innerWidth<=TABS_COMPACT_MAX||tabs.scrollWidth>tabs.clientWidth+1||header.scrollWidth>header.clientWidth+1;
 if(overflow)header.classList.add('tabs-compact');
}
function renderMenus(){
 const facts=menuFactsOf(),study=$('#study-pop'),settings=$('#settings-pop');
 if(study){
  renderChildren(study,tabsCore.studyItems(facts),menuHandlers);iconize(study);
  /* A tecla da busca de estudos (study-search.mjs: Ctrl/Cmd+Shift+F) escrita para a plataforma. */
  for(const kbd of study.querySelectorAll('.menu-kbd[data-shortcut="study-search"]'))kbd.textContent=navigator.userAgent.includes('Mac')?'⌘⇧F':'Ctrl+Shift+F';
 }
 if(settings){renderChildren(settings,tabsCore.settingsItems(),menuHandlers);iconize(settings);}
 renderTutorMenus();
 headerActions.syncPaletteField();
}
/* A aba some da barra e também dos atalhos e links que a abririam (#326). */
function tabVisible(id){return tabShown(S.appConfig.desk,id,courseTabsOnly(tabsCourses).length>0);}
function selectTab(id,target=''){
 if(!id||!tabVisible(id))return;tempoMark('summa:tab-request',String(id));
 if(id===LIVROS_TAB_ID){
  if(!estanteAberta()){deactivateReview();deactivateGeogebra();abrirEstante();markCourseTab(id);}
  return;
 }
 const saiuEstante=estanteAberta();
 if(saiuEstante)fecharEstante();
 /* O caderno, o applet e a estante não dividem a área de estudo. */
 if(id==='review'){if(!S.reviewActive||target){deactivateGeogebra();return activateReview(target).catch(error=>toast(error.message));}return;}
 if(id==='geogebra'){if(!S.ggbActive){deactivateReview();activateGeogebra();}return;}
 /* Qualquer outra aba sai do Caderno — inclusive a ativação que ainda está
    carregando (#desempenho): `deactivateReview` cancela a intenção pendente. */
 const reviewWasActive=S.reviewActive;
 deactivateReview();
 if(S.ggbActive&&id===S.currentCourseId){deactivateGeogebra();markCourseTab(id);return;}
 /* A matéria atual já aberta: nada a trocar (durante a resposta ela fica
    clicável para voltar do Caderno/GeoGebra; aqui não pode virar recusa). */
 if(id===S.currentCourseId&&!S.ggbActive){
  if(reviewWasActive||saiuEstante)markCourseTab(id);
  return;
 }
 selectCourse(id);
}
/**
 * Abre o Caderno e rola até o item do dia DEPOIS da ativação sob demanda; se a
 * pessoa saiu do Caderno durante a carga, não rola nada.
 * @returns {Promise<void>}
 * @example await openReviewToday();
 */
async function openReviewToday(){
 await selectTab('review','review');
 if(!S.reviewActive)return;
 document.querySelector('#review-today')?.scrollIntoView({block:'start'});
}
window.addEventListener('desk-open-notebook-note',event=>{
 const rel=(/** @type {CustomEvent} */ (event)).detail;
 if(typeof rel!=='string')return;
 setChatFull(false);
 void selectTab('review',rel);
});
let tabFocusId='',tabFocusGen=0;
/* A troca recria as abas e o connect que ela dispara as desabilita por um
   instante (botão disabled não recebe foco): espera a aba ativa poder recebê-lo. */
function focusTabWhenReady(id){
 const gen=++tabFocusGen;
 let tries=0;
 const tick=()=>{
  if(gen!==tabFocusGen)return;
  const el=/** @type {HTMLButtonElement|null} */ (document.querySelector(`#course-tabs button[data-id="${CSS.escape(id)}"]`));
  if(el&&!el.disabled&&el.classList.contains('active')){el.focus();return;}
  if(tries++<120){setTimeout(tick,100);return;}
  if(el&&!el.disabled)document.querySelector('#course-tabs button.active')?.focus();
 };
 tick();
}
async function selectCourse(id){
 await switchCourse(id);
 tempoMark('summa:tab-ready',String(id));
 renderTabsView();
 /* A troca recria as abas; devolve o foco à ativa quando a seta o moveu. */
 if(tabFocusId){
  const want=tabFocusId;
  tabFocusId='';
  const el=/** @type {HTMLButtonElement|null} */ (document.querySelector(`#course-tabs button[data-id="${CSS.escape(want)}"]`));
  if(el&&!el.disabled&&el.classList.contains('active'))el.focus();
  else if(S.currentCourseId===want&&!S.ggbActive)focusTabWhenReady(want);
  else document.querySelector('#course-tabs button.active')?.focus();
 }
}
/* Setas do tablist: movem o foco e ativam como o clique (o roving tabindex vem
   do núcleo: aba ativa `0`, demais `-1`). */
function moveTabFocus(dir){
 const tabs=[...document.querySelectorAll('#course-tabs button[role="tab"]:not([disabled])')];
 if(!tabs.length)return;
 const i=Math.max(0,tabs.indexOf(/** @type {HTMLElement} */ (document.activeElement)));
 const next=tabs[(i+dir+tabs.length)%tabs.length];
 const id=next.dataset.id||'';
 next.focus();
 if(id&&id!=='geogebra'&&id!==LIVROS_TAB_ID)tabFocusId=id;
 selectTab(id);
}
/* Home/End do tablist: a mesma ativação das setas, nas pontas.
   @example focusEdgeTab('last'); // foca e ativa a última aba */
function focusEdgeTab(edge){
 const tabs=[...document.querySelectorAll('#course-tabs button[role="tab"]:not([disabled])')];
 const next=edge==='last'?tabs.at(-1):tabs[0];
 if(!next)return;
 const id=next.dataset.id||'';
 next.focus();
 if(id&&id!=='geogebra'&&id!==LIVROS_TAB_ID)tabFocusId=id;
 selectTab(id);
}
/* Abas que valem para ⌘⌥←/→ e ⌘1–9: as matérias e o GeoGebra, as que estão à
   vista (o Caderno tem o próprio atalho; o "+" e o seletor não são abas). A
   Livre abre a fileira (Mesa afinada), mas os números contam só a partir das
   matérias: ⌘1 continua sendo a primeira matéria. */
function numberedTabs(){
 return [...document.querySelectorAll('#course-tabs button[role="tab"]:not(#review-tab)')].filter(t=>t.getClientRects().length);
}
/** @param {number} n 1–9 @returns {HTMLElement|undefined} */
function digitTab(n){
 return numberedTabs().filter(t=>t.dataset.id!=='mesa-free')[n-1];
}
function cycleToTab(dir){
 const tabs=numberedTabs();
 if(tabs.length<2)return;
 const i=tabs.findIndex(t=>t.classList.contains('active'));
 selectTab(tabs[((i<0?0:i)+dir+tabs.length)%tabs.length].dataset.id);
}

/**
 * Aplica a escolha de abas (#326) depois do boot ou do Salvar: a ferramenta
 * aberta que ficou escondida fecha (Caderno, GeoGebra, estante), da Livre
 * escondida a Mesa vai à primeira matéria, e o Plano se repinta.
 * @returns {Promise<void>}
 * @example await applyTabChoice();
 */
async function applyTabChoice(){
 window.dispatchEvent(new Event('desk-tab-choice'));
 if(S.reviewActive&&!tabVisible('review'))deactivateReview();
 if(S.ggbActive&&!tabVisible('geogebra'))deactivateGeogebra();
 if(estanteAberta()&&!tabVisible(LIVROS_TAB_ID))fecharEstante();
 const first=courseTabsOnly(tabsCourses)[0]?.id;
 if(S.currentCourseId===FREE_COURSE_ID&&!tabVisible(FREE_COURSE_ID)&&first)await selectCourse(first);
 else renderTabsView();
}
/** Matérias que as abas mostram (o main as troca quando a lista muda). */
function getTabsCourses(){return tabsCourses;}
/** @param {Array<{id?:string,name?:string,kind?:string}>} courses */
function setTabsCourses(courses){tabsCourses=courses;}
/* O Caderno é aba da árvore (`core/tabsview.bend`): re-renderiza só quando a
   contagem mudou, para não recriar os botões a cada mutação do caderno. */
function refreshTabsOnReviewCount(){if(reviewCount()!==renderedReviewCount)renderTabsView();}

/**
 * Recebe as ações do main e liga a medição das abas (resize e troca de conteúdo).
 * @param {{openSettings:Function, syncPaletteField:Function, menu:Record<string,Function>}} actions
 * @returns {void}
 * @example initHeaderTabs({openSettings,syncPaletteField,menu:{OpenHelp:openHelp}});
 */
function initHeaderTabs({openSettings,syncPaletteField,menu}){
 headerActions.openSettings=openSettings;
 headerActions.syncPaletteField=syncPaletteField;
 Object.assign(menuHandlers,menu);
 window.addEventListener('resize',fitTabs);
 {const header=document.querySelector('header');if(header&&typeof ResizeObserver==='function')new ResizeObserver(()=>fitTabs()).observe(header);}
 window.addEventListener('desk-tab-marked',event=>{
  const id=/** @type {CustomEvent<{id:string}>} */ (event).detail?.id;
  if(id!==LIVROS_TAB_ID&&estanteAberta())fecharEstante();
  if(id===LIVROS_TAB_ID||document.querySelector('#livros-tab[tabindex="0"]'))renderTabsView();
  else renderCourseMenu();
 });
 window.addEventListener('desk-tabs-lock',()=>renderTabsView());
 initStudyPlanView();
 initTitleBar({doc:document,desk:/** @type {any} */ (window).desk,label:()=>t('chrome.appMenu'),languageEvent:LANGUAGE_EVENT});
}

export {applyTabChoice,menuHandlers,renderTabsView,renderMenus,selectTab,openReviewToday,moveTabFocus,focusEdgeTab,numberedTabs,digitTab,cycleToTab,getTabsCourses,setTabsCourses,refreshTabsOnReviewCount,initHeaderTabs};
