// @ts-check
'use strict';

const path=require('node:path');
const {readJson,atomicWrite}=require('../../json-file.cjs');
const conversas=require('../agents/conversations.cjs');
const {resolveImageParts}=require('../agents/conversation-attachments.cjs');
const {message}=require('../i18n.mjs');
const {injectTurnMarks}=require('../agents/turn-marks.mts');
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
 *
 * Modelo e esforço (#521): a conversa nova nasce com `openCodeDefault()` (o
 * mesmo do tutor principal); a troca chega por `livros-tutor-selecao` e fica
 * no descritor da conversa, como no chat lateral. Reabrir o livro relê o
 * descritor, então a escolha volta.
 * @param {{runtime:string,registrar:import('../../types/host-deps').IpcRegistrar,allowSender:(e:any)=>boolean,engine:()=>string,
 * connect:(options:any)=>any,emit:(id:string,state:any)=>void,promptImages:(images:any)=>any,
 * ler:(id:string,args:{pagina?:number})=>Promise<any>,t:(key:string,args?:any)=>string,
 * openCodeDefault?:()=>{model?:string,effort?:string}}} deps
 * @example const tutor=registrarTutorLivro(deps);
 */
function registrarTutorLivro({runtime,registrar,allowSender,engine,connect,emit,promptImages,ler,t,openCodeDefault=()=>({})}){
 const canais=new Map();
 const enviando=new Map();
 /** Erro do último turno por descritor: o painel mostra a causa, não só o
  * `desk_error` que passou (#521). Some no turno seguinte e na sessão nova. */
 const erros=new Map();
 const nome=id=>'livro:'+id;
 const registro=file=>conversas.readNativeConversation(file,{runtime});
 /* #653: a marca do último turno recusado sem resposta depois dela. É o aviso
    do painel ao reabrir (o mapa de erros é da sessão); turno novo ocupado não
    ressuscita a marca antiga — a dele chega pelo `turn_mark`. */
 function textoDaMarca(lista){
  let marca='',respondeu=false;
  for(const m of Array.isArray(lista)?lista:[]){
   if(m?.role==='user'){marca='';respondeu=false;continue;}
   if(m?.turnMark?.text){marca=String(m.turnMark.text);respondeu=false;continue;}
   if(marca&&!respondeu&&m?.role==='assistant'&&textoDaFala(m).trim())respondeu=true;
  }
  return respondeu?'':marca;
 }
 const estado=(file,canal,recuperado)=>{
  /* `recuperado` é a projeção em memória da reabertura: para sessão de motor
     fora da vista ela não está no disco (pendentes juntas só aqui). */
  const record=recuperado||registro(file);
  /* #653: com canal, as mensagens já vêm com as marcas injetadas (a fonte é o
     serviço, como no lateral); sem canal, do topo do descritor. */
  const lista=canal?.messages()??injectTurnMarks(record?.messages??[],record?.turnMarks||[]);
  return {engine:record?.engine,mensagens:falas(lista,{runtime,descriptor:file}),
   ocupado:!!canal?.isBusy(),incerto:canal?.isUncertain()??record?.delivery?.status==='uncertain',
   modelo:typeof record?.model==='string'?record.model:'',
   esforco:typeof record?.effort==='string'?record.effort:'',
   erro:erros.get(file)||(canal?.isBusy()?'':textoDaMarca(lista))};
 };
 /* Só modelo e esforço entram na conversa nova: o retorno do `openCodeDefault`
    é de confiança, mas o descritor não ganha campo que não conhece. */
 function padraoDoMotor(){
  const escolha=openCodeDefault()||{};
  return {model:typeof escolha.model==='string'&&escolha.model?escolha.model:undefined,
   effort:typeof escolha.effort==='string'&&escolha.effort?escolha.effort:undefined};
 }
 function vinculo(id,criar,fresh=false){
  const file=path.join(runtime,'livros',id,'tutor.json');
  const salvo=readJson(file);
  if(!fresh&&salvo&&conversas.NATIVE_ENGINES.includes(salvo.engine)&&typeof salvo.id==='string'&&/^[a-f0-9-]{36}$/.test(salvo.id)){
   const descriptor=conversas.descriptorPath(runtime,salvo.id,salvo.engine);
   if(registro(descriptor)?.courseId===nome(id))return descriptor;
  }
  if(!criar)return '';
  const motor='opencode';
  const descriptor=conversas.createNativeConversation({runtime,courseId:nome(id),engine:motor,
   ...padraoDoMotor()});
  const criado=registro(descriptor);
  atomicWrite(file,JSON.stringify({id:criado?.id,engine:motor})+'\n');
  return descriptor;
 }
 /* A falha do turno chega por `desk_error` (com a frase do provedor) ou por
    `message_end` do assistente (`errorMessage`); o `agent_settled` sem frase
    fecha o turno com o aviso genérico. Acumular num mapa, em vez de espremer
    no estado de cada evento, mantém a frase até o próximo turno. */
 function anotarErro(file,evento){
  /* #653: a marca da recusa (e o aviso atrasado da #657) são a frase do painel,
     não a falha genérica do `agent_settled`. */
  const mensagem=evento.type==='desk_error'?evento.message:
   evento.type==='turn_mark'||(evento.type==='desk_warn'&&evento.code==='OPENCODE_MODEL_UNAVAILABLE')?evento.message:
   evento.type==='message_end'&&evento.message?.role==='assistant'?evento.message.errorMessage:
   evento.type==='agent_settled'&&evento.isError===true?evento.message:'';
  if(mensagem)erros.set(file,String(mensagem));
  else if(evento.type==='agent_settled'&&evento.isError===true&&!erros.get(file))erros.set(file,message('opencode.event.turnFailed'));
  if(evento.type==='agent_start'||evento.type==='turn_start')erros.delete(file);
 }
 function canalDoLivro(id,descriptor){
  if(canais.has(id))return canais.get(id);
  let canal;
  const notificar=e=>{
   if(!canal||canais.get(id)!==canal)return;
   anotarErro(descriptor,e);
   emit(id,estado(descriptor,canal));
  };
  const onEvent=e=>{
   if(e.type==='agent_settled')queueMicrotask(()=>notificar(e));
   else if(['message_end','agent_start','turn_start','desk_error','turn_mark'].includes(e.type))notificar(e);
   else if(e.type==='desk_warn'&&e.code==='OPENCODE_MODEL_UNAVAILABLE')notificar(e);
  };
  canal=connect({id,descriptor,engine:registro(descriptor)?.engine,onEvent});
  canais.set(id,canal);
  return canal;
 }
 function handle(name,fn){
  registrar.handle(name,async(e,id,payload)=>{
   if(!allowSender(e))throw Error(message('livros.tutor.erro'));
   return fn(id,await abrirIndiceTutor(runtime,id),payload);
  });
 }
 handle('livros-tutor-abrir',(id,_leitura,options)=>{
  const canal=canais.get(id);
  if(options?.fresh===true){
   if(enviando.has(id)||canal?.isBusy())throw Error(message('livros.tutor.ocupado'));
   const anterior=vinculo(id,false);
   const file=vinculo(id,true,true);
   if(anterior)erros.delete(anterior);
   canais.delete(id);
   canal?.close();
   return estado(file,null);
  }
  const file=vinculo(id,false);
  const recuperado=file&&!canal?conversas.recoverNativeConversation(file,{runtime}):null;
  if(file)return estado(file,canal,recuperado);
  /* Sem conversa ainda, o painel mostra o padrão que a próxima vai receber;
     a conversa nasce no primeiro envio (ou na primeira troca de modelo). */
  const inicial=padraoDoMotor();
  return {engine:engine(),mensagens:[],ocupado:false,incerto:false,modelo:inicial.model||'',esforco:inicial.effort||'',erro:''};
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
  erros.delete(file);
  try{await canal.prompt({text:turnoDoLivro(pergunta,local.capitulo,contexto,ponto),images});}
  catch(error){
   erros.set(file,String(error?.message||error));
   if(canal.isUncertain())emit(id,estado(file,canal));
   throw error;
  }
  return estado(file,canal);
 }
 registrar.handle('livros-tutor-enviar',async(e,id,payload)=>{
  if(!allowSender(e))throw Error(message('livros.tutor.erro'));
  if(enviando.has(id))throw Error(message('livros.tutor.ocupado'));
  const envio={cancelado:false,canal:null};
  enviando.set(id,envio);
  try{return await enviar(id,await abrirIndiceTutor(runtime,id),payload,envio);}
  finally{enviando.delete(id);}
 });
 /* Modelo e esforço da conversa do livro (#521): mesmo formato da troca do
    tutor (`{model:{provider,id}}` e `{level}`), aplicado SÓ ao descritor deste
    livro. Devolve o estado inteiro para o painel repintar a escolha e a
    mensagem do turno sem uma segunda chamada. */
 async function selecionar(id,payload){
  if(enviando.has(id))throw Error(message('livros.tutor.ocupado'));
  const pedido=payload&&typeof payload==='object'&&!Array.isArray(payload)?payload:{};
  const file=vinculo(id,true),canal=canalDoLivro(id,file);
  if(canal.isBusy())throw Error(message('livros.tutor.ocupado'));
  if(typeof canal.setSelection!=='function')throw Error(message('err.model.notInTutor'));
  const troca={};
  if(Object.hasOwn(pedido,'model'))troca.model=pedido.model;
  if(Object.hasOwn(pedido,'level'))troca.level=pedido.level;
  if(!Object.keys(troca).length)return estado(file,canal);
  try{await canal.setSelection(troca);}
  catch(error){
   erros.set(file,String(error?.message||error));
   emit(id,estado(file,canal));
   throw error;
  }
  erros.delete(file);
  const novo=estado(file,canal);
  emit(id,novo);
  return novo;
 }
 registrar.handle('livros-tutor-selecao',async(e,id,payload)=>{
  if(!allowSender(e))throw Error(message('livros.tutor.erro'));
  await abrirIndiceTutor(runtime,id);
  return selecionar(id,payload);
 });
 registrar.handle('livros-tutor-parar',(e,id)=>{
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
