// @ts-check
import {t,text,currentLanguage} from '../ui-text.mjs';
import {icon} from '../../icons.mjs';
import {TOUR,stepId,setupBlocked,primaryKey,hintKey,setupTrail,speechOf,pdfSummary} from './setup-flow.mjs';
import {sceneOf,sceneTabOf,scenePdfLabel,ringFor} from './setup-scene.mjs';

/* Pintura da primeira abertura em tela cheia (#64). O HTML estático
   (`#setup` no index.html) tem os seis passos com `data-i18n`; aqui só se
   mostra o passo atual e se preenche o que depende do estado (trilha, fala,
   quadro do passeio, pasta, tutor, resumo). Sem decisão de fluxo: isso é do
   `setup-flow.mjs`. */

/**
 * @typedef {Record<string, any>} SetupFacts
 * @property {string} kind "setup" ou "empty"
 * @property {boolean} opencodeFound
 * @property {string} opencodeBinary
 * @property {string} opencodeOldVersion
 * @property {boolean} installSupported
 * @property {string} platform
 * @property {string} dataFolder
 * @property {string} obsidianVault
 * @property {string[]} pdfNames
 * @property {number} elsewhere
 * @property {string[]} [visibleEngines] a lista visível da janela, posta pelo controlador a cada pintura (#725); ausente, nenhum motor é anunciado
 */

/** @typedef {{Connect:()=>void, UseFreeModels:()=>void, OpenTutorSettings:()=>void, ChangeDataFolder:(folder?:string)=>void, InstallOpenCode:()=>void, UpdateOpenCode:()=>void, ChooseOpenCode:()=>void, OpenOpenCodeHelp:()=>void}} SetupActions */

/** @typedef {{state:'idle'|'installing'|'done'|'error', phase?:string, percent?:number, errorCode?:string, error?:string, version?:string}} SetupInstall */

const $=(/** @type {string} */ selector)=>/** @type {HTMLElement} */(document.querySelector(selector));

/** @param {HTMLElement} el @param {string} value */
function setText(el,value){if(el&&el.textContent!==value)el.textContent=value;}

/** @param {string} tag @param {Record<string,string>} attrs @param {string} [label] */
function make(tag,attrs,label){
 const el=document.createElement(tag);
 for(const [name,value] of Object.entries(attrs))el.setAttribute(name,value);
 if(label!==undefined)el.textContent=label;
 return el;
}

/* O nome curto da matéria, para os títulos; sem nome, o exemplo. */
const shortName=(/** @type {string} */ name)=>name.trim()||t('setup.name.example1');

/** @param {import('./setup-flow.mjs').SetupState} state */
function paintTrail(state){
 const list=$('#setup-trail');
 const items=setupTrail(state).map(({id,status,mark})=>{
  const li=make('li',{'data-status':status,...(status==='current'?{'aria-current':'step'}:{})});
  const badge=make('span',{class:'setup-trail-mark','aria-hidden':'true'});
  if(status==='done')badge.innerHTML=icon('check');
  else badge.textContent=mark;
  li.append(badge,document.createTextNode(t(`setup.step.${id}`)));
  return li;
 });
 list.replaceChildren(...items);
}

/** @param {import('./setup-flow.mjs').SetupState} state */
function paintTour(state){
 const frame=TOUR[state.frame];
 setText($('#setup-tour-num'),String(state.frame+1));
 setText($('#setup-tour-title'),t(`setup.tour.${frame.id}.title`));
 setText($('#setup-tour-text'),t(`setup.tour.${frame.id}.body`));
 [...$('#setup-dots').children].forEach((dot,i)=>{dot.toggleAttribute('data-on',i===state.frame);dot.toggleAttribute('data-seen',i<=state.frame);});
}

/** @param {import('./setup-flow.mjs').SetupState} state @param {SetupFacts} facts */
function paintFolder(state,facts){
 setText($('#setup-folder-title'),t('setup.folder.title',{name:shortName(state.name)}));
 const has=!!state.folder;
 $('#first-run-pick').toggleAttribute('data-chosen',has);
 setText($('#setup-drop-title'),t(has?'setup.drop.changeTitle':'firstrun.drop.title'));
 setText($('#setup-drop-help'),has?'':t('firstrun.drop.help'));
 $('#setup-chosen').hidden=!has;
 setText($('#setup-chosen-folder'),has?t('firstrun.chosen',{folder:state.folder}):'');
 const files=pdfSummary(facts.pdfNames,state.pdfCount,t);
 setText($('#setup-chosen-files'),has?files:'');
 const away=has&&facts.elsewhere>0;
 $('#setup-elsewhere').hidden=!away;
 setText($('#setup-elsewhere'),away?t('firstrun.elsewhere',{count:facts.elsewhere}):'');
}

/* O tutor de hoje (o `tutorView` da #21): qualquer motor achado — Chamar o
   tutor; nenhum — a tela oferece a instalação do OpenCode. */
/** @param {SetupFacts} facts @returns {string} */
function enginesFoundText(facts){
 const visible=facts.visibleEngines||[];
 const names=[
  ...(facts.opencodeFound&&visible.includes('opencode')?['opencode']:[]),
 ].map(name=>t(`firstrun.engine.${name}`));
 const old=facts.opencodeOldVersion?t('firstrun.tutor.opencodeOld',{version:facts.opencodeOldVersion}):'';
 if(names.length)return [t('firstrun.engines.found',{engines:names.join(', ')}),old].filter(Boolean).join(' ');
 return old||t('firstrun.tutor.noEngine');
}

/** @param {string} command */
function codeNode(command){
 const code=document.createElement('code');
 code.textContent=command;
 return code;
}

/**
 * O binário do OpenCode pronto para colar num shell. No Windows preserva a
 * extensão executável e usa `&` do PowerShell com aspas. Em macOS/Linux a pasta
 * pessoal pode virar `~` só quando o resto do caminho não tem espaço nem
 * metacaractere — assim o comando continua
 * colável sem aspas; com espaço, vai o caminho completo entre aspas.
 * @param {string} binary caminho detectado ou instalado
 * @param {string} [platform] `win32` para o PowerShell
 * @returns {string} caminho (com aspas quando precisa)
 * @example loginBinary('/home/ana/.opencode/bin/opencode', 'linux') // '~/.opencode/bin/opencode'
 * @example loginBinary('C:\\Users\\ana\\.opencode\\bin\\opencode', 'win32') // 'C:\\Users\\ana\\.opencode\\bin\\opencode.exe'
 */
export function loginBinary(binary,platform=''){
 const raw=String(binary||'').trim();
 if(!raw)return '';
 let file=platform==='win32'&&!/\.(cmd|bat|exe|com)$/i.test(raw)?`${raw}.exe`:raw;
 const homeAt=file.indexOf('/.opencode/bin/');
 if(platform!=='win32'&&homeAt>0&&!/\s/.test(file))file=`~${file.slice(homeAt)}`;
 return /\s/.test(file)?`${platform==='win32'?'& ':''}"${file}"`:file;
}

/** Texto e comando de entrada no OpenCode; o comando fica copiável. @param {HTMLElement} target @param {boolean} visible @param {SetupFacts} facts */
function paintLoginHint(target,visible,facts){
 target.hidden=!visible;
 if(!visible)return;
 const binary=loginBinary(facts.opencodeBinary,facts.platform);
 target.replaceChildren(document.createTextNode(`${t('firstrun.login.lead')} `),codeNode(t('firstrun.login.command',{binary})),document.createTextNode(` ${t('firstrun.login.hint')}`));
}

/** @param {string} phase */
export function installPhaseText(phase){
 return t(`firstrun.install.phase.${phase||'prepare'}`);
}

/* Extração inclui a saída do tar; os demais erros usam uma frase humana.
   Código desconhecido cai no texto genérico, nunca em texto cru. */
const INSTALL_ERROR_KIND={network:'network',integrity:'integrity',unsupported:'unsupported',busy:'busy',permission:'permission',space:'space',symlink:'symlink',version:'version',verify:'version'};
/** @param {string} code @param {string} [detail] @returns {{title:string, body:string}} */
export function installErrorText(code,detail=''){
 const kind=INSTALL_ERROR_KIND[code]||'generic';
 if(code==='extract'&&detail)return {title:t('firstrun.install.error.generic.title'),body:text(detail)};
 return {title:t(`firstrun.install.error.${kind}.title`),body:t(`firstrun.install.error.${kind}.body`)};
}

/** @param {SetupInstall} install */
function installProgress(install){
 const wrap=make('div',{class:'setup-install',id:'setup-install'});
 const progress=make('progress',{class:'setup-install-progress',max:'100'});
 const percent=Number(install.percent);
 const known=Number.isFinite(percent)&&percent>=0;
 if(known)progress.setAttribute('value',String(Math.round(percent)));
 else progress.removeAttribute('value');
 const pct=make('span',{class:'setup-install-percent'},known?`${Math.round(percent)}%`:'');
 pct.setAttribute('aria-hidden','true');
 wrap.append(progress,pct,make('span',{class:'setup-install-text'},installPhaseText(install.phase??'prepare')));
 return wrap;
}

/** @param {import('./setup-flow.mjs').SetupState} state @param {SetupFacts} facts @param {SetupActions} actions @param {SetupInstall} install */
function paintTutor(state,facts,actions,install){
 setText($('#setup-tutor-title'),t(state.online?'firstrun.tutor.onlineLead':'firstrun.tutor.lead'));
 setText($('#setup-tutor-text'),t(state.online?'firstrun.tutor.onlineFine':'firstrun.tutor.intro'));
 /* Ligado e sem nenhum provedor conectado, o painel de contas fica: quem
    chamou o tutor antes de entrar ainda precisa do caminho do login aqui. */
 $('#setup-tutor-off').hidden=state.online&&!!facts.providersConnected;
 const visible=facts.visibleEngines||[];
 const anyFound=facts.opencodeFound&&visible.includes('opencode');
 /* Um estado só: a chamada em voo, o ligado ou o sem resposta substituem o
    "Encontrado: …" enquanto duram (#576). */
 const status=$('#setup-pi');
 const link=state.connecting?'connecting':state.online?'online':state.linkError?'error':'';
 status.dataset.pi=link==='online'?'found':link||(anyFound?'found':'missing');
 setText(status,state.connecting?t('tutor.link.connecting'):state.online?t('tutor.link.on'):state.linkError?t('tutor.link.error'):enginesFoundText(facts));
 const key=JSON.stringify([facts.opencodeFound,facts.opencodeBinary,facts.opencodeOldVersion,facts.installSupported,facts.platform,visible,install.state,install.phase,install.percent,install.errorCode,install.error,state.connecting,state.linkError,!!facts.providersConnected,currentLanguage()]);
 const box=$('#setup-tutor-actions');
 if(box.dataset.painted===key)return;
 box.dataset.painted=key;
 box.classList.toggle('setup-done',install.state==='done');
 const update=!!facts.opencodeOldVersion;
 const button=(/** @type {string} */ id,/** @type {string} */ cls,/** @type {string} */ label,/** @type {string} */ title,/** @type {()=>void} */ run)=>{
  const el=make('button',{type:'button',id,class:cls,title:t(title)},t(label));
  el.addEventListener('click',run);
  return el;
 };
 const installButton=()=>{
  const el=button('install-opencode','primary',update?'firstrun.install.update':'firstrun.install.button',update?'firstrun.install.updateTitle':'firstrun.install.buttonTitle',update?actions.UpdateOpenCode:actions.InstallOpenCode);
  return el;
 };
 const connect=button('connect','primary','tutor.connect','tutor.connectTitle',actions.Connect);
 /* Chamando: o botão não abre outro pedido; o estado ao lado diz o que corre. */
 if(state.connecting){connect.setAttribute('disabled','');connect.setAttribute('aria-busy','true');}
 /* Os Ajustes do tutor continuam à mão no setup; só o atalho do Pi saiu. */
 const settings=button('setup-settings','','tutor.engineSettings','tutor.engineSettingsTitle',actions.OpenTutorSettings);
 if(install.state==='installing'){
  const busy=installButton();
  busy.setAttribute('disabled','');
  busy.setAttribute('aria-busy','true');
  if(document.activeElement===box.querySelector('#install-opencode')){
   box.tabIndex=-1;
   box.focus({preventScroll:true});
  }
  box.replaceChildren(busy,installProgress(install),settings);
  return;
 }
 const parts=[];
 /* Já ligado, nada de "Chamar o tutor" de novo — o painel de contas abaixo
    é o que fica para quem ainda não entrou. */
 if(anyFound&&install.state!=='error'&&!state.online)parts.push(connect);
 if(install.state==='done')parts.push(make('p',{class:'setup-install-done',id:'setup-install-done'},t('firstrun.install.done',{version:install.version||''})));
 if(install.state==='error'){
  const copy=installErrorText(install.errorCode||'',install.error||'');
  const error=make('div',{class:'setup-install-error',id:'setup-install-error',role:'alert'});
  error.append(make('strong',{},copy.title),make('p',{},copy.body));
  parts.push(error);
 }
 if(!facts.opencodeFound){
  if(facts.installSupported){
   const el=installButton();
   if(install.state==='error')el.textContent=t('firstrun.install.retry');
   parts.push(el);
  }else{
   const help=make('div',{class:'setup-install-help',id:'setup-install-help'});
   help.append(make('p',{},t('firstrun.install.unsupported')));
   help.append(button('open-opencode-docs','setup-link','firstrun.install.openDocs','firstrun.install.openDocsTitle',actions.OpenOpenCodeHelp));
   parts.push(help);
  }
  /* Instalado por bun/npm fora dos caminhos fixos: o shell de login já foi
     perguntado (#102); se ainda não achou, a pessoa aponta o executável. */
  parts.push(button('pick-opencode','setup-link','firstrun.tutor.pickOpenCode','firstrun.tutor.pickOpenCodeTitle',actions.ChooseOpenCode));
 }
 parts.push(settings);
 box.replaceChildren(...parts);
 if(document.activeElement===box)box.querySelector('button')?.focus({preventScroll:true});
}

/* #584: a pasta das notas aparece no resumo, já com a sugestão, e pode ser
   trocada pelo mesmo seletor do passo PDFs. O cofre do Obsidian que já existe
   é uma opção, nunca o default; em "empty" a pasta já vale e não é regravada. */
/** @param {SetupFacts} facts @param {SetupActions} actions */
function notesRow(facts,actions){
 const dd=make('dd',{class:'setup-data',id:'setup-data'});
 dd.append(make('span',{id:'setup-data-path'},facts.dataFolder));
 const box=make('span',{class:'setup-data-actions'});
 if(facts.obsidianVault){
  const use=make('button',{type:'button',class:'setup-link',id:'first-run-data-obsidian'},t('setup.summary.notesObsidian'));
  use.addEventListener('click',()=>actions.ChangeDataFolder(facts.obsidianVault));
  box.append(use);
 }
 const change=make('button',{type:'button',class:'setup-link',id:'first-run-data-change'},t('setup.drop.changeTitle'));
 change.addEventListener('click',()=>actions.ChangeDataFolder());
 box.append(change);
 dd.append(box);
 return [make('dt',{},t('setup.summary.notes')),dd];
}

/** @param {import('./setup-flow.mjs').SetupState} state @param {SetupFacts} facts @param {SetupActions} actions */
function paintReady(state,facts,actions){
 setText($('#setup-ready-title'),t('setup.ready.title',{name:shortName(state.name)}));
 const rows=[
  ['setup.summary.course',state.name.trim()],
  ['setup.summary.pdfs',t('setup.summary.pdfsValue',{folder:state.folder,count:state.pdfCount})],
  ['setup.summary.tutor',t(state.online?'setup.summary.tutorOn':state.connecting?'setup.summary.tutorConnecting':'setup.summary.tutorOff')],
  ['setup.summary.language',currentLanguage()==='en'?'English':'Português'],
 ];
 const pairs=rows.map(([label,value])=>[make('dt',{},t(label)),make('dd',{},value)]);
 if(facts.kind!=='empty'&&facts.dataFolder)pairs.splice(2,0,notesRow(facts,actions));
 $('#setup-summary').replaceChildren(...pairs.flat());
 paintLoginHint($('#setup-ready-login'),facts.opencodeFound&&!state.online&&!state.connecting,facts);
}

/** A aba da miniatura: o nome digitado (ou "Nova matéria"), com cursor. @param {HTMLElement} scene @param {import('./setup-flow.mjs').SetupState} state */
function paintSceneTab(scene,state){
 const tab=scene.querySelector('[data-scene-tab]');
 if(!tab)return;
 const {text,muted,caret}=sceneTabOf(state,t('setup.name.empty'));
 const parts=/** @type {Node[]} */ ([document.createTextNode(text)]);
 if(caret){
  const cursor=document.createElementNS('http://www.w3.org/2000/svg','tspan');
  cursor.setAttribute('class','caret');
  cursor.textContent='|';
  parts.push(cursor);
 }
 tab.replaceChildren(...parts);
 tab.classList.toggle('mini-muted',muted);
}

/** Os primeiros nomes de PDF achados, nas páginas da miniatura. @param {HTMLElement} scene @param {SetupFacts} facts */
function paintScenePdfs(scene,facts){
 const names=facts.pdfNames||[];
 [...scene.querySelectorAll('[data-pdf]')].forEach((slot,i)=>{slot.textContent=names[i]?scenePdfLabel(names[i]):'';});
}

let leavingTimer=0;

/** A cena da opção I (#101): integral, miniatura, região acesa e a troca suave das Boas-vindas. @param {import('./setup-flow.mjs').SetupState} state @param {SetupFacts} facts @param {SetupInstall} install */
function paintScene(state,facts,install){
 const scene=$('#setup-scene');
 if(!scene)return;
 const next=sceneOf(state,facts,install);
 const previous=scene.dataset.scene||'';
 if(previous==='welcome'&&next.mode==='app'){
  clearTimeout(leavingTimer);
  scene.setAttribute('data-leaving','');
  leavingTimer=window.setTimeout(()=>scene.removeAttribute('data-leaving'),1000);
 }else if(next.mode==='welcome'){
  clearTimeout(leavingTimer);
  scene.removeAttribute('data-leaving');
 }
 scene.dataset.scene=next.mode;
 if(next.region)scene.dataset.focus=next.region;else delete scene.dataset.focus;
 scene.dataset.tone=next.tone;
 paintSceneTab(scene,state);
 paintScenePdfs(scene,facts);
 const ring=scene.querySelector('.scene-ring');
 if(!ring)return;
 if(!next.region){
  ring.setAttribute('width','0');
  ring.setAttribute('height','0');
  return;
 }
 const box=ringFor(next.region);
 ring.setAttribute('x',String(box.x));
 ring.setAttribute('y',String(box.y));
 ring.setAttribute('width',String(box.w));
 ring.setAttribute('height',String(box.h));
}

/** Os cartões do passo "O que você vai usar?" (#326). @param {import('./setup-flow.mjs').SetupState} state */
function paintTools(state){
 for(const card of document.querySelectorAll('#setup-tools [data-tool]'))card.setAttribute('aria-checked',String(state.tools?.[/** @type {HTMLElement} */(card).dataset.tool||'']!==false));
}

/** @param {import('./setup-flow.mjs').SetupState} state */
function paintFoot(state){
 const id=stepId(state);
 $('#setup-back').hidden=state.step===0;
 $('#setup-dots').hidden=id!=='tour';
 $('#setup-skip-tour').hidden=id!=='tour';
 const hint=hintKey(state);
 setText($('#setup-hint'),hint?t(hint):'');
 const next=/** @type {HTMLButtonElement} */($('#setup-next'));
 next.disabled=setupBlocked(state);
 setText(next,t(primaryKey(state)));
  /* Enquanto "Instalar o OpenCode" ou "Chamar o tutor" está na tela, ele é o
     caminho principal: o "Pular por agora" do rodapé fica secundário (um só
     botão forte por passo; auditoria rodada 5, D1). Com o tutor ligado o
     painel some (`hidden`), e o "Continuar" do rodapé volta a ser o único. */
  const mainOffered=id==='tutor'&&!state.online&&!!document.querySelector('#setup-tutor-actions #install-opencode, #setup-tutor-actions #connect');
  next.classList.toggle('primary',!mainOffered);
  next.classList.toggle('setup-quiet',mainOffered);
}

/**
 * Pinta a tela inteira para o estado de agora.
 * @param {import('./setup-flow.mjs').SetupState} state
 * @param {SetupFacts} facts
 * @param {SetupActions} actions
 * @param {SetupInstall} [install]
 */
export function paintSetup(state,facts,actions,install={state:'idle'}){
 const id=stepId(state);
 /* Só os painéis: o `#setup-card` também leva `data-step` (para o CSS) e não
    pode entrar aqui, senão some a cada troca de passo (bug da #64 pego no first-run-ui). */
 for(const step of document.querySelectorAll('#setup .setup-step[data-step]'))/** @type {HTMLElement} */(step).hidden=/** @type {HTMLElement} */(step).dataset.step!==id;
 $('#setup-card').dataset.step=id;
 $('#setup').toggleAttribute('data-dragging',state.alert&&id==='folder');
 $('#setup-card').setAttribute('aria-label',t(`setup.step.${id}`));
 const speech=speechOf(state);
 setText($('#setup-speech'),speech.key?t(speech.key,speech.args):'');
 paintTrail(state);
 /* Passeio, pasta e Pronto se pintam mesmo escondidos: trocar o idioma em
    outro passo deixava o texto antigo neles (o language-ui achou "Open the
    material" em português). O tutor monta botões e fica só no passo dele. */
 paintTour(state);
 paintFolder(state,facts);
 paintScene(state,facts,install);
 if(id==='tutor')paintTutor(state,facts,actions,install);
 paintReady(state,facts,actions);
 paintTools(state);
 paintFoot(state);
 /* Boas-vindas: o cartão do passo já é o seletor de idioma; o do topo, que
    fica nos outros passos para trocar a língua a qualquer hora, some aqui
    para o idioma não aparecer duas vezes na mesma tela (#793). */
 const barLanguage=$('#first-run-language');
 if(barLanguage)barLanguage.hidden=id==='welcome';
 const barSep=document.querySelector('.setup-bar-sep');
 if(barSep)barSep.hidden=id==='welcome';
 for(const button of document.querySelectorAll('#first-run-language [data-language]'))button.setAttribute('aria-pressed',String(/** @type {HTMLElement} */(button).dataset.language===currentLanguage()));
 for(const button of document.querySelectorAll('#setup-language [data-language]'))button.setAttribute('aria-checked',String(/** @type {HTMLElement} */(button).dataset.language===currentLanguage()));
}

/* No compacto a coluna da cena mora dentro do cartão, abaixo do texto do
   passo (rodada 4, letra F): fora dali ela disputava a faixa de cima com o
   cartão e sobrava ilegível a 900px, com o miolo do cartão vazio embaixo da
   frase. No largo ela volta para o palco, à esquerda do cartão (#793). A
   coluna não tem controles nem ouvintes — só a cena, a fala e a nota. */
/** @param {boolean} compact */
export function placeSceneColumn(compact){
 const column=document.querySelector('.setup-scene-column');
 const card=$('#setup-card');
 if(!column||!card)return;
 if(compact){
  if(column.parentElement!==card)card.insertBefore(column,card.querySelector('.setup-foot'));
 }else if(column.parentElement!==$('#setup-stage')){
  $('#setup-stage').insertBefore(column,card);
 }
}

/** O primeiro campo do passo para o foco (o nome; senão o botão principal). @param {import('./setup-flow.mjs').SetupState} state */
export function focusTarget(state){
 return stepId(state)==='name'?$('#first-run-name'):$('#setup-next');
}
