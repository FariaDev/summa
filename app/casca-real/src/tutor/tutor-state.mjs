// @ts-check
import {$,S,connect,cancelConnect,applyEngineData} from '../state.mjs';
import {build,preserveFocus} from '../view-host.mjs';
import tutorStateCore from '../generated/tutorstate.core.js';
import {parseMessage} from '../i18n.mjs';
import {reasonText} from './tutor-reason-text.mjs';
import {visibleRecord,resumeStudy,forgetResume,leaveResume} from '../resume.mjs';
import {thinkingMarkMarkup} from '../thinking-mark.mjs';
import {t,text,currentLanguage,LANGUAGE_EVENT} from '../ui-text.mjs';
import {engineReady,otherEngineDetected} from '../engine-facts.mjs';
import {composerField} from '../composer/composer-field.mjs';

/* Estados do tutor na coluna (ticket #17): desligado (com ou sem "onde parei"),
   ligando e sem resposta. A árvore sai do núcleo (`core/tutorstate.bend`); aqui
   ficam o DOM vivo (`#tutor-state`, entre as mensagens e a linha de atividade),
   os fatos (`S.link`, o registro de retomada) e as ações. O host só conecta o
   que o núcleo decidiu — o estado e o motivo vêm de `S.link`, que o `connect()`
   e a saúde alimentam. */
/** @type {Record<string, Function>} */
let host={newSession:()=>{},openLog:()=>{},openAbout:()=>{},openOpenCodeSetup:()=>{}};
let painted='';
/* Até o boot decidir se liga o tutor, a coluna não diz "desligado": o convite
   piscaria antes do "Chamando o tutor" em toda abertura. */
let ready=false;

const handlers=()=>({
 Connect:async()=>{
  /* Sem o motor da sessão, "Chamar de novo" não repete a mesma falha: abre a
     sessão nova no motor que a Mesa encontrar agora (#93). Com o motor
     presente, continua sendo só a nova tentativa de conexão. */
  try{applyEngineData(await window.desk.getConfig());}catch{/* sem config novo, decide com o que já sabe */}
  const facts={engine:S.engine,detectedOpenCode:S.detected?.opencode};
  /* Sem motor nenhum, a chamada segue e mostra o erro; trocar de sessão só
     quando há outro motor para onde ir (#93). */
  if(!engineReady(facts)&&otherEngineDetected(facts)){host.newSession();return;}
  connect().catch(()=>{});
 },
 Cancel:()=>{cancelConnect().catch(()=>{});},
 Resume:()=>{resumeStudy().catch(()=>{});},
 NewSession:()=>{leaveResume();host.newSession();},
 Forget:()=>{forgetResume().catch(()=>{});},
 OpenLog:()=>host.openLog(),
 /* OpenCode ausente: a ação tem este nome desde que a instalação morava nas
    novidades; hoje elas são uma apresentação, sem o instalador. */
 OpenReleaseNotes:()=>host.openOpenCodeSetup(),
 OpenTutorSettings:()=>window.dispatchEvent(new CustomEvent('desk-open-settings',{detail:{section:'tutor'}})),
 /* Começar sem plano pago (#44): evento, não import, para o tutor-state não depender do diálogo. */
 UseFreeModels:()=>window.dispatchEvent(new Event('desk-open-free-models')),
 OpenAbout:()=>host.openAbout()
});

/* O campo da mensagem diz o que acontece se a pessoa escrever agora (#27). Na
   primeira abertura (#64) a caixa fica atrás da tela cheia, `inert`. */
function paintComposerHint(){
 const prompt=composerField();if(!prompt)return;
 /* Livre vazia: a caixa é a tela, e a chamada diz o que cabe nela. */
 const state=String(S.link?.state||''),blank=document.body.classList.contains('free-blank')&&!$('#messages>.message')&&!['connecting','error'].includes(state);
 const hint=blank?t('free.empty.hint'):text(tutorStateCore.composerHint(state));
 if(prompt.placeholder!==hint)prompt.placeholder=hint;
}

function paintTutorState(){
 const mount=$('#tutor-state');if(!mount)return;
 /* Conversa antiga: o aviso de leitura e o botão de sessão nova são o único
    caminho; o estado de tutor desligado competiria com ele (#release OpenCode). */
 if(!ready||S.legacySession){mount.hidden=true;return;}
 paintComposerHint();
 const record=visibleRecord();
 const link=S.link||{};
 const reason=parseMessage(String(link.reason??''))?String(link.reason):reasonText(link.reason);
 /* O idioma entra na chave: a troca refaz a coluna com os mesmos fatos (#41).
    A apresentação do tutor da primeira abertura mora no passo "Tutor" da tela
    cheia desde a #64 (`setup-view.mjs`), não mais nesta coluna. */
 const key=JSON.stringify([currentLanguage(),link.state||'',reason,record?[record.exercise,record.stopped,record.next]:null]);
 if(key===painted)return;
 painted=key;
 const tree=tutorStateCore.stateView(String(link.state||''),reason,!!record,record?.exercise||'',record?.stopped||'',record?.next||'');
 const built=build(tree,handlers());
 const focused=mount.contains(document.activeElement);
 for(const name of mount.getAttributeNames())if(!built.hasAttribute(name))mount.removeAttribute(name);
 for(const attr of built.attributes)mount.setAttribute(attr.name,attr.value);
 preserveFocus(mount,()=>mount.replaceChildren(...built.childNodes));
 /* Sessão principal vazia com o tutor ligado (#784): o núcleo devolve o bloco
    escondido (noneView) e a coluna ficava em branco. O host põe aqui o mesmo
    convite centrado do chat lateral (.chat-empty partilha a regra do
    .sidechat-empty); o CSS só o mostra com #messages vazio, então a primeira
    mensagem o esconde sem repintura. */
 if(mount.dataset.state==='connecting'){
  const line=mount.querySelector('.ts-lead');
  if(line){line.innerHTML=thinkingMarkMarkup();line.append(`${t('tutor.link.connecting')}…`);line.classList.add('work-mark');/** @type {HTMLElement} */ (line).dataset.lamp='thinking';}
 }
 if(mount.dataset.state==='none'){
  mount.hidden=false;
  const invite=document.createElement('p');
  invite.className='chat-empty';
  invite.textContent=t('chat.empty');
  mount.append(invite);
 }
 /* Quem estava num botão que saiu da árvore (Chamar → Cancelar) fica com o
    foco no primeiro botão do estado novo, não no corpo da página. */
 if(focused&&!mount.contains(document.activeElement))mount.querySelector('button')?.focus();
 requestAnimationFrame(revealState);
 /* O modo de rolagem da coluna (`syncChatScrollMode`) é medido depois do
    layout: uma segunda passada cobre a troca de modo logo em seguida. */
 setTimeout(revealState,300);
}

/* Altura curta ou calculadora aberta: o `#chat` vira o scroller e o composer
   fica colado embaixo (sticky), cobrindo o fim do conteúdo. O bloco de estado
   é o que a pessoa precisa para continuar (Chamar, Cancelar, Retomar): ele tem
   de ficar acima da caixa, não escondido atrás dela. */
function revealState(){
 const mount=$('#tutor-state'),chat=$('#chat');
 /* #784: no estado `none` o bloco é só o convite da conversa vazia — nada a
    revelar acima da caixa, e rolar a coluna aqui brigava com o fim da
    conversa longa (context-low-window). */
 if(!mount||!chat||mount.hidden||mount.dataset.state==='none')return;
 if(chat.scrollHeight>chat.clientHeight+1)chat.scrollTop=chat.scrollHeight;
}

/* O boot já decidiu (ligou, ou não achou o motor): a coluna passa a dizer o estado. */
export function showTutorState(){
 ready=true;
 paintTutorState();
}

export function initTutorState(hooks){
 host={...host,...hooks};
 window.addEventListener('desk-tutor-link',paintTutorState);
 window.addEventListener('desk-resume-changed',paintTutorState);
 window.addEventListener('desk-free-blank',paintComposerHint);
 /* A primeira mensagem da Livre troca a chamada pela de sempre. */
 const messages=$('#messages');
 if(messages)new MutationObserver(paintComposerHint).observe(messages,{childList:true});
 window.addEventListener(LANGUAGE_EVENT,paintTutorState);
 /* Janela menor ou calculadora aberta mudam a altura da coluna sem repintar o
    bloco: o observador o mantém acima da caixa de mensagem. */
 const chat=$('#chat');
 if(chat&&typeof ResizeObserver==='function'){
  let last=0;
  new ResizeObserver(()=>{
   const height=chat.clientHeight;
   if(height===last)return;
   last=height;revealState();
  }).observe(chat);
  }
 paintTutorState();
}
