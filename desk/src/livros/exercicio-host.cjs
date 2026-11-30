// @ts-check
'use strict';
const path=require('node:path');
const {readJson,atomicWrite}=require('../../json-file.cjs');
const review=require('../../review.cjs');
const core=require('../generated/livros.core.js').default;
const reviewCore=require('../generated/review.core.js').default;
const {abrirIndiceTutor}=require('./tutor-leitura.cjs');
const {pedirAoTutorExercicio}=require('./exercicio-tutor.cjs');

const arquivo=(runtime,id)=>path.join(runtime,'livros',id,'exercicios.json');
const vazio=()=>({hints:[],attempts:[],seen:false,noted:false});
const semNumero=texto=>String(texto||'').replace(/^\s*\d+\.\d+(?:[.):])?\s*/,'').trim();

/** @param {string} runtime @param {string} id @param {string} exercicioId
 * @example tentativasExercicio(runtime,id,'2:4');
 */
function tentativasExercicio(runtime,id,exercicioId){
 return readJson(arquivo(runtime,id))?.[exercicioId]?.attempts?.length||0;
}

function definirExercicio(indice,exercicioId){
 const bloco=indice.blocos.find(b=>b.exercicio&&b.exercicioId===exercicioId);
 if(!bloco)return null;
 const resposta=indice.respostas?.[exercicioId];
 return {id:exercicioId,number:bloco.exercicio,page:bloco.pagina,question:semNumero(bloco.texto),answer:semNumero(resposta?.texto),
  answerPage:resposta?.pagina,book:indice.titulo};
}

function cartao(exercicio,estado){
 const {number,page,question,answer,answerPage}=exercicio,{hints,attempts,seen}=estado;
 const unlocked=core.respostaVisivel(attempts.length);
 return {number,page,question,hints,attempts,available:!!answer,unlocked,canHint:core.podePedirDica(hints.length),
  ...(unlocked&&seen&&answer?{answer,answerPage}:{})};
}

function registrarNoCaderno(runtime,id,exercicio,estado,errada){
 const {question,answer,book,page}=exercicio,courseId='livro:'+id;
 const tentativa=errada||estado.attempts.findLast(t=>!t.correct)||estado.attempts.at(-1);
 const solution=core.respostaVisivel(estado.attempts.length)?answer:'';
 const item={question,attempt:tentativa?.text||'',solution,ref:{name:book,page,path:courseId}};
 if(!estado.noted){review.reviewSave(runtime,{courseId,mode:'add',item});return true;}
 const chave=review.normalizeOne(item);
 const anterior=review.readItems(runtime,courseId).find(one=>one.question===chave?.question&&one.ref.page===page&&one.ref.path===courseId);
 if(!anterior||(anterior.attempt||!errada)&&(anterior.solution||!solution))return false;
 review.reviewSave(runtime,{courseId,mode:'edit',key:anterior,item:{...anterior,
  attempt:anterior.attempt||errada?.text||'',solution:anterior.solution||solution}});
 return true;
}

/**
 * Persiste o cartão por número do exercício; uma chamada do tutor por cartão de cada vez.
 * @param {{runtime:string,ipcMain:import('electron').IpcMain,allowSender:Function,language:()=>string,worker:Function,reviewPayload:Function}} deps
 * @example const exercicios=registrarExercicios(deps);
 */
function registrarExercicios({runtime,ipcMain,allowSender,language,worker,reviewPayload}){
 const pendentes=new Set(),controller=new AbortController();
 ipcMain.handle('livros-exercicio',async(event,id,exercicioId,acao,tentativa)=>{
  if(!allowSender(event)||typeof exercicioId!=='string'||!/^\d+:\d+$/.test(exercicioId))throw Error('livros: exercício inválido');
  const {indice}=await abrirIndiceTutor(runtime,id),exercicio=definirExercicio(indice,exercicioId);
  if(!exercicio)throw Error('livros: exercício não encontrado');
  const file=arquivo(runtime,id),estado=readJson(file)?.[exercicioId]||vazio();
  if(acao==='abrir')return {card:cartao(exercicio,estado)};
  const chave=id+':'+exercicioId;
  if(pendentes.has(chave))return {card:cartao(exercicio,estado),status:'busy'};
  pendentes.add(chave);
  try{return await agir(file,id,exercicio,estado,acao,tentativa);}
  finally{pendentes.delete(chave);}
 });
 async function agir(file,id,exercicio,estado,acao,tentativa){
  const {id:exercicioId,question,answer}=exercicio,{hints,attempts}=estado;
  const retornar=(status,extra={})=>({card:cartao(exercicio,estado),status,...extra});
  if(!answer)return retornar('unavailable');
  if(acao==='ver'&&!core.respostaVisivel(attempts.length))return retornar('locked');
  if(acao==='dica'&&!core.podePedirDica(hints.length))return retornar('limit');
  const texto=typeof tentativa==='string'?tentativa.trim():'';
  if(acao==='conferir'&&(!texto||texto.length>Number(reviewCore.maxAttempt())))return retornar('invalid');
  let errada;
  if(acao==='ver')estado.seen=true;
  else if(acao==='conferir'||acao==='dica'){
   const contexto={question,answer,hints,...(acao==='conferir'?{attempt:texto}:{})};
   const retorno=await pedirAoTutorExercicio({runtime,worker,signal:controller.signal,idioma:language(),dicas:hints.length,contexto}).catch(()=>null);
   if(!retorno)return retornar('retry');
   if(acao==='dica')hints.push(retorno.text);
   else{
    const registro={text:texto,correct:retorno.correct,feedback:retorno.text};
    attempts.push(registro);
    if(!registro.correct)errada=registro;
   }
  }else return retornar('invalid');
  let status,atualizacao={};
  if(core.revisaExercicio(!!errada,acao==='ver',hints.length)){
   try{
    if(registrarNoCaderno(runtime,id,exercicio,estado,errada))atualizacao={review:reviewPayload()};
    estado.noted=true;
   }catch(error){status=error instanceof review.ReviewStoreFullError?'notebookFull':'notebookFailed';}
  }
  atomicWrite(file,JSON.stringify({...readJson(file),[exercicioId]:estado})+'\n');
  return retornar(status,atualizacao);
 }
 return {close(){controller.abort();}};
}

module.exports={registrarExercicios,tentativasExercicio};
