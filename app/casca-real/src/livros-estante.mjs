// @ts-check
import {icon} from '../icons.mjs';
import {t,formatNumber,LANGUAGE_EVENT} from './ui-text.mjs';
import {abrirLeitor} from './livros/leitor.mjs';
import {loadingChart,paintChart} from './loading-chart.mjs';
import {livroAtual} from './livros/atual.mjs';
import {openRowMenu} from './study/row-menu.mjs';

let livros=[],ocupado=false,falha='',falhaLivro='',link='';
/** @type {{titulo:string,pagina:number,total:number}|null} */
let montagem=null;
/** @type {{id:string,titulo:string,secoes:Array<{titulo:string,pagina:number,nivel:number}>,marcadoresRecusados:boolean}|null} */
let confirmacao=null;
/** O livro cujo nome se edita ou que se pergunta se sai, no lugar da linha dele.
 * @type {{id:string,modo:'nome'|'remover'}|null} */
let emEdicao=null;
/** O último livro tirado da estante, enquanto dá para desfazer.
 * @type {{id:string,titulo:string}|null} */
let retirado=null;
const shelf=()=>document.querySelector('section#livros-shelf');
const grid=()=>document.querySelector('#livros-grid');
/** Mostra ou esconde a estante e avisa o `#stage`, que troca o que está à vista. @param {HTMLElement} painel @param {boolean} aberta */
function mostrar(painel,aberta){
 painel.hidden=!aberta;
 painel.parentElement?.toggleAttribute?.('data-livros',aberta);
}
/** @type {(()=>void)|null} */
let fecharLeitor=null,livroLido='';

function focarLivro(id){
 const box=grid();
 if(!box)return;
 const botoes=Array.from(box.querySelectorAll('button'));
 const continuar=botoes.find(botao=>id&&botao.dataset.livroId===id);
 (continuar??botoes[0])?.focus();
}

function voltarEstante(id){
 fecharLeitor?.();fecharLeitor=null;
 const box=grid();
 if(box instanceof HTMLElement)box.hidden=false;
 focarLivro(id);
 void atualizarEstante();
}

function ler(id,pagina=0,cheia=false){
 const painel=shelf(),box=grid();
 if(!(painel instanceof HTMLElement)||!(box instanceof HTMLElement)||fecharLeitor)return;
 box.hidden=true;livroLido=id;
 fecharLeitor=abrirLeitor(painel,id,{pagina,cheia,voltar:()=>voltarEstante(id),erro:()=>{
  falha='livros.erroLeitor';falhaLivro=id;pintar();voltarEstante(id);
 }});
}

function elemento(tag,classe='',texto='') {
 const el=document.createElement(tag);
 if(classe)el.className=classe;
 if(texto)el.textContent=texto;
 return el;
}

function botao(texto,agir,classe='') {
 const el=elemento('button',classe,texto);
 el.type='button';
 el.addEventListener('click',agir);
 return el;
}

function barra(chave,atual,total) {
 const el=elemento('progress','livros-barra');
 el.max=total||1;
 if(total)el.value=atual;
 el.setAttribute('aria-label',t(chave));
 return el;
}

function graficoDe({pagina,total}) {
 const grafico=loadingChart(t('livros.montando'));
 paintChart(grafico,total?pagina/total*100:-1);
 return grafico;
}

/* Aviso reutilizável da estante (a faixa das Configurações): nasce no cartão
   do livro que falhou ao abrir; nas demais falhas, na célula da grade. */
function alertaEstante() {
 if(!falha)return null;
 const alerta=elemento('p','livros-erro',t(falha));
 alerta.setAttribute('role','alert');
 return alerta;
}

function capaDe(livro) {
 if(!livro.capa)return elemento('span','livros-capa livros-capa-vazia');
 const capa=elemento('img','livros-capa');
 capa.src=livro.capa;
 capa.alt='';
 return capa;
}

function localDe(livro) {
 return livro.secao?(livro.capitulo?t('livros.secao',{capitulo:formatNumber(livro.capitulo),secao:livro.secao}):livro.secao):t('livros.inicio');
}

function mais(livro){
 const abrir=botao('',()=>openRowMenu(abrir,[
  {label:t('livros.renomear'),run:()=>editar(livro.id,'nome')},
  null,
  {label:t('livros.remover'),danger:true,run:()=>editar(livro.id,'remover')},
 ]),'icon-btn livros-do-livro');
 abrir.innerHTML=icon('more');
 abrir.dataset.maisDe=livro.id;
 abrir.setAttribute('aria-label',t('livros.maisDe',{titulo:livro.titulo}));
 abrir.title=t('livros.maisDe',{titulo:livro.titulo});
 abrir.setAttribute('aria-haspopup','menu');
 abrir.setAttribute('aria-expanded','false');
 return abrir;
}

function editar(id,modo){
 emEdicao={id,modo};pintar();
 const alvo=grid()?.querySelector('.livros-edicao input,.livros-edicao .plan-pill');
 if(alvo instanceof HTMLInputElement)alvo.select();
 if(alvo instanceof HTMLElement)alvo.focus();
}

function fecharEdicao(){
 const id=emEdicao?.id;
 emEdicao=null;pintar();
 Array.from(grid()?.querySelectorAll('button')||[]).find(botao=>botao.dataset.maisDe===id)?.focus();
}

async function aoLivro(acao){
 falha='';falhaLivro='';
 try{await acao();}
 catch{falha='livros.erroMudar';}
 await atualizarEstante();
}

function edicaoDe(livro){
 const form=/** @type {HTMLFormElement} */ (elemento('form','livros-edicao')),corpo=elemento('div','livros-item-corpo'),acoes=elemento('div','livros-acoes');
 form.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();fecharEdicao();}});
 const cancelar=botao(t('livros.cancelar'),fecharEdicao,'plan-pill');
 if(emEdicao?.modo==='nome'){
  const campo=/** @type {HTMLInputElement} */ (elemento('input'));
  campo.type='text';campo.value=livro.titulo;campo.maxLength=200;campo.spellcheck=false;
  campo.setAttribute('aria-label',t('livros.nome'));
  const salvar=elemento('button','plan-pill primary',t('livros.salvar'));salvar.type='submit';
  form.addEventListener('submit',e=>{
   e.preventDefault();const novo=campo.value.trim();
   if(novo&&novo!==livro.titulo){const antigo=livro.titulo;livro.titulo=novo;void aoLivro(()=>window.desk.livrosRenomear(livro.id,novo).catch(erro=>{livro.titulo=antigo;throw erro;}));}
   fecharEdicao();
  });
  acoes.append(salvar,cancelar);corpo.append(campo,acoes);
 }else{
  const sim=elemento('button','plan-pill danger',t('livros.remover'));sim.type='submit';
  form.addEventListener('submit',e=>{e.preventDefault();emEdicao=null;void remover(livro);});
  acoes.append(cancelar,sim);
  corpo.append(elemento('strong','',t('livros.removerPergunta',{titulo:livro.titulo})),elemento('p','',t('livros.removerTexto')),acoes);
 }
 form.append(capaDe(livro),corpo);
 return form;
}

async function remover(livro){
 await aoLivro(async()=>{await window.desk.livrosRemover(livro.id);livros=livros.filter(outro=>outro.id!==livro.id);retirado={id:livro.id,titulo:livro.titulo};});
 /** @type {HTMLElement|null|undefined} */ (grid()?.querySelector('.livros-retirado button'))?.focus();
}

function avisoRetirado(){
 const aviso=elemento('p','livros-retirado');
 aviso.setAttribute('role','status');
 const volta=botao(t('livros.desfazer'),()=>{
  const livro=retirado;if(!livro)return;
  retirado=null;
  void aoLivro(()=>window.desk.livrosDevolver(livro.id).catch(erro=>{retirado??=livro;throw erro;})).then(()=>focarLivro(livro.id));
 },'plan-pill');
 aviso.append(elemento('span','',t('livros.retirado',{titulo:retirado?.titulo||''})),volta);
 return aviso;
}

/* A linha toda abre o livro; o aviso de que ele não abriu fica logo abaixo dela. */
function comAviso(livro,...linhas) {
 const item=elemento('article','livros-item');
 if(emEdicao?.id===livro.id)linhas=[edicaoDe(livro)];
 else linhas.push(mais(livro));
 item.append(...linhas);
 const alerta=falha==='livros.erroLeitor'&&falhaLivro===livro.id?alertaEstante():null;
 if(alerta)item.append(alerta);
 return item;
}

function destaque(livro) {
 const linha=botao('',()=>ler(livro.id),'livros-destaque'),corpo=elemento('span','livros-item-corpo');
 linha.dataset.livroId=livro.id;
 const pe=elemento('span','livros-destaque-pe');
 const acao=livro.progresso>0?t('livros.continuarPagina',{pagina:formatNumber(livro.pagina||1)}):t('livros.comecar');
 pe.append(elemento('span','plan-pill primary',acao));
 if(livro.noCaderno)pe.append(elemento('span','',t('livros.caderno',{count:formatNumber(livro.noCaderno)})));
 if(livro.semTexto)pe.append(elemento('span','',t('livros.semTextoConta',{count:livro.semTexto})));
 corpo.append(elemento('strong','',livro.titulo),elemento('span','livros-local',localDe(livro)),barra('livros.leitura',livro.progresso,1),pe);
 linha.append(capaDe(livro),corpo);
 return comAviso(livro,linha);
}

function linhaLivro(livro) {
 const linha=botao('',()=>ler(livro.id),'livros-linha'),corpo=elemento('span','livros-item-corpo');
 linha.dataset.livroId=livro.id;
 corpo.append(elemento('strong','',livro.titulo),elemento('span','livros-local',localDe(livro)));
 linha.append(capaDe(livro),corpo,elemento('span','livros-local',livro.progresso>0?formatNumber(livro.progresso,{style:'percent'}):t('livros.comecar')));
 return comAviso(livro,linha);
}

function linhaMontagem(montagem) {
 const linha=elemento('article','livros-montagem'),corpo=elemento('div','livros-item-corpo');
 corpo.append(elemento('strong','',montagem.titulo));
 if(confirmacao){
  linha.classList.add('livros-confirmar');
  corpo.append(elemento('p','',t(confirmacao.marcadoresRecusados?'livros.confirmarTextoMarcadores':'livros.confirmarTexto')));
  const lista=elemento('ul','livros-secoes');
  lista.tabIndex=0;
  lista.setAttribute('aria-label',t('livros.sumario'));
  for(const secao of confirmacao.secoes){
   const item=elemento('li',secao.nivel>1?'livros-subsecao':'');
   item.append(elemento('span','',secao.titulo),elemento('span','livros-numero',t('livros.paginaCurta',{n:formatNumber(secao.pagina)})));
   lista.append(item);
  }
  const acoes=elemento('div','livros-acoes');
  acoes.append(botao(t('livros.confirmar'),()=>confirmar(true),'plan-pill primary'),botao(t('livros.cancelar'),()=>confirmar(false),'plan-pill'));
  corpo.append(lista,acoes);
  linha.append(corpo);
 }else{
  const texto=montagem.total?t('livros.progresso',{pagina:montagem.pagina,total:montagem.total}):t('livros.preparando');
  corpo.append(elemento('span','livros-local livros-progresso',texto),graficoDe(montagem));
  linha.append(elemento('span','livros-capa livros-capa-vazia'),corpo);
 }
 return linha;
}

function vazioEstante() {
 const bloco=elemento('div','review-empty-block livros-vazio');
 bloco.append(elemento('h2','review-empty-title',t('livros.vazio.titulo')));
 return bloco;
}

function pintar() {
 const box=grid();
 if(!box)return;
 const vazia=!livros.length&&!montagem&&!confirmacao,atual=livroAtual(livros);
 box.classList.toggle('livros-estante-vazia',vazia);
 box.replaceChildren(...(retirado?[avisoRetirado()]:[]),...(vazia?[vazioEstante()]:[]),...(atual?[destaque(atual)]:[]),...livros.filter(livro=>livro!==atual).map(linhaLivro));
 if(montagem)box.append(linhaMontagem(montagem));
 /* A falha ao abrir já mora embaixo do livro; só as demais ficam no fim da
    estante, ou a do livro que saiu da listagem. */
 const erroNoLivro=falha==='livros.erroLeitor'&&livros.some((livro)=>livro.id===falhaLivro);
 const alerta=erroNoLivro?null:alertaEstante();
 const novo=elemento('div','livros-novo');
 const add=botao(t('livros.adicionarPdf'),importar,'plan-pill livros-adicionar');
 add.insertAdjacentHTML('afterbegin',icon('plus'));
 add.disabled=ocupado||!!confirmacao;
 novo.append(add,formularioArxiv());
 box.append(novo);
 if(alerta)box.append(alerta);
}

/* Paper do arXiv: colar o link (ou o número) e baixar. O texto fica guardado
   entre repinturas para a importação não apagar o que se colou. */
function formularioArxiv() {
 const form=elemento('form','livros-arxiv');
 const campo=/** @type {HTMLInputElement} */ (elemento('input'));
 campo.type='text';campo.id='livros-arxiv-link';campo.value=link;campo.spellcheck=false;campo.autocomplete='off';
 campo.placeholder=t('livros.arxiv.campo');campo.setAttribute('aria-label',t('livros.arxiv.campo'));
 const baixar=elemento('button','',t('livros.arxiv.baixar'));
 baixar.type='submit';baixar.hidden=!link.trim();
 campo.addEventListener('input',()=>{link=campo.value;baixar.hidden=!link.trim();});
 campo.disabled=baixar.disabled=ocupado||!!confirmacao;
 form.addEventListener('submit',e=>{e.preventDefault();if(link.trim())void importarArxiv(link);});
 form.append(campo,baixar);
 return form;
}

function progresso(novo) {
 const anterior=montagem;
 montagem=novo;
 const bar=grid()?.querySelector('.livros-montagem .loading-chart');
 const linha=grid()?.querySelector('.livros-progresso');
 if(!anterior||!bar||!linha){pintar();return;}
 linha.textContent=novo.total?t('livros.progresso',{pagina:novo.pagina,total:novo.total}):t('livros.preparando');
 if(novo.total)paintChart(bar,novo.pagina/novo.total*100);
}

function aplicarResultado(resultado) {
 if(resultado.estado==='confirmar'){confirmacao=resultado;return;}
 if(resultado.estado==='concluido'){
  if(retirado?.id===resultado.livro.id)retirado=null;
  livros=[...livros.filter(livro=>livro.id!==resultado.livro.id),resultado.livro].sort((a,b)=>a.titulo.localeCompare(b.titulo));
 }
 montagem=null;
 confirmacao=null;
}

function repintarEstante(){
 /* Quem está digitando um nome não perde o que escreveu por causa da listagem. */
 if(emEdicao&&grid()?.querySelector('.livros-edicao')&&livros.some(livro=>livro.id===emEdicao?.id))return;
 emEdicao=null;
 const box=grid(),ativo=document.activeElement;
 const foco=box?.contains(ativo);
 const {livroId,maisDe}=ativo instanceof HTMLButtonElement?ativo.dataset:{};
 pintar();
 const mesmoMais=maisDe&&Array.from(grid()?.querySelectorAll('button')||[]).find(botao=>botao.dataset.maisDe===maisDe);
 if(mesmoMais)mesmoMais.focus();
 else if(foco)focarLivro(livroId);
}

function restaurarEstante({livros:lista,pendente}) {
 if(ocupado||confirmacao)return;
 /* #878: a listagem boa apaga o alerta da falha de abertura — só esse,
    porque erroLeitor e os de importação têm dono próprio e a volta do
    leitor chama esta listagem em seguida. */
 if(falha==='livros.erroEstante'){falha='';falhaLivro='';}
 livros=lista;
 if(pendente){
  confirmacao=pendente;
  montagem={titulo:pendente.titulo,pagina:0,total:0};
 }
 repintarEstante();
}

function atualizarEstante(){
 return window.desk.livrosListar().then(restaurarEstante).catch(()=>{falha='livros.erroEstante';falhaLivro='';repintarEstante();});
}

async function comImportacao(acao,erro='livros.erroImportacao') {
 if(ocupado)return;
 ocupado=true;
 falha='';falhaLivro='';
 pintar();
 try{aplicarResultado(await acao());}
 catch{montagem=null;confirmacao=null;falha=erro;}
 finally{ocupado=false;pintar();}
}

function importar(){return comImportacao(()=>window.desk.livrosImportar());}
async function importarArxiv(texto){
 let invalido=false;
 await comImportacao(async()=>{
  const resultado=await window.desk.livrosImportarArxiv(texto);
  invalido=resultado.estado==='invalido';
  return resultado;
 },'livros.arxiv.erro');
 if(invalido){falha='livros.arxiv.invalido';pintar();document.getElementById('livros-arxiv-link')?.focus();}
 else if(!falha){link='';pintar();}
}
function confirmar(aceito){
 const id=confirmacao?.id;
 if(id)return comImportacao(()=>window.desk.livrosConfirmar(id,aceito));
}

let ligado=false;

/**
 * Abre e atualiza a estante sem trocar o contexto do tutor.
 * @returns {void}
 * @example abrirEstante();
 */
export function abrirEstante() {
 const painel=shelf();
 if(!painel)return;
 if(!ligado){
  ligado=true;
  window.desk.onLivrosProgresso(progresso);
  window.addEventListener(LANGUAGE_EVENT,pintar);
 }
 mostrar(painel,true);
 pintar();
 void atualizarEstante();
}

/**
 * Abre a referência do Caderno no leitor do livro, sem mudar o limite lido.
 * @param {string} id @param {number} pagina
 * @example abrirLivroDoCaderno(id, 6);
 */
export function abrirLivroDoCaderno(id,pagina){
 abrirEstante();
 ler(id,pagina);
}

/**
 * Abre o livro do aviso, onde a leitura parou; se já é ele na tela, fica como está.
 * @param {string} id
 * @example abrirLivroDoAviso(id);
 */
export function abrirLivroDoAviso(id){
 if(fecharLeitor&&livroLido===id&&estanteAberta())return;
 fecharEstante();
 abrirLivroDoCaderno(id,0);
}

/**
 * Abre um livro já em tela cheia, onde a leitura parou.
 * @param {string} id
 * @example abrirLivroEmTelaCheia(id);
 */
export function abrirLivroEmTelaCheia(id){
 fecharEstante();
 abrirEstante();
 ler(id,0,true);
}

/** Oculta a estante sem interromper uma importação. */
export function fecharEstante(){
 fecharLeitor?.();fecharLeitor=null;
 retirado=null;emEdicao=null;
 const box=grid(),painel=shelf();
 if(box instanceof HTMLElement)box.hidden=false;
 if(painel)mostrar(painel,false);
}
/** Informa se a estante está à vista. */
export function estanteAberta(){return shelf()?.hidden===false;}

/** Os livros que a estante já carregou, para o seletor de referência do
 *  Caderno (#582). Vazio antes da primeira abertura da estante.
 *  @returns {Array<{id: string, titulo: string}>}
 *  @example livrosDaEstante().map(livro => livro.titulo)
 */
export function livrosDaEstante(){return Array.isArray(livros)?livros:[];}
