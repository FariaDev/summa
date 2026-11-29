// @ts-check
'use strict';

const path=require('node:path');
const {readJson,atomicWrite}=require('../../json-file.cjs');
const conversas=require('../agents/conversations.cjs');
const {message}=require('../i18n.mjs');
const {localDoLivro,turnoDoLivro,falaDoLivro}=require('./tutor-contexto.mjs');
const {abrirIndiceTutor}=require('./tutor-leitura.cjs');

const textoDaFala=m=>(m?.content||[]).filter(p=>p.type==='text').map(p=>p.text).join('\n');
const falas=list=>list.filter(m=>m.role==='user'||m.role==='assistant').map(m=>({role:m.role,
 ...(m.role==='user'?falaDoLivro(textoDaFala(m)):{text:textoDaFala(m)}),timestamp:m.timestamp})).filter(m=>m.text);

/**
 * Registra sessões nativas contínuas, separadas das conversas das matérias.
 * @param {{runtime:string,ipcMain:import('electron').IpcMain,allowSender:(e:any)=>boolean,engine:()=>string,
 * connect:(options:any)=>any,emit:(id:string,state:any)=>void,promptImages:(images:any)=>any,
 * ler:(id:string,args:{pagina?:number})=>Promise<any>,t:(key:string,args?:any)=>string}} deps
 * @example const tutor=registrarTutorLivro(deps);
 */
function registrarTutorLivro({runtime,ipcMain,allowSender,engine,connect,emit,promptImages,ler,t}){
 const canais=new Map();
 const enviando=new Set();
 const nome=id=>'livro:'+id;
 const registro=file=>conversas.readClaudeConversation(file,{runtime});
 const estado=(file,canal)=>({engine:registro(file)?.engine,mensagens:falas(canal?.messages()??registro(file)?.messages??[]),ocupado:!!canal?.isBusy()});
 function vinculo(id,criar){
  const file=path.join(runtime,'livros',id,'tutor.json');
  const salvo=readJson(file);
  if(salvo&&conversas.NATIVE_ENGINES.includes(salvo.engine)&&typeof salvo.id==='string'&&/^[a-f0-9-]{36}$/.test(salvo.id)){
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
  const onEvent=e=>{
   if(!['message_end','agent_start','agent_settled','desk_error'].includes(e.type))return;
   const canal=canais.get(id);
   emit(id,{...estado(descriptor,canal),
    ...(e.type==='desk_error'?{erro:e.message}:{})});
  };
  const canal=connect({id,descriptor,engine:registro(descriptor)?.engine,onEvent});
  canais.set(id,canal);
  return canal;
 }
 function handle(name,fn){
  ipcMain.handle(name,async(e,id,payload)=>{
   if(!allowSender(e))throw Error(message('livros.tutor.erro'));
   return fn(id,await abrirIndiceTutor(runtime,id),payload);
  });
 }
 handle('livros-tutor-abrir',(id)=>{
  const file=vinculo(id,false);
  return file?estado(file,canais.get(id)):{engine:engine(),mensagens:[],ocupado:false};
 });
 async function enviar(id,{indice,leuAte},payload){
  const pergunta=typeof payload?.text==='string'?payload.text.trim():'';
  if(!pergunta||pergunta.length>16000)throw Error(message('livros.tutor.erro'));
  const ponto=payload?.ponto,pagina=Number.isSafeInteger(ponto?.pagina)?ponto.pagina:0;
  const local=localDoLivro(indice.secoes,pagina||leuAte.pagina);
  let contexto=t('livros.tutor.promptContexto',{livro:indice.titulo,limite:leuAte.pagina,passo:leuAte.passo});
  let images=[];
  if(ponto){
   const leitura=await ler(id,{pagina});
   const blocos=indice.blocos.filter(b=>b.pagina===pagina&&b.passo===ponto.passo);
   if(leitura.motivo||!blocos.length||(pagina===leuAte.pagina&&ponto.passo>leuAte.passo)||typeof ponto.recorte!=='string')throw Error(message('livros.tutor.erro'));
   images=promptImages([ponto.recorte]);
   if(images.length!==1)throw Error(message('livros.tutor.erro'));
   contexto+='\n'+t('livros.tutor.promptTrecho',{pagina,passo:ponto.passo,trecho:blocos.map(b=>b.texto).join('\n')});
  }
  const file=vinculo(id,true),canal=canalDoLivro(id,file);
  if(canal.isBusy())throw Error(message('livros.tutor.ocupado'));
  await canal.prompt({text:turnoDoLivro(pergunta,local.capitulo,contexto),images});
  return estado(file,canal);
 }
 handle('livros-tutor-enviar',async(id,leitura,payload)=>{
  if(enviando.has(id))throw Error(message('livros.tutor.ocupado'));
  enviando.add(id);
  try{return await enviar(id,leitura,payload);}
  finally{enviando.delete(id);}
 });
 handle('livros-tutor-parar',id=>canais.get(id)?.abort());
 return {
  close(){for(const canal of canais.values())canal.close();canais.clear();}
 };
}

module.exports={registrarTutorLivro};
