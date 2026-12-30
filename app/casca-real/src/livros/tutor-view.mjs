// @ts-check
import {guardarRascunho,lerRascunho} from './rascunho.mjs';
import {icon} from '../../icons.mjs';
import {t,text,formatNumber,LANGUAGE_EVENT} from '../ui-text.mjs';
import {S, save} from '../state.mjs';
import {growField} from '../field-grow.mjs';
import {montarEscolhaDoLivro} from './tutor-escolha.mjs';
import {markupCached,markupLive,hydrateMathIn,decorateCode} from '../markdown.mjs';
import {paintMessageBody} from '../chat/chat-stream-view.mjs';
import {installMessageLinks} from '../chat/message-links.mjs';
import {installCodeCopy} from '../chat/chat-assets.mjs';
import {formatDuration} from '../worklog/worklog.mjs';
import {platformKeyText} from '../platform-key-text.mjs';
import {montarExercicio} from './exercicio-view.mjs';
import {thinkingLine} from '../thinking-mark.mjs';
import {chaveDoPonto,perguntasPorTrecho,trechosDasFalas} from './cheia.mjs';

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
  if(m.role==='assistant'){
   fala.innerHTML=markupCached(m.text,false);decorateCode(fala);
   if(m.text)nos.push(fala);
   if(m.parada!=null)nos.push(no('p','livros-tutor-parada',t('work.head.stopped',{duration:formatDuration(m.parada)})));
   continue;
  }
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
 * Monta a conversa do livro no lugar da coluna do tutor, com um chip explícito
 * de contexto. A conversa da sessão fica guardada atrás dela, intacta.
 * @param {HTMLElement} coluna @param {string} id @param {string} titulo @param {AbortSignal} signal
 * @example const tutor=montarTutorLivro(coluna,id,indice.titulo,signal);
 */
export function montarTutorLivro(coluna,id,titulo,signal){
 const tutor=no('section','livros-tutor'),head=no('header','livros-tutor-head');
 const recolher=botao(platformKeyText(t('more.collapse.hide')),'panelRightClose'),expandir=botao(platformKeyText(t('more.collapse.show')),'panelRightClose','icon-btn livros-tutor-mostrar');
 const caixa=no('div','livros-tutor-caixa'),pe=no('div','livros-tutor-pe'),junto=no('span','livros-tutor-junto');
 const chat=no('div','livros-tutor-chat'),form=no('form','livros-tutor-form'),mensagens=no('div');
 const pop=no('div','livros-pop livros-tutor-pop'),linha=no('div','livros-tutor-chips');
 const chip=no('button','livros-tutor-chip'),remover=botao(t('livros.tutor.remover'),'close');
 const campo=no('textarea'),rodape=no('div','livros-tutor-rodape'),motor=no('span','livros-tutor-motor');
 const erro=no('p','livros-tutor-erro'),enviar=botao(t('livros.tutor.enviar'),'arrowUp','livros-tutor-enviar primary');
 const aviso=no('p','livros-tutor-aviso'),novo=no('button');
 const escolha=montarEscolhaDoLivro({signal,guardar:()=>save(true),pick:({provider,id})=>aplicarSelecao({model:{provider,id}}),pickEffort:level=>void aplicarSelecao({level})});
 const parar=botao(t('livros.tutor.parar'),'square','livros-tutor-parar'),mensagemErro=()=>mostrarErro(t('livros.tutor.erro'));
 /** @type {Contexto|null} */
 let ponto=null;
 let ocupado=false,incerto=false,enviando=false,parando=false,renovando=false,escolhendo=false,leuAte=1,dados,versao=0,historicoVisto=null,pintura=0;
 /** O que saiu do campo no último envio: se a resposta falhar, volta para ele. */
 let ultimoEnvio=null;
 const viva=no('div','livros-tutor-fala livros-tutor-assistant');
 /** @type {HTMLElement|null} */
 let pensando=null;
 /* Tela cheia: o tutor mora no leitor. `trecho` limita a conversa às falas dele. */
 /** @type {{recolher:()=>void,visivel:boolean}|null} */
 let cheia=null;
 /** @type {string|null} */
 let trecho=null;
 const seguir=no('button','livros-tutor-seguir');seguir.type='button';seguir.hidden=true;
 const icones={normal:recolher.innerHTML,cheia:icon('close')};
 tutor.setAttribute('aria-label',t('livros.tutor.nome'));mensagens.setAttribute('role','log');
 erro.setAttribute('role','status');campo.rows=1;campo.maxLength=16000;campo.value=lerRascunho(id,'tutor');growField(campo);chip.type='button';enviar.type='submit';
 aviso.setAttribute('role','status');novo.type='button';
 pop.hidden=true;linha.hidden=true;parar.hidden=true;chip.setAttribute('aria-expanded','false');
 /* A escolha mora no rodapé do campo, na linha do antigo selo do motor: sem
    rótulo visível, o nome do modelo e o nível já dizem o que são (#521), no
    mesmo chip do composer (#548). */
 recolher.classList.add('livros-tutor-recolher');head.append(no('h2','',titulo),recolher);linha.append(chip,remover);rodape.append(expandir,parar,enviar);
 /* A caixa inteira parece o campo: clicar no vazio dela também escreve. */
 caixa.addEventListener('click',e=>{if(e.target===caixa||e.target===rodape)campo.focus();},{signal});
 caixa.append(linha,campo,rodape);pe.append(junto,escolha.box,motor);
 form.append(pop,aviso,novo,erro,caixa,pe);tutor.append(head,chat,form,seguir);coluna.append(tutor);
 function mostrarConversa(sim){
  tutor.hidden=!sim;
  if(!cheia&&tutor.isConnected)coluna.classList.toggle('livros-conversa',sim);
 }
 /* Recolher e mostrar são os da coluna: um estado só para as duas conversas. */
 const recolhida=()=>!cheia&&document.body.classList.contains('chat-collapsed');
 const alternarColuna=()=>{(/** @type {HTMLElement|null} */ (document.querySelector(recolhida()?'#chat-restore':'#chat-collapse')))?.click();};
 recolher.onclick=()=>{if(cheia){cheia.recolher();return;}alternarColuna();campo.focus();};
 seguir.onclick=()=>cheia?.recolher();
 expandir.onclick=()=>{alternarColuna();campo.focus();};
 mostrarConversa(true);
 signal.addEventListener('abort',()=>{clearTimeout(pintura);tutor.remove();coluna.classList.remove('livros-conversa');},{once:true});
 chat.append(mensagens);
 const exercicio=montarExercicio({id,titulo,painel:chat,signal,review:items=>{
  void import('../review.mjs').then(({applyReviewItems})=>applyReviewItems(items));
 }});
 installMessageLinks(chat);installCodeCopy(chat);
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
  guardarRascunho(id,'tutor',campo.value);
  linha.hidden=!ponto;chip.replaceChildren(...(ponto?miniatura(ponto):[]));
  remover.setAttribute('aria-label',t('livros.tutor.remover'));
  if(!ponto)popAberto(false);
  /* Mesmo placeholder do composer principal (#628): um só texto para
     "perguntar ao tutor" em todo o app, sem chave própria dos Livros. */
  campo.placeholder=t('composer.hint.online');campo.setAttribute('aria-label',campo.placeholder);
  enviar.disabled=ocupado||enviando||incerto||renovando||!campo.value.trim();parar.hidden=!(ocupado||enviando);parar.disabled=parando;
  aviso.hidden=novo.hidden=!incerto;aviso.textContent=t('tutor.uncertainDelivery');novo.textContent=t('header.newSession');
  novo.disabled=ocupado||enviando||renovando;
  junto.replaceChildren(document.createTextNode(t('context.along')+': '),no('strong','',t('livros.vaiJunto',{n:formatNumber(leuAte)})));
  for(const [b,chave] of /** @type {[HTMLElement,string][]} */ ([[recolher,'more.collapse.hide'],[expandir,'more.collapse.show']])){
   b.title=cheia?t('livros.cheia.recolher'):platformKeyText(t(chave));b.setAttribute('aria-label',b.title);
  }
  seguir.textContent=t('livros.cheia.recolher');
  pintarEscolha();
 }
 /* Até a primeira palavra, a mesma linha "Pensando…" da conversa principal. */
 function mostrarPensando(sim){
  if(!sim){pensando?.remove();pensando=null;return;}
  if(!pensando){pensando=no('div','livros-tutor-fala livros-tutor-assistant');pensando.append(thinkingLine());}
  if(mensagens.lastElementChild!==pensando)mensagens.append(pensando);
 }
 /* A resposta chegando: só a bolha viva muda, e a rolagem só acompanha quem já está no fim. */
 function mostrarParcial(texto){
  mostrarPensando(ocupado&&!texto&&(!trecho||ultimoTrecho()===trecho));
  if(!texto||(trecho&&ultimoTrecho()!==trecho)){viva.remove();return;}
  const noFim=chat.scrollHeight-chat.scrollTop-chat.clientHeight<40;
  /* Só o último trecho é redesenhado; figura do disco segue como código, sem imagem. */
  paintMessageBody(viva,texto,[],true,trecho=>markupLive(trecho,false));
  if(!viva.isConnected)mensagens.append(viva);
  if(noFim)chat.scrollTop=chat.scrollHeight;
 }
 const ultimoTrecho=()=>trechosDasFalas(dados?.mensagens||[]).at(-1)||'';
 /** As falas do trecho aberto, ou todas. */
 function falas(){
  const todas=dados?.mensagens||[];
  if(!trecho)return todas;
  const donos=trechosDasFalas(todas);
  return todas.filter((_,i)=>donos[i]===trecho).map(m=>({...m,capitulo:0,anexo:null}));
 }
 function repintar(){
  if(!dados)return;
  viva.replaceChildren();historico(mensagens,falas());mostrarParcial(dados.parcial);chat.scrollTop=chat.scrollHeight;
 }
 /* Os pedaços que chegam juntos viram um desenho só, no passo da conversa principal. */
 function agendarParcial(){
  if(pintura)return;
  pintura=/** @type {any} */ (setTimeout(()=>{pintura=0;mostrarParcial(dados.parcial);},80));
 }
 function mostrar(state){
  if(signal.aborted||(state.versao||0)<versao)return;
  versao=state.versao||0;
  if(state.mensagens===historicoVisto&&state.parcial){
   const comecou=!ocupado;
   dados=state;ocupado=true;agendarParcial();if(comecou)atualizar();
   return;
  }
  clearTimeout(pintura);pintura=0;
  historicoVisto=state.mensagens;
  dados=state;ocupado=state.ocupado;incerto=state.incerto;motor.textContent=state.engine==='claude'?'Claude':state.engine==='opencode'?'OpenCode':'';
  historico(mensagens,falas());mostrarParcial(state.parcial);chat.scrollTop=chat.scrollHeight;mostrarErro(state.erro||'');
  devolverEnvio();
  atualizar();
  tutor.dispatchEvent(new Event('livros-conversa-mudou'));
 }
 /* A pergunta que falhou volta para o campo; com outro trecho aberto, espera a nota dela. */
 function devolverEnvio(){
  if(ocupado||incerto||!ultimoEnvio)return;
  const {pergunta,anexo}=ultimoEnvio;
  if(dados?.erro){
   if(trecho&&anexo&&trecho!==chaveDoPonto(anexo))return;
   if(!campo.value.trim()){campo.value=pergunta;ponto??=anexo;}
  }
  ultimoEnvio=null;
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
 window.addEventListener(LANGUAGE_EVENT,()=>{atualizar();repintar();if(ponto&&!pop.hidden)pop.replaceChildren(...painelDoChip(titulo,ponto));},{signal});
 /* O catálogo chega com a conexão do tutor principal; quando ele atualiza, o
    seletor do livro repinta sem esperar um evento do livro. */
 window.addEventListener('desk-tutor-link',()=>{if(!signal.aborted)pintarEscolha();},{signal});
 form.onsubmit=async e=>{
  e.preventDefault();
  const pergunta=campo.value.trim(),anexo=ponto;
  if(!pergunta||ocupado||enviando||incerto||renovando)return;
  if(recolhida())alternarColuna();
  enviando=true;mostrarErro('');atualizar();
  try{
   const state=await window.desk.livrosTutorEnviar(id,{text:pergunta,ponto:anexo&&{pagina:anexo.pagina,passo:anexo.passo,recorte:anexo.recorte}});
   /* A pergunta foi: o rascunho dela sai mesmo com o livro já fechado. */
   if(state&&lerRascunho(id,'tutor').trim()===pergunta)guardarRascunho(id,'tutor','');
   if(!state||signal.aborted)return;
   if(campo.value.trim()===pergunta)campo.value='';
   if(ponto===anexo)ponto=null;
   ultimoEnvio={pergunta,anexo};
   mostrar(dados&&dados.versao>state.versao?dados:state);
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
  el:tutor,
  focar:()=>campo.focus({preventScroll:true}),
  perguntas:()=>perguntasPorTrecho(dados?.mensagens||[]),
  ultimoTrecho,
  /** O tutor sai da coluna, recolhido, até alguém o chamar. @param {()=>void} aoRecolher */
  entrarCheia(aoRecolher){
   cheia={recolher:aoRecolher,visivel:!tutor.hidden};
   popAberto(false);
   tutor.hidden=true;seguir.hidden=false;recolher.innerHTML=icones.cheia;atualizar();
  },
  /** @param {string|null} chave trecho da conversa a mostrar; null mostra toda */
  abrirCheia(chave){trecho=chave;tutor.hidden=false;repintar();devolverEnvio();atualizar();},
  recolherCheia(){popAberto(false);tutor.hidden=true;},
  sairCheia(){
   if(!cheia)return;
   const visivel=cheia.visivel;
   cheia=null;trecho=null;seguir.hidden=true;recolher.innerHTML=icones.normal;
   coluna.append(tutor);mostrarConversa(visivel);repintar();devolverEnvio();atualizar();
  },
  exercicio(alvo,recorte=''){mostrarConversa(true);if(recolhida())alternarColuna();exercicio.abrir(alvo,recorte);},
  fecharExercicio(){exercicio.fechar();},
  /** Até onde o livro vai junto com a pergunta. @param {number} pagina */
  local(pagina){leuAte=pagina;atualizar();},
  visivel:()=>!tutor.hidden,
  /** Põe ou tira a conversa do livro da frente, sem mexer na coluna. @param {boolean} sim */
  conversa:mostrarConversa,
  /** Troca entre a conversa do livro e a da sessão. @param {boolean} sim */
  mostrar(sim){mostrarConversa(sim);if(recolhida())alternarColuna();},
  /** @param {number} [pagina] sem ela, tira o anexo de qualquer página */
  limparAnexo(pagina){if(ponto&&(pagina===undefined||ponto.pagina===pagina)){ponto=null;atualizar();}},
  /** @param {Contexto} contexto */
  anexar(contexto){mostrarConversa(true);ponto=contexto;popAberto(false);atualizar();campo.focus();}
 };
}
