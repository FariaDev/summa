// @ts-check
import {ateFimDaTela} from './leitura-dados.mjs';
import {recorteDoPasso} from './tutor-recorte.mjs';
import {posicoesDosResolvedores} from './posicoes-resolvedores.mjs';
import {t} from '../ui-text.mjs';
import {icon} from '../../icons.mjs';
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
   botao.innerHTML=icon('pencil')+'<span></span>';
   botao.onclick=()=>resolver(exercicioId);folha.append(botao);
  }
  return {caixa,passo:bloco.passo,botao,centro};
 });
 const resolvedores=caixas.filter(entrada=>entrada.botao).sort((a,b)=>a.centro-b.centro);
 /* Todos os Resolver na mesma coluna da margem; o espalhamento e a trava nas
    bordas da folha moram em posicoes-resolvedores.mjs (#561, #687). */
 const direita=Math.max(0,...blocos.map(b=>b.caixa[0]+b.caixa[2]))/base.width;
 function alinharResolvedores(){
  if(!resolvedores.length)return;
  const altura=folha.clientHeight,largura=folha.clientWidth;
  if(!altura)return;
  /* O botão mora na margem, depois do fim do texto. Sem lugar para a palavra,
     fica só o lápis, que pode passar um pouco da borda da folha. */
  const texto=direita*largura+8;
  folha.classList.toggle('resolver-curto',largura-texto<100);
  for(const {botao} of resolvedores)botao?.style.setProperty('left',Math.min(texto,largura)+'px');
  const ys=posicoesDosResolvedores(resolvedores.map(({centro})=>centro*altura),altura);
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
   if(entrada.botao){entrada.botao.hidden=!visivel;const nome=t('livros.exercicio.abrir');entrada.botao.lastElementChild.textContent=entrada.botao.title=nome;entrada.botao.setAttribute('aria-label',nome);}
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
 /* O desfoque é um desenho só: o trecho reduzido num canvas minúsculo e
    ampliado pelo CSS. `backdrop-filter` seria refeito a cada rolagem. */
 function borrar(){
  for(const {caixa,passo:p} of caixas){
   if(p<=passo)continue;
   const s=viewport.scale,[x,y,w,h]=[parseFloat(caixa.style.left)*base.width/100,parseFloat(caixa.style.top)*base.height/100,
    parseFloat(caixa.style.width)*base.width/100,parseFloat(caixa.style.height)*base.height/100];
   const borrado=document.createElement('canvas');
   borrado.width=Math.max(2,Math.round(w/5));borrado.height=Math.max(2,Math.round(h/5));
   const c=borrado.getContext('2d');
   if(!c)return;
   c.imageSmoothingQuality='high';
   c.drawImage(canvas,x*s,y*s,w*s,h*s,0,0,borrado.width,borrado.height);
   caixa.replaceChildren(borrado);
  }
 }
 const tarefa=pdf.render({canvas,viewport,background:'#ffffff'});
 const render={cancel:()=>tarefa.cancel(),promise:tarefa.promise.then(borrar)};
 /* O pé da linha em que o trecho está: uma fórmula pode vir partida em trechos
    lado a lado, e os botões ficam abaixo dela inteira. */
 function pe(/** @type {HTMLElement} */ caixa){
  const topo=e=>parseFloat(e.style.top),fundo=e=>topo(e)+parseFloat(e.style.height);
  const inicio=topo(caixa),meio=(inicio+fundo(caixa))/2;
  return Math.max(fundo(caixa),...caixas.map(e=>e.caixa).filter(e=>topo(e)<meio&&fundo(e)>inicio).map(fundo));
 }
 /** Põe os botões do trecho na página. Sem próximo, `revelar` é null.
  * @param {HTMLElement|null} aqui @param {HTMLElement|null} revelar @param {number} p */
 function ancorar(aqui,revelar,p){
  folha.append(...[aqui,revelar].filter(el=>!!el));
  const deste=caixas.filter(e=>e.passo===p).at(-1)?.caixa,proximo=caixas.find(e=>e.passo===p+1)?.caixa;
  if(deste&&aqui){
   aqui.style.left=deste.style.left;
   aqui.style.top=pe(deste)+'%';
  }
  if(!revelar||!proximo)return;
  revelar.style.left=(parseFloat(proximo.style.left)+parseFloat(proximo.style.width)/2)+'%';
  revelar.style.top=(parseFloat(proximo.style.top)+parseFloat(proximo.style.height)/2)+'%';
  if(!aqui||aqui.hidden||revelar.hidden)return;
  /* Trecho curto: o Revelar sai de cima dos botões do atual. */
  const a=aqui.getBoundingClientRect(),r=revelar.getBoundingClientRect(),altura=folha.clientHeight;
  if(altura&&r.left<a.right+8&&r.right>a.left-8&&r.top<a.bottom+4&&r.bottom>a.top-4)
   revelar.style.top=100*(a.bottom+8+r.height/2-folha.getBoundingClientRect().top)/altura+'%';
 }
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
 /** A altura do trecho na folha, de 0 a 1. @param {number} p */
 const topoDe=p=>Math.min(1,...caixas.filter(e=>e.passo===p).map(e=>parseFloat(e.caixa.style.top)/100));
 return {folha,render,pintar,ancorar,alinharResolvedores,nitidez,topoDe,
  posicionar:(el,caixa)=>retangulo(el,caixa,base.width,base.height),
  alturaPdf:y=>{const r=canvas.getBoundingClientRect();return (y-r.top)*base.height/r.height;},
  recorteDe:caixas=>recorteDoPasso(canvas,caixas,viewport.scale),
  recorte:passo=>recorteDoPasso(canvas,blocos.filter(b=>b.passo===passo).map(b=>b.caixa),viewport.scale),
  paginaAbaixo:(atual,limite)=>ateFimDaTela(topos(),atual,limite),
  visivelAte:limite=>topos().reduce((max,y,i)=>y<limite?i+1:max,0)};
}
