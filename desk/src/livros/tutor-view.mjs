// @ts-check
import {icon} from '../../icons.mjs';
import {t,text,formatNumber,LANGUAGE_EVENT} from '../ui-text.mjs';
import {S, save} from '../state.mjs';
import {montarEscolhaDoLivro} from './tutor-escolha.mjs';
import {markup,hydrateMathIn} from '../markdown.mjs';
import {installMessageLinks} from '../chat/message-links.mjs';
import {montarExercicio} from './exercicio-view.mjs';

/** @typedef {{pagina:number,passo:number,total:number,capitulo:number,secao:string,trecho:string,recorte:string,leuAte:{pagina:number,passo:number}}} Contexto */

function no(tag,classe='',texto=''){
 const el=document.createElement(tag);
 el.className=classe;el.textContent=texto;
 return el;
}

function botao(rotulo,svg,classe='icon-btn'){
 const el=no('button',classe);
 el.type='button';el.setAttribute('aria-label',rotulo);el.innerHTML=icon(svg);
 return el;
}

const pontoTexto=({pagina,passo})=>t('livros.tutor.chip',{pagina:formatNumber(pagina),passo:formatNumber(passo)});

function miniatura(ponto){
 const imagem=no('img','livros-tutor-miniatura');
 imagem.src=ponto.recorte;imagem.alt='';
 return [imagem,document.createTextNode(pontoTexto(ponto))];
}

function painelDoChip(titulo,ponto){
 const dl=no('dl'),imagem=no('img');
 const posicao=t('livros.tutor.passoTotal',{ponto:pontoTexto(ponto),total:formatNumber(ponto.total)});
 const semCapitulo=[ponto.secao,posicao].filter(Boolean).join(' · ');
 const onde=ponto.capitulo?(ponto.secao?t('livros.tutor.onde',{capitulo:ponto.capitulo,secao:ponto.secao,ponto:posicao}):
  t('livros.tutor.local',{capitulo:ponto.capitulo,pagina:posicao})):semCapitulo;
 imagem.src=ponto.recorte;imagem.alt=t('livros.tutor.recorte');
 for(const [label,valor] of [[t('livros.tutor.livro'),titulo],[t('livros.tutor.lugar'),onde],
  [t('livros.tutor.trecho'),ponto.trecho||'—'],[t('livros.tutor.recorte'),imagem],[t('livros.tutor.limite'),pontoTexto(ponto.leuAte)]]){
  const dd=no('dd');
  dd.append(valor);dl.append(no('dt','',label),dd);
 }
 return [no('strong','',t('livros.tutor.pacote')),dl];
}

function historico(chat,mensagens){
 let ultimo=-1;
 const nos=[];
 for(const m of mensagens){
  if(m.role==='user'&&m.capitulo!==ultimo&&m.capitulo>0){
   const hora=new Date(m.timestamp||Date.now()),hoje=new Date();
   const data=hora.toDateString()===hoje.toDateString()?t('livros.tutor.hoje'):
    new Intl.DateTimeFormat(document.documentElement.lang,{dateStyle:'medium'}).format(hora);
   nos.push(no('div','livros-tutor-divisor',t('livros.tutor.divisor',{data,capitulo:formatNumber(m.capitulo)})));
   ultimo=m.capitulo;
  }
  const fala=no('div','livros-tutor-fala livros-tutor-'+m.role);
  if(m.role==='assistant')fala.innerHTML=markup(m.text,false);
  else{
   if(m.anexo){
    const chip=no('div','livros-tutor-chip livros-tutor-chip-enviado');
    chip.append(...miniatura(m.anexo));fala.append(chip);
   }
   fala.append(no('div','',m.text));
  }
  nos.push(fala);
 }
 chat.replaceChildren(...nos);
 hydrateMathIn(chat);chat.scrollTop=chat.scrollHeight;
}

/**
 * Monta a coluna do tutor ao lado do leitor, com um chip explícito de contexto.
 * @param {HTMLElement} layout @param {string} id @param {string} titulo @param {AbortSignal} signal
 * @example const tutor=montarTutorLivro(layout,id,indice.titulo,signal);
 */
export function montarTutorLivro(layout,id,titulo,signal){
 const tutor=no('aside','livros-tutor'),head=no('header','livros-tutor-head');
 const subtitulo=no('div','livros-tutor-local'),chat=no('div','livros-tutor-chat'),form=no('form','livros-tutor-form'),mensagens=no('div');
 const pop=no('div','livros-pop livros-tutor-pop'),linha=no('div','livros-tutor-chips');
 const chip=no('button','livros-tutor-chip'),remover=botao(t('livros.tutor.remover'),'close');
 const campo=no('textarea'),rodape=no('div','livros-tutor-rodape'),motor=no('span','livros-tutor-motor');
 const erro=no('p','livros-tutor-erro'),enviar=botao(t('livros.tutor.enviar'),'arrowUp','livros-tutor-enviar primary');
 const aviso=no('p','livros-tutor-aviso'),novo=no('button');
 const escolha=montarEscolhaDoLivro({signal,guardar:()=>save(true),pick:({provider,id})=>aplicarSelecao({model:{provider,id}}),pickEffort:level=>void aplicarSelecao({level})});
 const parar=botao(t('livros.tutor.parar'),'square'),mensagemErro=()=>mostrarErro(t('livros.tutor.erro'));
 /** @type {Contexto|null} */
 let ponto=null;
 let ocupado=false,incerto=false,enviando=false,parando=false,renovando=false,escolhendo=false,localAtual={capitulo:0,secao:''},paginaAtual=1,dados;
 tutor.setAttribute('aria-label',t('livros.tutor.nome'));mensagens.setAttribute('role','log');
 erro.setAttribute('role','status');campo.rows=2;campo.maxLength=16000;chip.type='button';enviar.type='submit';
 aviso.setAttribute('role','status');novo.type='button';
 pop.hidden=true;linha.hidden=true;parar.hidden=true;chip.setAttribute('aria-expanded','false');
 /* A escolha mora no rodapé do campo, na linha do antigo selo do motor: sem
    rótulo visível, o nome do modelo e o nível já dizem o que são (#521), no
    mesmo chip do composer (#548). */
 head.append(no('h2','',titulo),subtitulo);linha.append(chip,remover);rodape.append(escolha.box,motor,parar,enviar);
 form.append(pop,linha,campo,aviso,novo,erro,rodape);tutor.append(head,chat,form);layout.append(tutor);
 chat.append(mensagens);
 const exercicio=montarExercicio({id,titulo,painel:chat,signal,review:items=>{
  void import('../review.mjs').then(({applyReviewItems})=>applyReviewItems(items));
 }});
 installMessageLinks(chat);
 function mostrarErro(valor){erro.textContent=valor?text(valor):'';erro.hidden=!valor;}
 /* Modelo e esforço da conversa (#521) no mesmo componente do composer
    (#548): o chip e o popover bebem do catálogo do tutor principal
    (`S.modelCatalog`) e da escolha guardada no descritor. Sem catálogo não há
    o que escolher: o selo do motor continua na tela em vez de esconder o
    OpenCode atrás de um seletor vazio. */
 function pintarEscolha(){
  const lista=Array.isArray(S.modelCatalog)?S.modelCatalog:[];
  const aberto=dados?.engine==='opencode'&&lista.length>0;
  if(!aberto){escolha.esconder();motor.hidden=false;return;}
  motor.hidden=true;
  escolha.mostrar({catalog:lista,model:String(dados?.modelo||''),effort:String(dados?.esforco||''),disabled:!!(ocupado||enviando||incerto||renovando||escolhendo),online:S.link?.state==='online'});
 }
 function popAberto(aberto){pop.hidden=!aberto;chip.setAttribute('aria-expanded',String(aberto));}
 function atualizar(){
  linha.hidden=!ponto;chip.replaceChildren(...(ponto?miniatura(ponto):[]));
  remover.setAttribute('aria-label',t('livros.tutor.remover'));
  if(!ponto)popAberto(false);
  /* Mesmo placeholder do composer principal (#628): um só texto para
     "perguntar ao tutor" em todo o app, sem chave própria dos Livros. */
  campo.placeholder=t('composer.hint.online');campo.setAttribute('aria-label',campo.placeholder);
  enviar.disabled=ocupado||enviando||incerto||renovando||!campo.value.trim();parar.hidden=!(ocupado||enviando);parar.disabled=parando;
  aviso.hidden=novo.hidden=!incerto;aviso.textContent=t('tutor.uncertainDelivery');novo.textContent=t('header.newSession');
  novo.disabled=ocupado||enviando||renovando;
  const {capitulo,secao}=localAtual,pg='p. '+formatNumber(paginaAtual);
  const lugar=[secao,pg].filter(Boolean).join(' · ');
  subtitulo.textContent=capitulo?t('livros.tutor.local',{capitulo:formatNumber(capitulo),pagina:lugar}):lugar;
  pintarEscolha();
 }
 function mostrar(state){
  if(signal.aborted)return;
  dados=state;ocupado=state.ocupado;incerto=state.incerto;motor.textContent=state.engine==='claude'?'Claude':state.engine==='opencode'?'OpenCode':'';
  historico(mensagens,state.mensagens);chat.scrollTop=chat.scrollHeight;mostrarErro(state.erro||'');atualizar();
 }
 /* A troca vai ao host, que a aplica SÓ a esta conversa e grava no descritor.
    Recusada (modelo fora do catálogo, turno em voo), o estado antigo volta ao
    seletor e a frase fica no aviso discreto do painel. */
 async function aplicarSelecao(troca){
  if(escolhendo||ocupado||enviando||incerto||renovando)return;
  escolhendo=true;mostrarErro('');
  /* A escolha fica no seletor enquanto o host confirma; a trava do componente
     impede outra troca no meio. */
  pintarEscolha();
  try{
   const estado=await window.desk.livrosTutorSelecao(id,troca);
   if(estado&&!signal.aborted)mostrar(estado);
  }catch(error){if(!signal.aborted&&!parando)mostrarErro(error?.message||t('livros.tutor.erro'));}
  finally{escolhendo=false;if(!signal.aborted)atualizar();}
 }
 const unsubscribe=window.desk.onLivrosTutor(({id:alvo,state})=>{if(alvo===id)mostrar(state);});
 signal.addEventListener('abort',unsubscribe,{once:true});
 void window.desk.livrosTutorAbrir(id).then(mostrar).catch(()=>{if(!signal.aborted)mensagemErro();});
 chip.onclick=()=>{if(ponto){pop.replaceChildren(...painelDoChip(titulo,ponto));popAberto(pop.hidden);}};
 remover.onclick=()=>{ponto=null;atualizar();campo.focus();};
 campo.oninput=atualizar;
 campo.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}
 };
 document.addEventListener('pointerdown',e=>{
  if(e.target instanceof Node&&!pop.contains(e.target)&&!chip.contains(e.target))popAberto(false);
 },{signal});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!pop.hidden){e.preventDefault();popAberto(false);chip.focus();}
 },{signal});
 window.addEventListener(LANGUAGE_EVENT,()=>{atualizar();if(dados)historico(mensagens,dados.mensagens);if(ponto&&!pop.hidden)pop.replaceChildren(...painelDoChip(titulo,ponto));},{signal});
 /* O catálogo chega com a conexão do tutor principal; quando ele atualiza, o
    seletor do livro repinta sem esperar um evento do livro. */
 window.addEventListener('desk-tutor-link',()=>{if(!signal.aborted)pintarEscolha();},{signal});
 form.onsubmit=async e=>{
  e.preventDefault();
  const pergunta=campo.value.trim(),anexo=ponto;
  if(!pergunta||ocupado||enviando||incerto||renovando)return;
  enviando=true;mostrarErro('');atualizar();
  try{
   const state=await window.desk.livrosTutorEnviar(id,{text:pergunta,ponto:anexo&&{pagina:anexo.pagina,passo:anexo.passo,recorte:anexo.recorte}});
   if(!state||signal.aborted)return;
   mostrar(state);
   if(campo.value.trim()===pergunta)campo.value='';
   if(ponto===anexo)ponto=null;
  }catch(error){if(!signal.aborted&&!parando)mostrarErro(error?.message||t('livros.tutor.erro'));}
  finally{enviando=false;if(!signal.aborted)atualizar();}
 };
 novo.onclick=async()=>{
  if(novo.disabled||!confirm(t('sidechat.confirmNewUncertain')))return;
  renovando=true;atualizar();
  try{
   mostrar(await window.desk.livrosTutorAbrir(id,{fresh:true}));
   if(signal.aborted)return;
   campo.value='';ponto=null;mostrarErro('');campo.focus();
  }catch{if(!signal.aborted)mensagemErro();}
  finally{renovando=false;if(!signal.aborted)atualizar();}
 };
 parar.onclick=async()=>{
  parando=true;atualizar();
  try{await window.desk.livrosTutorParar(id);}
  catch{if(!signal.aborted)mensagemErro();}
  finally{parando=false;if(!signal.aborted)atualizar();}
 };
 atualizar();
 return {
  exercicio:exercicio.abrir,
  local(local,pagina){localAtual=local;paginaAtual=pagina;atualizar();},
  limparAnexo(pagina){if(ponto?.pagina===pagina){ponto=null;atualizar();}},
  /** @param {Contexto} contexto */
  anexar(contexto){ponto=contexto;popAberto(false);atualizar();campo.focus();}
 };
}
