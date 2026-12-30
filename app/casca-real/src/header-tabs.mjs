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
import {setChatFull} from './chat/chat-full.mjs';
import {courseTabsOnly,tabShown,toolTabsFacts} from './tab-choice.mjs';
import {FREE_COURSE_ID} from './study/free-names.mjs';
import {tempoMark} from './startup-marks.mjs';
import {paintSubject,subjectFigure,subjectMark} from './subject.mjs';
import {connectTabs} from './tabs.mjs';
import {initSidechatTab} from './sidechat/sidechat-tab.mjs';

/* Abas de matéria e menus Estudar/Ajustes (#43 fase 2: saiu do main.mjs). As
   ações dos itens moram no main e entram por `initHeaderTabs`. */
/** @type {{openSettings: Function, syncPaletteField: Function}} */
const headerActions={openSettings:()=>{},newCourse:()=>{},syncPaletteField:()=>{}};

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
const LIVROS_TAB_ID='/livros';
const tabsHandlers={SelectCourse:e=>selectTab(e.currentTarget.dataset.id),OpenGeoGebra:()=>selectTab('geogebra'),OpenReview:()=>selectTab('review'),OpenLivros:()=>selectTab(LIVROS_TAB_ID),NewCourse:()=>headerActions.newCourse()};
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
/* O Plano e as Configurações ocupam a folha como o Caderno (redesenho, fatia 4).
   `S.stagePanel` diz qual dos dois está à vista; os nós são do index. */
const STAGE_PANELS={plan:'#study-plan-pop',settings:'#settings-dialog',guide:'#help-dialog',sidechat:'#sidechat-stage'};
function paintStagePanel(id){
 if(id===(S.stagePanel||''))return;
 S.stagePanel=id;
 for(const [panel,selector] of Object.entries(STAGE_PANELS)){const el=$(selector);if(el)el.hidden=panel!==id;}
 $('#stage')?.classList.toggle('panel',!!id);
 window.dispatchEvent(new CustomEvent('desk-stage-panel',{detail:{id}}));
}
/** Põe o Plano ou as Configurações na folha.
 * @param {'plan'|'settings'|'guide'|'sidechat'} id @returns {void} @example showStagePanel('plan') */
export function showStagePanel(id){
 if(S.stagePanel===id)return;
 leaveTools();
 paintStagePanel(id);
 markCourseTab(id);
}
/** A ferramenta que está na folha; '' com os PDFs à vista. @returns {string} */
function activeTool(){return estanteAberta()?LIVROS_TAB_ID:S.reviewActive?'review':S.ggbActive?'geogebra':S.stagePanel||'';}
/* Sai de qualquer ferramenta e devolve a folha aos PDFs. O caderno pode estar
   ainda carregando (#desempenho): `deactivateReview` cancela a intenção. */
function leaveTools(){
 const had=activeTool();
 deactivateReview();deactivateGeogebra();
 if(estanteAberta())fecharEstante();
 paintStagePanel('');
 return had;
}
function leaveToolTab(){if(leaveTools())markCourseTab(S.currentCourseId||'');}
/* Abas travadas (resposta, ligação, troca): o fato vem do `setTabsDisabled`
   do estado; antes do primeiro, o que o estado já diz. */
function tabsLocked(){return typeof S.tabsLocked==='boolean'?S.tabsLocked:!!(S.busy||S.connecting||S.switching);}
/* Na lateral, o fundo marca só o que está aberto na folha: a ferramenta, ou a
   matéria quando os PDFs estão à vista. A matéria e a sessão de uma ferramenta
   aberta ficam só com o nome mais forte. */
function markSideOpen(){
 const tool=activeTool();
 for(const button of document.querySelectorAll('body>header .side-row,#side-help')){
  if(button.classList.contains('side-session')||button.id==='palette-field'||button.id==='new-tab')continue;
  const id=button.id==='settings-trigger'?'settings':button.id==='side-help'?'guide':button.closest('#study-plan-menu')?'plan':/** @type {HTMLElement} */ (button).dataset.id||'';
  if(!id)continue;
  const course=id===S.currentCourseId;
  button.classList.toggle('here',course);
  if(tool?id===tool:course)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
 }
}
window.addEventListener('desk-tab-marked',()=>markSideOpen());
window.addEventListener('desk-stage-panel',()=>markSideOpen());
/* A figura entra antes do nome da matéria; a cor da matéria aberta, na página. */
function drawSubjects(root){
 for(const button of root.querySelectorAll('button[data-id]')){
  const course=tabsCourses.find(c=>c?.id===button.dataset.id);
  const figure=course&&subjectFigure(course);
  if(figure&&!button.querySelector('.subject-fig'))(button.querySelector(':scope>span')??button.firstChild)?.before(figure);
 }
}
/* A lateral lê na ordem do design: ferramentas, "Matérias", as matérias, a
   Livre e o +. O núcleo diz quais existem e qual está aberta; aqui só a ordem.
   O Plano é nó do index (o `study-plan-view.mjs` o pinta) e entra no lugar. */
const planRow=$('#study-plan-menu');
function arrangeSide(box){
 const pick=id=>box.querySelector(`button[data-id="${id}"]`);
 const review=pick('review'),free=pick(FREE_COURSE_ID),fresh=$('#new-tab'),title=document.createElement('span');
 title.className='side-title';title.textContent=t('chrome.courses');
 if(review){
  const count=review.querySelector('#review-count'),name=document.createElement('span');
  name.textContent=t('tabs.review');
  review.replaceChildren(name,...(count?[count]:[]));review.insertAdjacentHTML('afterbegin',icon('book'));
 }
 if(free){const name=document.createElement('span');name.textContent=free.textContent;free.replaceChildren(name);free.prepend(subjectMark({kind:'free'}));}
 if(fresh){fresh.innerHTML=icon('plus');const name=document.createElement('span');name.textContent=t('nav.newCourse');fresh.append(name);}
 box.querySelector('.tab-sep')?.remove();
 const tools=document.createElement('div');tools.className='side-tools';tools.setAttribute('role','presentation');
 tools.append(...[review,pick('geogebra'),pick(LIVROS_TAB_ID),planRow].filter(node=>!!node));
 /* Quatro lugares, não matérias: cada um recebe o Tab, como um botão. */
 for(const button of tools.querySelectorAll('button'))button.tabIndex=0;
 box.prepend(tools,title);
 if(free)box.append(free);
 /* Nova matéria é ação, não aba: fica logo depois da lista. */
 if(fresh){fresh.classList.add('side-row');fresh.title||=fresh.textContent;box.after(fresh);}
 planRow?.querySelector('button')?.classList.toggle('active',S.stagePanel==='plan');
 for(const button of box.querySelectorAll('button')){
  button.classList.add('side-row');
  const course=tabsCourses.find(c=>c?.id===button.dataset.id);
  if(course&&!button.querySelector('span')){const name=document.createElement('span');name.textContent=button.textContent.trim();button.replaceChildren(...button.querySelectorAll('.subject-fig'),name);}
  if(course&&!button.querySelector('.icon,.subject-fig'))button.prepend(subjectMark(course));
  if(!button.title)button.title=button.querySelector('span')?.textContent||'';
 }
}
function renderTabsView(){
 paintSubject(document.documentElement,tabsCourses.find(c=>c?.id===S.currentCourseId));
 const box=$('#course-tabs');if(!box)return;
 const busy=tabsLocked();
 renderedReviewCount=reviewCount();
 /* A trava re-renderiza as abas (#42): a aba que tinha o foco (setas do
    tablist) continua com ele, se ainda puder recebê-lo. */
 const focused=box.contains(document.activeElement)?/** @type {HTMLElement|null} */ (document.activeElement)?.dataset?.id||'':'';
 $('header #new-tab')?.remove();
 renderChildren(box,tabsCore.courseTabsAt(toCoreCourses(courseTabsOnly(tabsCourses)),activeTabId(),String(S.currentCourseId||''),!!S.ggbActive,busy,String(renderedReviewCount),toolTabsFacts(S.appConfig.desk,t('free.tab'))),tabsHandlers);
 iconize(box);
 drawSubjects(box);
 arrangeSide(box);
 markSideOpen();
 if(focused){const again=box.querySelector(`button[data-id="${CSS.escape(focused)}"]`);if(again&&!again.disabled&&document.activeElement!==again)again.focus();}
 window.dispatchEvent(new Event('desk-courses-painted'));
}
/** Fecha a estante ao abrir outra superfície de estudo. @example closeLivrosTab(); */
export function closeLivrosTab(){
 if(!estanteAberta())return;
 fecharEstante();
 renderTabsView();
}
/* Os itens que eram dos menus Estudar e Ajustes têm agora um lugar cada; o
   botão diz a ação em `data-menu` e o main a dá em `initHeaderTabs`. */
function renderMenus(){
 renderTutorMenus();
 headerActions.syncPaletteField();
}
document.addEventListener('click',event=>{
 const button=event.target instanceof Element?/** @type {HTMLElement|null} */(event.target.closest('[data-menu]')):null;
 if(button)menuHandlers[button.dataset.menu||'']?.(event);
});
/* A aba some da barra e também dos atalhos e links que a abririam (#326). */
function tabVisible(id){return tabShown(S.appConfig.desk,id,courseTabsOnly(tabsCourses).length>0);}
function selectTab(id,target=''){
 if(!id||!tabVisible(id))return;tempoMark('summa:tab-request',String(id));
 if(id==='settings'){headerActions.openSettings();return;}
 if(id==='guide'){headerActions.openGuide();return;}
 if(id==='plan'||id==='sidechat'){showStagePanel(id);return;}
 if(id===LIVROS_TAB_ID){
  if(!estanteAberta()){leaveTools();abrirEstante();markCourseTab(id);}
  return;
 }
 if(id==='review'){
  if(S.reviewActive&&!target)return;
  if(!S.reviewActive)leaveTools();
  return activateReview(target).catch(error=>toast(error.message));
 }
 if(id==='geogebra'){if(!S.ggbActive){leaveTools();activateGeogebra();}return;}
 /* A matéria atual: sai da ferramenta e volta aos PDFs dela, mesmo com o tutor
    respondendo. Outra matéria troca. */
 const had=leaveTools();
 if(id===S.currentCourseId){if(had)markCourseTab(id);return;}
 return selectCourse(id);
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
/* As setas andam dentro do grupo em que o foco está: ferramentas ou matérias.
   Nas ferramentas só levam o foco; abrir é com Enter, para não abrir uma a uma. */
function focusGroup(){
 const tools=!!document.activeElement?.closest('.side-tools');
 const all=/** @type {HTMLElement[]} */([...document.querySelectorAll('#course-tabs button[role="tab"]:not([disabled]),#course-tabs .side-tools button:not([disabled])')]);
 return {tools,tabs:all.filter(tab=>!!tab.closest('.side-tools')===tools)};
}
/* Setas do tablist: movem o foco e ativam como o clique (o roving tabindex vem
   do núcleo: aba ativa `0`, demais `-1`). */
function moveTabFocus(dir){
 const {tools,tabs}=focusGroup();
 if(!tabs.length)return;
 const i=Math.max(0,tabs.indexOf(/** @type {HTMLElement} */ (document.activeElement)));
 const next=tabs[(i+dir+tabs.length)%tabs.length];
 const id=next.dataset.id||'';
 next.focus();
 if(tools)return;
 if(id)tabFocusId=id;
 selectTab(id);
}
/* Home/End do tablist: a mesma ativação das setas, nas pontas.
   @example focusEdgeTab('last'); // foca e ativa a última aba */
function focusEdgeTab(edge){
 const {tools,tabs}=focusGroup();
 const next=edge==='last'?tabs.at(-1):tabs[0];
 if(!next)return;
 const id=next.dataset.id||'';
 next.focus();
 if(tools)return;
 if(id)tabFocusId=id;
 selectTab(id);
}
/* Abas que valem para ⌘Tab e ⌘1–9, na ordem de sempre: a Livre, as matérias, o
   GeoGebra e os Livros. Os números contam a partir das matérias: ⌘1 continua
   sendo a primeira delas, embora as ferramentas venham antes na lateral. */
function numberedTabs(){
 const tabs=/** @type {HTMLElement[]} */([...document.querySelectorAll('#course-tabs button[role="tab"]:not(#review-tab,[data-id="plan"])')]);
 const rank=tab=>tab.dataset.id===FREE_COURSE_ID?0:tab.dataset.id==='geogebra'?2:tab.dataset.id===LIVROS_TAB_ID?3:1;
 return tabs.sort((a,b)=>rank(a)-rank(b));
}
/** @param {number} n 1–9 @returns {HTMLElement|undefined} */
function digitTab(n){
 return numberedTabs().filter(t=>t.dataset.id!=='mesa-free')[n-1];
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
 if(activeTool()&&!tabVisible(activeTool()))leaveToolTab();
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
 * @param {{openSettings:Function, newCourse:()=>void, closeSettings:()=>Promise<boolean>, openGuide:()=>void, closeGuide:()=>Promise<boolean>, syncPaletteField:Function, menu:Record<string,Function>}} actions
 * @returns {void}
 * @example initHeaderTabs({openSettings,syncPaletteField,menu:{OpenHelp:openHelp}});
 */
function initHeaderTabs({openSettings,newCourse,closeSettings,openGuide,closeGuide,syncPaletteField,menu}){
 headerActions.openGuide=openGuide;
 headerActions.openSettings=openSettings;
 headerActions.newCourse=newCourse;
 headerActions.syncPaletteField=syncPaletteField;
 Object.assign(menuHandlers,menu);
 window.addEventListener('desk-tab-marked',event=>{
  const id=/** @type {CustomEvent<{id:string}>} */ (event).detail?.id;
  if(id!==LIVROS_TAB_ID&&estanteAberta())fecharEstante();
  renderTabsView();
 });
 window.addEventListener('desk-tabs-lock',()=>renderTabsView());
 initStudyPlanView(()=>selectTab('plan'));
 initSidechatTab(selectTab);
 connectTabs({open:selectTab,canOpen:tabVisible,leaveTool:leaveToolTab,activeTool,closeSettings,closeGuide});
 initTitleBar({doc:document,desk:/** @type {any} */ (window).desk,label:()=>t('chrome.appMenu'),languageEvent:LANGUAGE_EVENT});
}

export {LIVROS_TAB_ID,activeTabId,applyTabChoice,menuHandlers,renderTabsView,renderMenus,selectTab,openReviewToday,moveTabFocus,focusEdgeTab,numberedTabs,digitTab,getTabsCourses,setTabsCourses,refreshTabsOnReviewCount,initHeaderTabs};
