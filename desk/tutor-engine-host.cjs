// @ts-check
'use strict';

const fs=require('node:fs');
const path=require('node:path');
const conversations=require('./src/agents/conversations.cjs');
const attachments=require('./src/agents/conversation-attachments.cjs');
const history=require('./src/agents/history.cjs');
const {metadata:agentMetadata}=require('./src/agents/service.cjs');
const {DescriptorCache}=require('./src/agents/descriptor-cache.cjs');
const {openCodePrompt}=require('./src/agents/desk-prompts.cjs');
const {importedTranscriptFromMessages}=require('./src/agents/conversation-transcript.cjs');
const {findOpenCodeLauncher,findOpenCodeLauncherAsync}=require('./src/agents/opencode-process.cjs');
const {findOpenCodeInLoginShell,findOpenCodeInLoginShellAsync}=require('./src/agents/opencode-shell.cjs');
const {sessionPreviewFromJsonl}=require('./lib.cjs');
const {detectTutorEngines}=require('./tutor-default-engine.cjs');
const {resolveTutorContract}=require('./tutor-contract.cjs');
const {visibleEngines,defaultVisibleEngine}=require('./visible-engines.cjs');
const {sessionModelChoice}=require('./src/model-last.mjs');
const {injectTurnMarks}=require('./src/agents/turn-marks.mts');
const {oldOpenCode,readOpenCodeVersion,readOpenCodeVersionSync}=require('./src/agents/opencode-version.cjs');
const {openCodeRuntimeBinary}=require('./src/agents/opencode-binary.cjs');
const {message}=require('./src/i18n.mjs');

/* Motor do tutor da conversa ativa (#43 fase 2: saiu do main.cjs): OpenCode
   (#57), descritores nativos, metadados para a tela e o preparo do principal
   e do chat lateral. O preparo do OpenCode mora em `opencode-tutor-host.cjs`.
   Sessões Pi e Claude antigas continuam legíveis, sem motor (#721 etapa 2). */

 const MANAGED_DESCRIPTOR_RE=/^(claude|opencode)-[0-9a-f-]{36}\.json$/;
 /** @param {string} kind */
 const isNative=kind=>conversations.NATIVE_ENGINES.includes(kind);
 /** Mídia que não virou texto numa fala Pi (imagem/arquivo), como `carriesMedia`
  * cobre no caminho nativo: é a perda que o aviso da passagem conta (#87).
  * @param {{content?: unknown}} [msg]
  * @example legacyMediaOf({content: [{type: 'image'}]}) // true */
 const legacyMediaOf=msg=>Array.isArray(msg?.content)
  &&msg.content.some(part=>/image|file/i.test(String(/** @type {{type?: unknown}} */ (part)?.type||'')));
 /* Fim do JSONL sem ler o arquivo inteiro: os últimos `maxBytes` bytes, com a
    primeira linha (cortada no meio) descartada. O byte `\n` nunca aparece no
    meio de uma sequência UTF-8, então o resto começa em fronteira de
    caractere. Devolve se algo ficou para trás, para o aviso contar o corte.
    @param {string} file @param {number} maxBytes */
  function readTailText(file,maxBytes){
   const handle=fs.openSync(file,'r');
   try{
    const size=fs.fstatSync(handle).size;
    if(size<=maxBytes)return {text:fs.readFileSync(file,'utf8'),cut:false};
    const cut=size-maxBytes;
    if(cut>0){
     const probe=Buffer.alloc(1);
     fs.readSync(handle,probe,0,1,cut-1);
     /* O corte caiu exatamente no início de uma linha: nenhuma linha se
        perdeu, então a primeira vale e não há corte a contar. */
     if(probe[0]===0x0A){
      const buffer=Buffer.alloc(maxBytes);
      fs.readSync(handle,buffer,0,maxBytes,cut);
      return {text:buffer.toString('utf8'),cut:false};
     }
    }
    const buffer=Buffer.alloc(maxBytes);
    fs.readSync(handle,buffer,0,maxBytes,cut);
    const start=buffer.indexOf(0x0A)+1;
    if(start<=0||start>=buffer.length)return {text:'',cut:true};
    return {text:buffer.toString('utf8',start),cut:true};
   }finally{fs.closeSync(handle);}
  }

/**
 * Cria o motor do tutor sobre o estado vivo do main.
 * Devolve engine, isNative, openCodeBinary, openCodeDefault, defaultEngine,
 * newSessionPath, resumeSession, engineFacts, engineFactsPrime, descriptorCache, conversationData, sessionInfo, studyProfile,
 * prepareOpenCode, prepareOpenCodeSide e previewFile.
 * @param {{live: import('./main.cjs').DeskLive, runtime: string, deskDir: string, TEST_MODE: boolean, FREE_ID: string}} options
 *   `live` traz config, sessão, matéria, ponte, estado e idioma do main
 * @example const {engine,prepareOpenCode}=createTutorEngineHost({live,runtime,deskDir,TEST_MODE,FREE_ID});
 */
function createTutorEngineHost({live,runtime,deskDir,TEST_MODE,FREE_ID}){
 function engine(file=live.session){
  // A missing/corrupt managed descriptor keeps its engine for display and is
  // blocked by prepareOpenCode. It must never start another
  // engine as a recovery fallback.
  const managed=MANAGED_DESCRIPTOR_RE.exec(path.basename(file||''));
  if(managed)return managed[1];
  return conversations.conversationEngine(file,{runtime});
 }
 /* Nos testes de janela só valem o fake apontado por LEARNING_DESK_OPENCODE,
    o caminho escolhido pelo próprio teste (`opencodePath`), a cópia da Mesa
    no runtime (a mesma candidata de produção, #94 — sem ela a detecção não
    enxerga o OpenCode que a primeira abertura acabou de instalar no runtime
    temporário do teste) e o shell de login falso
    (`LEARNING_DESK_OPENCODE_SHELL`, #102): nenhum teste sobe o OpenCode
    real do usuário (#57). */
 function testModeLocalBinary(){
  const candidates=[process.env.LEARNING_DESK_OPENCODE||'',live.config.opencodePath||'',openCodeRuntimeBinary({runtime})];
  return [...new Set(candidates)].map(file=>{try{return fs.statSync(file).isFile()?file:'';}catch{return '';}}).find(Boolean)||'';
 }
 function openCodeBinary(){
  const envPath=process.env.LEARNING_DESK_OPENCODE||'';
  const configuredPath=live.config.opencodePath||'';
  const testShell=TEST_MODE?(process.env.LEARNING_DESK_OPENCODE_SHELL||''):'';
  const local=TEST_MODE?testModeLocalBinary():'';
  const found=TEST_MODE?local||(testShell?findOpenCodeInLoginShell({shellPath:testShell, env:process.env}):''):findOpenCodeLauncher({envPath,configuredPath,runtime});
  return found&&!oldOpenCode(readOpenCodeVersionSync(found))?found:'';
 }
 /* Aquece a descoberta fora do caminho síncrono do `init` (#desempenho): a
    pergunta ao shell de login e o `opencode --version` rodam uma vez, em
    paralelo com a carga do renderer, e gravam nos MESMOS caches que o
    `detectTutorEngines`/`openCodeBinary` leem. A decisão continua na regra de
    sempre (nada de cópia da detecção): aqui só se enche o cache. Nunca
    rejeita — falha de discovery é "sem cache", como no caminho síncrono. */
 function engineFactsPrime(){
  const envPath=process.env.LEARNING_DESK_OPENCODE||'';
  const configuredPath=live.config.opencodePath||'';
  const testShell=TEST_MODE?(process.env.LEARNING_DESK_OPENCODE_SHELL||''):'';
  const local=TEST_MODE?testModeLocalBinary():'';
  const find=TEST_MODE
   ?Promise.resolve(local||(testShell?findOpenCodeInLoginShellAsync({shellPath:testShell,env:process.env}):''))
   :findOpenCodeLauncherAsync({envPath,configuredPath,runtime});
  return find.then(found=>found?readOpenCodeVersion(found,{timeoutMs:3000}):'').then(()=>null).catch(()=>null);
 }
 function engineFacts(){
  return detectTutorEngines({config:live.config,deskDir,runtime,env:process.env,testMode:TEST_MODE});
 }
 /* A vista deste release (#release OpenCode): só o OpenCode aparece e só ele
    recebe sessão nova. A chave de teste reabre os fakes; produção não. */
 function visible(){return visibleEngines({testMode:TEST_MODE,env:process.env});}
 /* A descoberta não decide o motor de uma conversa nova no release
    (#release OpenCode); só os testes podem escolher entre motores. */
 function defaultEngine(){
  return defaultVisibleEngine(TEST_MODE?engineFacts():undefined,{testMode:TEST_MODE,env:process.env});
 }
 /* Modelo e esforço da sessão OpenCode nova: o padrão explícito manda sempre,
    depois o último usado (#76); sem os dois, o padrão do OpenCode, que é o
    próprio motor quem escolhe. Sessão aberta mantém o modelo dela. */
 function openCodeDefault(){
  const choice=sessionModelChoice({modelDefault:live.state?.modelDefault,modelLast:live.state?.modelLast});
  return choice?{model:`${choice.provider}/${choice.id}`,...(choice.effort?{effort:String(choice.effort)}:{})}:{};
 }
 /* Caminho de conversa nova no motor escolhido: sempre um descritor nativo.
    `chosen` fora da vista cai no padrão. */
 function newSessionPath(course,chosen=defaultEngine(),extra={}){
  const pick=visible().includes(chosen)?chosen:defaultEngine();
  return conversations.createNativeConversation({runtime,courseId:course,engine:pick,...(pick==='opencode'?openCodeDefault():{}),...extra});
 }
 /* A conversa salva só volta se o motor dela aparece neste release. Sessões Pi
    e Claude antigas ficam na lista e abrem pela lista (somente leitura); o boot
    e a troca de matéria começam uma sessão nova, sem apagar nada. */
 function resumeSession(file,course){
  if(!file)return newSessionPath(course);
  const kind=engine(file);
  return visible().includes(kind)&&isNative(kind)?file:newSessionPath(course);
 }
 const descriptorCache=new DescriptorCache({read:file=>conversations.readNativeConversation(file,{runtime})});
 /* Histórico Pi em somente leitura (#93): sem motor Pi a conversa antiga não
    some; o JSONL é lido, nunca reescrito. Linha ilegível fica de fora; fala de
    aluno ou tutor sem texto aproveitável só soma quando a mídia se perdeu
    (imagem/arquivo, como `carriesMedia` em `session-handoff-host.cjs`, que já
    cobre o caminho nativo) — cabeçalho de sessão, ferramenta e raciocínio
    existem em toda conversa e não disparam o aviso (#87). Com `{tail: true}`
    (a passagem) lê o FIM do arquivo sem carregar GBs em memória: o digest leva
    as falas mais recentes e o "Último ponto" fica novo; o que ficou de fora do
    corte entra no aviso. A prévia (`previewFile`) mantém o começo. Quando
    `stats` é um objeto, ela soma em `stats.skippedLines` para o digest da
    passagem marcar o que não veio (#87).
    @param {string} file @param {{skippedLines?: number}} [stats] @param {{tail?: boolean}} [options] */
 function legacyHistory(file,stats,{tail=false}={}){
  try{
   const out=[];let skipped=0;
   let raw;
   if(!tail)raw=fs.readFileSync(file,'utf8').slice(0,200000);
   else{
    const tailRead=readTailText(file,200000);
    raw=tailRead.text;
    if(tailRead.cut)skipped++;
   }
   for(const line of raw.split('\n')){
    if(!line.trim())continue;
    let entry;try{entry=JSON.parse(line);}catch{skipped++;continue;}
    const msg=entry.message||entry;const role=msg.role||entry.role;
    const parts=typeof msg.content==='string'?[msg.content]:Array.isArray(msg.content)?msg.content.filter(p=>p&&(p.type==='text'||typeof p==='string')).map(p=>typeof p==='string'?p:p.text||''):[];
    const value=parts.join('\n').trim();
    const rawModel=msg.model??entry.model;
    const model=role==='assistant'?history.modelFields(rawModel&&typeof rawModel==='object'?rawModel:{id:rawModel,provider:msg.provider??entry.provider}):null;
    if(value&&(role==='user'||role==='assistant'))out.push({role,content:[{type:'text',text:value}],...(model||{})});
    else if((role==='user'||role==='assistant')&&legacyMediaOf(msg))skipped++;
   }
   if(stats&&typeof stats==='object')stats.skippedLines=(stats.skippedLines||0)+skipped;
   return out;
  }catch{return [];}
 }
 function conversationData({messages=true}={}){
  /* Quem pede as mensagens lê o descritor: grava antes o que o turno em voo
     já recebeu (#116) sem forçar disco nas leituras só de metadados. */
  if(messages)live.bridge?.flush?.();
  const kind=engine();let record=null;const native=isNative(kind);
  if(native)try{record=descriptorCache.get(live.session,{messages});
   if(!live.bridge&&['accepted','transmitting'].includes(record?.delivery?.status)){
    /* O retorno é a projeção da recuperação: para sessão antiga ela vive só
       em memória (pendentes juntas), então reler do disco a perderia. */
    record=conversations.recoverNativeConversation(live.session,{runtime})||record;}}catch{/* registro nulo chega à tela como conversationStatus.invalid */}
  const facts=engineFacts();
  const legacyMessages=kind==='pi'&&messages?legacyHistory(live.session):[];
  /* #4: o descritor guarda a referência; a tela/exportação precisa dos bytes. */
  const nativeMessages=native&&messages?attachments.resolveMessages(record?.messages||[],{runtime,descriptor:live.session}):[];
  /* #551: a marca de turno recusado vive no topo do descritor; a abertura
     (inclusive offline) pinta o mesmo histórico do connect. */
  const markedMessages=native&&messages?injectTurnMarks(nativeMessages,/** @type {any} */ (record)?.turnMarks||[]):nativeMessages;
  return {...agentMetadata(kind,native?live.bridge?.adapter?.controlsSnapshot?.():null),conversationStatus:native?{uncertain:record?.delivery?.status==='uncertain'||!!live.bridge?.uncertain,invalid:!record}:null,detectedOpenCode:openCodeBinary(),detectedOpenCodeOldVersion:facts.opencodeOld||'',visibleEngines:visible(),...(native&&messages?{messages:markedMessages}:{}),...(legacyMessages.length?{messages:legacyMessages}:{}),cards:live.cardHost?live.cardHost.list(live.session):[]};
 }
 function sessionInfo(file){
  const kind=engine(file);
  const record=isNative(kind)?descriptorCache.get(file):null;
  return record?{engine:kind,started:record.started,preview:record.preview,...(typeof record.model==='string'&&record.model?{model:record.model}:{}),...(record.origin?{origin:record.origin}:{}),...(record.handoff?{handoff:record.handoff}:{})}:{engine:kind,...(isNative(kind)?{preview:'Sessão indisponível — arquivo preservado'}:{})};
 }
 /* Perfil de estudo selecionado explicitamente (TUTOR/LEARNER da matéria,
   do vault ou dos templates): principal e chat lateral usam o MESMO texto.
   A escolha mora em `tutor-contract.cjs` (#180) para o painel Contexto
   mostrar exatamente o que vai ao modelo; a montagem do prompt de sistema
   mora em `src/agents/desk-prompts.cjs`. */
 function studyProfile(){
  return resolveTutorContract({courseId:live.courseId,course:live.course,vaultPath:live.config.vaultPath,deskDir,freeId:FREE_ID})
   .map(entry=>({name:entry.name,text:entry.text}));
 }
 /* Descritor, pasta própria da conversa e transcrição importada (uma vez). */
 function prepareNative(){
  const record=conversations.readNativeConversation(live.session,{runtime});
  if(!record)throw Error(message('err.opencode.recordMissing'));
  if(record.courseId!==live.courseId)throw Error(message('err.opencode.wrongCourse'));
  const cwd=path.join(runtime,'opencode-workspaces',record.id);fs.mkdirSync(cwd,{recursive:true});
  // Context is selected explicitly; no vault symlink or inherited profile.
  if(!record.importedTranscript&&!record.nativeEstablished&&record.messages?.length){
   record.importedTranscript=importedTranscriptFromMessages(record.messages);
   record.importedPrefixLength=record.messages.length;
   conversations.updateNativeConversation(live.session,{importedTranscript:record.importedTranscript,importedPrefixLength:record.importedPrefixLength},{runtime});
  }
  return {cwd,record};
 }
 /* OpenCode (#57): mesma pasta por conversa (`opencode-workspaces/<id>`), que
   vira o `location.directory` da sessão; o prompt vai no canal de instruções. */
 function prepareOpenCode(){
  const {cwd,record}=prepareNative();
  const promptOptions={profile:studyProfile(),transcript:record.importedTranscript||'',review:live.courseId!==FREE_ID,tutorLanguage:live.languageHost.tutor(),writingApp:live.state?.conferirApp?.app};
  return {cwd,systemPrompt:()=>openCodePrompt({...promptOptions,web:live.state?.webSearch===true}),record};
 }
 /* Preparação do chat lateral: workspace PRÓPRIO (record.id do descritor
    lateral), mesmo perfil de estudo e mesma recusa de matéria — nunca inicia
    outro motor como fallback. */
 function prepareSide(record,bookId=''){
  if(!record||record.courseId!==(bookId?'livro:'+bookId:live.courseId))throw Error(message('err.opencode.wrongCourse'));
  const cwd=path.join(runtime,'opencode-workspaces',record.id);fs.mkdirSync(cwd,{recursive:true});
  return cwd;
 }
 /* O lateral OpenCode (#74): o mesmo preparo, com o prompt do OpenCode.
   `sidechat` troca as ofertas da sessão principal pelo texto lateral: o MCP
   desse chat é `pdfOnly` e só tem ler_pdf e buscar_material (A4). */
 function prepareOpenCodeSide(record,bookId=''){
  const cwd=prepareSide(record,bookId);
  return {cwd,systemPrompt:openCodePrompt({profile:studyProfile(),sidechat:true,tutorLanguage:live.languageHost.tutor(),writingApp:live.state?.conferirApp?.app})};
 }
 function previewFile(file){
  if(isNative(engine(file)))return descriptorCache.get(file)?.preview||'';
  try{return sessionPreviewFromJsonl(fs.readFileSync(file,'utf8').slice(0,200000));}catch{return '';}
 }
 return {engine,isNative,openCodeBinary,openCodeDefault,defaultEngine,newSessionPath,resumeSession,engineFacts,engineFactsPrime,visibleEngines:visible,descriptorCache,conversationData,legacyHistory,sessionInfo,studyProfile,prepareOpenCode,prepareOpenCodeSide,previewFile};
}

module.exports={createTutorEngineHost};
