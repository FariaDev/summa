// @ts-check
import {$,S,applyEngineData,updateContextSummary} from './state.mjs';
import tutorHeaderCore from './generated/tutorheader.core.js';
import {t,text as translate,formatDate} from './ui-text.mjs';
import {displayFreeTitle} from './study/free-names.mjs';
import {sessionEngine} from './engine-facts.mjs';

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
