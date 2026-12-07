// @ts-check
import {icon} from '../../icons.mjs';
import {t,text,formatNumber,LANGUAGE_EVENT} from '../ui-text.mjs';
import {S} from '../state.mjs';
import {modelOptionGroups,chosenModelKey,effortLevelsFor} from '../model-select.mjs';
import {effortLevelText} from '../effort-strip.mjs';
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
 const onde=ponto.capitulo?(ponto.secao?t('livros.tutor.onde',{capitulo:ponto.capitulo,secao:ponto.secao,ponto:posicao}):
  t('livros.tutor.local',{capitulo:ponto.capitulo,pagina:posicao})):posicao;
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
 const escolha=no('div','livros-tutor-escolha');
 const seletorModelo=no('select','livros-tutor-seletor livros-tutor-seletor-modelo');
 const seletorEsforco=no('select','livros-tutor-seletor livros-tutor-seletor-esforco');
 const parar=botao(t('livros.tutor.parar'),'square'),mensagemErro=()=>mostrarErro(t('livros.tutor.erro'));
 /** @type {Contexto|null} */
 let ponto=null;
 let ocupado=false,incerto=false,enviando=false,parando=false,renovando=false,escolhendo=false,localAtual={capitulo:0,secao:''},paginaAtual=1,dados;
 /** @type {any[]|null} */
 let catalogo=null;
 let modeloVisto='',niveisVisto='';
 tutor.setAttribute('aria-label',t('livros.tutor.nome'));mensagens.setAttribute('role','log');
 erro.setAttribute('role','status');campo.rows=2;campo.maxLength=16000;chip.type='button';enviar.type='submit';
 aviso.setAttribute('role','status');novo.type='button';
 pop.hidden=true;linha.hidden=true;parar.hidden=true;chip.setAttribute('aria-expanded','false');
 /* A escolha mora no rodapé do campo, na linha do antigo selo do motor: sem
    rótulo visível, o nome do modelo e o nível já dizem o que são (#521). */
 escolha.append(seletorModelo,seletorEsforco);escolha.hidden=true;
 head.append(no('h2','',titulo),subtitulo);linha.append(chip,remover);rodape.append(escolha,motor,parar,enviar);
 form.append(pop,linha,campo,aviso,novo,erro,rodape);tutor.append(head,chat,form);layout.append(tutor);
 chat.append(mensagens);
 const exercicio=montarExercicio({id,painel:chat,signal,review:items=>{
  void import('../review.mjs').then(({applyReviewItems})=>applyReviewItems(items));
 }});
 installMessageLinks(chat);
 function mostrarErro(valor){erro.textContent=valor?text(valor):'';erro.hidden=!valor;}
 function opcao(valor,rotulo,{disabled=false}={}){
  const item=document.createElement('option');
  item.value=valor;item.textContent=rotulo;item.disabled=disabled;
  return item;
 }
 /* Modelo e esforço da conversa (#521): o `<select>` bebe do catálogo do
    tutor principal (`S.modelCatalog`) e da escolha guardada no descritor. O
    grátis leva a marca no próprio nome; sem modelo, "Automático" é o que
    vale. A faixa de esforço só existe para modelo com variantes. */
 function pintarEscolha(){
  const lista=Array.isArray(S.modelCatalog)?S.modelCatalog:[];
  const grupos=modelOptionGroups(document,lista,{engine:'opencode',label:text,freeLabel:t('livros.tutor.gratis')});
  /* Sem catálogo não há o que escolher: o selo do motor continua na tela em
     vez de esconder o OpenCode atrás de um seletor vazio (#521). */
  const temModelos=grupos.some(grupo=>grupo.children.length>0);
  const aberto=dados?.engine==='opencode'&&temModelos;
  escolha.hidden=!aberto;
  motor.hidden=aberto;
  if(!aberto)return;
  const chave=dados?.modelo?chosenModelKey(dados.modelo):'';
  if(lista!==catalogo||chave!==modeloVisto){
   catalogo=lista;modeloVisto=chave;
   const conhecido=grupos.some(grupo=>[...grupo.children].some(item=>/** @type {HTMLOptionElement} */ (item).value===chave));
   const partes=[];
   if(!chave)partes.push(opcao('',t('opencode.model.default'),{disabled:true}));
   else if(!conhecido)partes.push(opcao(chave,dados.modelo));
   partes.push(...grupos);
   seletorModelo.replaceChildren(...partes);
  }
  seletorModelo.value=chave;
  /* O nome completo fica no title: no estreito o select mostra o começo. */
  seletorModelo.title=seletorModelo.selectedOptions?.[0]?.textContent||t('livros.tutor.modelo');
  const niveis=dados?.modelo?effortLevelsFor(lista,dados.modelo):[];
  const marca=chave+'\u0000'+niveis.join(',');
  if(marca!==niveisVisto){
   niveisVisto=marca;
   seletorEsforco.replaceChildren(...(niveis.length?[opcao('default',effortLevelText('default','opencode',t)),
    ...niveis.map(nivel=>opcao(nivel,effortLevelText(nivel,'opencode',t)))]:[]));
  }
  seletorEsforco.hidden=!niveis.length;
  seletorEsforco.value=String(dados?.esforco||'default');
  seletorEsforco.title=seletorEsforco.selectedOptions?.[0]?.textContent||t('livros.tutor.esforco');
  const travado=!!(ocupado||enviando||incerto||renovando||escolhendo);
  seletorModelo.disabled=travado;seletorEsforco.disabled=travado;
 }
 function popAberto(aberto){pop.hidden=!aberto;chip.setAttribute('aria-expanded',String(aberto));}
 function atualizar(){
  linha.hidden=!ponto;chip.replaceChildren(...(ponto?miniatura(ponto):[]));
  remover.setAttribute('aria-label',t('livros.tutor.remover'));
  if(!ponto)popAberto(false);
  campo.placeholder=t('livros.tutor.pergunta');campo.setAttribute('aria-label',campo.placeholder);
  enviar.disabled=ocupado||enviando||incerto||renovando||!campo.value.trim();parar.hidden=!(ocupado||enviando);parar.disabled=parando;
  aviso.hidden=novo.hidden=!incerto;aviso.textContent=t('tutor.uncertainDelivery');novo.textContent=t('header.newSession');
  novo.disabled=ocupado||enviando||renovando;
  const {capitulo,secao}=localAtual,pg='p. '+formatNumber(paginaAtual);
  subtitulo.textContent=capitulo?t('livros.tutor.local',{capitulo:formatNumber(capitulo),pagina:[secao,pg].filter(Boolean).join(' · ')}):pg;
  /* O rótulo visível saiu; o nome acessível e o title continuam traduzidos. */
  for(const [seletor,chave] of [[seletorModelo,'livros.tutor.modelo'],[seletorEsforco,'livros.tutor.esforco']]){
   const rotulo=t(chave);seletor.setAttribute('aria-label',rotulo);seletor.title=rotulo;
  }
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
  /* A escolha fica no seletor enquanto o host confirma; repintar aqui a
     devolveria ao modelo antigo no meio da troca. */
  seletorModelo.disabled=true;seletorEsforco.disabled=true;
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
 seletorModelo.onchange=()=>{
  if(!seletorModelo.value)return;
  try{const [provider,id]=JSON.parse(seletorModelo.value);void aplicarSelecao({model:{provider,id}});}catch{/* valor do próprio select */ }
 };
 seletorEsforco.onchange=()=>{void aplicarSelecao({level:seletorEsforco.value||'default'});};
 campo.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}
 };
 document.addEventListener('pointerdown',e=>{
  if(e.target instanceof Node&&!pop.contains(e.target)&&!chip.contains(e.target))popAberto(false);
 },{signal});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!pop.hidden){e.preventDefault();popAberto(false);chip.focus();}
 },{signal});
 window.addEventListener(LANGUAGE_EVENT,()=>{catalogo=null;modeloVisto='';niveisVisto='';atualizar();if(dados)historico(mensagens,dados.mensagens);if(ponto&&!pop.hidden)pop.replaceChildren(...painelDoChip(titulo,ponto));},{signal});
 /* O catálogo chega com a conexão do tutor principal; quando ele atualiza, o
    seletor do livro repinta sem esperar um evento do livro. */
 window.addEventListener('desk-tutor-link',()=>{if(!signal.aborted){catalogo=null;pintarEscolha();}},{signal});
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
