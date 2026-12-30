// @ts-check
import {$,S,applyEngineData,updateContextSummary} from './state.mjs';
import tutorHeaderCore from './generated/tutorheader.core.js';
import {t,text as translate,formatDate} from './ui-text.mjs';
import {STORED_DEFAULT_FREE_TITLE,displayFreeTitle} from './study/free-names.mjs';
import {sessionEngine} from './engine-facts.mjs';
import {readableMath} from './readable-math.mjs';

/* Rótulos de sessão do cabeçalho e da lista (#722: saíram de state.mjs,
   que reexporta o bloco). O import de volta de state.mjs só é lido dentro
   das funções, então o ciclo não pesa (como context-meter). */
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
/* A primeira linha da pergunta, cortada numa palavra inteira. */
function firstAsk(preview){
 const line=String(preview||'').trim().split('\n')[0].replace(/\s+/g,' ').trim();
 return line.length<=60?line:`${line.slice(0,60).replace(/\s+\S*$/,'')}…`;
}
/* O nome que o aluno deu na janela Sessões vale em todo lugar. O host o guarda pelo
   arquivo da conversa; aqui o caminho vira a mesma chave. */
/** @type {Record<string,string>} */
let givenNames={};
const nameKey=path=>String(path||'').replace(/^.*[\\/]conversations[\\/]([^\\/]+\.json)$/,'conversations/$1');
export async function refreshGivenNames(){
 if(typeof window.desk?.sessionNames!=='function')return;
 const names=await window.desk.sessionNames().catch(()=>null);
 if(!names||typeof names!=='object'||JSON.stringify(names)===JSON.stringify(givenNames))return;
 givenNames=names;
 paintSessionTitle();
}
export function sessionNameParts(session){
 const given=session?.path&&givenNames[nameKey(session.path)];
 if(given)return {name:readableMath(displayFreeTitle(given)),subject:true,when:''};
 const bare=sessionTitleOf(session);
 const found=DATE_PREFIX.exec(bare);
 const when=found?sessionWhen(session,found[1]):'';
 /* O rótulo do host já limpa o bloco interno do preview (`desk/lib.cjs`
    passa o preview pelo corte do núcleo antes de montar a nota). Aqui só se
    separam data e assunto; `displayUserText` não entra porque vale para todo
    texto do aluno e cortaria um "[Desk context]" no meio da fala. */
 const stored=bare.replace(DATE_PREFIX,'').trim().replace(/\s+/g,' ').trim();
 /* A sessão Livre nasce com um título igual para todas: enquanto o aluno não dá
    um nome, vale o assunto da primeira pergunta. */
 const subject=stored===STORED_DEFAULT_FREE_TITLE?firstAsk(session?.preview):stored;
 /* Sem data e sem assunto o título já é "Sessão"; ele próprio vira o assunto. */
 if(!subject&&stored)return {name:displayFreeTitle(stored),subject:false,when};
 const shown=subject===STORED_CONFERIR_LABEL?t('conferir.sessionLabel'):readableMath(subject);
 const text=translate(tutorHeaderCore.sessionName(shown||(when?'':t('session.untitled')),when));
 return {name:text,subject:!!subject,when};
}
export function sessionNameOf(session){return sessionNameParts(session).name;}
export function paintSessionTitle(){
 const title=$('#session-title');if(!title)return;
 const current=S.sessions.find(s=>s.path===S.currentSession);
 const text=sessionNameOf(current);
 title.dataset.session=S.currentSession||'';
 title.dataset.engine=current?.engine||S.engine;
 const span=title.querySelector('.session-title-text');
 if(span)span.textContent=text;
 updateContextSummary();
 title.setAttribute('aria-label',t('session.aria',{name:text}));
 window.dispatchEvent(new Event('desk-sessions-painted'));
}
/* Sessão nova nasce sem assunto, e o host só o tira da primeira mensagem. Sem
   isto, o topo e a barra lateral ficavam em "Sessão de <data>" até reconectar,
   enquanto a lista já mostrava a pergunta. */
export async function refreshSessionName(){
 const path=S.currentSession,course=S.currentCourseId;
 const nameless=()=>S.sessions.find(s=>s.path===path&&!sessionNameParts(s).subject);
 if(!nameless()||typeof window.desk?.conversations!=='function')return;
 const rows=await window.desk.conversations().catch(()=>null);
 const row=Array.isArray(rows)?rows.find(r=>(r.id||r.path)===path):null;
 const label=String(row?.title||row?.label||''),preview=String(row?.preview||''),session=course===S.currentCourseId&&nameless();
 if(!session||!label||!sessionNameParts({label,preview}).subject)return;
 session.label=label;session.preview=preview;
 paintSessionTitle();
}
/* A lista da Livre chega sem a pergunta de cada sessão: sem ela, todas teriam o
   mesmo nome. */
async function nameFreeSessions(){
 const course=S.currentCourseId,bare=()=>S.sessions.filter(s=>s.label===STORED_DEFAULT_FREE_TITLE&&!s.preview);
 if(!bare().length||typeof window.desk?.conversations!=='function')return;
 const rows=await window.desk.conversations().catch(()=>null);
 if(!Array.isArray(rows)||course!==S.currentCourseId)return;
 let named=false;
 for(const session of bare()){
  const preview=String(rows.find(r=>(r.id||r.path)===session.path)?.preview||'');
  if(preview){session.preview=preview;named=true;}
 }
 if(named)paintSessionTitle();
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
 void refreshGivenNames();
 void nameFreeSessions();
}
