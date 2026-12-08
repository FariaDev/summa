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
 * @param {number} [escala] ampliação extra (largura toda, zoom)
 * @example const folha=montarPagina(pdf,blocos,0,revelar); await folha.render.promise;
 */
export function montarPagina(pdf,blocos,passo,revelar,resolver,escala=1){
 const base=pdf.getViewport({scale:1});
 /* Escala do desenho: nítida na tela e no zoom, com teto de 8192px de largura (memória do canvas). */
 const escalaDe=(/** @type {number} */ n)=>Math.min(Math.max(1.5,devicePixelRatio)*n,8192/base.width);
 let viewport=pdf.getViewport({scale:escalaDe(escala)});
 const folha=document.createElement('div');
 let canvas=document.createElement('canvas');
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
 /* Todos os Resolver na mesma coluna da margem; 28px de botão + 4px de folga. */
 const PASSO_RESOLVEDOR=32;
 function alinharResolvedores(){
  if(!resolvedores.length)return;
  const altura=folha.clientHeight;
  if(!altura)return;
  const ys=resolvedores.map(({centro})=>centro*altura);
  /* Exercícios vizinhos dividem a coluna: o grupo reparte o aperto em volta das
     linhas e, se encostar no grupo de cima, desce só o necessário (#561). */
  for(let inicio=0;inicio<ys.length;){
   let fim=inicio+1;
   while(fim<ys.length&&ys[fim]-ys[fim-1]<PASSO_RESOLVEDOR)fim++;
   const meio=(ys[inicio]+ys[fim-1])/2;
   for(let i=inicio;i<fim;i++)ys[i]=meio+(i-(inicio+fim-1)/2)*PASSO_RESOLVEDOR;
   inicio=fim;
  }
  for(let i=1;i<ys.length;i++)if(ys[i]-ys[i-1]<PASSO_RESOLVEDOR)ys[i]=ys[i-1]+PASSO_RESOLVEDOR;
  resolvedores.forEach(({botao},i)=>{botao?.style.setProperty('top',ys[i]+'px');});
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
 /** @type {{cancel:()=>void}|null} */
 let redesenho=null;
 /**
  * Redesenha a página noutra escala sem tirá-la da tela: o canvas novo troca
  * o antigo quando fica pronto, e um pedido novo cancela o anterior.
  * @param {number} n
  */
 function nitidez(n){
  const vp=pdf.getViewport({scale:escalaDe(n)});
  redesenho?.cancel();redesenho=null;
  if(Math.abs(vp.scale-viewport.scale)<0.01)return Promise.resolve();
  const novo=document.createElement('canvas');
  novo.width=Math.ceil(vp.width);novo.height=Math.ceil(vp.height);
  novo.style.aspectRatio=canvas.style.aspectRatio;
  novo.className=canvas.className;
  const tarefa=pdf.render({canvas:novo,viewport:vp,background:'#ffffff'});
  redesenho=tarefa;
  return tarefa.promise.then(()=>{canvas.replaceWith(novo);canvas=novo;viewport=vp;redesenho=null;},()=>{});
 }
 return {folha,render,pintar,alinharResolvedores,nitidez,
  posicionar:(el,caixa)=>retangulo(el,caixa,base.width,base.height),
  alturaPdf:y=>{const r=canvas.getBoundingClientRect();return (y-r.top)*base.height/r.height;},
  recorte:passo=>recorteDoPasso(canvas,blocos.filter(b=>b.passo===passo).map(b=>b.caixa),viewport.scale),
  paginaAbaixo:(atual,limite)=>ateFimDaTela(topos(),atual,limite),
  visivelAte:limite=>topos().reduce((max,y,i)=>y<limite?i+1:max,0)};
}
