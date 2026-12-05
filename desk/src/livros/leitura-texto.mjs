// @ts-check
import {ateFimDaTela} from './leitura-dados.mjs';
import {recorteDoPasso} from './tutor-recorte.mjs';
import {t} from '../ui-text.mjs';

/* Modo texto do leitor (rodada 4, à la ChapterPal): a página vira texto
   corrido em STIX, na largura de leitura, com o tamanho de letra do zoom e o
   tema da Summa. Os blocos já vêm na ordem de leitura do índice (inclusive em
   duas colunas). Figura e fórmula saem como recorte da página: extrair
   fórmula de PDF sai torto, e o recorte é fiel. O PDF não muda; é outra vista
   da mesma página, com a mesma cortina por passo e a mesma interface da
   montarPagina para o leitor. */

/** @typedef {import('./leitura-dados.mjs').Bloco} Bloco */
/** @typedef {import('pdfjs-dist').PDFPageProxy} PDFPage */

const SIMBOLOS=/[∑∏∫∮√∂∞≤≥≈≠±∓×÷→←↔⇒⇔∈∉⊂⊆∪∩∀∃∇∆πθλμσφψωαβγδε]/u;

/**
 * Texto que é fórmula (ou que o PDF entregou picado): vai como recorte.
 * @param {string} texto
 * @returns {boolean}
 * @example pareceFormula('f ( x ) = ∑ n i =1 x 2'); // true
 */
export function pareceFormula(texto) {
 const s=texto.replace(/\s+/g,'');
 if(!s)return false;
 // Três palavras de verdade fazem prosa, mesmo com símbolo no meio ("with β ∈ [0, 1). When…").
 if((texto.match(/\p{L}{3,}/gu)||[]).length>=3)return false;
 const letras=(s.match(/\p{L}/gu)||[]).length;
 return SIMBOLOS.test(s)||(s.length<120&&letras/s.length<0.5);
}

/**
 * Junta a palavra que o PDF partiu no fim da linha ("across- valley" → "across-valley").
 * @param {string} texto
 * @example corrido('across- valley'); // 'across-valley'
 */
export function corrido(texto){return texto.replace(/(\p{L})- (\p{Ll})/gu,'$1-$2');}

/** @param {string} tag @param {string} [classe] @param {string} [texto] */
function no(tag,classe='',texto='') {
 const el=document.createElement(tag);
 if(classe)el.className=classe;
 if(texto)el.textContent=texto;
 return el;
}

/**
 * Monta a página como texto. Mesma interface de montarPagina.
 * @param {PDFPage} pdf @param {Bloco[]} blocos @param {number} passo @param {(p:number)=>void} revelar
 * @param {(exercicioId:string)=>void} [resolver]
 * @example const pagina=montarTexto(pdf,blocos,0,revelar); await pagina.render.promise;
 */
export function montarTexto(pdf,blocos,passo,revelar,resolver){
 const escala=Math.max(2,devicePixelRatio);
 const viewport=pdf.getViewport({scale:escala});
 const canvas=document.createElement('canvas');
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 const folha=no('article','livros-texto');
 /** @type {Array<{el:HTMLElement,passo:number,img?:HTMLImageElement,bloco:Bloco}>} */
 const itens=[];
 // Rótulo dentro de uma figura (eixo, legenda do gráfico) já está no recorte dela.
 const figuras=blocos.filter(b=>b.tipo==='figura').map(b=>b.caixa);
 const dentro=(/** @type {number[]} */ [x,y,w,h])=>figuras.some(([fx,fy,fw,fh])=>x>=fx-2&&y>=fy-2&&x+w<=fx+fw+2&&y+h<=fy+fh+2);
 for(const bloco of blocos){
  if(bloco.tipo!=='figura'&&dentro(bloco.caixa))continue;
  const recortar=bloco.tipo==='figura'||(bloco.tipo==='texto'&&pareceFormula(bloco.texto||''));
  /** @type {HTMLElement} */
  let el;
  /** @type {HTMLImageElement|undefined} */
  let img;
  if(recortar){
   el=no('figure',bloco.tipo==='figura'?'livros-texto-figura':'livros-texto-formula');
   img=/** @type {HTMLImageElement} */ (no('img'));
   img.alt=bloco.texto||t('livros.texto.figura');
   el.append(img);
  }else if(bloco.tipo==='titulo')el=no('h2','',corrido(bloco.texto||''));
  else if(bloco.tipo==='codigo'){el=no('pre');el.append(no('code','',bloco.texto));}
  else if(bloco.tipo==='nota')el=no('p','livros-texto-nota',corrido(bloco.texto||''));
  else el=no('p',bloco.tipo==='exercicio'?'livros-texto-exercicio':'',corrido(bloco.texto||''));
  el.dataset.passo=String(bloco.passo);
  el.addEventListener('click',()=>{if(el.classList.contains('livros-oculto'))revelar(bloco.passo);});
  const exercicioId=bloco.exercicio&&bloco.exercicioId;
  if(resolver&&exercicioId){
   const botao=no('button','livros-resolver livros-texto-resolver',t('livros.exercicio.abrir'));
   /** @type {HTMLButtonElement} */ (botao).type='button';
   botao.onclick=e=>{e.stopPropagation();resolver(exercicioId);};
   el.append(botao);
  }
  folha.append(el);
  itens.push({el,passo:bloco.passo,img,bloco});
 }
 if(!itens.length)folha.append(no('p','livros-texto-vazio',t('livros.texto.vazio')));

 function pintar(/** @type {number} */ proximo,/** @type {boolean} */ rolar){
  for(const {el,passo:p} of itens){
   el.classList.toggle('livros-oculto',p>proximo);
   el.classList.toggle('livros-texto-atual',p===proximo);
  }
  const atual=itens.find(i=>i.passo===proximo)?.el;
  if(rolar&&atual)atual.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 }
 pintar(passo,false);
 const tarefa=pdf.render({canvas,viewport,background:'#ffffff'});
 const render={cancel:()=>tarefa.cancel(),promise:tarefa.promise.then(()=>{
  for(const {img,bloco} of itens)if(img)img.src=recorteDoPasso(canvas,[bloco.caixa],escala);
 })};
 function topos(){
  /** @type {number[]} */
  const pos=[];
  for(const {el,passo:p} of itens)pos[p-1]=Math.min(pos[p-1]??Infinity,el.getBoundingClientRect().top);
  return pos;
 }
 return {folha,render,pintar,alinharResolvedores:()=>{},nitidez:()=>Promise.resolve(),
  recorte:(/** @type {number} */ p)=>recorteDoPasso(canvas,blocos.filter(b=>b.passo===p).map(b=>b.caixa),escala),
  paginaAbaixo:(/** @type {number} */ atual,/** @type {number} */ limite)=>ateFimDaTela(topos(),atual,limite),
  visivelAte:(/** @type {number} */ limite)=>topos().reduce((max,y,i)=>y<limite?i+1:max,0)};
}
