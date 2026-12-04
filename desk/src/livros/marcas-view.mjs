// @ts-check
import {icon} from '../../icons.mjs';
import {t,formatNumber,LANGUAGE_EVENT} from '../ui-text.mjs';

/* Popover Marcas do leitor de Livros (#346): marcar a página atual, guardar o
   passo revelado como trecho com nota e voltar a eles. O host deriva o texto do
   índice e recusa o que ainda não foi lido (marcas-host.cjs). */

/** @typedef {import('./marcas-host.cjs').Marcas} Marcas */
/** @typedef {import('./marcas-host.cjs').Trecho} Trecho */

function no(tag,classe='',texto=''){
 const el=document.createElement(tag);
 el.className=classe;el.textContent=texto;
 return el;
}

function botao(classe,texto,rotulo=''){
 const el=no('button',classe,texto);
 el.type='button';
 if(rotulo)el.setAttribute('aria-label',rotulo);
 return el;
}

function icone(svg,rotulo){
 const el=botao('icon-btn','',rotulo);
 el.innerHTML=icon(svg);
 return el;
}

/**
 * Liga o popover de marcas ao leitor. O leitor abre e fecha o popover; aqui
 * moram a lista, o formulário do trecho e o IPC.
 * @param {{id:string,pop:HTMLElement,gatilho:HTMLElement,signal:AbortSignal,
 *  pagina:()=>number,rotulo:(pagina:number)=>string,irPara:(pagina:number)=>void,
 *  perguntar:(trecho:Trecho)=>void,fechar:()=>void}} opcoes
 * @example const marcas=montarMarcas({id,pop,gatilho,signal,pagina:()=>1,rotulo:String,irPara,perguntar,fechar});
 */
export function montarMarcas({id,pop,gatilho,signal,pagina,rotulo,irPara,perguntar,fechar}){
 /** @type {Marcas} */
 let marcas={paginas:[],trechos:[]};
 /** @type {{pagina:number,passo:number,texto:string,nota?:string}|null} */
 let rascunho=null;
 const status=no('p','livros-marcas-erro');
 status.setAttribute('role','status');
 const marcada=()=>marcas.paginas.some(p=>p.pagina===pagina());
 function sinalizar(){gatilho.classList.toggle('is-marked',marcada());}
 async function gravar(op){
  status.textContent='';
  try{
   marcas=await window.desk.livrosMarcar(id,op);
   if(signal.aborted)return false;
   sinalizar();return true;
  }catch{
   if(!signal.aborted)status.textContent=t('livros.marcas.erro');
   return false;
  }
 }
 function linhaPagina({pagina:n}){
  const linha=no('div','livros-marcas-linha'),ir=botao('livros-marcas-ir','');
  ir.append(no('span','',rotulo(n)),no('span','livros-numero',t('livros.marcas.pagina',{n:formatNumber(n)})));
  ir.onclick=()=>{fechar();irPara(n);};
  const tirar=icone('close',t('livros.marcas.desmarcarPagina',{n:formatNumber(n)}));
  tirar.onclick=async()=>{if(await gravar({tipo:'pagina',pagina:n,marcar:false}))lista();};
  linha.append(ir,tirar);
  return linha;
 }
 function linhaTrecho(trecho){
  const linha=no('div','livros-marcas-linha livros-marcas-trecho'),ir=botao('livros-marcas-ir','');
  ir.append(no('q','',trecho.texto));
  if(trecho.nota)ir.append(no('span','livros-marcas-nota',trecho.nota));
  ir.append(no('span','livros-numero',t('livros.marcas.pagina',{n:formatNumber(trecho.pagina)})));
  ir.onclick=()=>{fechar();irPara(trecho.pagina);};
  const pedir=icone('messageSquare',t('livros.marcas.perguntar'));
  pedir.onclick=()=>{fechar();perguntar(trecho);};
  const tirar=icone('close',t('livros.marcas.remover'));
  tirar.onclick=async()=>{if(await gravar({tipo:'remover',id:trecho.id}))lista();};
  linha.append(ir,pedir,tirar);
  return linha;
 }
 function grupo(chave,linhas){
  if(!linhas.length)return [];
  return [no('h3','livros-marcas-grupo',t(chave)),...linhas];
 }
 function lista(){
  rascunho=null;
  const alternar=botao('livros-marcas-alternar',t(marcada()?'livros.marcas.desmarcar':'livros.marcas.marcar'));
  alternar.setAttribute('aria-pressed',String(marcada()));
  alternar.onclick=async()=>{if(await gravar({tipo:'pagina',pagina:pagina(),marcar:!marcada()}))lista();};
  pop.replaceChildren(alternar,status,...grupo('livros.marcas.paginas',marcas.paginas.map(linhaPagina)),
   ...grupo('livros.marcas.trechos',marcas.trechos.map(linhaTrecho)));
  return alternar;
 }
 function formulario(){
  if(!rascunho)return lista();
  const alvo=rascunho,form=no('form','livros-marcas-form'),nota=no('textarea');
  const existente=marcas.trechos.find(x=>x.pagina===alvo.pagina&&x.passo===alvo.passo);
  nota.rows=2;nota.maxLength=2000;nota.value=alvo.nota??existente?.nota??'';
  nota.oninput=()=>{alvo.nota=nota.value;};
  nota.placeholder=t('livros.marcas.nota');nota.setAttribute('aria-label',nota.placeholder);
  const acoes=no('div','livros-marcas-acoes'),cancelar=botao('',t('livros.marcas.cancelar'));
  const guardar=botao('primary',t('livros.marcas.guardar'));guardar.type='submit';
  cancelar.onclick=()=>lista().focus();
  nota.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}};
  form.onsubmit=async e=>{
   e.preventDefault();
   if(await gravar({tipo:'trecho',pagina:alvo.pagina,passo:alvo.passo,nota:nota.value}))lista().focus();
  };
  acoes.append(cancelar,guardar);
  form.append(no('q','',alvo.texto),nota,status,acoes);
  pop.replaceChildren(form);
  return nota;
 }
 window.addEventListener(LANGUAGE_EVENT,()=>{if(!pop.hidden)(rascunho?formulario:lista)();},{signal});
 void window.desk.livrosMarcas(id).then(dados=>{if(!signal.aborted){marcas=dados;sinalizar();}}).catch(()=>{});
 return {
  sinalizar,
  /** Remonta a lista antes de o leitor mostrar o popover. */
  lista,
  /** @param {{pagina:number,passo:number,texto:string}} trecho */
  novoTrecho(trecho){rascunho=trecho;return formulario();},
 };
}
