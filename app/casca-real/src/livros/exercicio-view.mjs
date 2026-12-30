// @ts-check
import {guardarRascunho,lerRascunho} from './rascunho.mjs';
import {t,formatNumber,LANGUAGE_EVENT} from '../ui-text.mjs';
import {registrarExercicioAberto} from './aberto.mjs';

function no(tag,classe='',texto=''){
 const el=document.createElement(tag);el.className=classe;el.textContent=texto;return el;
}

function linha(rotulo,texto,classe=''){
 const row=no('div','livros-exercicio-linha '+classe);
 row.append(no('b','',rotulo),no('span','',texto));return row;
}

/**
 * Mostra o cartão na conversa sem substituir seu histórico ou o compositor.
 * @param {{id:string,titulo?:string,painel:HTMLElement,signal:AbortSignal,review:(items:any[])=>void}} deps
 * @example const exercicio=montarExercicio({id,titulo:'Apostila',painel,signal,review});
 */
export function montarExercicio({id,titulo='',painel,signal,review}){
 const card=no('section','livros-exercicio'),head=no('div','livros-exercicio-head'),nome=no('strong'),pagina=no('span'),contagem=no('span');
 const pergunta=no('p','livros-exercicio-pergunta'),registros=no('div'),form=no('div','livros-exercicio-form');
 const campo=document.createElement('input'),conferir=document.createElement('button');
 const acoes=no('div','livros-exercicio-acoes'),dica=document.createElement('button'),ver=document.createElement('button');
 const status=no('p','livros-exercicio-status');
 card.hidden=true;card.tabIndex=-1;status.setAttribute('role','status');
 campo.autocomplete='off';campo.maxLength=400;conferir.type='button';conferir.className='primary';
 dica.type=ver.type='button';
 head.append(nome,pagina,contagem);form.append(campo,conferir);acoes.append(dica,ver);
 card.append(head,pergunta,registros,form,acoes,status);painel.append(card);
 let exercicioId='',recorte='',vez=0,ocupado=false,estado,aviso;
 function mensagem(){
  if(aviso==='retry')return t('livros.exercicio.retry');
  if(aviso==='notebookFull')return t('livros.exercicio.cadernoCheio');
  if(aviso==='notebookFailed')return t('livros.exercicio.cadernoErro');
  if(aviso==='invalid')return t('livros.exercicio.invalida');
  if(aviso==='busy'||ocupado)return t('livros.exercicio.aguarde');
  return estado&&!estado.available?t('livros.exercicio.semResposta'):'';
 }
 function controles(){
  campo.disabled=ocupado||!estado?.available;conferir.disabled=campo.disabled||!campo.value.trim();
  dica.disabled=ocupado||!estado?.available||!estado.canHint;ver.disabled=ocupado||!estado?.unlocked||!!estado?.answer;
  ver.title=estado?.available&&!estado.unlocked?t('livros.exercicio.depois'):'';
  if(ver.title)ver.setAttribute('aria-description',ver.title);else ver.removeAttribute('aria-description');
  status.textContent=mensagem();status.hidden=!status.textContent;
 }
 function pintar(){
  nome.textContent=estado?t('livros.exercicio.nome',{numero:estado.number}):'';card.setAttribute('aria-label',nome.textContent);
  pagina.textContent=estado?'p. '+formatNumber(estado.page):'';
  contagem.textContent=estado?t('livros.exercicio.contagem',{n:formatNumber(estado.hints.length)}):'';
  campo.placeholder=t('livros.exercicio.sua');campo.setAttribute('aria-label',campo.placeholder);
  conferir.textContent=t('livros.exercicio.conferir');ver.textContent=t('livros.exercicio.ver');
  dica.textContent=estado?.hints.length?t('livros.exercicio.outra'):t('livros.exercicio.pedir');
  if(estado&&recorte){
   const img=document.createElement('img');img.src=recorte;img.alt=estado.question;
   pergunta.replaceChildren(img);
  }else pergunta.textContent=estado?.question||'';
  const linhas=(estado?.hints||[]).map((texto,i)=>linha(t('livros.exercicio.dica',{n:formatNumber(i+1)}),texto));
  for(const {text,correct,feedback} of estado?.attempts||[]){
   const rotulo=correct?t('livros.exercicio.certa'):t('livros.exercicio.errada');
   linhas.push(linha((correct?'✓ ':'✕ ')+text,feedback||rotulo,correct?'is-correct':'is-wrong'));
  }
  if(estado?.answer)linhas.push(linha(t('livros.exercicio.resposta'),estado.answer+' · p. '+formatNumber(estado.answerPage)));
  registros.replaceChildren(...linhas);controles();
 }
 async function pedir(acao){
  const atual=vez,alvo=exercicioId;
  ocupado=true;aviso=undefined;pintar();
  try{
   const resultado=await window.desk.livrosExercicio(id,alvo,acao,acao==='conferir'?campo.value:undefined);
   const conferida=acao==='conferir'&&(!resultado.status||resultado.status.startsWith('notebook'));
   if(conferida)guardarRascunho(id,`exercicio:${alvo}`,'');
   if(signal.aborted)return;
   if(resultado.review)review(resultado.review);
   if(atual!==vez)return;
   estado=resultado.card;aviso=resultado.status;
   if(estado)registrarExercicioAberto({id,titulo,pagina:estado.page,exercicio:exercicioId,numero:estado.number,pergunta:estado.question});
   if(conferida)campo.value='';
  }catch{if(atual===vez)aviso='retry';}
  finally{
   if(!signal.aborted&&atual===vez){ocupado=false;pintar();}
  }
 }
 conferir.onclick=()=>{if(!conferir.disabled)void pedir('conferir');};
 campo.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();conferir.click();}};
 const rascunho=()=>guardarRascunho(id,`exercicio:${exercicioId}`,campo.value);
 campo.oninput=()=>{rascunho();controles();};dica.onclick=()=>void pedir('dica');ver.onclick=()=>void pedir('ver');
 window.addEventListener(LANGUAGE_EVENT,pintar,{signal});
 return {
  /** @param {string} alvo @param {string} [desenho] imagem do enunciado, quando o texto não garante a conta */
  abrir(alvo,desenho=''){
   recorte=desenho;
   if(alvo!==exercicioId){exercicioId=alvo;estado=undefined;campo.value=lerRascunho(id,`exercicio:${alvo}`);vez++;void pedir('abrir');}
   else if(!estado&&!ocupado){void pedir('abrir');}
   card.hidden=false;card.scrollIntoView({block:'nearest'});card.focus({preventScroll:true});
  },
  fechar(){card.hidden=true;},
 };
}
