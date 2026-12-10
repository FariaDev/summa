// @ts-check
import {icon} from '../../icons.mjs';
import core from '../generated/livros.core.js';
import {t,formatNumber,LANGUAGE_EVENT} from '../ui-text.mjs';
import {loadPdfjs,pdfjsDataUrls,sharedPdfWorker} from '../pdf/pdfjs-loader.mjs';
import {blocosPorPagina,pontoExibido,trilha,paginaDoQuiz} from './leitura-dados.mjs';
import {montarPagina} from './leitura-pagina.mjs';
import {montarTexto} from './leitura-texto.mjs';
import {montarTutorLivro} from './tutor-view.mjs';
import {localDoLivro} from './tutor-contexto.mjs';
import {montarQuizSecao} from './secao-quiz-view.mjs';
import {montarProvaCapitulo} from './prova-capitulo-view.mjs';
import {montarInspetor} from './blocos-view.mjs';
import {montarMarcas} from './marcas-view.mjs';
import {registrarLivroAberto} from './aberto.mjs';

/* Zoom do leitor (rodada 4, à la ChapterPal): 100% é a página ajustada; os passos vão até 300%. */
const ZOOMS=[1,1.25,1.5,2,2.5,3],ZOOM_MIN=1,ZOOM_MAX=3;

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

/* Botão desabilitado com o motivo legível (#628): `aria-disabled` em vez de
   `disabled` (o botão continua focável), o motivo no `title` e no
   `aria-describedby` — o mesmo padrão da prova do capítulo. Sem motivo, os
   dois somem e o botão volta a ser um botão comum. */
function pintarMotivo(botao,dica,motivo){
 dica.textContent=motivo||'';
 botao.setAttribute('aria-disabled',String(!!motivo));
 botao.title=motivo||'';
 if(motivo)botao.setAttribute('aria-describedby',dica.id);
 else botao.removeAttribute('aria-describedby');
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
 const marcas=botao('icon-btn livros-marcas-btn','livros.marcas','bookmark');
 const mais=botao('icon-btn livros-mais','livros.opcoes','menu');
 /* Zoom da página: − e + em passos, o número volta a 100%. Também por + − 0 e pela pinça. */
 const zoom=no('div','livros-zoom');
 zoom.setAttribute('role','group');rotular(zoom,'livros.zoom.grupo');
 const menos=botao('icon-btn','livros.zoom.menos','minus'),mais_=botao('icon-btn','livros.zoom.mais','plus');
 const zoomValor=no('button','livros-zoom-valor');zoomValor.type='button';
 zoom.append(menos,zoomValor,mais_);
 cab.append(voltar,titulo,anterior,numero,seguinte,zoom,rotulo,marcas,mais);
 const sumario=no('div','livros-pop livros-sumario'),menu=no('div','livros-pop livros-menu'),marcasPop=no('div','livros-pop livros-marcas');
 const inverter=texto('button','','livros.inverter');inverter.type='button';
 const largura=texto('button','livros-largura','livros.largura');largura.type='button';
 const comoTexto=texto('button','livros-como-texto','livros.texto.modo');comoTexto.type='button';
 const blocos=texto('button','livros-ver-blocos','livros.blocos.abrir');
 const prova=texto('button','livros-prova-abrir','livros.prova.menu');prova.type='button';
 /* O item desabilitado continua focável: `aria-disabled` em vez de `disabled`
    (o mesmo padrão da faixa de esforço) e o motivo em `aria-describedby`. */
 const provaDica=texto('span','sr-only','livros.prova.menuDica');provaDica.id='livros-prova-dica';
 const provaSecao=texto('span','sr-only','livros.prova.menuSecao');provaSecao.id='livros-prova-secao';
 menu.append(prova,provaDica,provaSecao,blocos,comoTexto,largura,inverter);
 for(const [gatilho,pop,nome] of [[titulo,sumario,'livros.sumario'],[mais,menu,'livros.opcoes'],[marcas,marcasPop,'livros.marcas']]){
  pop.hidden=true;pop.setAttribute('role','region');rotular(pop,nome);
  gatilho.setAttribute('aria-expanded','false');
 }
 const vista=no('div','livros-vista'),barra=no('div','livros-leitor-barra');
 vista.tabIndex=0;
 const revelar=botao('livros-revelar','livros.revelar','chevronDown');
 revelar.append(texto('span','','livros.revelar'));
 const faixa=no('div','livros-trilha'),contagem=no('span','livros-contagem');
 rotular(faixa,'livros.trilha');
 const perguntar=texto('button','livros-perguntar','livros.perguntar');
 const guardar=texto('button','livros-guardar','livros.marcas.guardarTrecho');
 const perguntarDica=no('span','sr-only');perguntarDica.id='livros-perguntar-dica';
 const guardarDica=no('span','sr-only');guardarDica.id='livros-guardar-dica';
 pintarMotivo(perguntar,perguntarDica,t('livros.barra.passo'));
 pintarMotivo(guardar,guardarDica,t('livros.barra.passo'));
 barra.append(revelar,faixa,contagem,guardar,guardarDica,perguntar,perguntarDica);
 leitor.append(cab,vista,barra,sumario,menu,marcasPop);
 return {leitor,cab,voltar,titulo,anterior,seguinte,numero,ativa,marcas,mais,menos,zoomMais:mais_,zoomValor,sumario,menu,marcasPop,prova,provaDica,provaSecao,blocos,comoTexto,largura,inverter,vista,barra,revelar,faixa,contagem,guardar,guardarDica,perguntar,perguntarDica};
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
 /** @typedef {ReturnType<typeof montarPagina>|ReturnType<typeof montarTexto>} Folha */
 /** @type {Folha|undefined} */
 let folha;
 /** @type {Folha|undefined} */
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
  const textoDoPasso=(n,p)=>paginas.get(n)?.filter(b=>b.passo===p).map(b=>b.texto).filter(Boolean).join('\n')||'';
  const tutor=montarTutorLivro(layout,id,indice.titulo,signal);
  let pagina=leitura.pagina,passo=0,leuAte=leitura.leuAte,ativa=leitura.ativa,invertida=leitura.inverter,larga=leitura.largura,zoom=leitura.zoom||1,emTexto=leitura.texto===true;
  registrarLivroAberto({id,titulo:indice.titulo,pagina});
  const quiz=montarQuizSecao({id,leitor:c.leitor,signal,atualizar:barra,
   avancar:()=>{quiz.fechar();c.vista.focus();revelar();},
   review:items=>{void import('../review.mjs').then(({applyReviewItems})=>applyReviewItems(items));}});
  const prova=montarProvaCapitulo({id,leitor:c.leitor,signal,atualizar:barra,
   review:items=>{void import('../review.mjs').then(({applyReviewItems})=>applyReviewItems(items));}});
  const escala=()=>(larga?1.75:1)*zoom;
  function pintarZoom(){
   const n=Math.round(zoom*100);
   c.leitor.style.setProperty('--livros-zoom',String(zoom));
   c.zoomValor.textContent=t('livros.zoom.valor',{n:formatNumber(n)});
   c.zoomValor.setAttribute('aria-label',t('livros.zoom.voltar',{n:formatNumber(n)}));
   c.zoomValor.disabled=zoom===1;
   c.menos.disabled=zoom<=ZOOM_MIN;c.zoomMais.disabled=zoom>=ZOOM_MAX;
  }
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let nitidez;
  /**
   * Muda o zoom pelo CSS na hora, mantendo o ponto `ancora` (da tela) no lugar,
   * e redesenha a página nítida quando o gesto para.
   * @param {number} novo @param {{x:number,y:number}} [ancora]
   */
  function ampliar(novo,ancora){
   novo=Math.round(Math.min(ZOOM_MAX,Math.max(ZOOM_MIN,novo))*100)/100;
   if(novo===zoom||!folha)return;
   const v=c.vista,r=v.getBoundingClientRect(),f=folha.folha.getBoundingClientRect();
   const x=ancora?.x??r.left+r.width/2,y=ancora?.y??r.top+r.height/2;
   const fx=(x-f.left)/f.width,fy=(y-f.top)/f.height;
   zoom=novo;pintarZoom();
   const g=folha.folha.getBoundingClientRect();
   v.scrollLeft+=g.left+fx*g.width-x;v.scrollTop+=g.top+fy*g.height-y;
   folha.alinharResolvedores();
   clearTimeout(nitidez);
   const atual=folha;
   nitidez=setTimeout(()=>{if(folha===atual)void atual.nitidez(escala());},180);
   salvar();
  }
  /** O passo seguinte (dir 1) ou anterior (dir −1) a partir de um zoom qualquer da pinça. */
  const passoDe=(/** @type {number} */ dir)=>dir>0?ZOOMS.find(n=>n>zoom+0.001)??ZOOM_MAX:[...ZOOMS].reverse().find(n=>n<zoom-0.001)??ZOOM_MIN;
  function salvar(){
   const ponto=pontoExibido(pagina,passo);
   if(passo>0)leuAte=core.avancar({$:'Ponto',...leuAte},{$:'Ponto',...ponto});
   void window.desk.livrosSalvarLeitura(id,{...ponto,ativa,inverter:invertida,largura:larga,zoom,texto:emTexto}).catch(()=>{if(!signal.aborted)erro();});
  }
  const atual=()=>secoes.findLastIndex(secao=>secao.pagina<=pagina);
  const nome=secao=>secao.titulo||t('livros.inicio');
  /* Seção que já traz o número ("2. Overview", paper) não ganha outro na frente. */
  const numerada=titulo=>/^(?:\d{1,2}(?:\.\d{1,2})*\.?|[IVX]{1,5}\.)\s/.test(titulo);
  const fracao=(n,total)=>t('livros.fracao',{n:formatNumber(n),total:formatNumber(total)});
  function barra(){
   /* O resolutor de exercício fica na borda do texto; com o cartão da seção
      ou da prova aberto ele passaria por trás do painel (#534). */
   c.leitor.classList.toggle('livros-quiz-aberto',quiz.aberto()||prova.aberto());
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
   c.revelar.disabled=quiz.aberto()||prova.aberto()||(pagina===indice.paginas&&passo>=totais[pagina]&&!quiz.pendente());
   /* Os dois dizem por que estão desabilitados (#628): sem passo revelado é
      o mesmo motivo; a página de respostas trava só o Perguntar, e o passo
      sem texto trava só o Guardar. */
   pintarMotivo(c.perguntar,c.perguntarDica,!passo?t('livros.barra.passo'):
    indice.paginasRespostas.includes(pagina)?t('livros.barra.respostas'):null);
   pintarMotivo(c.guardar,c.guardarDica,!passo?t('livros.barra.passo'):
    textoDoPasso(pagina,passo)?null:t('livros.barra.semTexto'));
  }
  function pintar(){
   const secao=secoes[atual()];
   const capitulo=secao?.capitulo?secoes.find(s=>s.capitulo===secao.capitulo):null;
   c.titulo.textContent=capitulo?.titulo?(numerada(capitulo.titulo)?capitulo.titulo:capitulo.capitulo+' · '+capitulo.titulo):secao?.titulo||indice.titulo;
   c.titulo.title=c.titulo.textContent;
   c.numero.textContent=t('livros.paginaTotal',{n:formatNumber(pagina),total:formatNumber(indice.paginas)});
   c.numero.title=t('livros.paginaTitulo',{n:formatNumber(pagina),total:formatNumber(indice.paginas)});
   c.anterior.disabled=pagina<=1;c.seguinte.disabled=pagina>=indice.paginas;
   c.ativa.checked=ativa;c.barra.hidden=!ativa;
   c.leitor.classList.toggle('leitura-livre',!ativa);
   c.leitor.classList.toggle('pagina-invertida',invertida);
   c.inverter.setAttribute('aria-pressed',String(invertida));
   c.leitor.classList.toggle('pagina-larga',larga&&!emTexto);
   c.leitor.classList.toggle('modo-texto',emTexto);
   c.comoTexto.setAttribute('aria-pressed',String(emTexto));
   c.largura.hidden=c.blocos.hidden=emTexto;
   pintarTema();
   pintarZoom();
   c.largura.setAttribute('aria-pressed',String(larga));
   barra();marcas.sinalizar();
   tutor.local(localDoLivro(indice.secoes,pagina),pagina);
   registrarLivroAberto({id,titulo:indice.titulo,pagina});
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
    const nova=carregando=(emTexto?montarTexto:montarPagina)(page,paginas.get(destino)||[],inicial,revelar,tutor.exercicio,escala());
    await nova.render.promise;
    if(signal.aborted||vez!==geracao)return;
    pagina=destino;passo=inicial;folha=nova;
    c.vista.replaceChildren(nova.folha);c.vista.scrollTop=0;
    nova.alinharResolvedores();
    const secao=secoes[atual()];
    quiz.entrar(paginaDoQuiz(secao,secoes),nome(secao));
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
   const permitido=core.revelarNaSecao(quiz.pendente(),limite,destino);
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
  /* A prova é opcional: só fica ao alcance quando o aluno já leu o capítulo até
     o fim. No gabarito e no fim de livro o item continua no menu, desabilitado,
     porque a prova é de um capítulo (#581). */
  function pintarProva(){
   const secao=secoes[atual()],capitulo=secao?.capitulo||0;
   const foraDeCapitulo=!capitulo&&!!secao?.titulo;
   let lido=false;
   if(capitulo){
    const inicio=secoes.findIndex(s=>s.capitulo===capitulo&&s.nivel===1&&s.titulo);
    const proximo=secoes.slice(inicio+1).find(s=>s.nivel===1&&s.titulo);
    const fim=(proximo?.pagina??indice.paginas+1)-1;
    lido=!core.depois({$:'Ponto',pagina:fim,passo:totais[fim]},{$:'Ponto',...leuAte});
   }
   c.prova.hidden=!capitulo&&!foraDeCapitulo;
   c.prova.setAttribute('aria-disabled',String(!capitulo||!lido||!!inspetor));
   c.prova.title=foraDeCapitulo?t('livros.prova.menuSecao'):lido?'':t('livros.prova.menuDica');
   c.prova.removeAttribute('aria-describedby');
   if(foraDeCapitulo)c.prova.setAttribute('aria-describedby',c.provaSecao.id);
   else if(!lido)c.prova.setAttribute('aria-describedby',c.provaDica.id);
  }
  function pop(aberto){
   if(aberto===c.menu)pintarProva();
   c.sumario.hidden=aberto!==c.sumario;c.menu.hidden=aberto!==c.menu;c.marcasPop.hidden=aberto!==c.marcasPop;
   c.titulo.setAttribute('aria-expanded',String(!c.sumario.hidden));
   c.mais.setAttribute('aria-expanded',String(!c.menu.hidden));
   c.marcas.setAttribute('aria-expanded',String(!c.marcasPop.hidden));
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
   const atualSecao=secoes[atual()];
   if(c.prova.getAttribute('aria-disabled')==='true'||!atualSecao?.capitulo||inspetor||c.vista.getAttribute('aria-busy')==='true')return;
   const secao=secoes.find(s=>s.capitulo===atualSecao.capitulo&&s.nivel===1&&s.titulo);
   pop(null);quiz.fechar();
   void prova.abrir(atualSecao.capitulo,secao?.titulo||nome(atualSecao));
  };
  const nomeDaPagina=n=>{const s=secoes.findLast(x=>x.pagina<=n);return s?nome(s):indice.titulo;};
  const marcas=montarMarcas({id,pop:c.marcasPop,gatilho:c.marcas,signal,pagina:()=>pagina,rotulo:nomeDaPagina,
   fechar:()=>pop(null),irPara:n=>{c.vista.focus();void navegar(n);},perguntar:trecho=>void perguntarTrecho(trecho)});
  c.marcas.onclick=()=>{if(!c.marcasPop.hidden){pop(null);return;}marcas.lista();pop(c.marcasPop);};
  c.guardar.onclick=()=>{
   if(c.guardar.getAttribute('aria-disabled')==='true'||inspetor)return;
   const campo=marcas.novoTrecho({pagina,passo,texto:textoDoPasso(pagina,passo)});
   pop(c.marcasPop);campo.focus();
  };
  c.blocos.onclick=()=>{
   if(!folha||!('posicionar' in folha)||inspetor||c.vista.getAttribute('aria-busy')==='true')return;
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
   // No modo texto o tema já é o da Summa; Inverter só vale para a página.
   c.inverter.hidden=emTexto||(document.documentElement.dataset.theme|| (tema.matches?'dark':'light'))!=='dark';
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
  c.inverter.onclick=()=>{pop(null);c.mais.focus();invertida=!invertida;pintar();salvar();};
  // A página é redesenhada na nova escala: o texto miúdo de um artigo em duas colunas fica nítido.
  /* Iguala ao texto/inverter: o estado pinta na hora do clique; o `navegar`
     redesenha a página na escala nova quando o render termina. Sem o
     `pintar()` aqui, a classe `pagina-larga` só nascia no fim do render
     assíncrono — corrida que o `livros-menu-ui` perdeu no macOS (run
     48503179129: `pagina-larga` false logo após o clique). */
  c.largura.onclick=()=>{pop(null);c.mais.focus();larga=!larga;pintar();salvar();void navegar(pagina,false);};
  /* Texto e página são vistas do mesmo índice: trocar mantém página, passo e zoom (no texto, o zoom é o tamanho da letra). */
  c.comoTexto.onclick=()=>{pop(null);c.mais.focus();emTexto=!emTexto;pintar();salvar();void navegar(pagina,false);};
  c.menos.onclick=()=>ampliar(passoDe(-1));c.zoomMais.onclick=()=>ampliar(passoDe(1));
  c.zoomValor.onclick=()=>ampliar(1);
  /* Pinça no trackpad (o Chromium manda como roda com Ctrl) e Ctrl+roda: zoom contínuo no ponteiro. */
  c.vista.addEventListener('wheel',e=>{
   if(!e.ctrlKey)return;
   e.preventDefault();
   ampliar(zoom*Math.exp(-e.deltaY*0.01),{x:e.clientX,y:e.clientY});
  },{passive:false,signal});
  c.revelar.onclick=()=>revelar();
  function anexarPasso(alvo){
   const recorte=folha?.recorte(alvo);
   if(!recorte)return;
   tutor.anexar({...pontoExibido(pagina,alvo),...localDoLivro(indice.secoes,pagina),trecho:textoDoPasso(pagina,alvo),recorte,leuAte,total:totais[pagina]});
  }
  c.perguntar.onclick=()=>{
   if(c.perguntar.getAttribute('aria-disabled')==='true'||!folha||c.vista.getAttribute('aria-busy')==='true')return;
   anexarPasso(passo);
  };
  /* O trecho guardado volta ao tutor pelo mesmo chip do Perguntar: só depois de
     a página carregar, só com o passo já revelado e nunca na página de respostas. */
  async function perguntarTrecho(trecho){
   if(trecho.pagina!==pagina)await navegar(trecho.pagina);
   if(signal.aborted||pagina!==trecho.pagina||indice.paginasRespostas.includes(pagina))return;
   const alvo=Math.min(trecho.passo,totais[pagina]);
   if(alvo>=1&&alvo<=passo)anexarPasso(alvo);
  }
  c.vista.addEventListener('scroll',marcarVisivel,{signal});
  const dimensoes=new ResizeObserver(()=>{
   folha?.alinharResolvedores();
   marcarVisivel();
  });
  dimensoes.observe(c.vista);
  signal.addEventListener('abort',()=>dimensoes.disconnect(),{once:true});
  document.addEventListener('pointerdown',e=>{
   if(!(e.target instanceof Node)||[c.sumario,c.menu,c.marcasPop,c.titulo,c.mais,c.marcas,c.guardar].some(el=>el.contains(e.target)))return;
   pop(null);
 },{signal});
 window.addEventListener(LANGUAGE_EVENT,()=>pintar(),{signal});
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]'))return;
  const gatilho=!c.sumario.hidden?c.titulo:!c.menu.hidden?c.mais:!c.marcasPop.hidden?c.marcas:null;
  if(gatilho){pop(null);gatilho.focus();}
 },{signal});
 /* + − 0 sem modificador: ⌘+ e ⌘− continuam sendo o zoom da Summa inteira. */
 window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]')||inspetor)return;
  if(!(e.target instanceof Element)||(e.target!==document.body&&!c.leitor.contains(e.target)))return;
  if(e.target.closest('input,textarea,select,[contenteditable]'))return;
  const dir=e.key==='+'||e.key==='='?1:e.key==='-'?-1:e.key==='0'?0:null;
  if(dir===null)return;
  e.preventDefault();
  ampliar(dir?passoDe(dir):1);
 },{signal});
 window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]'))return;
   if(inspetor||!ativa||!c.sumario.hidden||!c.menu.hidden||!c.marcasPop.hidden||!(e.target instanceof Element))return;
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
