// @ts-check
/* O tutor na leitura em tela cheia: na margem ao lado do trecho, dentro do
   texto ou solto por cima da outra página. A conversa é uma só; na margem e no
   texto aparece a parte dela que é do trecho aberto. */
import {t} from '../ui-text.mjs';
import {chaveDoPonto,empilhar,parDe} from './cheia.mjs';

/** @typedef {{pagina:number,passo:number}} Ponto */

function no(tag,classe='',texto=''){
 const el=document.createElement(tag);
 el.className=classe;el.textContent=texto;
 return el;
}

/**
 * @param {{leitor:HTMLElement,vista:HTMLElement,aqui:HTMLElement,tutor:any,signal:AbortSignal,
 *  estado:()=>{modo:import('./cheia.mjs').Modo|null,pagina:number,passo:number,total:number,ativa:boolean,folha:any},
 *  anexar:(passo:number)=>void,mudou:()=>void}} deps `estado().modo` é null fora da tela cheia
 * @example const cheia=montarCheia({leitor,vista,aqui,tutor,signal,estado,anexar,mudou});
 */
export function montarCheia({leitor,vista,aqui,tutor,signal,estado,anexar,mudou}){
 const margem=no('div','livros-margem');
 /** @type {{ponto:Ponto|null,topo:number}|null} o tutor aberto; ponto null é a conversa toda */
 let aberto=null;
 /** @type {HTMLElement[]} */
 let fios=[];
 const naPagina=(/** @type {Ponto|null|undefined} */ ponto)=>!!ponto&&ponto.pagina===estado().pagina;

 function arrumar(){
  const {modo,folha,passo}=estado();
  if(modo!=='margem'||!folha?.topoDe||!margem.isConnected)return;
  const altura=folha.folha.clientHeight;
  const notas=/** @type {HTMLElement[]} */ ([...margem.children]).filter(el=>el.offsetHeight>0).map(el=>({el,altura:el.offsetHeight,
   topo:el===tutor.el?(naPagina(aberto?.ponto)?folha.topoDe(aberto?.ponto?.passo)*altura:aberto?.topo||0):
    folha.topoDe(el===aqui?passo:Number(el.dataset.trecho))*altura}))
   .sort((a,b)=>a.topo-b.topo||(a.el===tutor.el?-1:b.el===tutor.el?1:0));
  const topos=empilhar(notas);
  notas.forEach(({el},i)=>{el.style.top=topos[i]+'px';});
 }

 /** Põe o tutor no lugar que o modo e o trecho pedem. */
 function colocar(){
  const {modo,pagina,total,folha}=estado(),ponto=aberto?.ponto;
  if(!modo||!folha)return;
  let casa=leitor;
  if(modo==='margem')casa=margem;
  else if(modo==='trecho'&&ponto&&naPagina(ponto)&&folha.depoisDe){folha.depoisDe(ponto.passo,tutor.el);casa=folha.folha;}
  if(tutor.el.parentElement!==casa)casa.append(tutor.el);
  if(casa!==margem)tutor.el.style.top='';
  const par=parDe(pagina,total);
  tutor.el.dataset.lado=modo==='aberto'&&par.length>1&&pagina===par[1]?'esquerda':'direita';
 }

 /** As perguntas já feitas nesta página, recolhidas ao lado (ou embaixo) do trecho. */
 function pintarFios(){
  const {modo,pagina,folha}=estado(),foco=/** @type {HTMLElement|null} */ (document.activeElement)?.dataset?.trecho;
  const focava=fios.some(el=>el===document.activeElement);
  for(const el of fios)el.remove();
  fios=[];
  if(!folha||(modo!=='margem'&&!(modo==='trecho'&&folha.depoisDe)))return;
  const chaveAberta=aberto?.ponto?chaveDoPonto(aberto.ponto):'';
  for(const fio of tutor.perguntas()){
   if(fio.pagina!==pagina||fio.chave===chaveAberta)continue;
   const el=no('button','livros-fio');
   /** @type {HTMLButtonElement} */ (el).type='button';el.dataset.trecho=String(fio.passo);
   el.append(no('small','',t('livros.cheia.suaPergunta')),no('span','',fio.pergunta));
   el.title=fio.pergunta;
   el.onclick=()=>abrir({pagina:fio.pagina,passo:fio.passo});
   if(modo==='margem')margem.append(el);else folha.depoisDe(fio.passo,el);
   fios.push(el);
   if(focava&&foco===el.dataset.trecho)el.focus({preventScroll:true});
  }
 }

 function atualizar(){
  const {modo,folha,passo,pagina}=estado();
  /* Ao trocar de modo, a folha antiga (só texto) ainda está na tela por um instante. */
  if(!modo||!folha||(modo==='margem'&&!folha.topoDe)){margem.remove();return;}
  if(modo==='margem'){
   if(margem.parentElement!==folha.folha)folha.folha.append(margem);
   if(aqui.parentElement!==margem){aqui.style.left='';margem.append(aqui);}
  }else margem.remove();
  aqui.classList.toggle('livros-aqui-aberto',modo!=='aberto'&&!!aberto?.ponto&&chaveDoPonto(aberto.ponto)===pagina+':'+passo);
  if(aberto)colocar();
  pintarFios();
  arrumar();
 }

 /**
  * Abre o tutor no trecho, ou a conversa toda sem ele.
  * @param {Ponto|null} ponto @param {{anexar?:boolean,focar?:boolean}} [opcoes]
  */
 function abrir(ponto,{anexar:junto=true,focar=true}={}){
  const {modo,folha}=estado();
  if(!modo||!folha)return;
  const solto=modo==='aberto'||(modo==='trecho'&&!folha.depoisDe);
  const topo=Math.max(0,vista.getBoundingClientRect().top-folha.folha.getBoundingClientRect().top+8);
  aberto={ponto,topo};
  /* O exercício é da nota em que foi aberto; o rascunho dele fica guardado. */
  if(junto)tutor.fecharExercicio();
  tutor.abrirCheia(ponto&&!solto?chaveDoPonto(ponto):null);
  /* A pergunta sem trecho continua a anterior: se a última foi noutro trecho,
     este vai junto; se já é deste, não precisa ir de novo. */
  if(ponto&&junto){
   if(solto||tutor.ultimoTrecho()!==chaveDoPonto(ponto))anexar(ponto.passo);
   else tutor.limparAnexo();
  }
  atualizar();mudou();
  if(focar)tutor.focar();
  if(!solto)tutor.el.scrollIntoView({block:'nearest'});
 }

 function recolher(){
  if(!aberto)return;
  aberto=null;tutor.recolherCheia();
  atualizar();mudou();vista.focus({preventScroll:true});
 }

 /* A nota que cresce (a resposta chegando, um exercício aberto) segue à vista de quem está nela. */
 const tamanho=new ResizeObserver(()=>{
  arrumar();
  if(!aberto||tutor.el.parentElement===leitor||!tutor.el.contains(document.activeElement))return;
  if(tutor.el.getBoundingClientRect().bottom>vista.getBoundingClientRect().bottom)tutor.el.scrollIntoView({block:'nearest'});
 });
 tamanho.observe(tutor.el);
 signal.addEventListener('abort',()=>tamanho.disconnect(),{once:true});

 return {abrir,recolher,atualizar,arrumar,
  aberto:()=>aberto,
  /** Outra página: a nota do trecho fecha; a conversa solta segue à vista. */
  virou(){
   if(aberto&&(estado().modo!=='aberto'||!estado().folha)&&!naPagina(aberto.ponto)){aberto=null;tutor.recolherCheia();mudou();}
   atualizar();
  },
  entrar(){tutor.entrarCheia(recolher);},
  sair(){
   aberto=null;
   for(const el of fios)el.remove();
   fios=[];margem.remove();aqui.classList.remove('livros-aqui-aberto');
   tutor.el.style.top='';tutor.sairCheia();
  }};
}
