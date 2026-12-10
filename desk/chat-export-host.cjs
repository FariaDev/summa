// @ts-check
'use strict';

const fs=require('node:fs');
const path=require('node:path');
const conversations=require('./src/agents/conversations.cjs');
const attachments=require('./src/agents/conversation-attachments.cjs');
const history=require('./src/agents/history.cjs');
const {exportConversationMarkdown}=history;
const {message}=require('./src/i18n.mjs');
const {isImageOnlyPrompt}=require('./src/image-only-send.mjs');

/* Exportação da conversa ativa para Markdown (#43 fase 2: saiu do main.cjs).
   Pi lê o JSONL da sessão; os nativos leem o registro da conversa. Vai para
   o cofre (`vaultPath`) ou para `runtime/exported`; fora do runtime de
   teste, pergunta onde salvar. */

/**
 * Registra o handler `export-chat`.
 * Recebe o `registrar`, o `live` do main, o runtime (e o de teste, que salva sem diálogo),
 * o diálogo e o shell do Electron e as funções do host do tutor.
 * @param {{registrar: import('./types/host-deps').IpcRegistrar, live: import('./main.cjs').DeskLive, runtime: string, envRuntime?: string, dialog: import('./types/host-deps').Dialog,
 *   shell: typeof import('electron').shell, appendLog: import('./types/host-deps').AppendLog, engine: import('./types/main-hosts').TutorEngineHost['engine']}} options
 * @returns {void}
 * @example registerChatExportHost({registrar,live,runtime,envRuntime,dialog,shell,appendLog,engine});
 */
function registerChatExportHost({registrar,live,runtime,envRuntime,dialog,shell,appendLog,engine}){
 /* Rótulos do arquivo exportado no idioma da interface (#41). */
 const exportLabels=()=>({
  you:live.languageHost.t('export.you'),
  imageAttached:live.languageHost.t('export.imageAttached'),
  imageMarkedPage:(page,file)=>live.languageHost.t(file?'talk.imageMarkedPageFile':'talk.imageMarkedPage',{page,file}),
  exportedOn:(iso)=>live.languageHost.t('export.exportedOn',{date:iso}),
 });
 registrar.handle('export-chat',async()=>{ const courseName=live.courses.find(c=>c.id===live.courseId)?.name||live.courseId||live.languageHost.t('export.fallbackCourse');
  let records=[];
  try{
   records=fs.readFileSync(live.session,'utf8').split('\n').filter(Boolean).map(line=>{try{return JSON.parse(line);}catch{return null;}}).filter(Boolean);
  }catch(error){appendLog('desk',`exportação: histórico da sessão ilegível: ${error.message}`);}
  const labels=exportLabels();
  const parts=[];
  for(const record of records){
   const m=record?.message;
   if(!m||!['user','assistant'].includes(m.role))continue;
   let text='';
   for(const part of Array.isArray(m.content)?m.content:[]){
    /* Envio só com imagem (#109): a marca e a frase padrão não vão ao arquivo. */
    if(part?.type==='text'&&!(m.role==='user'&&isImageOnlyPrompt(part.text)))text+=(text?'\n':'')+String(part.text||'');
    else if(part?.type==='image')text+=(text?'\n':'')+labels.imageAttached;
   }
   if(!text.trim())continue;
   parts.push(`## ${m.role==='user'?labels.you:'Pi'}\n\n${text.trim()}`);
  }
  let body=`# Summa — ${courseName}\n\n${labels.exportedOn(new Date().toISOString())}\n\n`+(parts.length?parts.join('\n\n')+'\n':'');
  const kind=engine();
  if(conversations.NATIVE_ENGINES.includes(kind)){
   /* Exportar no meio do turno leva o que já chegou (#116). */
   live.bridge?.flush?.();
   const record=live.bridge?conversations.readNativeConversation(live.session,{runtime}):conversations.recoverNativeConversation(live.session,{runtime});
   if(!record)throw Error(message(kind==='claude'?'err.claude.recordMissingShort':'err.opencode.recordMissing'));
   /* #4: a exportação precisa dos bytes; o descritor guarda só a referência. */
   const stored=attachments.resolveMessages(record.messages||[],{runtime,descriptor:live.session});
   /* O descritor já guarda as mensagens que o serviço viu (#57). */
   body=exportConversationMarkdown({courseName,engine:kind,messages:stored,turnMarks:record.turnMarks||[],translate:raw=>live.languageHost.text(String(raw)),labels});
  }
  const safe=courseName.replace(/[\\/:*?"<>|]+/g,'-').replace(/^[\s.]+|[\s.]+$/g,'').trim()||live.languageHost.t('export.fallbackName');
  const now=new Date(),pad=n=>String(n).padStart(2,'0');
  const name=`Mesa — ${safe} — ${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}.md`;
  const dir=live.config.vaultPath&&fs.existsSync(live.config.vaultPath)?path.join(live.config.vaultPath,'Summa'):path.join(runtime,'exported');
  fs.mkdirSync(dir,{recursive:true});
  const target=path.join(dir,name);
  if(envRuntime){
   fs.writeFileSync(target,body);
   return {saved:true,file:target};
  }
  const r=await dialog.showSaveDialog(live.win,{defaultPath:target});
  if(r.canceled||!r.filePath)return {saved:false};
  fs.writeFileSync(r.filePath,body);
  shell.showItemInFolder(r.filePath);
  return {saved:true,file:r.filePath};
 });
}

module.exports={registerChatExportHost};
