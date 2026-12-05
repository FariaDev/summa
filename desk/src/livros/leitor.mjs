// @ts-check
import {icon} from '../../icons.mjs';
import core from '../generated/livros.core.js';
import {t,formatNumber,LANGUAGE_EVENT} from '../ui-text.mjs';
import {loadPdfjs,pdfjsDataUrls,sharedPdfWorker} from '../pdf/pdfjs-loader.mjs';
import {blocosPorPagina,pontoExibido,trilha} from './leitura-dados.mjs';
import {montarPagina} from './leitura-pagina.mjs';
import {montarTutorLivro} from './tutor-view.mjs';
import {localDoLivro} from './tutor-contexto.mjs';
import {montarQuizSecao} from './secao-quiz-view.mjs';
import {montarProvaCapitulo} from './prova-capitulo-view.mjs';
import {montarInspetor} from './blocos-view.mjs';

function no(tag,classe='',texto=''){
 const el=document.createElement(tag);
 el.className=classe;
 el.textContent=texto;
 return el;
}

function texto(tag,classe,chave){
 const el=no(tag,classe,t(chave));
 el.dataset.i18n=chave;
 return el;
}

function rotular(el,chave){
 el.dataset.i18nAttr='aria-label='+chave;
 el.setAttribute('aria-label',t(chave));
}

function botao(classe,chave,svg=''){
 const el=no('button',classe);
 el.type='button';
 if(svg)el.innerHTML=icon(svg);
 rotular(el,chave);
 return el;
}

function controles(){
 const leitor=no('section','livros-leitor'),cab=no('div','livros-leitor-cab');
 const voltar=botao('icon-btn','livros.voltar','arrowLeft'),titulo=botao('livros-titulo-livro','livros.sumario');
 const anterior=botao('icon-btn','livros.paginaAnterior','chevronLeft');
 const seguinte=botao('icon-btn','livros.paginaSeguinte','chevronRight');
 const numero=no('span','livros-numero'),rotulo=no('label','set-check livros-interruptor');
 const ativa=no('input');
 ativa.type='checkbox';ativa.setAttribute('role','switch');
 rotulo.append(ativa,texto('span','','livros.ativa'));
 const mais=botao('icon-btn livros-mais','livros.opcoes','menu');
 cab.append(voltar,titulo,anterior,numero,seguinte,rotulo,mais);
 const sumario=no('div','livros-pop livros-sumario'),menu=no('div','livros-pop livros-menu');
 const inverter=texto('button','','livros.inverter');inverter.type='button';
 const largura=texto('button','livros-largura','livros.largura');largura.type='button';
 const blocos=texto('button','livros-ver-blocos','livros.blocos.abrir');
 const prova=texto('button','livros-prova-abrir','livros.prova.menu');prova.type='button';
 menu.append(prova,blocos,largura,inverter);
 for(const [gatilho,pop,nome] of [[titulo,sumario,'livros.sumario'],[mais,menu,'livros.opcoes']]){
  pop.hidden=true;pop.setAttribute('role','region');rotular(pop,nome);
  gatilho.setAttribute('aria-expanded','false');
 }
 const vista=no('div','livros-vista'),barra=no('div','livros-leitor-barra');
 vista.tabIndex=0;
 const revelar=botao('livros-revelar','livros.revelar','chevronDown');
 revelar.append(texto('span','','livros.revelar'));
 const faixa=no('div','livros-trilha'),contagem=no('span','livros-contagem');
 rotular(faixa,'livros.trilha');
 const perguntar=texto('button','livros-perguntar','livros.perguntar');perguntar.disabled=true;
 barra.append(revelar,faixa,contagem,perguntar);
 leitor.append(cab,vista,barra,sumario,menu);
 return {leitor,cab,voltar,titulo,anterior,seguinte,numero,ativa,mais,sumario,menu,prova,blocos,largura,inverter,vista,barra,revelar,faixa,contagem,perguntar};
}

/**
 * Monta um leitor de uso único; fechar libera o PDF e descarta renders obsoletos.
 * @param {HTMLElement} painel @param {string} id
 * @param {{pagina?:number,voltar:()=>void,erro:()=>void}} acoes
 * @returns {()=>void}
 * @example const fechar=abrirLeitor(painel,id,{voltar,erro});
 */
export function abrirLeitor(painel,id,{pagina:referencia=0,voltar,erro}){
 const c=controles(),vida=new AbortController(),{signal}=vida;
 const layout=no('div','livros-leitura-layout');
 layout.append(c.leitor);painel.append(layout);
 c.vista.focus();
 /** @type {import('pdfjs-dist').PDFDocumentLoadingTask|undefined} */
 let pdf;
 /** @type {ReturnType<typeof montarPagina>|undefined} */
 let folha;
 /** @type {ReturnType<typeof montarPagina>|undefined} */
 let carregando;
 let geracao=0;
 const fechar=()=>{
  vida.abort();carregando?.render.cancel();layout.remove();void pdf?.destroy().catch(()=>{});
 };
 c.voltar.onclick=voltar;
 async function iniciar(){
  const [{pdf:bytes,indice:aberto,leitura},pdfjs]=await Promise.all([window.desk.livrosAbrir(id),loadPdfjs()]);
  if(signal.aborted)return;
  const carregamento=/** @type {import('pdfjs-dist').PDFDocumentLoadingTask} */ (pdfjs.getDocument({data:new Uint8Array(bytes),...pdfjsDataUrls(document.baseURI),cMapPacked:true,isEvalSupported:false,worker:sharedPdfWorker(pdfjs),verbosity:0}));
  pdf=carregamento;
  const doc=await carregamento.promise;
  if(signal.aborted)return;
  let indice=aberto,paginas,secoes,inspetor;
  const totais=[0],cumulativo=[0];
  function contar(){
   paginas=blocosPorPagina(indice.blocos);
   for(let n=1;n<=indice.paginas;n++){
    totais[n]=(paginas.get(n)||[]).reduce((max,b)=>Math.max(max,b.passo),0);
    cumulativo[n]=cumulativo[n-1]+totais[n];
   }
   secoes=trilha(indice,cumulativo);
  }
  contar();
  const tutor=montarTutorLivro(layout,id,indice.titulo,signal);
  let pagina=leitura.pagina,passo=0,leuAte=leitura.leuAte,ativa=leitura.ativa,invertida=leitura.inverter,larga=leitura.largura;
  const quiz=montarQuizSecao({id,leitor:c.leitor,signal,atualizar:barra,
   avancar:()=>{quiz.fechar();c.vista.focus();revelar();},
   review:items=>{void import('../review.mjs').then(({applyReviewItems})=>applyReviewItems(items));}});
  const prova=montarProvaCapitulo({id,leitor:c.leitor,signal,atualizar:barra,
   review:items=>{void import('../review.mjs').then(({applyReviewItems})=>applyReviewItems(items));}});
  function salvar(){
   const ponto=pontoExibido(pagina,passo);
   if(passo>0)leuAte=core.avancar({$:'Ponto',...leuAte},{$:'Ponto',...ponto});
   void window.desk.livrosSalvarLeitura(id,{...ponto,ativa,inverter:invertida,largura:larga}).catch(()=>{if(!signal.aborted)erro();});
  }
  const atual=()=>secoes.findLastIndex(secao=>secao.pagina<=pagina);
  const nome=secao=>secao.titulo||t('livros.inicio');
  /* Seção que já traz o número ("2. Overview", paper) não ganha outro na frente. */
  const numerada=titulo=>/^(?:\d{1,2}(?:\.\d{1,2})*\.?|[IVX]{1,5}\.)\s/.test(titulo);
  const fracao=(n,total)=>t('livros.fracao',{n:formatNumber(n),total:formatNumber(total)});
  function barra(){
   const i=atual(),secao=secoes[i],vistos=cumulativo[pagina-1]+passo;
   const visto=Math.min(secao.total,vistos-secao.inicio);
   c.contagem.textContent=fracao(visto,secao.total);
   c.contagem.title=t('livros.passoTitulo',{n:formatNumber(visto),total:formatNumber(secao.total)});
   c.faixa.replaceChildren(...secoes.filter(s=>s.capitulo===secao.capitulo&&s.total>0).map(s=>{
    const segmento=no('span',s===secao?'is-current':''),preenchimento=no('i');
    segmento.title=nome(s);segmento.style.flexGrow=String(s.total);
    preenchimento.style.width=100*Math.max(0,Math.min(1,(vistos-s.inicio)/s.total))+'%';
    segmento.append(preenchimento);return segmento;
   }));
   c.revelar.disabled=quiz.aberto()||prova.aberto()||(pagina===indice.paginas&&passo>=totais[pagina]&&!quiz.pronto());
   c.perguntar.disabled=!passo||indice.paginasRespostas.includes(pagina);
  }
  function pintar(){
   const capitulo=secoes.find(s=>s.capitulo===secoes[atual()]?.capitulo);
   c.titulo.textContent=capitulo?.titulo?(numerada(capitulo.titulo)?capitulo.titulo:capitulo.capitulo+' · '+capitulo.titulo):indice.titulo;
   c.titulo.title=c.titulo.textContent;
   c.numero.textContent=t('livros.paginaTotal',{n:formatNumber(pagina),total:formatNumber(indice.paginas)});
   c.numero.title=t('livros.paginaTitulo',{n:formatNumber(pagina),total:formatNumber(indice.paginas)});
   c.anterior.disabled=pagina<=1;c.seguinte.disabled=pagina>=indice.paginas;
   c.ativa.checked=ativa;c.barra.hidden=!ativa;
   c.leitor.classList.toggle('leitura-livre',!ativa);
   c.leitor.classList.toggle('pagina-invertida',invertida);
   c.inverter.setAttribute('aria-pressed',String(invertida));
   c.leitor.classList.toggle('pagina-larga',larga);
   c.largura.setAttribute('aria-pressed',String(larga));
   barra();
   tutor.local(localDoLivro(indice.secoes,pagina),pagina);
  }
  async function navegar(destino,guardar=true){
   if(inspetor||destino<1||destino>indice.paginas)return;
   if(quiz.aberto())quiz.fechar();
   if(prova.aberto())prova.fechar();
   const vez=++geracao;
   carregando?.render.cancel();
   c.vista.setAttribute('aria-busy','true');
   try{
    const page=await doc.getPage(destino);
    if(signal.aborted||vez!==geracao)return;
    const inicial=destino<leuAte.pagina?totais[destino]:destino===leuAte.pagina?leuAte.passo:0;
    const nova=carregando=montarPagina(page,paginas.get(destino)||[],inicial,revelar,tutor.exercicio,larga?1.75:1);
    await nova.render.promise;
    if(signal.aborted||vez!==geracao)return;
    pagina=destino;passo=inicial;folha=nova;
    c.vista.replaceChildren(nova.folha);c.vista.scrollTop=0;
    nova.alinharResolvedores();
    const secao=secoes[atual()];
    quiz.entrar(secao.total?secao.pagina:0,nome(secao));
    pintar();nova.pintar(passo,passo>0&&ativa);
    if(guardar)salvar();
   }catch{if(!signal.aborted&&vez===geracao)erro();}
   finally{
    if(vez===geracao){
     carregando=undefined;c.vista.removeAttribute('aria-busy');
     marcarVisivel();
    }
   }
  }
  function revelar(alvo=passo+1){
   if(inspetor||!ativa||!folha||quiz.aberto()||c.vista.getAttribute('aria-busy')==='true'||alvo<=passo)return;
   const proxima=passo===totais[pagina],fim=(secoes[atual()+1]?.pagina??indice.paginas+1)-1;
   const limite={$:'Ponto',pagina:fim,passo:totais[fim]};
   const destino={$:'Ponto',pagina:proxima?pagina+1:pagina,passo:proxima?1:Math.min(alvo,totais[pagina])};
   const permitido=core.revelarNaSecao(quiz.pronto(),limite,destino);
   if(permitido.pagina!==destino.pagina){quiz.abrir();return;}
   if(proxima){
    if(pagina===fim)quiz.dispensar();
    void navegar(permitido.pagina);return;
   }
   passo=permitido.passo;
   folha.pintar(passo,true);barra();salvar();
  }
  function marcarVisivel(){
   if(inspetor||ativa||!folha||c.vista.getAttribute('aria-busy')==='true')return;
   const visto=folha.visivelAte(c.vista.getBoundingClientRect().bottom);
   if(visto<=passo)return;
   passo=visto;folha.pintar(passo,false);salvar();
  }
  /* A prova é opcional: só fica ao alcance quando o aluno já leu o capítulo até o fim. */
  function pintarProva(){
   const capitulo=secoes[atual()]?.capitulo||0;
   const proximo=secoes.find(s=>s.capitulo>capitulo);
   const fim=(proximo?.pagina??indice.paginas+1)-1;
   const lido=capitulo>0&&!core.depois({$:'Ponto',pagina:fim,passo:totais[fim]},{$:'Ponto',...leuAte});
   c.prova.hidden=!capitulo;c.prova.disabled=!lido||!!inspetor;
   c.prova.title=lido?'':t('livros.prova.menuDica');
  }
  function pop(aberto){
   if(aberto===c.menu)pintarProva();
   c.sumario.hidden=aberto!==c.sumario;c.menu.hidden=aberto!==c.menu;
   c.titulo.setAttribute('aria-expanded',String(!c.sumario.hidden));
   c.mais.setAttribute('aria-expanded',String(!c.menu.hidden));
  }
  function pintarSumario(){
   const idxLido=secoes.findLastIndex(s=>s.pagina<=leuAte.pagina);
   c.sumario.replaceChildren(...secoes.map((s,i)=>{
    const linha=no('button','livros-toc-linha');linha.type='button';
    linha.style.paddingInlineStart=(8+Math.min(5,s.nivel-1)*12)+'px';
    if(i===idxLido){
     linha.setAttribute('aria-current','location');
     linha.title=t('livros.leuAte',{n:leuAte.pagina,passo:leuAte.passo});
    }
    const marcador=no('span','livros-toc-marca',i===idxLido?'●':s.nivel===1&&s.capitulo&&!numerada(s.titulo)?String(s.capitulo):'');
    linha.append(marcador,no('span','',nome(s)),no('span','livros-numero',formatNumber(s.pagina)));
    linha.onclick=()=>{pop(null);c.titulo.focus();void navegar(s.pagina);};
    return linha;
   }));
  }
  c.titulo.onclick=()=>{if(!c.sumario.hidden){pop(null);return;}pintarSumario();pop(c.sumario);};
  c.mais.onclick=()=>pop(c.menu.hidden?c.menu:null);
  c.prova.onclick=()=>{
   if(c.prova.disabled||inspetor||c.vista.getAttribute('aria-busy')==='true')return;
   const secao=secoes.find(s=>s.capitulo===secoes[atual()].capitulo&&s.nivel===1&&s.titulo);
   pop(null);quiz.fechar();
   void prova.abrir(secoes[atual()].capitulo,secao?.titulo||nome(secoes[atual()]));
  };
  c.blocos.onclick=()=>{
   if(!folha||inspetor||c.vista.getAttribute('aria-busy')==='true')return;
   pop(null);quiz.fechar();
   inspetor=montarInspetor({pagina,base:paginas.get(pagina)||[],folha,salvar:async ops=>{
    if(ops.length){
     const salvo=await window.desk.livrosCorrigirBlocos(id,ops);
     if(signal.aborted)return;
     tutor.limparAnexo(pagina);
     indice=salvo.indice;leuAte=salvo.leitura.leuAte;contar();
    }
    inspetor.fechar();inspetor=undefined;c.cab.inert=false;c.leitor.classList.remove('inspecionando-blocos');
    if(ops.length)await navegar(pagina,false);else pintar();
    c.vista.focus();
   }});
   c.vista.before(inspetor.faixa);c.cab.inert=true;c.leitor.classList.add('inspecionando-blocos');
   c.vista.focus();
  };
  const tema=matchMedia('(prefers-color-scheme: dark)');
  function pintarTema(){
   c.inverter.hidden=(document.documentElement.dataset.theme|| (tema.matches?'dark':'light'))!=='dark';
  }
  const observador=new MutationObserver(pintarTema);
  observador.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  signal.addEventListener('abort',()=>observador.disconnect(),{once:true});
  tema.addEventListener('change',pintarTema,{signal});
  pintarTema();
  c.anterior.onclick=()=>void navegar(pagina-1);c.seguinte.onclick=()=>void navegar(pagina+1);
  c.ativa.onchange=()=>{
   if(c.ativa.checked)marcarVisivel();
   else{quiz.fechar();prova.fechar();}
   ativa=c.ativa.checked;pintar();marcarVisivel();salvar();
  };
  c.inverter.onclick=()=>{invertida=!invertida;pintar();salvar();};
  // A página é redesenhada na nova escala: o texto miúdo de um artigo em duas colunas fica nítido.
  c.largura.onclick=()=>{larga=!larga;salvar();void navegar(pagina,false);};
  c.revelar.onclick=()=>revelar();
  c.perguntar.onclick=()=>{
   if(c.perguntar.disabled||!folha||c.vista.getAttribute('aria-busy')==='true')return;
   const recorte=folha.recorte(passo);
   if(!recorte)return;
   const trecho=paginas.get(pagina)?.filter(b=>b.passo===passo).map(b=>b.texto).filter(Boolean).join('\n')||'';
   tutor.anexar({...pontoExibido(pagina,passo),...localDoLivro(indice.secoes,pagina),trecho,recorte,leuAte,total:totais[pagina]});
  };
  c.vista.addEventListener('scroll',marcarVisivel,{signal});
  const dimensoes=new ResizeObserver(()=>{
   folha?.alinharResolvedores();
   marcarVisivel();
  });
  dimensoes.observe(c.vista);
  signal.addEventListener('abort',()=>dimensoes.disconnect(),{once:true});
  document.addEventListener('pointerdown',e=>{
   if(!(e.target instanceof Node)||[c.sumario,c.menu,c.titulo,c.mais].some(el=>el.contains(e.target)))return;
   pop(null);
 },{signal});
 window.addEventListener(LANGUAGE_EVENT,()=>pintar(),{signal});
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]'))return;
  const gatilho=!c.sumario.hidden?c.titulo:!c.menu.hidden?c.mais:null;
  if(gatilho){pop(null);gatilho.focus();}
 },{signal});
 window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]'))return;
   if(inspetor||!ativa||!c.sumario.hidden||!c.menu.hidden||!(e.target instanceof Element))return;
   if(e.target!==document.body&&!c.leitor.contains(e.target))return;
   if(e.target.closest('button,a[href],input,textarea,select,summary,[contenteditable],[role="button"],[role="link"]'))return;
   if(e.key==='ArrowDown'||e.key===' '){e.preventDefault();revelar();}
   if(e.key==='PageDown'){
    e.preventDefault();
    revelar(passo===totais[pagina]?passo+1:folha?.paginaAbaixo(passo,c.vista.getBoundingClientRect().bottom));
   }
  },{signal});
  await navegar(referencia>=1&&referencia<=indice.paginas?referencia:pagina,false);
 }
 void iniciar().catch(()=>{if(!signal.aborted)erro();});
 return fechar;
}
