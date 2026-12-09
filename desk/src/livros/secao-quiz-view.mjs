// @ts-check
import {t,formatNumber,LANGUAGE_EVENT} from '../ui-text.mjs';
import {toast} from '../state.mjs';
import {textoDaFalha,podeTentarDeNovo} from './falha-geracao.mjs';
import livrosCore from '../generated/livros.core.js';

function no(tag,classe='',texto=''){
 const el=document.createElement(tag);el.className=classe;el.textContent=texto;return el;
}

function botao(texto,acao,classe=''){
 const el=no('button',classe,texto);el.type='button';el.onclick=acao;return el;
}

/**
 * Pré-carrega a pergunta da seção atual e mostra o cartão somente na fronteira.
 * @param {{id:string,leitor:HTMLElement,signal:AbortSignal,atualizar:()=>void,
 * avancar:()=>void,review:(items:any[])=>void}} deps
 * @example const quiz=montarQuizSecao(deps);
 */
export function montarQuizSecao({id,leitor,signal,atualizar,avancar,review}){
 const painel=no('section','livros-quiz');
 painel.hidden=true;leitor.append(painel);
 let pagina=0,titulo='',sequencia=0,card,resultado,selecionada=null,gravando=false,erro=false,gerando=false,focarResposta=false;
 /** @type {{tipo:string,detalhe?:string}|null} */
 let falha=null;
 function pintar(){
  /* A pergunta ou a falha pode chegar com o painel ainda escondido: deixa o
     cartão pronto para o portão abrir sem um painel vazio (#519). */
  if(painel.hidden&&!card&&!falha)return;
  painel.setAttribute('aria-label',t('livros.quiz.titulo'));
  if(!card){
   if(gerando){
    const head=no('div','livros-quiz-head');
    head.append(no('strong','',t('livros.quiz.titulo')),no('span','',titulo));
    const status=no('p','livros-quiz-feedback',t('livros.quiz.preparando'));
    status.setAttribute('role','status');
    painel.replaceChildren(head,status);
    return;
   }
   if(!falha)return;
   const head=no('div','livros-quiz-head');
   head.append(no('strong','',t('livros.quiz.titulo')),no('span','',titulo));
   const status=no('p','livros-quiz-feedback',textoDaFalha(falha,{curto:'livros.quiz.curto',falhou:'livros.quiz.falhou'}));
   status.setAttribute('role','status');
   const rodape=no('div','livros-quiz-foot'),podeTentar=podeTentarDeNovo(falha);
   if(podeTentar)rodape.append(botao(t('livros.geracao.tentarDeNovo'),()=>void tentar(),'primary'));
   rodape.append(botao(t('livros.quiz.proxima'),avancar,podeTentar?'':'primary'));
   painel.replaceChildren(head,status,rodape);
   return;
  }
  const head=no('div','livros-quiz-head');
  head.append(no('strong','',t('livros.quiz.titulo')),no('span','',titulo),
   no('span','livros-quiz-fracao',t('livros.fracao',{n:formatNumber(1),total:formatNumber(1)})));
  const opcoes=no('div','livros-quiz-opcoes');
  card.options.forEach((rotulo,i)=>{
   const el=botao(rotulo,()=>void concluir(i+1));
   el.disabled=gravando||!!resultado;
   if(resultado&&rotulo===resultado.answer)el.classList.add('is-correct');
   else if(resultado&&i+1===selecionada)el.classList.add('is-wrong');
   opcoes.append(el);
  });
  const rodape=no('div','livros-quiz-foot');
  const acao=resultado?botao(t('livros.quiz.proxima'),avancar,'primary'):botao(t('livros.quiz.pular'),()=>void concluir(null));
  acao.disabled=gravando;rodape.append(acao,no('span','',t('livros.quiz.caderno')));
  painel.replaceChildren(head,no('p','livros-quiz-pergunta',card.question),opcoes,rodape);
  if(resultado||erro){
   const status=no('p','livros-quiz-feedback',erro?t('livros.quiz.erro'):resultado.correct?t('livros.quiz.certo'):
    t('livros.quiz.errado',{answer:resultado.answer}));
   status.setAttribute('role','status');rodape.before(status);
  }
 }
 function fechar(){
  painel.hidden=true;falha=null;gerando=false;painel.replaceChildren();atualizar();
 }
 async function concluir(opcao){
  if(gravando||resultado)return;
  const vez=sequencia;
  gravando=true;erro=false;selecionada=opcao;pintar();
  try{
   const valor=await window.desk.livrosQuizConcluir(id,pagina,opcao);
   if(valor?.review&&!signal.aborted)review(valor.review);
   if(vez!==sequencia||signal.aborted)return;
   if(valor?.notebookFull)toast(t('livros.quiz.cadernoCheio'));
   if(!valor||opcao===null){card=null;avancar();return;}
   resultado=valor;
  }catch{if(vez===sequencia&&!signal.aborted)erro=true;}
  finally{
   if(vez===sequencia&&!signal.aborted){
    gravando=false;pintar();atualizar();
    if(resultado)painel.querySelector('button.primary')?.focus();
   }
  }
 }
 /* "Tentar de novo" chama o mesmo abrir do host numa página limpa (o entrar
    ignora a mesma página de propósito). */
 function tentar(){
  const atual=pagina;
  pagina=0;
  entrar(atual,titulo);
  focarResposta=true;
  /* O retry mantém o painel aberto: mostra "Preparando" e recebe a nova
     pergunta/falha ali, em vez de sumir e obrigar outro Revelar. */
  painel.hidden=false;
  atualizar();
  pintar();
  painel.querySelector('button')?.focus();
 }
 function entrar(nova,nome){
  if(pagina===nova)return;
  const vez=++sequencia;
  pagina=nova;titulo=nome;card=null;falha=null;resultado=null;erro=false;gravando=false;focarResposta=false;
  fechar();
  if(!nova)return;
  gerando=true;
  void window.desk.livrosQuizAbrir(id,nova).then(valor=>{
   if(vez!==sequencia||signal.aborted)return;
   gerando=false;
   if(valor?.recuperado)toast(t('livros.quiz.recuperado'));
   if(valor?.falha){falha=valor.falha;focarResposta=false;}else card=valor;
   pintar();atualizar();
   if(falha)painel.querySelector('button')?.focus();
   else if(focarResposta){painel.querySelector('.livros-quiz-opcoes button')?.focus();focarResposta=false;}
  }).catch(error=>{
   if(vez!==sequencia||signal.aborted)return;
   gerando=false;
   /* O IPC pode rejeitar antes de o host montar a falha (arquivo do quiz
      corrompido, índice ilegível). A tela mostra a causa segura, nunca a
      mensagem crua com caminho (#519). */
   falha=/quiz-secoes\.json/.test(String(error?.message||''))?{tipo:'arquivo'}:{tipo:'motor'};
   pintar();atualizar();
   painel.querySelector('button')?.focus();
  });
 }
 window.addEventListener(LANGUAGE_EVENT,()=>{
  /* #660: já respondida ou gravando, só repinta os rótulos no idioma novo;
     no meio da pergunta, regenera no idioma novo com o painel aberto
     (Preparando), em vez de fechar e sumir com a pergunta sem aviso. */
  if(resultado||gravando){pintar();return;}
  const estavaAberto=!painel.hidden,atual=pagina;
  pagina=0;entrar(atual,titulo);
  if(estavaAberto&&atual){painel.hidden=false;atualizar();pintar();}
 },{signal});
 return {
  entrar,fechar,
  /* Gerando, pronto ou falho, o quiz está pendente e prende a fronteira:
     sem isto o leitor passaria sem ver a pergunta ou o motivo (#519). */
  pendente:()=>livrosCore.quizPendente(gerando,!!card&&!resultado,!!falha),
  aberto:()=>!painel.hidden,
  dispensar(){sequencia++;card=null;fechar();void window.desk.livrosQuizDispensar?.(id,pagina).catch(()=>{});},
  abrir(){
   painel.hidden=false;pintar();atualizar();
   painel.querySelector('button')?.focus();
  },
 };
}
