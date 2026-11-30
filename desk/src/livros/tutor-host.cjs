// @ts-check
'use strict';

const path=require('node:path');
const {readJson,atomicWrite}=require('../../json-file.cjs');
const conversas=require('../agents/conversations.cjs');
const {resolveImageParts}=require('../agents/conversation-attachments.cjs');
const {message}=require('../i18n.mjs');
const {localDoLivro,turnoDoLivro,falaDoLivro}=require('./tutor-contexto.mjs');
const {abrirIndiceTutor}=require('./tutor-leitura.cjs');

const textoDaFala=m=>(m?.content||[]).filter(p=>p.type==='text').map(p=>p.text).join('\n');
function falas(list,options){
 return list.filter(m=>m.role==='user'||m.role==='assistant').map(m=>{
  const fala={role:m.role,text:textoDaFala(m),timestamp:m.timestamp};
  if(m.role!=='user')return fala;
  const {ponto,...aluno}=falaDoLivro(fala.text);
  const imagem=ponto&&resolveImageParts(m.content,options)[0];
  return {...fala,...aluno,...(imagem?.data?{anexo:{...ponto,recorte:'data:'+imagem.mimeType+';base64,'+imagem.data}}:{})};
 }).filter(m=>m.text);
}

/**
 * Registra sessões nativas contínuas, separadas das conversas das matérias.
 * @param {{runtime:string,ipcMain:import('electron').IpcMain,allowSender:(e:any)=>boolean,engine:()=>string,
 * connect:(options:any)=>any,emit:(id:string,state:any)=>void,promptImages:(images:any)=>any,
 * ler:(id:string,args:{pagina?:number})=>Promise<any>,t:(key:string,args?:any)=>string}} deps
 * @example const tutor=registrarTutorLivro(deps);
 */
function registrarTutorLivro({runtime,ipcMain,allowSender,engine,connect,emit,promptImages,ler,t}){
 const canais=new Map();
 const enviando=new Map();
 const nome=id=>'livro:'+id;
 const registro=file=>conversas.readClaudeConversation(file,{runtime});
 const estado=(file,canal)=>{
  const record=registro(file);
  return {engine:record?.engine,mensagens:falas(canal?.messages()??record?.messages??[],{runtime,descriptor:file}),
   ocupado:!!canal?.isBusy(),incerto:canal?.isUncertain()??record?.delivery?.status==='uncertain'};
 };
 function vinculo(id,criar,fresh=false){
  const file=path.join(runtime,'livros',id,'tutor.json');
  const salvo=readJson(file);
  if(!fresh&&salvo&&conversas.NATIVE_ENGINES.includes(salvo.engine)&&typeof salvo.id==='string'&&/^[a-f0-9-]{36}$/.test(salvo.id)){
   const descriptor=conversas.descriptorPath(runtime,salvo.id,salvo.engine);
   if(registro(descriptor)?.courseId===nome(id))return descriptor;
  }
  if(!criar)return '';
  const motor=engine()==='claude'?'claude':'opencode';
  const descriptor=conversas.createClaudeConversation({runtime,courseId:nome(id),engine:motor});
  const criado=registro(descriptor);
  atomicWrite(file,JSON.stringify({id:criado?.id,engine:motor})+'\n');
  return descriptor;
 }
 function canalDoLivro(id,descriptor){
  if(canais.has(id))return canais.get(id);
  let canal;
  const notificar=e=>{
   if(!canal||canais.get(id)!==canal)return;
   emit(id,{...estado(descriptor,canal),
    ...(e.type==='desk_error'?{erro:e.message}:{})});
  };
  const onEvent=e=>{
   if(e.type==='agent_settled')queueMicrotask(()=>notificar(e));
   else if(['message_end','agent_start','desk_error'].includes(e.type))notificar(e);
  };
  canal=connect({id,descriptor,engine:registro(descriptor)?.engine,onEvent});
  canais.set(id,canal);
  return canal;
 }
 function handle(name,fn){
  ipcMain.handle(name,async(e,id,payload)=>{
   if(!allowSender(e))throw Error(message('livros.tutor.erro'));
   return fn(id,await abrirIndiceTutor(runtime,id),payload);
  });
 }
 handle('livros-tutor-abrir',(id,_leitura,options)=>{
  const canal=canais.get(id);
  if(options?.fresh===true){
   if(enviando.has(id)||canal?.isBusy())throw Error(message('livros.tutor.ocupado'));
   const file=vinculo(id,true,true);
   canais.delete(id);
   canal?.close();
   return estado(file,null);
  }
  const file=vinculo(id,false);
  if(file&&!canal)conversas.recoverClaudeConversation(file,{runtime});
  return file?estado(file,canal):{engine:engine(),mensagens:[],ocupado:false,incerto:false};
 });
 async function enviar(id,{indice,leuAte},payload,envio){
  const pergunta=typeof payload?.text==='string'?payload.text.trim():'';
  if(!pergunta||pergunta.length>16000)throw Error(message('livros.tutor.erro'));
  const ponto=payload?.ponto,pagina=Number.isSafeInteger(ponto?.pagina)?ponto.pagina:0;
  const local=localDoLivro(indice.secoes,pagina||leuAte.pagina);
  let contexto=t('livros.tutor.promptContexto',{livro:indice.titulo,limite:leuAte.pagina,passo:leuAte.passo});
  let images=[];
  if(ponto){
   if(indice.paginasRespostas.includes(pagina))throw Error(message('livros.tutor.erro'));
   const leitura=await ler(id,{pagina});
   const blocos=indice.blocos.filter(b=>b.pagina===pagina&&b.passo===ponto.passo);
   if(leitura.motivo||!blocos.length||(pagina===leuAte.pagina&&ponto.passo>leuAte.passo)||typeof ponto.recorte!=='string')throw Error(message('livros.tutor.erro'));
   images=promptImages([ponto.recorte]);
   if(images.length!==1)throw Error(message('livros.tutor.erro'));
   contexto+='\n'+t('livros.tutor.promptTrecho',{pagina,passo:ponto.passo,trecho:blocos.map(b=>b.texto).join('\n')});
  }
  if(envio.cancelado)return null;
  const file=vinculo(id,true),canal=canalDoLivro(id,file);
  if(canal.isBusy())throw Error(message('livros.tutor.ocupado'));
  envio.canal=canal;
  try{await canal.prompt({text:turnoDoLivro(pergunta,local.capitulo,contexto,ponto),images});}
  catch(error){
   if(canal.isUncertain())emit(id,estado(file,canal));
   throw error;
  }
  return estado(file,canal);
 }
 ipcMain.handle('livros-tutor-enviar',async(e,id,payload)=>{
  if(!allowSender(e))throw Error(message('livros.tutor.erro'));
  if(enviando.has(id))throw Error(message('livros.tutor.ocupado'));
  const envio={cancelado:false,canal:null};
  enviando.set(id,envio);
  try{return await enviar(id,await abrirIndiceTutor(runtime,id),payload,envio);}
  finally{enviando.delete(id);}
 });
 ipcMain.handle('livros-tutor-parar',(e,id)=>{
  if(!allowSender(e))throw Error(message('livros.tutor.erro'));
  const envio=enviando.get(id);
  if(!envio)return canais.get(id)?.abort();
  envio.cancelado=true;
  return envio.canal?.abort();
 });
 return {
  close(){for(const canal of canais.values())canal.close();canais.clear();}
 };
}

module.exports={registrarTutorLivro};
