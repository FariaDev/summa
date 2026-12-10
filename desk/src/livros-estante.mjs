// @ts-check
import {icon} from '../icons.mjs';
import {t,formatNumber,LANGUAGE_EVENT} from './ui-text.mjs';
import {abrirLeitor} from './livros/leitor.mjs';

let livros=[],ocupado=false,falha='',falhaLivro='',link='';
/** @type {{titulo:string,pagina:number,total:number}|null} */
let montagem=null;
/** @type {{id:string,titulo:string,secoes:Array<{titulo:string,pagina:number,nivel:number}>,marcadoresRecusados:boolean}|null} */
let confirmacao=null;
const shelf=()=>document.querySelector('section#livros-shelf');
const grid=()=>document.querySelector('#livros-grid');
/** @type {(()=>void)|null} */
let fecharLeitor=null;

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

function ler(id,pagina=0){
 const painel=shelf(),box=grid();
 if(!(painel instanceof HTMLElement)||!(box instanceof HTMLElement)||fecharLeitor)return;
 box.hidden=true;
 fecharLeitor=abrirLeitor(painel,id,{pagina,voltar:()=>voltarEstante(id),erro:()=>{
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

function achados(livro) {
 const lista=elemento('dl','livros-achados');
 for(const [chave,n] of [['livros.paginas',livro.paginas],['livros.capitulos',livro.capitulos],
  ...(livro.semTexto?[['livros.semTexto',livro.semTexto]]:[])]){
  lista.append(elemento('dt','',t(chave)),elemento('dd','',formatNumber(n)));
 }
 return lista;
}

/* Aviso reutilizável da estante (a faixa das Configurações): nasce no cartão
   do livro que falhou ao abrir; nas demais falhas, na célula da grade. */
function alertaEstante() {
 if(!falha)return null;
 const alerta=elemento('p','livros-erro',t(falha));
 alerta.setAttribute('role','alert');
 return alerta;
}

function cartao(livro) {
 const card=elemento('article','livros-card'),capa=elemento('img','livros-capa');
 capa.src=livro.capa;
 capa.alt='';
 const corpo=elemento('div','livros-card-corpo');
 const progresso=elemento('div','livros-meta');
 const local=livro.secao?(livro.capitulo?t('livros.secao',{capitulo:formatNumber(livro.capitulo),secao:livro.secao}):livro.secao):t('livros.inicio');
 progresso.append(elemento('span','',local),
  elemento('span','',formatNumber(livro.progresso,{style:'percent'})));
 /* Rodada 4 (estante): a falha ao abrir mora no cartão do livro, logo abaixo
    do progresso — perto do Continuar e à vista a 900 px, não solta sob a grade. */
 const erroLeitor=falha==='livros.erroLeitor'&&falhaLivro===livro.id?alertaEstante():null;
 corpo.append(elemento('h2','',livro.titulo),progresso,barra('livros.leitura',livro.progresso,1),...(erroLeitor?[erroLeitor]:[]),achados(livro));
 /* #629: "Páginas sem texto" sozinho é jargão — a dica diz o que fazer nelas. */
 if(livro.semTexto)corpo.append(elemento('p','livros-semtexto-dica',t('livros.semTextoHint')));
 const rodape=elemento('div','livros-card-rodape');
 const continuar=botao(t(livro.progresso>0?'livros.continuar':'livros.comecar'),()=>ler(livro.id),'primary');
 continuar.dataset.livroId=livro.id;
 rodape.append(continuar,elemento('span','',t('livros.caderno',{count:formatNumber(livro.noCaderno??0)})));
 card.append(capa,corpo,rodape);
 return card;
}

function cartaoMontagem(montagem) {
 const card=elemento('article','livros-card livros-montagem'),corpo=elemento('div','livros-card-corpo');
 corpo.append(elemento('h2','',montagem.titulo));
 if(confirmacao){
  const chave=confirmacao.marcadoresRecusados?'livros.confirmarTextoMarcadores':'livros.confirmarTexto';
  corpo.append(elemento('p','',t(chave)));
  const lista=elemento('ul','livros-secoes');
  for(const secao of confirmacao.secoes){
   lista.append(elemento('li',secao.nivel>1?'livros-subsecao':'',t('livros.secaoPagina',{titulo:secao.titulo,pagina:secao.pagina})));
  }
  corpo.append(lista);
  const rodape=elemento('div','livros-card-rodape');
  rodape.append(botao(t('livros.confirmar'),()=>confirmar(true),'primary'),botao(t('livros.cancelar'),()=>confirmar(false)));
  card.append(corpo,rodape);
 }else{
  const texto=montagem.total?t('livros.progresso',{pagina:montagem.pagina,total:montagem.total}):t('livros.preparando');
  corpo.append(elemento('p','livros-progresso',texto),barra('livros.montando',montagem.pagina,montagem.total));
  card.append(corpo);
 }
 return card;
}

/* Estante vazia (rodada 3, achado 4): o título serifado e a frase do vazio do
   Caderno abrem a página; o cartão de adicionar e o campo do arXiv seguem
   como as ações logo abaixo. */
function vazioEstante() {
 const bloco=elemento('div','review-empty-block livros-vazio');
 bloco.append(elemento('h2','review-empty-title',t('livros.vazio.titulo')),elemento('p','review-empty',t('livros.vazio.corpo')));
 return bloco;
}

function pintar() {
 const box=grid();
 if(!box)return;
 box.replaceChildren(...(!livros.length&&!montagem&&!confirmacao?[vazioEstante()]:[]),...livros.map(cartao));
 if(montagem)box.append(cartaoMontagem(montagem));
 /* A falha ao abrir já mora no cartão (acima); só as demais nascem na grade,
    e só quando o livro da falha não está mais na listagem. */
 const erroNoCartao=falha==='livros.erroLeitor'&&livros.some((livro)=>livro.id===falhaLivro);
 const alerta=erroNoCartao?null:alertaEstante();
 if(alerta)box.append(alerta);
 /* Com a estante vazia, o bloco `1/-1` ocupa as colunas todas e o auto-fit não
    fecha as vazias: o cartão ganha a classe que o centra na fileira dele. */
 const novo=elemento('div',!livros.length&&!montagem&&!confirmacao?'livros-novo livros-novo-vazio':'livros-novo');
 const add=botao(t('livros.adicionar'),importar,'livros-adicionar');
 add.insertAdjacentHTML('afterbegin',icon('plus'));
 add.disabled=ocupado||!!confirmacao;
 novo.append(add,formularioArxiv());
 box.append(novo);
}

/* Paper do arXiv: colar o link (ou o número) e baixar. O texto fica guardado
   entre repinturas para a importação não apagar o que se colou. */
function formularioArxiv() {
 const form=elemento('form','livros-arxiv'),rotulo=elemento('label','','');
 const campo=/** @type {HTMLInputElement} */ (elemento('input'));
 campo.type='text';campo.id='livros-arxiv-link';campo.value=link;campo.spellcheck=false;campo.autocomplete='off';
 campo.placeholder=t('livros.arxiv.exemplo');
 campo.addEventListener('input',()=>{link=campo.value;});
 rotulo.htmlFor=campo.id;rotulo.textContent=t('livros.arxiv.rotulo');
 const baixar=elemento('button','',t('livros.arxiv.baixar'));
 baixar.type='submit';
 campo.disabled=baixar.disabled=ocupado||!!confirmacao;
 form.addEventListener('submit',e=>{e.preventDefault();if(link.trim())void importarArxiv(link);});
 const linha=elemento('div','livros-arxiv-linha');
 linha.append(campo,baixar);
 form.append(rotulo,linha);
 return form;
}

function progresso(novo) {
 const anterior=montagem;
 montagem=novo;
 const bar=/** @type {HTMLProgressElement|null|undefined} */ (grid()?.querySelector('.livros-montagem progress'));
 const linha=grid()?.querySelector('.livros-progresso');
 if(!anterior||!bar||!linha){pintar();return;}
 linha.textContent=novo.total?t('livros.progresso',{pagina:novo.pagina,total:novo.total}):t('livros.preparando');
 if(novo.total){bar.max=novo.total;bar.value=novo.pagina;}
}

function aplicarResultado(resultado) {
 if(resultado.estado==='confirmar'){confirmacao=resultado;return;}
 if(resultado.estado==='concluido'){
  livros=[...livros.filter(livro=>livro.id!==resultado.livro.id),resultado.livro].sort((a,b)=>a.titulo.localeCompare(b.titulo));
 }
 montagem=null;
 confirmacao=null;
}

function repintarEstante(){
 const box=grid(),ativo=document.activeElement;
 const foco=box?.contains(ativo);
 const id=ativo instanceof HTMLButtonElement?ativo.dataset.livroId:undefined;
 pintar();
 if(foco)focarLivro(id);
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
 painel.hidden=false;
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

/** Oculta a estante sem interromper uma importação. */
export function fecharEstante(){
 fecharLeitor?.();fecharLeitor=null;
 const box=grid(),painel=shelf();
 if(box instanceof HTMLElement)box.hidden=false;
 if(painel)painel.hidden=true;
}
/** Informa se a estante está à vista. */
export function estanteAberta(){return shelf()?.hidden===false;}

/** Os livros que a estante já carregou, para o seletor de referência do
 *  Caderno (#582). Vazio antes da primeira abertura da estante.
 *  @returns {Array<{id: string, titulo: string}>}
 *  @example livrosDaEstante().map(livro => livro.titulo)
 */
export function livrosDaEstante(){return Array.isArray(livros)?livros:[];}
