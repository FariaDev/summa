// @ts-check
import {t,formatNumber,LANGUAGE_EVENT} from '../ui-text.mjs';
import {toast} from '../state.mjs';
import {textoDaFalha,podeTentarDeNovo} from './falha-geracao.mjs';

function no(tag,classe='',texto=''){
 const el=document.createElement(tag);el.className=classe;el.textContent=texto;return el;
}

function botao(texto,acao,classe=''){
 const el=no('button',classe,texto);el.type='button';el.onclick=acao;return el;
}

/**
 * Prova opcional do capítulo: abre quando o aluno pede e nunca trava a leitura.
 * Mostra uma pergunta por vez, no mesmo painel do quiz da seção.
 * @param {{id:string,leitor:HTMLElement,signal:AbortSignal,atualizar:()=>void,review:(items:any[])=>void}} deps
 * @example const prova=montarProvaCapitulo(deps);prova.abrir(1,'Arrays');
 */
export function montarProvaCapitulo({id,leitor,signal,atualizar,review}){
 const painel=no('section','livros-quiz livros-prova');
 painel.hidden=true;leitor.append(painel);
 let sequencia=0,titulo='',capitulo=0,prova,indice=0,certas=0,resultado,selecionada=null,gravando=false,erro=false,estado='fechada',avisoLido=false;
 /** @type {{tipo:string,detalhe?:string}|null} */
 let falha=null;
 /* Diz por que a prova não saiu (#519): capítulo curto, ou o motor sem resposta. */
 function cabecalho(){
  const head=no('div','livros-quiz-head');
  head.append(no('strong','',t('livros.prova.titulo')),no('span','',titulo));
  if(prova&&estado==='pergunta')head.append(no('span','livros-quiz-fracao',
   t('livros.fracao',{n:formatNumber(indice+1),total:formatNumber(prova.perguntas.length)})));
  return head;
 }
 function pintar(){
  if(painel.hidden)return;
  painel.setAttribute('aria-label',t('livros.prova.titulo'));
  if(estado==='gerando'||estado==='falhou'||estado==='fim'){
   const texto=estado==='gerando'?t('livros.prova.gerando'):estado==='falhou'?
    textoDaFalha(falha,{curto:'livros.prova.curto',falhou:'livros.prova.falhou'}):
    t('livros.prova.fim',{certas:formatNumber(certas),total:formatNumber(prova.perguntas.length)});
   const status=no('p','livros-quiz-feedback',texto);status.setAttribute('role','status');
   const rodape=no('div','livros-quiz-foot');
   if(estado==='falhou'){
    const tentar=podeTentarDeNovo(falha);
    if(tentar)rodape.append(botao(t('livros.geracao.tentarDeNovo'),()=>void abrir(capitulo,titulo),'primary'));
    rodape.append(botao(t('livros.prova.fechar'),fechar,tentar?'':'primary'));
   }else{
    rodape.append(botao(t('livros.prova.fechar'),fechar,estado==='gerando'?'':'primary'),
     ...(estado==='fim'?[no('span','',t('livros.quiz.caderno'))]:[]));
   }
   painel.replaceChildren(cabecalho(),status,rodape);
   return;
  }
  const pergunta=prova.perguntas[indice];
  const opcoes=no('div','livros-quiz-opcoes');
  pergunta.options.forEach((rotulo,i)=>{
   const el=botao(rotulo,()=>void concluir(i+1));
   el.disabled=gravando||!!resultado;
   if(resultado&&rotulo===resultado.answer)el.classList.add('is-correct');
   else if(resultado&&i+1===selecionada)el.classList.add('is-wrong');
   opcoes.append(el);
  });
  const ultima=indice===prova.perguntas.length-1;
  const rodape=no('div','livros-quiz-foot');
  const acao=resultado?botao(t(ultima?'livros.prova.concluir':'livros.quiz.proxima'),seguir,'primary'):
   botao(t('livros.quiz.pular'),()=>void concluir(null));
  acao.disabled=gravando;
  rodape.append(acao,botao(t('livros.prova.sair'),fechar),no('span','',t('livros.quiz.caderno')));
  const aviso=prova.aviso&&!avisoLido?no('p','livros-quiz-feedback',
   t('livros.prova.aviso',{count:prova.aviso.faltando,total:formatNumber(prova.aviso.total)})):null;
  if(aviso){aviso.setAttribute('role','status');avisoLido=true;}
  painel.replaceChildren(cabecalho(),...(aviso?[aviso]:[]),no('p','livros-quiz-pergunta',pergunta.question),opcoes,rodape);
  if(resultado||erro){
   const status=no('p','livros-quiz-feedback',erro?t('livros.quiz.erro'):resultado.correct?t('livros.quiz.certo'):
    t('livros.quiz.errado',{answer:resultado.answer}));
   status.setAttribute('role','status');rodape.before(status);
  }
 }
 function seguir(){
  resultado=null;selecionada=null;
  if(indice>=prova.perguntas.length-1)estado='fim';else indice++;
  pintar();painel.querySelector('button')?.focus();
 }
 function fechar(){
  sequencia++;estado='fechada';prova=undefined;resultado=null;avisoLido=false;
  painel.hidden=true;painel.replaceChildren();atualizar();
 }
 async function concluir(opcao){
  if(gravando||resultado||estado!=='pergunta')return;
  const vez=sequencia,posicao=indice;
  gravando=true;erro=false;selecionada=opcao;pintar();
  try{
   const valor=await window.desk.livrosProvaConcluir(id,capitulo,posicao,opcao);
   if(valor?.review&&!signal.aborted)review(valor.review);
   if(vez!==sequencia||signal.aborted)return;
   if(valor?.notebookFull)toast(t('livros.quiz.cadernoCheio'));
   if(!valor)erro=true;
   else{
    resultado=valor;if(valor.correct)certas++;
   }
  }catch{if(vez===sequencia&&!signal.aborted)erro=true;}
  finally{
   if(vez===sequencia&&!signal.aborted){
    gravando=false;pintar();
    if(resultado)painel.querySelector('button.primary')?.focus();
   }
  }
 }
 /** @param {number} numero @param {string} nome */
 async function abrir(numero,nome){
  const vez=++sequencia;
  capitulo=numero;titulo=nome;falha=null;prova=undefined;indice=0;certas=0;resultado=null;selecionada=null;erro=false;gravando=false;avisoLido=false;
  estado='gerando';painel.hidden=false;pintar();atualizar();painel.querySelector('button')?.focus();
  const valor=await window.desk.livrosProvaAbrir(id,numero).catch(()=>null);
  if(vez!==sequencia||signal.aborted)return;
  if(!valor?.perguntas?.length){falha=valor?.falha||null;estado='falhou';pintar();return;}
  prova=valor;certas=valor.certas||0;
  const feitas=new Set(valor.respondidas||[]);
  indice=valor.perguntas.findIndex((_,i)=>!feitas.has(i));
  estado=indice<0?'fim':'pergunta';
  if(indice<0)indice=valor.perguntas.length-1;
  pintar();painel.querySelector('button')?.focus();
 }
 /* #660: trocar o idioma com a prova aberta recarrega no idioma novo (o host
    devolve certas/respondidas e a prova retoma da primeira sem resposta);
    já respondida ou gravando, só repinta os rótulos. */
 window.addEventListener(LANGUAGE_EVENT,()=>{
  if(estado==='fechada')return;
  if(resultado||gravando){pintar();return;}
  void abrir(capitulo,titulo);
 },{signal});
 return {aberto:()=>!painel.hidden,fechar,abrir};
}
