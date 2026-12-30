// @ts-check
import {joinMenu} from '../menu-join.mjs';
import {enunciadoDesenhado} from './exercicio-recorte.mjs';
import {icon} from '../../icons.mjs';
import core from '../generated/livros.core.js';
import {t,formatNumber,LANGUAGE_EVENT} from '../ui-text.mjs';
import {loadPdfjs,pdfjsDataUrls,sharedPdfWorker} from '../pdf/pdfjs-loader.mjs';
import {useHardwareCanvas} from '../pdf/page-canvas.mjs';
import {ownUint8Array} from '../pdf/pdf-range.mjs';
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
import {gravadorDeLeitura} from './leitura-gravar.mjs';
import {toast} from '../state.mjs';
import {MODOS,guardarModo,lerModo,parDe,textoDoLivro} from './cheia.mjs';
import {montarCheia} from './cheia-view.mjs';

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
 if(svg){el.dataset.i18nAttr+=';title='+chave;el.title=t(chave);}
 return el;
}

/* Botão desabilitado com o motivo legível (#628): `aria-disabled` em vez de
   `disabled` (o botão continua focável), o motivo no `title` e no
   `aria-describedby` — o mesmo padrão da prova do capítulo. Sem motivo, os
   dois somem e o botão volta a ser um botão comum. */
function pintarMotivo(botao,dica,motivo){
 dica.textContent=motivo||'';
 botao.setAttribute('aria-disabled',String(!!motivo));
 botao.title=motivo||(botao.querySelector('svg')&&botao.getAttribute('aria-label'))||'';
 if(motivo)botao.setAttribute('aria-describedby',dica.id);
 else botao.removeAttribute('aria-describedby');
}

function controles(){
 const leitor=no('section','livros-leitor'),cab=no('div','livros-leitor-cab');
 const voltar=botao('icon-btn livros-voltar','livros.voltar','arrowLeft'),titulo=botao('livros-titulo-livro','livros.sumario');
 const anterior=botao('icon-btn livros-anterior','livros.paginaAnterior','chevronLeft');
 const seguinte=botao('icon-btn','livros.paginaSeguinte','chevronRight');
 const numero=no('span','livros-numero');
 const faixa=no('div','livros-trilha'),contagem=no('span','sr-only livros-contagem');
 const marcas=botao('icon-btn livros-marcas-btn','livros.marcas','bookmark');
 const mais=botao('icon-btn livros-mais','livros.opcoes','more');
 /* Tela cheia: entrar, sair, o modo de ler e chamar o tutor. */
 const cheiaBtn=botao('icon-btn livros-cheia-abrir','livros.cheia.abrir','maximize'),sair=botao('icon-btn livros-cheia-sair','livros.cheia.sair','close');
 const modo=no('button','livros-modo'),tutorBtn=botao('icon-btn livros-cheia-tutor','livros.cheia.tutor','messageSquare');
 modo.type='button';
 const modoNome=no('span'),modoPop=no('div','livros-pop livros-menu livros-modos');
 modo.append(modoNome);modo.insertAdjacentHTML('beforeend',icon('chevronDown'));
 /** @type {Record<string,HTMLButtonElement>} */
 const modos={};
 for(const m of MODOS){
  const b=no('button','livros-modo-item'),nomes=no('span');b.type='button';
  nomes.append(texto('strong','','livros.cheia.'+m),texto('small','','livros.cheia.'+m+'Dica'));
  b.append(nomes);modos[m]=b;modoPop.append(b);
 }
 cab.append(sair,voltar,titulo,faixa,contagem,anterior,numero,seguinte,modo,tutorBtn,marcas,cheiaBtn,mais);
 const sumario=no('div','livros-pop livros-sumario'),menu=no('div','livros-pop livros-menu'),marcasPop=no('div','livros-pop livros-marcas');
 const rotulo=no('label','set-check livros-interruptor'),ativa=no('input');
 ativa.type='checkbox';ativa.setAttribute('role','switch');
 rotulo.append(texto('span','','livros.ativa'),ativa);
 /* Zoom da página: − e + em passos, o número volta a 100%. Também por + − 0 e pela pinça. */
 const zoom=no('div','livros-zoom');
 zoom.setAttribute('role','group');rotular(zoom,'livros.zoom.grupo');
 const menos=botao('icon-btn','livros.zoom.menos','minus'),mais_=botao('icon-btn','livros.zoom.mais','plus');
 const zoomValor=no('button','livros-zoom-valor');zoomValor.type='button';
 zoom.append(texto('span','','livros.zoom.nome'),menos,zoomValor,mais_);
 const inverter=texto('button','','livros.inverter');inverter.type='button';
 const largura=texto('button','livros-largura','livros.largura');largura.type='button';
 const comoTexto=texto('button','livros-como-texto','livros.texto.modo');comoTexto.type='button';
 const blocos=texto('button','livros-ver-blocos','livros.blocos.abrir');blocos.type='button';
 const prova=texto('button','livros-prova-abrir','livros.prova.menu');prova.type='button';
 const conversa=no('button','livros-trocar-conversa');conversa.type='button';
 /* O item desabilitado continua focável: `aria-disabled` em vez de `disabled`
    (o mesmo padrão da faixa de esforço) e o motivo em `aria-describedby`. */
 const provaDica=texto('span','sr-only','livros.prova.menuDica');provaDica.id='livros-prova-dica';
 const provaSecao=texto('span','sr-only','livros.prova.menuSecao');provaSecao.id='livros-prova-secao';
 menu.append(rotulo,zoom,comoTexto,largura,inverter,blocos,prova,provaDica,provaSecao,conversa);
 for(const [gatilho,pop,nome] of [[titulo,sumario,'livros.sumario'],[mais,menu,'livros.opcoes'],[marcas,marcasPop,'livros.marcas'],[modo,modoPop,'livros.cheia.modo']]){
  pop.hidden=true;pop.setAttribute('role','region');rotular(pop,nome);
  gatilho.setAttribute('aria-expanded','false');
 }
 const vista=no('div','livros-vista'),pe=no('div','livros-pe');
 vista.tabIndex=0;
 /* Os três botões moram na página: Revelar sobre o próximo trecho, os outros
    dois embaixo do atual (`ancorar` da folha). */
 const revelar=texto('button','livros-revelar','livros.revelar');revelar.type='button';
 const aqui=no('div','livros-aqui');
 const perguntar=texto('button','livros-perguntar','livros.perguntar');perguntar.type='button';
 const guardar=texto('button','livros-guardar','livros.marcas.guardarTrecho');guardar.type='button';
 const perguntarDica=no('span','sr-only');perguntarDica.id='livros-perguntar-dica';
 const guardarDica=no('span','sr-only');guardarDica.id='livros-guardar-dica';
 pintarMotivo(perguntar,perguntarDica,t('livros.barra.passo'));
 pintarMotivo(guardar,guardarDica,t('livros.barra.passo'));
 aqui.append(perguntar,perguntarDica,guardar,guardarDica);
 vista.append(pe);
 leitor.append(cab,vista,sumario,menu,marcasPop,modoPop);
 return {cheiaBtn,sair,modo,modoNome,modoPop,modos,tutorBtn,leitor,cab,voltar,titulo,anterior,seguinte,numero,ativa,marcas,mais,menos,zoomMais:mais_,zoomValor,sumario,menu,marcasPop,prova,provaDica,provaSecao,blocos,comoTexto,largura,inverter,conversa,vista,pe,aqui,revelar,faixa,contagem,guardar,guardarDica,perguntar,perguntarDica};
}

/**
 * Monta um leitor de uso único; fechar libera o PDF e descarta renders obsoletos.
 * @param {HTMLElement} painel @param {string} id
 * @param {{pagina?:number,cheia?:boolean,voltar:()=>void,erro:()=>void}} acoes
 * @returns {()=>void}
 * @example const fechar=abrirLeitor(painel,id,{voltar,erro});
 */
export function abrirLeitor(painel,id,{pagina:referencia=0,cheia:comecaCheia=false,voltar,erro}){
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
 /** A outra página do livro aberto. @type {{pagina:number,folha:Folha}|undefined} */
 let vizinha;
 let cheia=false,modo=lerModo();
 let geracao=0;
 /** @type {ReturnType<typeof setTimeout>|undefined} */
 let nitidez;
 /* Não guardar a posição avisa e deixa o livro aberto: a próxima gravação leva tudo de novo. */
 const gravador=gravadorDeLeitura({gravar:leitura=>window.desk.livrosSalvarLeitura(id,leitura),falhou:()=>toast(t('livros.erroPosicao'))});
 const fechar=()=>{
  clearTimeout(nitidez);void gravador.fechar();
  vida.abort();carregando?.render.cancel();layout.remove();document.body.classList.remove('livro-cheio');void pdf?.destroy().catch(()=>{});
 };
 c.voltar.onclick=voltar;
 async function iniciar(){
  const [{pdf:bytes,indice:aberto,leitura},pdfjs]=await Promise.all([window.desk.livrosAbrir(id),loadPdfjs()]);
  if(signal.aborted)return;
  const carregamento=/** @type {import('pdfjs-dist').PDFDocumentLoadingTask} */ (pdfjs.getDocument({data:ownUint8Array(bytes),...pdfjsDataUrls(document.baseURI),cMapPacked:true,isEvalSupported:false,enableHWA:useHardwareCanvas(),worker:sharedPdfWorker(pdfjs),verbosity:0}));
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
  const tutor=montarTutorLivro(document.querySelector('#sidebar')||layout,id,indice.titulo,signal);
  let pagina=leitura.pagina,passo=0,leuAte=leitura.leuAte,ativa=leitura.ativa,invertida=leitura.inverter,papelClaro=leitura.papel==='light',larga=leitura.largura,zoom=leitura.zoom||1,emTexto=leitura.texto===true;
  registrarLivroAberto({id,titulo:indice.titulo,pagina});
  let textos=textoDoLivro(indice);
  /* Livro sem texto não tem trechos: a escolha fica guardada para os outros, e este abre com a margem. */
  const modoAtual=()=>!cheia?null:modo==='trecho'&&!textos.serve?'margem':modo;
  const comoTexto=(/** @type {number} */ n)=>cheia?modoAtual()==='trecho'&&textos.tem(n):emTexto;
  const quiz=montarQuizSecao({id,leitor:c.pe,signal,atualizar:barra,
   avancar:()=>{quiz.fechar();c.vista.focus();revelar();},
   review:items=>{void import('../review.mjs').then(({applyReviewItems})=>applyReviewItems(items));}});
  const prova=montarProvaCapitulo({id,leitor:c.pe,signal,atualizar:barra,
   review:items=>{void import('../review.mjs').then(({applyReviewItems})=>applyReviewItems(items));}});
  const escala=()=>(larga?1.75:1)*zoom;
  const telaCheia=montarCheia({leitor:c.leitor,vista:c.vista,aqui:c.aqui,tutor,signal,
   estado:()=>({modo:modoAtual(),pagina,passo,total:indice.paginas,ativa,folha}),anexar:anexarPasso,
   mudou:()=>c.tutorBtn.setAttribute('aria-expanded',String(!!telaCheia.aberto()))});
  tutor.el.addEventListener('livros-conversa-mudou',()=>{if(cheia)telaCheia.atualizar();},{signal});
  function pintarZoom(){
   const n=Math.round(zoom*100);
   c.leitor.style.setProperty('--livros-zoom',String(zoom));
   c.zoomValor.textContent=t('livros.zoom.valor',{n:formatNumber(n)});
   c.zoomValor.setAttribute('aria-label',t('livros.zoom.voltar',{n:formatNumber(n)}));
   c.zoomValor.disabled=zoom===1;
   c.menos.disabled=zoom<=ZOOM_MIN;c.zoomMais.disabled=zoom>=ZOOM_MAX;
  }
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
   folha.alinharResolvedores();vizinha?.folha.alinharResolvedores();ancorar();
   clearTimeout(nitidez);
   const atuais=[folha,vizinha?.folha];
   nitidez=setTimeout(()=>{for(const f of [folha,vizinha?.folha])if(f&&atuais.includes(f))void f.nitidez(escala());},180);
   salvar(true);
  }
  /** O passo seguinte (dir 1) ou anterior (dir −1) a partir de um zoom qualquer da pinça. */
  const passoDe=(/** @type {number} */ dir)=>dir>0?ZOOMS.find(n=>n>zoom+0.001)??ZOOM_MAX:[...ZOOMS].reverse().find(n=>n<zoom-0.001)??ZOOM_MIN;
  const preferencias=()=>({ativa,inverter:invertida,...(papelClaro?{papel:'light'}:{}),largura:larga,zoom,texto:emTexto});
  /** @param {boolean} [gesto] a pinça manda dezenas de passos por segundo: só o último vai ao disco */
  function salvar(gesto=false){
   const ponto=pontoExibido(pagina,passo);
   if(passo>0)leuAte=core.avancar({$:'Ponto',...leuAte},{$:'Ponto',...ponto});
   tutor.local(leuAte.pagina);
   const leitura={...ponto,...preferencias()};
   if(gesto)gravador.depois(leitura);else void gravador.agora(leitura);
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
   /* Um traço por trecho da página; os já revelados na cor da matéria. */
   const trechos=totais[pagina];
   c.faixa.hidden=!ativa||!trechos;
   c.faixa.replaceChildren(...Array.from({length:trechos},(_,n)=>no('i',n<passo?'is-seen':'')));
   c.faixa.title=t('livros.trechos',{n:formatNumber(passo),total:formatNumber(trechos)})+'. '+t('livros.passoTitulo',{n:formatNumber(visto),total:formatNumber(secao.total)});
   c.faixa.setAttribute('role','img');c.faixa.setAttribute('aria-label',c.faixa.title);
   const fim=pagina===indice.paginas&&passo>=trechos&&!quiz.pendente();
   c.revelar.hidden=!ativa||!!inspetor||quiz.aberto()||prova.aberto()||fim;
   c.revelar.title=t('livros.revelarDica');
   c.aqui.hidden=!ativa||!!inspetor||!passo;
   c.conversa.textContent=t(tutor.visivel()?'livros.conversa.sessao':'livros.conversa.livro');
   /* Os dois dizem por que estão desabilitados (#628): sem passo revelado é
      o mesmo motivo; a página de respostas trava só o Perguntar, e o passo
      sem texto trava só o Guardar. */
   pintarMotivo(c.perguntar,c.perguntarDica,!passo?t('livros.barra.passo'):
    indice.paginasRespostas.includes(pagina)?t('livros.barra.respostas'):null);
   pintarMotivo(c.guardar,c.guardarDica,!passo?t('livros.barra.passo'):
    textoDoPasso(pagina,passo)?null:t('livros.barra.semTexto'));
  }
  function pintar(){
   c.titulo.textContent=secoes[atual()]?.titulo||indice.titulo;
   c.titulo.title=c.titulo.textContent;
   const par=paginasVistas();
   c.numero.textContent=par.length>1?t('livros.cheia.par',{a:formatNumber(par[0]),b:formatNumber(par[1]),total:formatNumber(indice.paginas)}):
    t('pdf.view.pager',{page:formatNumber(pagina),total:formatNumber(indice.paginas)});
   c.numero.title=t('livros.paginaTitulo',{n:formatNumber(pagina),total:formatNumber(indice.paginas)});
   c.anterior.disabled=par[0]<=1;c.seguinte.disabled=par[par.length-1]>=indice.paginas;
   c.ativa.checked=ativa;
   c.leitor.classList.toggle('leitura-livre',!ativa);
   c.leitor.classList.toggle('pagina-invertida',!papelClaro);
   c.inverter.setAttribute('aria-pressed',String(!papelClaro));
   c.leitor.classList.toggle('pagina-larga',larga&&!emTexto&&!cheia);
   c.leitor.classList.toggle('modo-texto',comoTexto(pagina));
   pintarModo();
   c.comoTexto.setAttribute('aria-pressed',String(emTexto));
   c.largura.hidden=c.blocos.hidden=emTexto||cheia;c.comoTexto.hidden=c.conversa.hidden=cheia;
   pintarTema();
   pintarZoom();
   c.largura.setAttribute('aria-pressed',String(larga));
   barra();marcas.sinalizar();
   tutor.local(leuAte.pagina);
   registrarLivroAberto({id,titulo:indice.titulo,pagina});
  }
  const paginasVistas=(n=pagina)=>modoAtual()==='aberto'?parDe(n,indice.paginas):[n];
  const lidoNa=(/** @type {number} */ n)=>n<leuAte.pagina?totais[n]:n===leuAte.pagina?leuAte.passo:0;
  function pintarModo(){
   const m=modoAtual();
   c.leitor.classList.toggle('livros-cheia',cheia);
   for(const nomeModo of MODOS){
    const item=c.modos[nomeModo],dica=item.querySelector('small');
    c.leitor.classList.toggle('cheia-'+nomeModo,m===nomeModo);
    item.setAttribute('aria-pressed',String(m===nomeModo));
    const fora=nomeModo==='trecho'&&!textos.serve;
    item.setAttribute('aria-disabled',String(fora));
    if(dica){dica.dataset.i18n=fora?'livros.cheia.semTexto':'livros.cheia.'+nomeModo+'Dica';dica.textContent=t(dica.dataset.i18n);}
   }
   c.cheiaBtn.hidden=c.voltar.hidden=cheia;c.sair.hidden=c.modo.hidden=c.tutorBtn.hidden=!cheia;
   c.modoNome.textContent=m?t('livros.cheia.'+m):'';
   c.modo.setAttribute('aria-label',t('livros.cheia.modo')+': '+c.modoNome.textContent);
   c.cheiaBtn.title=t('livros.cheia.abrir')+' (F)';c.sair.title=t('livros.cheia.sair')+' (Esc)';c.tutorBtn.title=t('livros.cheia.tutor')+' (T)';
  }
  /** Desenha uma página no modo atual. @param {number} n */
  async function montar(n){
   const page=await doc.getPage(n),blocos=paginas.get(n)||[];
   /** @type {Folha} */
   const nova=(comoTexto(n)?montarTexto:montarPagina)(page,blocos,lidoNa(n),alvo=>{
    if(n===pagina)revelar(alvo);else void navegar(n).then(()=>{if(pagina===n)revelar(alvo);});
   },alvo=>{
    const trechos=enunciadoDesenhado(blocos,alvo);
    if(cheia){
     /* O tutor abre do outro lado do exercício, e não por cima dele. */
     if(n!==pagina)void navegar(n);
     const bloco=blocos.find(b=>b.exercicioId===alvo);
     telaCheia.abrir(bloco&&n===pagina?{pagina:n,passo:bloco.passo}:null,{anexar:false,focar:false});
    }
    tutor.exercicio(alvo,trechos.length?nova.recorteDe(trechos.map(b=>b.caixa)):'');
   },escala(),cheia);
   return nova;
  }
  /** Troca a página do livro aberto que recebe os trechos, sem redesenhar nenhuma. */
  function trocarLado(){
   if(!vizinha||!folha)return false;
   const antiga={pagina,folha},focava=document.activeElement===c.revelar;
   if(quiz.aberto())quiz.fechar();
   if(prova.aberto())prova.fechar();
   geracao++;carregando?.render.cancel();carregando=undefined;c.vista.removeAttribute('aria-busy');
   ({pagina,folha}=vizinha);vizinha=antiga;passo=lidoNa(pagina);
   pintarImagem();assentar(focava);
   return true;
  }
  /** O que toda página recém-posta na tela precisa. @param {boolean} [focava] */
  function assentar(focava=false){
   folha?.alinharResolvedores();vizinha?.folha.alinharResolvedores();
   folha?.folha.classList.remove('livros-vizinha');vizinha?.folha.folha.classList.add('livros-vizinha');
   const secao=secoes[atual()];
   quiz.entrar(paginaDoQuiz(secao,secoes),nome(secao));
   pintar();if(cheia)telaCheia.virou();ancorar(focava);folha?.pintar(passo,passo>0&&ativa);
  }
  async function navegar(destino,guardar=true){
   if(inspetor||destino<1||destino>indice.paginas)return;
   if(guardar&&vizinha?.pagina===destino&&trocarLado()){salvar();marcarVisivel();return;}
   if(quiz.aberto())quiz.fechar();
   if(prova.aberto())prova.fechar();
   const vez=++geracao;
   carregando?.render.cancel();
   c.vista.setAttribute('aria-busy','true');
   try{
    const nova=carregando=await montar(destino);
    if(signal.aborted||vez!==geracao){nova.render.promise.catch(()=>{});nova.render.cancel();return;}
    const outra=paginasVistas(destino).find(n=>n!==destino);
    const ladoNovo=outra?await montar(outra):undefined;
    await Promise.all([nova.render.promise,ladoNovo?.render.promise]);
    if(signal.aborted||vez!==geracao)return;
    pagina=destino;passo=lidoNa(destino);folha=nova;
    vizinha=outra&&ladoNovo?{pagina:outra,folha:ladoNovo}:undefined;
    const focava=document.activeElement===c.revelar;
    if(vizinha){
     const par=no('div','livros-par');
     par.append(...(vizinha.pagina<pagina?[vizinha.folha.folha,nova.folha]:[nova.folha,vizinha.folha.folha]));
     c.vista.replaceChildren(par,c.pe);
    }else c.vista.replaceChildren(nova.folha,c.pe);
    c.vista.scrollTop=0;
    pintarImagem();
    assentar(focava);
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
   if(inspetor||!ativa||!folha||quiz.aberto()||prova.aberto()||c.vista.getAttribute('aria-busy')==='true'||alvo<=passo)return;
   const proxima=passo===totais[pagina],fim=(secoes[atual()+1]?.pagina??indice.paginas+1)-1;
   const limite={$:'Ponto',pagina:fim,passo:totais[fim]};
   const destino={$:'Ponto',pagina:proxima?pagina+1:pagina,passo:proxima?1:Math.min(alvo,totais[pagina])};
   const permitido=core.revelarNaSecao(quiz.pendente(),limite,destino);
   if(permitido.pagina!==destino.pagina){quiz.abrir();return;}
   if(proxima){
    if(pagina===fim)quiz.dispensar();
    /* No livro aberto o trecho seguinte já está à vista: um clique o revela. */
    const aoLado=vizinha?.pagina===permitido.pagina;
    void navegar(permitido.pagina).then(()=>{if(aoLado&&pagina===permitido.pagina)revelar(permitido.passo);});
    return;
   }
   passo=permitido.passo;
   barra();ancorar(document.activeElement===c.revelar);folha.pintar(passo,true);salvar();
  }
  /* Põe os botões no lugar do trecho; sem próximo trecho na página, o Revelar
     desce para depois dela. Mover o botão tira o foco: `focar` devolve. */
  function ancorar(focar=false){
   if(!folha)return;
   if(passo<totais[pagina])folha.ancorar(c.aqui,c.revelar,passo);
   else{
    folha.ancorar(c.aqui,null,passo);
    /* No livro aberto o próximo trecho já está à vista, na página da direita. */
    if(vizinha?.pagina===pagina+1&&totais[pagina+1])vizinha.folha.ancorar(null,c.revelar,0);
    else c.pe.prepend(c.revelar);
   }
   if(cheia)telaCheia.atualizar();
   if(focar&&!c.revelar.hidden)c.revelar.focus({preventScroll:true});
  }
  /* Página sem texto no índice: a folha diz por que não há trecho a revelar. */
  function pintarImagem(){
   c.vista.querySelector('.livros-pagina-imagem')?.remove();
   if(!(indice.semTexto||[]).includes(pagina))return;
   const aviso=no('div','livros-pagina-imagem');
   aviso.append(texto('strong','','livros.paginaImagem.titulo'),texto('span','','livros.paginaImagem.corpo'));
   c.vista.prepend(aviso);
  }
  function marcarVisivel(){
   if(inspetor||ativa||!folha||c.vista.getAttribute('aria-busy')==='true')return;
   const fundo=c.vista.getBoundingClientRect().bottom;
   /* No livro aberto a página da direita também está sendo lida. */
   if(vizinha&&vizinha.pagina>pagina){
    const ponto={$:'Ponto',pagina:vizinha.pagina,passo:vizinha.folha.visivelAte(fundo)};
    if(ponto.passo&&core.depois(ponto,{$:'Ponto',...leuAte})){
     leuAte=core.avancar({$:'Ponto',...leuAte},ponto);vizinha.folha.pintar(ponto.passo,false);
     tutor.local(leuAte.pagina);
     /* As duas entram já na fila: a última deixa o livro na página aberta. */
     void gravador.agora(...[ponto,pontoExibido(pagina,passo)].map(p=>({pagina:p.pagina,passo:p.passo,...preferencias()})));
    }
   }
   const visto=folha.visivelAte(fundo);
   if(visto<=passo)return;
   passo=visto;folha.pintar(passo,false);barra();ancorar();salvar();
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
   if(aberto===c.menu){pintarProva();barra();}
   c.sumario.hidden=aberto!==c.sumario;c.menu.hidden=aberto!==c.menu;c.marcasPop.hidden=aberto!==c.marcasPop;c.modoPop.hidden=aberto!==c.modoPop;
   c.modo.setAttribute('aria-expanded',String(!c.modoPop.hidden));
   c.titulo.setAttribute('aria-expanded',String(!c.sumario.hidden));
   c.mais.setAttribute('aria-expanded',String(!c.menu.hidden));
   c.marcas.setAttribute('aria-expanded',String(!c.marcasPop.hidden));
   const botao=[[c.modo,c.modoPop],[c.titulo,c.sumario],[c.mais,c.menu],[c.marcas,c.marcasPop]].find(([,menu])=>menu===aberto);
   if(botao)joinMenu(botao[0],botao[1]);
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
  /** O foco entra no que abriu, como nos menus do PDF. @param {HTMLElement} painel */
  function abrirCom(painel){
   pop(painel);
   /** @type {HTMLElement|null} */ (painel.querySelector('[aria-current="location"]')||painel.querySelector('button:not([disabled],[hidden]),input:not([disabled],[hidden])'))?.focus();
  }
  c.titulo.onclick=()=>{if(!c.sumario.hidden){pop(null);return;}pintarSumario();abrirCom(c.sumario);};
  c.mais.onclick=()=>{if(c.menu.hidden)abrirCom(c.menu);else pop(null);};
  for(const painel of [c.menu,c.sumario])painel.addEventListener('keydown',e=>{
   const itens=/** @type {HTMLElement[]} */ ([...painel.querySelectorAll('button,input')].filter(el=>!(/** @type {HTMLButtonElement} */ (el)).disabled&&!(/** @type {HTMLElement} */ (el)).hidden));
   const i=itens.indexOf(/** @type {HTMLElement} */ (document.activeElement));
   const alvo=e.key==='ArrowDown'?i+1:e.key==='ArrowUp'?i-1:e.key==='Home'?0:e.key==='End'?-1:null;
   if(alvo===null)return;
   e.preventDefault();itens.at(alvo%itens.length)?.focus();
  });
  c.conversa.onclick=()=>{pop(null);c.mais.focus();tutor.mostrar(!tutor.visivel());};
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
  c.marcas.onclick=()=>{if(!c.marcasPop.hidden){pop(null);return;}marcas.lista();abrirCom(c.marcasPop);};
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
     indice=salvo.indice;leuAte=salvo.leitura.leuAte;contar();textos=textoDoLivro(indice);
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
   c.inverter.hidden=comoTexto(pagina)||(document.documentElement.dataset.theme|| (tema.matches?'dark':'light'))!=='dark';
  }
  const observador=new MutationObserver(pintarTema);
  observador.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  signal.addEventListener('abort',()=>observador.disconnect(),{once:true});
  tema.addEventListener('change',pintarTema,{signal});
  pintarTema();
  c.anterior.onclick=()=>{const antes=paginasVistas()[0]-1;if(antes>=1)void navegar(paginasVistas(antes)[0]);};
  c.seguinte.onclick=()=>void navegar(/** @type {number} */ (paginasVistas().at(-1))+1);
  /** Entra ou sai da tela cheia na mesma página, no mesmo trecho. @param {boolean} sim */
  async function alternarCheia(sim){
   if(sim===cheia||inspetor)return;
   pop(null);
   if(!sim)telaCheia.sair();
   cheia=sim;
   if(sim)telaCheia.entrar();
   document.body.classList.toggle('livro-cheio',sim);
   c.cab.toggleAttribute('data-tauri-drag-region',sim);
   pintar();
   await navegar(pagina,false);
   if(signal.aborted||cheia!==sim)return;
   if(!document.body.classList.contains('chat-full'))(sim?c.vista:c.cheiaBtn).focus({preventScroll:true});
  }
  /** @param {import('./cheia.mjs').Modo} novo */
  async function trocarModo(novo){
   const conversa=telaCheia.aberto();
   modo=novo;guardarModo(novo);pop(null);
   pintar();
   await navegar(pagina,false);
   if(signal.aborted||!cheia||modo!==novo)return;
   if(conversa)telaCheia.abrir(conversa.ponto,{anexar:false,focar:false});
   /* De volta à leitura: com o foco no botão, a seta não revelaria o próximo trecho. */
   c.vista.focus({preventScroll:true});
  }
  c.cheiaBtn.onclick=()=>void alternarCheia(true);c.sair.onclick=()=>void alternarCheia(false);
  c.modo.onclick=()=>pop(c.modoPop.hidden?c.modoPop:null);
  for(const m of MODOS)c.modos[m].onclick=()=>{
   if(c.modos[m].getAttribute('aria-disabled')==='true')return;
   if(m===modoAtual()){pop(null);c.modo.focus();return;}
   void trocarModo(m);
  };
  const alternarTutor=()=>{if(telaCheia.aberto())telaCheia.recolher();else telaCheia.abrir(null);};
  c.tutorBtn.onclick=alternarTutor;
  /* A conversa em tela inteira é a da sessão, com o botão de sair dela: a do
     livro sai da frente e volta depois. */
  let conversaAntes=false;
  window.addEventListener('desk-chat-full-changed',e=>{
   if(/** @type {CustomEvent} */ (e).detail?.full){void alternarCheia(false);conversaAntes=tutor.visivel();tutor.conversa(false);}
   else if(conversaAntes){conversaAntes=false;tutor.conversa(true);}
  },{signal});
  c.ativa.onchange=()=>{
   if(c.ativa.checked)marcarVisivel();
   else{quiz.fechar();prova.fechar();}
   ativa=c.ativa.checked;pintar();ancorar();marcarVisivel();salvar();
  };
  c.inverter.onclick=()=>{pop(null);c.mais.focus();papelClaro=!papelClaro;invertida=!papelClaro;pintar();salvar();};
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
   if(cheia)telaCheia.abrir({pagina,passo});else anexarPasso(passo);
  };
  /* O trecho guardado volta ao tutor pelo mesmo chip do Perguntar: só depois de
     a página carregar, só com o passo já revelado e nunca na página de respostas. */
  async function perguntarTrecho(trecho){
   if(trecho.pagina!==pagina)await navegar(trecho.pagina);
   if(signal.aborted||pagina!==trecho.pagina||indice.paginasRespostas.includes(pagina))return;
   const alvo=Math.min(trecho.passo,totais[pagina]);
   if(alvo<1||alvo>passo)return;
   if(cheia)telaCheia.abrir({pagina,passo:alvo});else anexarPasso(alvo);
  }
  c.vista.addEventListener('scroll',marcarVisivel,{signal});
  const dimensoes=new ResizeObserver(()=>{
   folha?.alinharResolvedores();vizinha?.folha.alinharResolvedores();ancorar(document.activeElement===c.revelar);
   marcarVisivel();
  });
  dimensoes.observe(c.vista);
  signal.addEventListener('abort',()=>dimensoes.disconnect(),{once:true});
  document.addEventListener('pointerdown',e=>{
   if(!(e.target instanceof Node)||[c.sumario,c.menu,c.marcasPop,c.titulo,c.mais,c.marcas,c.guardar,c.modoPop,c.modo].some(el=>el.contains(e.target)))return;
   pop(null);
 },{signal});
 window.addEventListener(LANGUAGE_EVENT,()=>pintar(),{signal});
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]'))return;
  const gatilho=!c.sumario.hidden?c.titulo:!c.menu.hidden?c.mais:!c.marcasPop.hidden?c.marcas:!c.modoPop.hidden?c.modo:null;
  if(gatilho){pop(null);gatilho.focus();}
  else if(cheia){e.preventDefault();if(telaCheia.aberto())telaCheia.recolher();else void alternarCheia(false);}
 },{signal});
 /* + − 0 sem modificador: ⌘+ e ⌘− continuam sendo o zoom da Summa inteira. */
 window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]')||inspetor)return;
  if(!(e.target instanceof Element)||(e.target!==document.body&&!c.leitor.contains(e.target)))return;
  if(e.target.closest('input,textarea,select,[contenteditable]'))return;
  const letra=e.repeat?'':e.key.toLowerCase();
  if(letra==='f'||(letra==='t'&&cheia)){e.preventDefault();if(letra==='f')void alternarCheia(!cheia);else alternarTutor();return;}
  /* As setas laterais viram a página, como no PDF. No tutor da tela cheia, não. */
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   if(e.shiftKey||tutor.el.contains(e.target)||e.target.closest('[role="menu"],[role="separator"]'))return;
   e.preventDefault();
   const botao=e.key==='ArrowLeft'?c.anterior:c.seguinte;
   if(!botao.disabled)botao.click();
   return;
  }
  const dir=e.key==='+'||e.key==='='?1:e.key==='-'?-1:e.key==='0'?0:null;
  if(dir===null)return;
  e.preventDefault();
  ampliar(dir?passoDe(dir):1);
 },{signal});
 window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]'))return;
   if(inspetor||!ativa||!c.sumario.hidden||!c.menu.hidden||!c.marcasPop.hidden||!c.modoPop.hidden||!(e.target instanceof Element))return;
   /* Em tela cheia o tutor mora no leitor: as setas dentro dele rolam a conversa. */
   if(e.target!==document.body&&(!c.leitor.contains(e.target)||tutor.el.contains(e.target)))return;
   if(e.target.closest('button,a[href],input,textarea,select,summary,[contenteditable],[role="button"],[role="link"]'))return;
   if(e.key==='ArrowDown'||e.key===' '){e.preventDefault();revelar();}
   if(e.key==='PageDown'){
    e.preventDefault();
    revelar(passo===totais[pagina]?passo+1:folha?.paginaAbaixo(passo,c.vista.getBoundingClientRect().bottom));
   }
  },{signal});
  await navegar(referencia>=1&&referencia<=indice.paginas?referencia:pagina,false);
  if(comecaCheia&&!signal.aborted)await alternarCheia(true);
 }
 void iniciar().catch(()=>{if(!signal.aborted)erro();});
 return fechar;
}
