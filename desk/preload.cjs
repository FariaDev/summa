// @ts-check
const {contextBridge,ipcRenderer,webUtils,webFrame}=require('electron');
const MAX_NOTIFY=200,MAX_KEYMAP=40,MAX_KEY=40,MAX_ACCEL=40;
/* Mídia do histórico (#121): o renderer manda só o id opaco do marcador. */
const HISTORY_MEDIA_ID=/^hm-[0-9a-f]{32}$/;
/* Tetos do estado da atividade (mesmos do store): values 16 KiB + attempt
   4 KiB, envelope completo ≤ 21 KiB. O preload corta cedo; o main revalida. */
const MAX_ACTIVITY_VALUES=16384,MAX_ACTIVITY_ATTEMPT=4096,MAX_ACTIVITY_ENVELOPE=21504;
/* Tetos da aba Livre (mesmos do núcleo `core/freeworkspaces.bend`): o preload
   corta cedo; o main revalida e quem decide é o store. */
const MAX_FREE_TITLE=120,MAX_FREE_NAME=240,MAX_FREE_MARKDOWN=262144;

/* O preload (sandbox) não carrega `i18n.mjs`: a mensagem marcada é montada à mão (MARK + chave), no mesmo formato de `core/msg.bend`. */
const uiMsg=key=>'\uE000'+key;
function fail(message){throw Error(message);}
function asPlain(value,message){if(value==null)return {};if(typeof value!=='object'||Array.isArray(value))fail(message);return value;}
/* Modelo e opções do PDF viajam com a prévia e o salvar; o main valida de novo. */
function modelFields(raw){
 const out={};
 if(raw.model!==undefined)out.model=asString(raw.model,uiMsg('err.preload.model'),40);
 if(raw.options!==undefined){const options=asPlain(raw.options,uiMsg('err.preload.options'));if(JSON.stringify(options).length>2000)fail(uiMsg('err.preload.options'));out.options=JSON.parse(JSON.stringify(options));}
 return out;
}
function asString(value,message,max){if(typeof value!=='string')fail(message);if(value.length>max)fail(message);return value;}
function activityArgs(value,{hash=false,state=false}={}){
 const raw=asPlain(value,uiMsg('err.preload.activity'));
 const id=asString(raw.id,uiMsg('err.preload.activity'),64);
 if(!/^act-[a-z0-9][a-z0-9-]{2,63}$/.test(id)||!Number.isInteger(raw.version)||raw.version<1)fail(uiMsg('err.preload.activity'));
 const out={id,version:raw.version,scopeRef:asString(raw.scopeRef,uiMsg('err.preload.sessionChanged'),80)};
 if(hash)out.hash=asString(raw.hash,uiMsg('err.preload.version'),80);
 if(state)out.state=activityStateArg(raw.state);
 return out;
}
/** Estado de peça (valores + tentativa) nos tetos do store; o Abrir no quadro usa o mesmo corte. */
function activityStateArg(value){
 if(value===null||typeof value!=='object'||Array.isArray(value))fail(uiMsg('err.preload.activityState'));
 const envelope=JSON.stringify(value);
 if(!envelope||new TextEncoder().encode(envelope).length>MAX_ACTIVITY_ENVELOPE)fail(uiMsg('err.preload.activityStateTooBig'));
 /** @type {Array<[string,number]>} */
 const limits=[['values',MAX_ACTIVITY_VALUES],['attempt',MAX_ACTIVITY_ATTEMPT]];
 for(const [key,max] of limits){
  const part=value[key];
  if(part===undefined||part===null)continue;
  const text=JSON.stringify(part);
  if(!text||new TextEncoder().encode(text).length>max)fail(uiMsg('err.preload.activityStateTooBig'));
 }
 return value;
}
/* H4: publicar o rascunho da prévia no fim do turno. O main confere o escopo e
   resolve o id; o preload só corta forma e tamanho. */
function previewArgs(value){
 const raw=asPlain(value,uiMsg('err.preload.preview'));
 const previaId=asString(raw.previaId,uiMsg('err.preload.preview'),80);
 if(!/^prv-[a-z0-9]{8,24}$/.test(previaId))fail(uiMsg('err.preload.preview'));
 return {previaId,scopeRef:asString(raw.scopeRef,uiMsg('err.preload.sessionChanged'),80)};
}

/* ---------- chat lateral: validação do preload ----------
   O preload corta cedo o que é obviamente inválido (id, refs, tamanho do texto/
   rascunho); o main revalida e decide escopo/limites de domínio. */
const MAX_SIDE_TEXT=200000,MAX_SIDE_REFS=2,MAX_SIDE_PATH=4096;
const SIDE_ID=/^sc-[0-9a-f-]{1,80}$/;
function sidechatId(value,message){
 const id=asString(value,message,80);
 if(!SIDE_ID.test(id))fail(message);
 return id;
}
function sidechatRefs(raw){
 if(raw==null)return [];
 if(!Array.isArray(raw)||raw.length>MAX_SIDE_REFS)fail(uiMsg('err.preload.references'));
 return raw.map(item=>{
  const ref=asPlain(item,uiMsg('err.preload.reference'));
  const path=asString(ref.path||'',uiMsg('err.preload.reference'),MAX_SIDE_PATH);
  if(!path)fail(uiMsg('err.preload.reference'));
  const page=ref.page==null?1:Number(ref.page);
  if(!Number.isFinite(page)||page<1)fail(uiMsg('err.preload.reference'));
  return {path,page:Math.trunc(page)};
 });
}
function sidechatArgs(value,{refs=false,fresh=false}={}){
 const raw=asPlain(value,uiMsg('err.preload.request'));
 const out={id:sidechatId(raw.id,uiMsg('err.preload.sideChat'))};
 if(refs)out.refs=sidechatRefs(raw.refs);
 if(fresh&&raw.fresh!==undefined){if(typeof raw.fresh!=='boolean')fail(uiMsg('err.preload.request'));out.fresh=raw.fresh;}
 return out;
}
/* `sidechatOpen` não tem id: ele abre/retoma o chat da conversa principal. */
function sidechatOpenArgs(value){
 const raw=asPlain(value,uiMsg('err.preload.request'));
 const out={refs:sidechatRefs(raw.refs)};
 if(raw.fresh!==undefined){if(typeof raw.fresh!=='boolean')fail(uiMsg('err.preload.request'));out.fresh=raw.fresh;}
 return out;
}
function sidechatModel(raw){
 const model=asPlain(raw,uiMsg('err.preload.model'));
 return {provider:asString(model.provider||'',uiMsg('err.preload.model'),80),id:asString(model.id||'',uiMsg('err.preload.model'),200)};
}
/* Anexos da bandeja do lateral: imagens (data URL; o main mede e encolhe) e cadernos
   `{caminho, pagina, nome}` (o main só aceita os que a Mesa já conhece). */
const MAX_SIDE_ATTACH=4,MAX_SIDE_IMAGE=40000000;
function sidechatAttachments(raw){
 const out={};
 if(raw.images!==undefined){
  if(!Array.isArray(raw.images)||raw.images.length>MAX_SIDE_ATTACH)fail(uiMsg('err.preload.images'));
  out.images=raw.images.map(item=>({dataUrl:asString(asPlain(item,uiMsg('err.preload.image')).dataUrl,uiMsg('err.preload.image'),MAX_SIDE_IMAGE)}));
 }
 if(raw.notebooks!==undefined){
  if(!Array.isArray(raw.notebooks)||raw.notebooks.length>MAX_SIDE_ATTACH)fail(uiMsg('err.preload.notebooks'));
  out.notebooks=raw.notebooks.map(item=>{
   const book=asPlain(item,uiMsg('err.preload.notebook'));
   const pagina=Number(book.pagina);
   if(!Number.isInteger(pagina)||pagina<1)fail(uiMsg('err.preload.notebook'));
   /* O trecho (`recorte`) passa como veio; o main confere as medidas (notebook-note.cjs). */
   const excerpt=book.recorte===undefined?{}:{recorte:asPlain(book.recorte,uiMsg('err.preload.notebook'))};
   return {caminho:asString(book.caminho,uiMsg('err.preload.notebook'),MAX_SIDE_PATH),pagina,nome:asString(book.nome??'',uiMsg('err.preload.notebook'),200),...excerpt};
  });
 }
 return out;
}
/* Texto vazio só passa com imagem na bandeja (#109): o envio leva a frase padrão. */
function sidechatText(value,message,withImages=false){
 const text=asString(value,message,MAX_SIDE_TEXT);
 if(!text.trim()&&!withImages)fail(message);
 return text;
}
/* ---------- IPC: mensagem limpa e um aviso por erro ---------- */
/* O Electron embrulha toda rejeição de `invoke` em
   `Error invoking remote method '<canal>': Error: <mensagem>`. O renderer só
   quer a mensagem original; a limpeza aqui vale para toda a ponte. */
const INVOKE_PREFIX=/^Error invoking remote method '[^']*':\s*(?:Error:\s*)?/;
/* O nome serializado de um erro customizado não pode esconder a marca que o renderer traduz. */
const TOKEN_ERROR_PREFIX=/^[A-Z]\w*Error:\s*(?=\uE000)/;
function cleanIpcError(error){
 const raw=String(error&&error.message!==undefined?error.message:error||'');
 const message=raw.replace(INVOKE_PREFIX,'').trim().replace(TOKEN_ERROR_PREFIX,'')||uiMsg('err.operation.failed');
 const clean=Error(message);
 if(error&&typeof error==='object'&&typeof error.name==='string'&&error.name!=='Error')clean.name=error.name;
 return clean;
}

/* `desk_error` × rejeição do `invoke` são o MESMO erro quando o Pi cai no meio
   de uma conexão/ping: sem dedupe o usuário vê dois avisos iguais. Guardamos a
   rejeição dos canais de conexão (o renderer ajusta o estado no catch e a coluna
   do tutor diz o motivo) e seguramos o evento por um instante; se a rejeição
   chegar, o evento não é repassado. Evento sem rejeição (queda no meio do stream, por
   exemplo) segue normalmente. */
const CONNECTION_CHANNELS=new Set(['pi-connect','pi-health']);
const EVENT_HOLD_MS=150,REJECTION_WINDOW_MS=3000;
const eventHandlers=new Set(),heldErrors=[],recentRejections=[],connectionInFlight=new Map();
function markInFlight(channel,delta){
 const count=(connectionInFlight.get(channel)||0)+delta;
 if(count>0)connectionInFlight.set(channel,count);else connectionInFlight.delete(channel);
}
function connectionPending(){for(const count of connectionInFlight.values())if(count>0)return true;return false;}
function emitEvent(data){for(const fn of eventHandlers){try{fn(data);}catch{}}}
function claimRejection(message){
 for(let i=recentRejections.length-1;i>=0;i--){
  const item=recentRejections[i];
  if(item.used||item.message!==message)continue;
  if(Date.now()-item.at>REJECTION_WINDOW_MS)continue;
  item.used=true;
  return true;
 }
 return false;
}
function noteConnectionFailure(message){
 /* Uma falha nova com a mesma mensagem supera as anteriores: o evento que
    chegar pertence à falha mais recente (as antigas já tiveram sua chance). */
 for(const item of recentRejections)if(!item.used&&item.message===message)item.used=true;
 const item={message,at:Date.now(),used:false};
 recentRejections.push(item);while(recentRejections.length>8)recentRejections.shift();
 for(const entry of heldErrors){
  if(entry.dropped||entry.data.message!==message)continue;
  entry.dropped=true;clearTimeout(entry.timer);
  item.used=true;
 }
}
function invoke(channel,...args){
 const track=CONNECTION_CHANNELS.has(channel);
 if(track)markInFlight(channel,1);
 return ipcRenderer.invoke(channel,...args).catch(error=>{
  const clean=cleanIpcError(error);
  if(track)noteConnectionFailure(clean.message);
  throw clean;
 }).finally(()=>{if(track)markInFlight(channel,-1);});
}
function deliverEvent(data){
 if(!(data&&data.type==='desk_error'&&typeof data.message==='string'&&data.message)){emitEvent(data);return;}
 if(claimRejection(data.message))return;
 /* Só segura o evento enquanto uma conexão/ping está em voo: se ela rejeitar
    com a mesma mensagem, o toast dela já cobre o erro e o evento não passa. */
 if(!connectionPending()){emitEvent(data);return;}
 const entry={data,dropped:false,timer:setTimeout(()=>{
  const at=heldErrors.indexOf(entry);if(at>=0)heldErrors.splice(at,1);
  if(!entry.dropped)emitEvent(entry.data);
 },EVENT_HOLD_MS)};
 heldErrors.push(entry);
}
ipcRenderer.on('pi-event',(_e,data)=>deliverEvent(data));

/* ---------- atalhos editáveis ---------- */

/* O listener é registrado aqui, antes de qualquer script da página: a busca e a
   paleta também escutam keydown em captura, mas registram depois (a ordem dos
   imports dinâmicos não é garantida), então este é o primeiro a ver a tecla. O
   remap não toca nos handlers existentes: engole o combo novo e reenvia o padrão
   como KeyboardEvent sintético, e engole o padrão antigo para o handler de origem
   não disparar. O editor de atalhos do renderer envia o padrão e o atalho atual
   de cada ação por window.desk.setKeymap. */
const keys={entries:[],capture:false,replaying:false,onCapture:null};

function normalizeInit(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const init={
  key:typeof raw.key==='string'?raw.key.slice(0,24):'',
  code:typeof raw.code==='string'?raw.code.slice(0,24):'',
  metaKey:raw.metaKey===true,
  ctrlKey:raw.ctrlKey===true,
  altKey:raw.altKey===true,
  shiftKey:raw.shiftKey===true,
 };
 if(!init.key&&!init.code)return null;
 if(!init.metaKey&&!init.ctrlKey&&!init.altKey)return null;
 return init;
}

function normalizeEntry(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const id=typeof raw.id==='string'?raw.id:'';
 if(!/^[a-z][a-z0-9-]{0,23}$/.test(id))return null;
 const current=normalizeInit(raw.current);
 if(!current)return null;
 const defaults=(Array.isArray(raw.defaults)?raw.defaults:[]).slice(0,4).map(normalizeInit).filter(Boolean);
 if(!defaults.length)return null;
 return {id,current,defaults,loose:raw.loose===true};
}

function comboOf(event){
 return {
  key:String(event.key||''),
  code:String(event.code||''),
  metaKey:!!event.metaKey,
  ctrlKey:!!event.ctrlKey,
  altKey:!!event.altKey,
  shiftKey:!!event.shiftKey,
 };
}

function sameInit(left,right,loose){
 if(!left||!right)return false;
 if(!loose&&left.shiftKey!==right.shiftKey)return false;
 if(left.metaKey!==right.metaKey||left.ctrlKey!==right.ctrlKey||left.altKey!==right.altKey)return false;
 const codes=!!left.code&&!!right.code&&left.code===right.code;
 const names=!!left.key&&!!right.key&&left.key.toLowerCase()===right.key.toLowerCase();
 return codes||names;
}

/* Combo remapeado → reenvia o padrão; combo padrão de ação remapeada → engole. */
function matchKey(combo){
 if(keys.capture)return null;
 for(const entry of keys.entries){
  if(!sameInit(combo,entry.current,entry.loose))continue;
  if(entry.defaults.some(init=>sameInit(init,entry.current,true)))return null;
  return {replay:entry.defaults[0]};
 }
 for(const entry of keys.entries){
  if(entry.defaults.some(init=>sameInit(init,entry.current,true)))continue;
  if(entry.defaults.some(init=>sameInit(combo,init,entry.loose)))return {replay:null};
 }
 return null;
}

function dispatchKey(init,target){
 if(!init||keys.replaying)return;
 keys.replaying=true;
 try{
  const event=new KeyboardEvent('keydown',{
   key:init.key,
   code:init.code,
   metaKey:init.metaKey,
   ctrlKey:init.ctrlKey,
   altKey:init.altKey,
   shiftKey:init.shiftKey,
   bubbles:true,
   cancelable:true,
  });
  const active=document.activeElement;
  /* Alvo é o elemento focado: handlers que ignoram atalhos dentro de diálogos
     (busca, paleta) continuam valendo. */
  const node=target&&typeof target.dispatchEvent==='function'?target
   :active&&active!==document.body&&typeof active.dispatchEvent==='function'?active
    :window;
  node.dispatchEvent(event);
 }catch{}
 keys.replaying=false;
}

function onWindowKey(event){
 if(keys.replaying)return;
 if(keys.capture){
  /* Gravador aberto: a página toda fica surda e o editor recebe a tecla
     (Tab continua navegando; Esc não fecha o diálogo — o editor decide). */
  if(event.key!=='Tab')event.preventDefault();
  event.stopImmediatePropagation();
  if(typeof keys.onCapture==='function')keys.onCapture(comboOf(event));
  return;
 }
 if(event.isComposing)return;
 const hit=matchKey(comboOf(event));
 if(!hit)return;
 event.preventDefault();
 event.stopImmediatePropagation();
 if(hit.replay&&!event.repeat)dispatchKey(hit.replay,event.target);
}
window.addEventListener('keydown',onWindowKey,true);

/* Clique no menu nativo: reaproveita o reenvio para a ação continuar valendo
   mesmo com o atalho fora do padrão. */
ipcRenderer.on('mesa-key',(_e,raw)=>{const init=normalizeInit(raw);if(init)dispatchKey(init,null);});

/* A API do renderer (`window.desk`). O tipo dela sai daqui para `types/desk-window.d.ts` (#43 fase 3). */
const deskApi={
 /* Tamanho da interface (Acessibilidade): zoom desta janela, só de 0,9 a 1,5. */
 setUiScale:f=>{const n=Number(f);if(n>=0.9&&n<=1.5&&webFrame.getZoomFactor()!==n)webFrame.setZoomFactor(n);},
 backupStatus:()=>invoke('backup-status'),backupList:()=>invoke('backup-list'),backupPickFolder:()=>invoke('backup-pick-folder'),
 backupConfig:p=>invoke('backup-config',asPlain(p,uiMsg('err.preload.config'))),
 backupRun:p=>invoke('backup-run',p),backupVerify:id=>invoke('backup-verify',{snapshotId:id}),
 backupRestorePreview:id=>invoke('backup-restore-preview',{snapshotId:id}),backupRestoreApply:(id,options)=>invoke('backup-restore-apply',{planId:id,materials:options?.materials,restoreConfig:options?.restoreConfig===true}),backupRestoreCancel:id=>invoke('backup-restore-cancel',{planId:id}),
 backupActiveCourse:()=>invoke('backup-active-course'),backupGitPush:()=>invoke('backup-git-push'),
 sharePickFile:()=>invoke('share-pick-file'),shareExportCourse:p=>invoke('share-export-course',p),shareImportPreview:p=>invoke('share-import-preview',p),shareImportCourse:p=>invoke('share-import-course',p),backupOpenFolder:p=>invoke('backup-open-folder',p),
 studySearch:p=>invoke('study-search',asPlain(p,uiMsg('err.preload.search'))),
 studySearchCatalog:()=>invoke('study-search-catalog'),
 studySearchResolve:p=>invoke('study-search-resolve',{id:asString(asPlain(p,uiMsg('err.preload.result')).id,uiMsg('err.preload.result'),200)}),
 studySearchOpen:p=>invoke('study-search-open',{id:asString(asPlain(p,uiMsg('err.preload.result')).id,uiMsg('err.preload.result'),200)}),
 studyNotesRead:()=>invoke('study-notes-read'),
 courseNotesList:courseId=>invoke('course-notes-list',{courseId}),
 courseNotesRead:request=>invoke('course-notes-read',request),
 courseNotesWrite:request=>invoke('course-notes-write',request),
 courseNotesReveal:request=>invoke('course-notes-reveal',request),
 courseNotesObsidian:()=>invoke('course-notes-obsidian'),
 studyNotesSave:p=>invoke('study-notes-save',asPlain(p,uiMsg('err.preload.annotation'))),
 studyReviewToday:()=>invoke('study-review-today'),
 studyReviewGrade:p=>invoke('study-review-grade',asPlain(p,uiMsg('err.preload.review'))),
 studyReviewKind:p=>invoke('study-review-kind',asPlain(p,uiMsg('err.preload.review'))),
 studyStatsSummary:p=>invoke('study-stats-summary',asPlain(p,uiMsg('err.preload.period'))),
 studyStatsControl:p=>invoke('study-stats-control',asPlain(p,uiMsg('err.preload.session'))),
 studyStatsReset:p=>invoke('study-stats-reset',asPlain(p,uiMsg('err.preload.request'))),
 openDroppedPDF:(file,panelIndex=0)=>{
  const droppedPath=webUtils.getPathForFile(file);
  if(!droppedPath)fail(uiMsg('err.drop.pdfOnly'));
  if(!Number.isInteger(panelIndex)||panelIndex<0||panelIndex>1)fail(uiMsg('err.preload.reader'));
  return invoke('open-dropped-pdf',{path:droppedPath,panelIndex});
 },
 /* PDF solto no chat: vira caminho aqui, sem copiar o arquivo; o main confere o
    cabeçalho, conta as páginas e autoriza o caminho para o tutor ler. */
 attachChatPDF:file=>{
  const droppedPath=webUtils.getPathForFile(file);
  if(!droppedPath)fail(uiMsg('err.chatpdf.notFile'));
  return invoke('chat-attach-pdf',droppedPath);
 },
 /* Primeira abertura (ticket #21): o `File` do arrasto só vira caminho aqui
    (`webUtils`); o host classifica (pasta ou PDFs) e nada é lido nem copiado.
    #636: o arrasto viaja como `{paths}` montado aqui; a pasta do seletor nem
    passa pelo renderer — o main abre o diálogo e classifica
    (`first-run-resolve-picked-folder`). */
 firstRunDefaults:()=>invoke('first-run-defaults'),
 firstRunPrepare:folder=>invoke('first-run-prepare',asString(folder,uiMsg('err.preload.folder'),4096)),
 firstRunPickDataFolder:()=>invoke('first-run-pick-data-folder'),
 firstRunResolveDrop:files=>{
  const paths=Array.from(files||[]).slice(0,200).map(file=>{try{return webUtils.getPathForFile(file);}catch{return '';}}).filter(Boolean);
  if(!paths.length)fail(uiMsg('err.drop.local'));
  return invoke('first-run-resolve-drop',{paths});
 },
 firstRunResolvePickedFolder:()=>invoke('first-run-resolve-picked-folder'),
 revealCourseFolder:()=>invoke('course-reveal-folder'),
  courseLibrary:()=>invoke('course-library'),
 ambitusInkStatus:()=>invoke('ambitus-ink-status'),
 ambitusInkSet:p=>invoke('ambitus-ink-set',asPlain(p,uiMsg('err.preload.request'))),
 pdfPageLabelsGet:p=>invoke('pdf-page-labels-get',asString(p,uiMsg('err.preload.pdf'),4096)),
 pdfPageLabelsSave:p=>invoke('pdf-page-labels-save',asPlain(p,uiMsg('err.preload.pageLabels'))),
 layoutPresetsGet:()=>invoke('layout-presets-get'),
 layoutPresetsSave:p=>invoke('layout-presets-save',asPlain(p,uiMsg('err.preload.layout'))),
 reviewUndo:payload=>invoke('review-undo',asPlain(payload,uiMsg('err.preload.undo'))),
 studyNotesUndo:payload=>invoke('study-notes-undo',asPlain(payload,uiMsg('err.preload.undo'))),
 /* Idioma da interface (#41): o main passa o idioma já resolvido na abertura da janela (sem piscar em outro idioma); a troca vai por `languageSet`. */
 initialLanguage:(process.argv.find(arg=>arg.startsWith('--mesa-language='))||'').slice('--mesa-language='.length),
 /* Medição de tempo (#teto-tempo): o main passa `--summa-tempo=1` quando `SUMMA_TEMPO=1`; só então o renderer escreve as marcas no console, uma linha JSON por marca. */
 tempoEnabled:process.argv.includes('--summa-tempo=1'),
 /* Barra de título própria no Windows e no Linux (title-bar-host.cjs): o main diz na abertura se ela vale. */
 titleBarMode:(process.argv.find(arg=>arg.startsWith('--mesa-titlebar='))||'').slice('--mesa-titlebar='.length),
 titleBarOverlay:overlay=>invoke('title-bar-overlay',asPlain(overlay,uiMsg('err.preload.titleBar'))),
 titleBarMenu:at=>invoke('title-bar-menu',asPlain(at,uiMsg('err.preload.menuPosition'))),
 languageGet:()=>invoke('language-get'),
 languageRelink:()=>invoke('language-relink'),
 languageSet:request=>{
  const raw=asPlain(request,uiMsg('err.preload.language'));const out={};
  if(raw.ui!==undefined)out.ui=asString(raw.ui,uiMsg('err.preload.language'),8);
  if(raw.tutor!==undefined)out.tutor=asString(raw.tutor,uiMsg('err.preload.language'),8);
  return invoke('language-set',out);
 },
 /* Modelos grátis do OpenCode Zen (#44): a chave só passa daqui para o main (campo manual); nenhum canal devolve a chave, só a máscara. */
 opencodeStatus:()=>invoke('opencode-status'),
 opencodeOpenConsole:()=>invoke('opencode-open-console'),
 opencodeClipboardPeek:()=>invoke('opencode-clipboard-peek'),
 opencodeClipboardAccept:()=>invoke('opencode-clipboard-accept'),
 opencodeClipboardForget:()=>invoke('opencode-clipboard-forget'),
 opencodeKeySave:key=>invoke('opencode-key-save',{key:asString(key,uiMsg('err.preload.key'),400)}),
 opencodeKeyTest:key=>invoke('opencode-key-test',key===undefined||key===''?{}:{key:asString(key,uiMsg('err.preload.key'),400)}),
 opencodeKeyRemove:()=>invoke('opencode-key-remove'),
 opencodeAuthFileUse:()=>invoke('opencode-auth-file-use'),
 /* Entrada por provedor do OpenCode (API v2 do `serve`): a chave de API passa
    uma vez para o main e o host a entrega ao OpenCode; nenhum canal devolve
    token, código ou URL de credencial para a janela. */
 opencodeProviders:()=>invoke('opencode-providers'),
 opencodeProviderLoginStart:request=>{
  const raw=asPlain(request,uiMsg('err.preload.login'));const out={integrationID:asString(raw.integrationID,uiMsg('err.preload.login'),80)};
  if(raw.methodID!==undefined)out.methodID=asString(raw.methodID,uiMsg('err.preload.login'),120);
  if(raw.key!==undefined)out.key=asString(raw.key,uiMsg('err.preload.key'),400);
  if(raw.label!==undefined)out.label=asString(raw.label,uiMsg('err.preload.login'),120);
  return invoke('opencode-provider-login-start',out);
 },
 opencodeProviderLoginStatus:request=>invoke('opencode-provider-login-status',{attemptID:asString(asPlain(request,uiMsg('err.preload.login')).attemptID,uiMsg('err.preload.login'),120)}),
 opencodeProviderLoginOpen:request=>invoke('opencode-provider-login-open',{attemptID:asString(asPlain(request,uiMsg('err.preload.login')).attemptID,uiMsg('err.preload.login'),120)}),
 opencodeProviderLoginComplete:request=>{const raw=asPlain(request,uiMsg('err.preload.login'));return invoke('opencode-provider-login-complete',{attemptID:asString(raw.attemptID,uiMsg('err.preload.login'),120),code:asString(raw.code,uiMsg('err.preload.code'),4000)});},
 opencodeProviderLoginCancel:request=>invoke('opencode-provider-login-cancel',{attemptID:asString(asPlain(request,uiMsg('err.preload.login')).attemptID,uiMsg('err.preload.login'),120)}),

 opencodePaidAck:()=>invoke('opencode-paid-ack'),
 /* Relatar um problema (#62): o renderer manda só motor e modelo em uso; o relatório volta limpo. A issue abre só pelo endereço que o próprio main montou. */
 triageReport:choice=>{const raw=choice&&typeof choice==='object'?choice:{};return invoke('triage-report',{engine:typeof raw.engine==='string'?raw.engine.slice(0,40):'',model:typeof raw.model==='string'?raw.model.slice(0,200):''});},
 triageOpenIssue:url=>invoke('triage-open-issue',{url:asString(url,uiMsg('err.preload.address'),8000)}),
 init:()=>invoke('init'),switchCourse:id=>invoke('switch-course',id),settings:change=>invoke('pi-settings',change),openPDF:()=>invoke('open-pdf'),readPDF:p=>invoke('read-pdf',p),readImage:p=>invoke('read-image',p),openImage:p=>invoke('open-image',p),
 /* Bytes de uma imagem/saída do histórico (#121): id opaco, sem caminho. */
 historyMediaRead:id=>{
  const value=asString(id,uiMsg('err.preload.historyMedia'),80);
  if(!HISTORY_MEDIA_ID.test(value))fail(uiMsg('err.preload.historyMedia'));
  return invoke('history-media-read',{id:value});
 },ggbShow:p=>invoke('ggb-view',p),ggbFreeze:()=>invoke('ggb-freeze'),ggbShot:()=>invoke('ggb-shot'),ggbSnapshot:()=>invoke('ggb-snapshot'),ggbBoard:()=>invoke('ggb-board'),ggbRestore:()=>invoke('ggb-restore'),onGgbOpen:fn=>ipcRenderer.on('ggb-open',fn),onGgbBoard:fn=>ipcRenderer.on('ggb-board',(_e,status)=>fn(status)),onGgbReady:fn=>ipcRenderer.on('ggb-ready',(_e,status)=>fn(status)),save:s=>invoke('save-state',s),
 onSaveFlush:fn=>ipcRenderer.on('renderer-save-flush',()=>{Promise.resolve().then(()=>fn()).finally(()=>ipcRenderer.send('renderer-save-flushed')).catch(()=>{});}),
 onDeskSaveStuck:fn=>ipcRenderer.on('desk-save-stuck',(_e,stuck)=>{if(typeof fn==='function')fn(stuck===true);}),
 connect:historyIdentity=>invoke('pi-connect',typeof historyIdentity==='string'?{historyIdentity}:{}),connectCancel:()=>invoke('pi-connect-cancel'),health:()=>invoke('pi-health'),prompt:p=>invoke('pi-prompt',p),tutorWarm:p=>invoke('tutor-warm',p),abort:attemptId=>invoke('pi-abort',typeof attemptId==='string'?{attemptId}:{}),retryLastTurn:()=>invoke('pi-retry-last-turn'),compact:i=>invoke('pi-compact',i),commands:()=>invoke('pi-commands'),autoCompaction:e=>invoke('pi-auto-compaction',e),respond:d=>invoke('pi-response',d),newSession:options=>{
  const raw=typeof options==='string'?{engine:options}:options&&typeof options==='object'?options:{};
  const request={};
  if(raw.engine!=null)request.engine=asString(raw.engine,uiMsg('err.preload.session'),24);
  if(raw.carryFrom!=null)request.carryFrom=asString(raw.carryFrom,uiMsg('err.preload.session'),4096);
  if(raw.mode!=null)request.mode=asString(raw.mode,uiMsg('err.preload.session'),16);
  if(raw.roundExamId!=null)request.roundExamId=asString(raw.roundExamId,uiMsg('err.preload.exam'),64);
  return invoke('new-session',request);
 },
 examRound:action=>invoke('exam-round',action),
 openSession:p=>invoke('open-session',p),captureReady:()=>invoke('capture-ready'),captureWindows:()=>invoke('capture-windows'),captureChoose:p=>invoke('capture-choose',p),captureDefault:()=>invoke('capture-default'),conferirGlobalGet:()=>invoke('conferir-global-get'),conferirGlobalSet:value=>invoke('conferir-global-set',value),openXournal:()=>invoke('open-xournal'),exportChat:()=>invoke('export-chat'),
 /* Aba Livre: sessões avulsas do workspace virtual `mesa-free`. O renderer não
    passa escopo nem caminho — o main captura o workspace ativo, guarda o
    escopo antes/depois dos awaits nativos e revalida antes de gravar. */
 freeOpenPdf:()=>invoke('free-open-pdf'),
 livrosListar:()=>invoke('livros-listar'),
 livrosImportar:()=>invoke('livros-importar'),
 livrosImportarArxiv:link=>invoke('livros-importar-arxiv',String(link??'').slice(0,500)),
 livrosConfirmar:(id,aceito)=>invoke('livros-confirmar',id,aceito),
 livrosAbrir:id=>invoke('livros-abrir',id),
 livrosSalvarLeitura:(id,leitura)=>invoke('livros-salvar-leitura',id,leitura),
 livrosCorrigirBlocos:(id,operacoes)=>invoke('livros-corrigir-blocos',id,operacoes),
 livrosMarcas:id=>invoke('livros-marcas',id),
 livrosMarcar:(id,op)=>invoke('livros-marcar',id,op),
 livrosQuizAbrir:(id,pagina)=>invoke('livros-quiz-abrir',id,pagina),
 livrosQuizConcluir:(id,pagina,opcao)=>invoke('livros-quiz-concluir',id,pagina,opcao),
 livrosQuizDispensar:(id,pagina)=>invoke('livros-quiz-dispensar',id,pagina),
 livrosProvaAbrir:(id,capitulo)=>invoke('livros-prova-abrir',id,capitulo),
 livrosProvaConcluir:(id,capitulo,pergunta,opcao)=>invoke('livros-prova-concluir',id,capitulo,pergunta,opcao),
 livrosExercicio:(id,exercicioId,acao,tentativa)=>invoke('livros-exercicio',id,exercicioId,acao,tentativa),
 livrosTutorAbrir:(id,options)=>invoke('livros-tutor-abrir',id,options),
 livrosTutorEnviar:(id,payload)=>invoke('livros-tutor-enviar',id,payload),
 livrosTutorSelecao:(id,selecao)=>invoke('livros-tutor-selecao',id,selecao),
 livrosTutorParar:id=>invoke('livros-tutor-parar',id),
 onLivrosTutor:fn=>{
  const listener=(_e,dados)=>fn(dados);
  ipcRenderer.on('livros-tutor-evento',listener);
  return ()=>ipcRenderer.removeListener('livros-tutor-evento',listener);
 },
 onLivrosProgresso:fn=>ipcRenderer.on('livros-progresso',(_e,progresso)=>fn(progresso)),
 activityList:()=>invoke('activity-list'),
 activityScope:()=>invoke('activity-scope'),
 /* Abrir no quadro (#228): o id da peça; o host lê o resto da matéria ativa. O
    estado só vem quando a gravação do card não terminou a tempo. */
 quadroOpenFromCourse:(id,state)=>invoke('quadro-open-from-course',{id:asString(id,uiMsg('err.preload.piece'),80),...(state===undefined?{}:{state:activityStateArg(state)})}),
 /* Largura do texto da resposta (#42): a prévia do tutor mede nela por padrão. */
 activityColumn:width=>invoke('activity-column',{width:Number(width)||0}),
 activityRead:p=>invoke('activity-read',activityArgs(p)),
 activityStateGet:p=>invoke('activity-state-get',activityArgs(p,{hash:true})),
 activityStateSave:p=>invoke('activity-state-save',activityArgs(p,{hash:true,state:true})),
 activityPublishPreview:p=>invoke('activity-publish-preview',previewArgs(p)),
 onActivity:fn=>{
  if(typeof fn!=='function')return ()=>{};
  const listener=(_event,data)=>fn(data);
  ipcRenderer.on('desk-activity',listener);
  return ()=>ipcRenderer.removeListener('desk-activity',listener);
 },
 ...(()=>{const cid=(r,m=uiMsg('err.preload.card'))=>asString(r.cardId??r.id,m,80),main=(r,m=uiMsg('err.preload.card'))=>asString(r.id,m,80);return {cardList:()=>invoke('card-list'),cardDraft:p=>{const r=asPlain(p,uiMsg('err.preload.draft'));return invoke('card-draft',{id:main(r),draft:asPlain(r.draft,uiMsg('err.preload.draft'))});},cardAnswer:p=>{const r=asPlain(p,uiMsg('err.preload.response'));return invoke('card-answer',{id:main(r),answer:asPlain(r.answer,uiMsg('err.preload.response'))});},cardDismiss:p=>invoke('card-dismiss',{id:main(asPlain(p,uiMsg('err.preload.card')))}),cardConclude:p=>invoke('card-conclude',{id:main(asPlain(p,uiMsg('err.preload.card')))}),noteCardSave:p=>invoke('note-card-save',{id:main(asPlain(p,uiMsg('err.preload.note')))}),onCard:fn=>{if(typeof fn!=='function')return()=>{};const l=(_e,d)=>fn(d);ipcRenderer.on('desk-card',l);return()=>ipcRenderer.removeListener('desk-card',l);},sidechatCardDraft:p=>{const r=asPlain(p,uiMsg('err.preload.draft'));return invoke('sidechat-card-draft',{...sidechatArgs(r),cardId:cid(r),draft:asPlain(r.draft,uiMsg('err.preload.draft'))});},sidechatCardAnswer:p=>{const r=asPlain(p,uiMsg('err.preload.response'));return invoke('sidechat-card-answer',{...sidechatArgs(r),cardId:cid(r),answer:asPlain(r.answer,uiMsg('err.preload.response'))});},sidechatCardDismiss:p=>{const r=asPlain(p,uiMsg('err.preload.card'));return invoke('sidechat-card-dismiss',{...sidechatArgs(r),cardId:cid(r)});},sidechatCardConclude:p=>{const r=asPlain(p,uiMsg('err.preload.card'));return invoke('sidechat-card-conclude',{...sidechatArgs(r),cardId:cid(r)});}};})(),
 materialPreview:p=>{
  const raw=asPlain(p,uiMsg('err.preload.preview'));
  return invoke('material-preview',{title:asString(raw.title||'',uiMsg('err.preload.title'),MAX_FREE_TITLE),markdown:asString(raw.markdown||'',uiMsg('err.preload.content'),MAX_FREE_MARKDOWN),revision:asString(raw.revision,uiMsg('err.preload.review'),128),requestId:asString(raw.requestId,uiMsg('err.preload.preview'),64),...modelFields(raw)});
 },
 materialPreviewCancel:p=>invoke('material-preview-cancel',{requestId:asString(asPlain(p,uiMsg('err.preload.preview')).requestId,uiMsg('err.preload.preview'),64)}),
 courseSaveMaterial:p=>{const raw=asPlain(p,uiMsg('err.preload.request'));return invoke('course-save-material',{title:asString(raw.title||'',uiMsg('err.preload.title'),MAX_FREE_TITLE),markdown:asString(raw.markdown||'',uiMsg('err.preload.content'),MAX_FREE_MARKDOWN),draftId:asString(raw.draftId||'',uiMsg('err.preload.draft'),64),...modelFields(raw)});},
 freeAddMaterial:p=>{const raw=asPlain(p,uiMsg('err.preload.request'));return invoke('free-add-material',{courseId:asString(raw.courseId||'',uiMsg('err.preload.course'),400),materialId:asString(raw.materialId||'',uiMsg('err.preload.material'),128)});},
 freeSaveMaterial:p=>{const raw=asPlain(p,uiMsg('err.preload.request'));return invoke('free-save-material',{title:asString(raw.title||'',uiMsg('err.preload.title'),MAX_FREE_TITLE),markdown:asString(raw.markdown||'',uiMsg('err.preload.content'),MAX_FREE_MARKDOWN),draftId:asString(raw.draftId||'',uiMsg('err.preload.draft'),64),...modelFields(raw)});},
 freePromote:p=>{const raw=asPlain(p,uiMsg('err.preload.request'));return invoke('free-promote',{name:asString(raw.name||'',uiMsg('err.preload.name'),MAX_FREE_NAME)});},
 freeRename:p=>{const raw=asPlain(p,uiMsg('err.preload.request'));return invoke('free-rename',{title:asString(raw.title||'',uiMsg('err.preload.title'),MAX_FREE_TITLE)});},
 onTutorMaterial:fn=>ipcRenderer.on('tutor-material',(_e,data)=>{if(typeof fn==='function')fn(data);}),
 /* Chat lateral: canais próprios, escopados à conversa principal atual. */
 sidechatOpen:p=>invoke('sidechat-open',sidechatOpenArgs(p)),
 sidechatRead:p=>invoke('sidechat-read',sidechatArgs(p)),
 sidechatPrompt:p=>{const raw=asPlain(p,uiMsg('err.preload.request'));return invoke('sidechat-prompt',{...sidechatArgs(raw),text:sidechatText(raw.text,uiMsg('err.preload.message'),Array.isArray(raw.images)&&raw.images.length>0),...sidechatAttachments(raw)});},
 sidechatWarm:p=>invoke('sidechat-warm',sidechatArgs(p)),
 sidechatAbort:p=>invoke('sidechat-abort',sidechatArgs(p)),
 sidechatSave:p=>invoke('sidechat-save',{...sidechatArgs(p),draft:asString(asPlain(p,uiMsg('err.preload.request')).draft??'',uiMsg('err.preload.draft'),MAX_SIDE_TEXT)}),
 sidechatSetModel:p=>{const raw=asPlain(p,uiMsg('err.preload.request'));return invoke('sidechat-set-model',{...sidechatArgs(raw),model:sidechatModel(raw.model)});},
 sidechatContext:p=>invoke('sidechat-context',sidechatArgs(p,{refs:true})),
 sidechatRespond:p=>{
  const raw=asPlain(p,uiMsg('err.preload.request'));
  const value=sidechatArgs(raw);
  const response=asPlain(raw.response,uiMsg('err.preload.response'));
  const responseId=asString(response.id||'',uiMsg('err.preload.response'),200);
  if(!responseId)fail(uiMsg('err.preload.response'));
  const clean={id:responseId};
  if(typeof response.value==='string')clean.value=asString(response.value,uiMsg('err.preload.response'),4000);
  if(response.confirmed===true)clean.confirmed=true;
  if(response.cancelled===true)clean.cancelled=true;
  if(response.answers!==undefined){
   const answers=asPlain(response.answers,uiMsg('err.preload.response'));
   const entries=Object.entries(answers);
   if(entries.length>16)fail(uiMsg('err.preload.response'));
   const out=Object.create(null);
   for(const [question,item] of entries){
    if(!question||question.length>4000)fail(uiMsg('err.preload.response'));
    if(typeof item==='string')out[question]=asString(item,uiMsg('err.preload.response'),4000);
    else if(Array.isArray(item)&&item.length<=32&&item.every(entry=>typeof entry==='string'&&entry.length<=4000))out[question]=item;
    else fail(uiMsg('err.preload.response'));
   }
   clean.answers=out;
  }
  return invoke('sidechat-respond',{...value,response:clean});
 },
 onAmbitusPage:fn=>ipcRenderer.on('ambitus-page',(_e,data)=>{if(typeof fn==='function')fn(data);}),
 /* A página do caderno renderizada pelo main (o mesmo `ler_caderno`): o envio
    do cartão usa o PNG cheio quando só restou a miniatura reduzida no disco. */
 readNotebookPage:p=>{
  const raw=asPlain(p,uiMsg('err.preload.notebook'));
  const caminho=asString(raw.caminho,uiMsg('err.preload.notebook'),MAX_SIDE_PATH);
  const pagina=Number(raw.pagina);
  if(!caminho||!Number.isInteger(pagina)||pagina<1)fail(uiMsg('err.preload.notebook'));
  return invoke('notebook-page-read',{caminho,pagina});
 },
 onCaptureAvailability:fn=>ipcRenderer.on('capture-availability',(_e,data)=>{if(typeof fn==='function')fn(data);}),
 onAmbitusPageThumb:fn=>ipcRenderer.on('ambitus-page-thumb',(_e,data)=>{if(typeof fn==='function')fn(data);}),
 onSidechatEvent:fn=>ipcRenderer.on('sidechat-event',(_e,data)=>{if(typeof fn==='function')fn(data);}),
 sidechatAlwaysOnTop:on=>invoke('sidechat-always-on-top',{on:on===true}),
 /* Modo mini (mini-mode-host.cjs): `{on?, alwaysOnTop?}` → `{on, alwaysOnTop}`. */
 miniMode:p=>invoke('mini-mode',asPlain(p,uiMsg('err.preload.request'))),
 getConfig:()=>invoke('get-config'),saveConfig:(c,options)=>invoke('save-config',c,options),setCalculatorVisible:visible=>invoke('desk-calculator',visible===true),passivityPreference:enabled=>invoke('passivity-preference',enabled),webSearchPreference:enabled=>invoke('web-search-preference',enabled),passivityDismiss:details=>invoke('passivity-dismiss',details),pickFolder:()=>invoke('pick-folder'),pickXopp:()=>invoke('pick-xopp'),pickExecutable:kind=>invoke('pick-executable',kind),logError:line=>invoke('desk-log',line),
 /* Contrato do tutor (#180): nome, origem e texto; o main não devolve caminho. */
 tutorContract:()=>invoke('tutor-contract'),
 openCodeInstall:()=>invoke('opencode-install'),openCodeInstallSupported:()=>invoke('opencode-install-supported'),
 onOpenCodeInstallProgress:fn=>{if(typeof fn!=='function')return()=>{};const l=(_e,d)=>fn(d);ipcRenderer.on('opencode-install-progress',l);return()=>ipcRenderer.removeListener('opencode-install-progress',l);},
 /* Fila e bandeja guardadas: `{items, held}` / `{images, held}`. */
 pendingSave:p=>invoke('pending-save',p),traySave:p=>invoke('tray-save',p),
 /* Foto do celular (#36): o servidor da rede local só sobe por aqui. `address` escolhe a interface entre as que o host listou. */
 phoneStart:p=>invoke('phone-start',{address:typeof p?.address==='string'?asString(p.address,uiMsg('err.preload.address'),64):''}),phoneStop:()=>invoke('phone-stop'),phoneStatus:()=>invoke('phone-status'),
 onPhoneEvent:fn=>ipcRenderer.on('phone-event',(_e,data)=>{if(typeof fn==='function')fn(data);}),
 endDaySave:p=>invoke('end-day-save',p),resumeClear:()=>invoke('resume-clear'),bookmarksSave:p=>invoke('bookmarks-save',p),reviewSave:p=>invoke('review-save',p),reviewDraft:p=>invoke('review-draft',p),reviewDraftCancel:id=>invoke('review-draft-cancel',id),
 reviewProposalRespond:payload=>{
  const raw=asPlain(payload,uiMsg('err.preload.proposal'));
  const id=asString(raw.id,uiMsg('err.preload.proposal'),80);
  const status=asString(raw.status,uiMsg('err.preload.proposal'),16);
  const item=raw.item==null?undefined:asPlain(raw.item,uiMsg('err.preload.proposal'));
  return invoke('review-proposal-respond',item?{id,status,item}:{id,status});
 },
 onReviewProposal:fn=>{
  if(typeof fn!=='function')return ()=>{};
  const listener=(_event,data)=>fn(data);
  ipcRenderer.on('review-proposal',listener);
  return ()=>ipcRenderer.removeListener('review-proposal',listener);
 },
 onReviewProposalCancel:fn=>{
  if(typeof fn!=='function')return ()=>{};
  const listener=(_event,data)=>fn(data);
  ipcRenderer.on('review-proposal-cancel',listener);
  return ()=>ipcRenderer.removeListener('review-proposal-cancel',listener);
 },
 /* Link externo de uma view web (applet): o dialog da Mesa responde antes de o main abrir no navegador (#81). */
 linkConfirmRespond:payload=>{const raw=asPlain(payload,uiMsg('err.preload.link'));return invoke('link-confirm-respond',{id:asString(raw.id,uiMsg('err.preload.link'),80),ok:raw.ok===true});},
 onLinkConfirm:fn=>{
  if(typeof fn!=='function')return ()=>{};
  const listener=(_event,data)=>fn(data);ipcRenderer.on('link-confirm',listener);
  return ()=>ipcRenderer.removeListener('link-confirm',listener);
 },
 updateSwitchTarget:()=>invoke('update-switch-target'),updateSwitch:()=>invoke('update-switch'),
 updateCheck:o=>invoke('update-check',o),updateOrigin:()=>invoke('update-origin'),updateApply:()=>invoke('update-apply'),updateResult:()=>invoke('update-result'),components:o=>invoke('components',o),toolNotices:()=>invoke('tool-notices'),toolNoticesOpened:()=>invoke('tool-notices-opened'),toolNoticePostpone:id=>invoke('tool-notice-postpone',id),toolNoticeIgnore:id=>invoke('tool-notice-ignore',id),toolUpdateRun:id=>invoke('tool-update-run',id),openExternal:url=>invoke('open-external',url),openLog:()=>invoke('open-log'),
 testMode:()=>invoke('test-mode'),
 conversations:()=>invoke('conversation-list'),
 libraryChats:()=>invoke('library-chats'),
 libraryChatOpen:id=>invoke('library-chat-open',asString(id,uiMsg('err.preload.session'),40)),
 libraryChatUpdate:value=>{
  const raw=asPlain(value,uiMsg('err.preload.change'));
  const id=asString(raw.id,uiMsg('err.preload.session'),40),patch=asPlain(raw.patch,uiMsg('err.preload.change'));
  return invoke('library-chat-update',{id,patch});
 },
 notify:payload=>{const value=asPlain(payload,uiMsg('err.preload.notice'));asString(value.body||'',uiMsg('err.preload.notice'),MAX_NOTIFY);return invoke('notify',value);},
 badge:value=>{if(value!=null&&(typeof value!=='number'||!Number.isFinite(value)))fail(uiMsg('err.preload.seal'));return invoke('badge',value);},
 setKeymap:payload=>{
  const value=asPlain(payload,uiMsg('err.preload.keymap'));
  const menu=asPlain(value.menu,uiMsg('err.preload.keymap'));
  const entries=Object.entries(menu);
  if(entries.length>MAX_KEYMAP)fail(uiMsg('err.preload.keymap'));
  for(const [id,accel] of entries){
   if(typeof id!=='string'||id.length>MAX_KEY)fail(uiMsg('err.preload.keymap'));
   if(accel!=null&&(typeof accel!=='string'||accel.length>MAX_ACCEL))fail(uiMsg('err.preload.shortcut'));
  }
  const rawKeys=value.keys==null?[]:value.keys;
  if(!Array.isArray(rawKeys)||rawKeys.length>MAX_KEYMAP)fail(uiMsg('err.preload.keymap'));
  keys.entries=rawKeys.map(normalizeEntry).filter(Boolean);
  return invoke('set-keymap',{menu});
 },
 setKeyCapture:active=>{keys.capture=active===true;return keys.capture;},
 onCaptureKey:fn=>{keys.onCapture=typeof fn==='function'?fn:null;},
 onEvent:fn=>{if(typeof fn==='function')eventHandlers.add(fn);},
 onMenuCheck:fn=>ipcRenderer.on('menu-check',fn),
 onMenuPalette:fn=>ipcRenderer.on('menu-palette',()=>{if(typeof fn==='function')fn();}),
 onMenuGeogebra:fn=>ipcRenderer.on('menu-geogebra',fn),
 onMenuChatToggle:fn=>ipcRenderer.on('menu-chat-toggle',fn),
 onMenuStop:fn=>ipcRenderer.on('menu-stop',fn),
 onMenuHelp:fn=>ipcRenderer.on('menu-help',fn),
 onMenuSettings:fn=>ipcRenderer.on('menu-settings',fn),
 onMenuAbout:fn=>ipcRenderer.on('menu-about',fn),
 onUpdateAvailable:fn=>ipcRenderer.on('update-available',(_e,data)=>{if(typeof fn==='function')fn(data);}),
 onUpdateProgress:fn=>ipcRenderer.on('update-progress',(_e,data)=>{if(typeof fn==='function')fn(data);}),
 updateProgressState:()=>invoke('update-progress-state'),
 updateCancel:()=>invoke('update-cancel'),
 updateRestart:()=>invoke('update-restart'),
 onToolNotices:fn=>ipcRenderer.on('tool-notices',(_e,data)=>{if(typeof fn==='function')fn(data);}),
 onToolRunOutput:fn=>ipcRenderer.on('tool-run-output',(_e,data)=>{if(typeof fn==='function')fn(data);})
};
/** @typedef {typeof deskApi} DeskApi */
contextBridge.exposeInMainWorld('desk',deskApi);
