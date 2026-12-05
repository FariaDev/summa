// @ts-check
import {ateFimDaTela} from './leitura-dados.mjs';
import {recorteDoPasso} from './tutor-recorte.mjs';
import {t} from '../ui-text.mjs';
import {reducedMotion} from '../settings/accessibility-preferences.mjs';

/** @typedef {import('./leitura-dados.mjs').Bloco} Bloco */
/** @typedef {import('pdfjs-dist').PDFPageProxy} PDFPage */

/** @param {HTMLElement} el @param {number[]} caixa @param {number} largura @param {number} altura */
function retangulo(el,caixa,largura,altura){
 const [x,y,w,h]=caixa;
 const l=Math.max(0,x-2),t=Math.max(0,y-2);
 for(const [nome,v] of Object.entries({left:l/largura,top:t/altura,
  width:(Math.min(largura,x+w+2)-l)/largura,height:(Math.min(altura,y+h+2)-t)/altura})){
  el.style[nome]=100*v+'%';
 }
}

/**
 * Desenha a página fora do DOM; as caixas já nascem no seu estado final.
 * @param {PDFPage} pdf @param {Bloco[]} blocos @param {number} passo @param {(p:number)=>void} revelar
 * @param {(exercicioId:string)=>void} [resolver]
 * @param {number} [escala] ampliação extra quando a página ocupa a largura toda
 * @example const folha=montarPagina(pdf,blocos,0,revelar); await folha.render.promise;
 */
export function montarPagina(pdf,blocos,passo,revelar,resolver,escala=1){
 const base=pdf.getViewport({scale:1}),viewport=pdf.getViewport({scale:Math.max(1.5,devicePixelRatio)*escala});
 const folha=document.createElement('div'),canvas=document.createElement('canvas');
 folha.className='livros-folha';
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 canvas.style.aspectRatio=base.width+' / '+base.height;
 folha.style.setProperty('--livros-razao',String(base.width/base.height));
 folha.append(canvas);
 const caixas=blocos.map(bloco=>{
  const caixa=document.createElement('div');
  caixa.className='livros-velo';
  caixa.dataset.passo=String(bloco.passo);
  caixa.setAttribute('aria-hidden','true');
  retangulo(caixa,bloco.caixa,base.width,base.height);
  caixa.addEventListener('click',()=>revelar(bloco.passo));
  folha.append(caixa);
  const exercicioId=bloco.exercicio&&bloco.exercicioId;
  const botao=resolver&&exercicioId?document.createElement('button'):undefined;
  const [ ,topo, ,altura]=bloco.linhas?.[0]?.caixa||bloco.caixa;
  const centro=(topo+altura/2)/base.height;
  if(botao&&resolver&&exercicioId){
   botao.className='livros-resolver';botao.type='button';
   botao.style.top=100*centro+'%';
   botao.onclick=()=>resolver(exercicioId);folha.append(botao);
  }
  return {caixa,passo:bloco.passo,botao,centro};
 });
 const resolvedores=caixas.filter(entrada=>entrada.botao).sort((a,b)=>a.centro-b.centro);
 function alinharResolvedores(){
  if(!resolvedores.length)return;
  const altura=folha.clientHeight,quadros=[];
  for(const {botao,centro} of resolvedores){
   const y=centro*altura;
   const coluna=quadros.findIndex(anterior=>y-anterior>=32);
   const slot=coluna<0?quadros.length:coluna;
   quadros[slot]=y;
   botao?.style.setProperty('--livros-resolver-coluna',String(slot));
  }
 }
 const acento=document.createElement('span');
 acento.className='livros-passo-atual';
 acento.hidden=true;
 folha.append(acento);
 function pintar(proximo,rolar){
  for(const entrada of caixas){
   const visivel=entrada.passo<=proximo;
   entrada.caixa.classList.toggle('is-revealed',visivel);
   if(entrada.botao){entrada.botao.hidden=!visivel;entrada.botao.textContent=t('livros.exercicio.abrir');}
  }
  const atual=caixas.find(entrada=>entrada.passo===proximo)?.caixa;
  acento.hidden=!atual;
  if(!atual)return;
  acento.style.top=atual.style.top;
  acento.style.height=atual.style.height;
  acento.style.left=atual.style.left;
  if(rolar)atual.scrollIntoView({block:'nearest',behavior:reducedMotion()?'instant':'smooth'});
 }
 pintar(passo,false);
 const render=pdf.render({canvas,viewport,background:'#ffffff'});
 function topos(){
  const pos=[];
  for(const {caixa,passo} of caixas)pos[passo-1]=Math.min(pos[passo-1]??Infinity,caixa.getBoundingClientRect().top);
  return pos;
 }
 return {folha,render,pintar,alinharResolvedores,
  posicionar:(el,caixa)=>retangulo(el,caixa,base.width,base.height),
  alturaPdf:y=>{const r=canvas.getBoundingClientRect();return (y-r.top)*base.height/r.height;},
  recorte:passo=>recorteDoPasso(canvas,blocos.filter(b=>b.passo===passo).map(b=>b.caixa),viewport.scale),
  paginaAbaixo:(atual,limite)=>ateFimDaTela(topos(),atual,limite),
  visivelAte:limite=>topos().reduce((max,y,i)=>y<limite?i+1:max,0)};
}
