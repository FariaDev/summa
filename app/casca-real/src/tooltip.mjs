// @ts-check
import {build} from './view-host.mjs';
import aux from './generated/auxview.core.js';
import {targetGone} from './tooltip-target.mjs';

/* Tooltips instantâneos: no hover/foco, o title nativo (lento e sem estilo) vira um balão do app.
   Delegação global — nenhum markup muda; o title vai para dataset.tip enquanto o alvo está em uso
   e volta ao sair (se ninguém tiver reescrito nesse meio-tempo). O balão próprio do medidor
   (#ctx-tip, vida própria em state.mjs) fica fora da delegação para os dois não brigarem.

   O balão é a árvore do `core/auxview.bend` (`tooltipView`: `.tip[.below][hidden]` + texto);
   medir/posicionar, os tempos, a delegação e a troca `title` → `dataset.tip` continuam aqui. */

const SKIP='[data-no-tip], #ctx-tip'; // elementos com balão próprio (não entram na delegação)

const DELAY=150; // espera antes de mostrar (troca de alvo já visível é na hora)
const GAP=10;    // distância entre o alvo e o balão
const EDGE=8;    // respiro mínimo das bordas da janela
const FLIP=64;   // alvo colado no topo: o balão abre para baixo
const ARROW=18;  // recuo mínimo da setinha

/** @type {HTMLElement|null} */
let box=null;     // .tip criado sob demanda
/** @type {Element|null} */
let target=null;  // alvo atual (title guardado em data-tip)
let timer=0;      // agendamento da exibição
let visible=false;
let frame=0;
let started=false;
let pressed=false;
/* Foco só abre a dica quando veio do teclado: a aba que nasce de um clique
   recebe o foco por código, e a dica ficava presa por cima do texto dela. */
let byKeyboard=false;
/* Onde foi o último clique: enquanto o ponteiro não sai dali, um elemento novo
   pintado embaixo dele não é um hover novo. */
/** @type {{x:number,y:number}|null} */
let clickedAt=null;
const FOCUS_KEYS=new Set(['Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End']);
/* Alvos cujo texto veio de um `title` (guardado em dataset.tip pelo `arm`). Quem já
   nasce com `data-tip` (o indicador do tutor, do núcleo) não ganha `title` na volta:
   ele ficaria parado no idioma de antes da troca (#41 fase 3). */
const tipFromTitle=new WeakSet();
/* O `data-tip` que o alvo já tinha quando o `title` entrou (`arm`): na volta
   ele é recolocado, não apagado. Sem isto, um alvo com os dois atributos
   perdia o texto do outro módulo no fim do hover (#688). */
const tipBeforeTitle=new WeakMap();
/* Observa o alvo só enquanto o balão está aberto (#550): os estados que tiram
   o alvo da tela (`hidden`, `disabled`, `inert`, `display:none`) e a remoção
   dele do DOM precisam fechar o balão mesmo sem um `pointerout`/`focusout`.
   Os ancestrais entram porque esconder a caixa também esconde o alvo. */
const WATCHED=['data-tip','hidden','disabled','inert','style','class','open'];
const tipChanges=new MutationObserver(reposition);

/* Aplica a árvore do Bend no balão vivo sem trocar a identidade: os estilos
   inline de posição (left/top/bottom/--tip-arrow) são do host e sobrevivem. */
function applyAttrs(el,view){
 const wanted=new Map();
 for(let a=view.attrs;a&&a.$==='Con';a=a.tail)wanted.set(String(a.head.name),String(a.head.value??''));
 for(const attr of [...el.attributes])if(attr.name!=='style'&&!wanted.has(attr.name))el.removeAttribute(attr.name);
 for(const [name,value] of wanted)if(el.getAttribute(name)!==value)el.setAttribute(name,value);
}

/** @param {HTMLElement} el */
function paint(el,open,text,below){
 const view=aux.tooltipView(!!open,String(text||''),!!below);
 applyAttrs(el,view);
 const kid=view.kids&&view.kids.$==='Con'?view.kids.head:null;
 const shown=kid&&kid.$==='ViewText'?String(kid.text??''):'';
 if(el.textContent!==shown)el.textContent=shown;
}

/* Innermost com title/data-tip de verdade. Title vazio no filho não “engole” o pai;
   data-tip conta porque o title sai do DOM enquanto o balão está armado. */
function targetOf(node){
 if(!(node instanceof Element))return null;
 if(node.closest(SKIP))return null;
 /** @type {Element|null} */
 let el=node;
 while(el){
  if(el.matches(SKIP))return null;
  const text=(el.getAttribute('title')||el.getAttribute('data-tip')||'').trim();
  if(text)return el;
  el=el.parentElement;
 }
 return null;
}

/* Dentro de um dialog (top layer) o balão vai para o próprio dialog: z-index sozinho não vence a top layer. */
function host(){
 const dialogs=document.querySelectorAll('dialog[open]');
 return dialogs.length?dialogs[dialogs.length-1]:document.body;
}

/* O balão que só repetiria o nome já escrito no próprio botão não aparece;
   com o nome cortado ou fora da vista (lateral só com ícones), ele ajuda. */
function repeatsName(el,text){
 if(el.textContent.trim()!==text)return false;
 const label=[...el.querySelectorAll('*')].find(node=>node.textContent.trim()===text&&!node.children.length)??el;
 return label.getBoundingClientRect().width>2&&label.scrollWidth<=label.clientWidth+1&&el.scrollWidth<=el.clientWidth+1;
}

function place(){
 if(!target||targetGone(target)){reset();return;}
 if(!box)return;
 const rect=target.getBoundingClientRect();
 const off=rect.bottom<=0||rect.top>=window.innerHeight||rect.right<=0||rect.left>=window.innerWidth;
 /* Com o próprio menu ou popover aberto, o balão repetiria o título do que
    acabou de abrir por cima dele (o Plano mostrava "Plano de estudo" sobre o
    cabeçalho "Plano de estudo"). */
 const expanded=target.getAttribute('aria-expanded')==='true'&&target.id!=='chat-collapse'; // recolher não abre menu
 const text=target.getAttribute('data-tip')||'';
 if(!text||off||expanded||(!rect.width&&!rect.height)||repeatsName(target,text)){
  paint(box,false,text,rect.top<FLIP);
  return;
 }
 const below=rect.top<FLIP;
 paint(box,true,text,below);
 /* Encostado à direita pela dica anterior, o balão quebraria em duas linhas antes da medida. */
 box.style.left='0';
 const width=box.offsetWidth;
 /* Na lateral, por cima taparia a linha de cima da lista: abre para o lado. */
 if(target.closest('body>header')&&rect.right+GAP+width<=window.innerWidth-EDGE){
  box.dataset.side='right';
  box.style.left=`${Math.round(rect.right+GAP)}px`;
  box.style.bottom='auto';
  box.style.top=`${Math.max(EDGE,Math.min(Math.round(rect.top+rect.height/2-box.offsetHeight/2),window.innerHeight-box.offsetHeight-EDGE))}px`;
  return;
 }
 const center=rect.left+rect.width/2;
 const left=Math.max(EDGE,Math.min(Math.round(center-width/2),window.innerWidth-width-EDGE));
 box.style.left=`${left}px`;
 box.style.top=below?`${Math.round(rect.bottom+GAP)}px`:'auto';
 box.style.bottom=below?'auto':`${Math.round(window.innerHeight-rect.top+GAP)}px`;
 const arrow=Math.round(center-left);
 box.style.setProperty('--tip-arrow',`${Math.max(ARROW,Math.min(arrow,width-ARROW))}px`);
}

/* O alvo e seus ancestrais, enquanto o balão está aberto: atributo que esconde
   ou desabilita o alvo, filho removido (alvo ou caixa) e troca de texto. Sem
   observer global permanente. */
function watchTarget(){
 tipChanges.disconnect();
 for(let node=target;node;node=node.parentElement)
  tipChanges.observe(node,{attributes:true,attributeFilter:WATCHED,childList:true});
}

function show(){
 timer=0;
 if(pressed)return;
 if(!target||targetGone(target)){reset();return;}
 if(!box){
  const tip=build(aux.tooltipView(false,'',false));
  if(!(tip instanceof HTMLElement))return;
  box=tip;
  box.style.position='fixed';
  box.style.zIndex='200';
  box.style.pointerEvents='none';
  document.body.append(box);
 }
 const parent=host();
 if(box.parentElement!==parent)parent.append(box);
 visible=true;
 watchTarget();
 place();
}

/* Esconde o balão, mas segura o title no alvo: o ponteiro pode continuar em cima (clique, Esc, blur). */
function hide(){
 clearTimeout(timer);timer=0;
 visible=false;
 tipChanges.disconnect();
 if(box)paint(box,false,target?.getAttribute('data-tip')||'',box.classList.contains('below'));
}

/** @param {Element|null} el */
function restoreTitle(el){
 if(!el||!tipFromTitle.has(el))return;
 tipFromTitle.delete(el);
 if(el.isConnected&&!el.hasAttribute('title'))el.setAttribute('title',el.getAttribute('data-tip')||'');
 if(tipBeforeTitle.has(el)){el.setAttribute('data-tip',tipBeforeTitle.get(el)||'');tipBeforeTitle.delete(el);}
 else el.removeAttribute('data-tip');
}

/* Sai do alvo de vez: esconde e devolve o title (sem sobrescrever um title novo de outro módulo). */
function reset(){
 hide();
 const el=target;
 target=null;
 restoreTitle(el);
}

/** @param {Element} el */
function arm(el,instant){
 clearTimeout(timer);
 target=el;
 if(el.hasAttribute('title')){
  tipFromTitle.add(el);
  const title=el.getAttribute('title')||'';
  if(title){
   if(el.hasAttribute('data-tip'))tipBeforeTitle.set(el,el.getAttribute('data-tip')||'');
   el.setAttribute('data-tip',title);
  }
  el.removeAttribute('title');
 }
 if(instant)show();
 else timer=window.setTimeout(show,DELAY);
}

/** @param {Element|null} el */
function switchTo(el){
 if(el===target)return;
 const keep=visible;
 const prev=target;
 target=null;
 restoreTitle(prev);
 if(!el){hide();return;}
 arm(el,keep);
}

/* Alvo arrancado do DOM (re-render do menu no meio do hover): nenhum
   `pointerout`/`focusout` chega a um nó morto, então o balão ficaria preso e o
   guarda do `pointerover` abaixo o segurava. Qualquer evento seguinte limpa. */
function dropDetached(){
 if(target&&!target.isConnected)reset();
}

function onEnter(e){
 if(pressed)return;
 if(e.type==='focusin'&&!byKeyboard){if(!(e.target instanceof Node&&target?.contains(e.target)))reset();return;}
 if(e.type==='pointerover'&&clickedAt){
  if(Math.hypot(e.clientX-clickedAt.x,e.clientY-clickedAt.y)<4)return;
  clickedAt=null;
 }
 const node=e.target;
 if(!(node instanceof Element))return;
 dropDetached();
 const el=targetOf(node);
 if(el===target)return;
 /* `pointerover` num elemento sem tip não derruba o balão armado pelo foco: o
    ponteiro pode pousar em outro lugar depois do `focusin` (o leave do alvo é
    quem esconde). `focusin` sem tip continua limpando, como antes. */
 if(!el&&e.type==='pointerover')return;
 switchTo(el);
}

function onLeave(e){
 dropDetached();
 if(!target)return;
 /* Um `pointerout` de OUTRO elemento (o ponteiro saiu de um alvo antigo depois
    de o foco armar o balão atual) não pode derrubar o balão em uso: só o leave
    do próprio alvo (ou de um filho/container dele) decide. */
 const from=e.target;
 if(from instanceof Element&&from!==target&&!target.contains(from)&&!from.contains(target))return;
 const to=e.relatedTarget;
 if(to instanceof Element){
  const next=targetOf(to);
  if(next===target)return;
  if(next){switchTo(next);return;}
 }
 if(to instanceof Node&&target.contains(to))return;
 reset();
}

function reposition(){
 if(frame)return;
 frame=requestAnimationFrame(()=>{frame=0;if(visible||(box&&!box.hidden))place();});
}

function onKey(e){
 if(e.key==='Escape')hide();
 byKeyboard=FOCUS_KEYS.has(e.key);
}

function onClick(e){
 byKeyboard=false;
 if(e.detail)clickedAt={x:e.clientX,y:e.clientY};
 hide();
}

function onPress(e){
 if(e.button!=null&&e.button!==0)return;
 pressed=true;
 hide();
}

function onRelease(){
 pressed=false;
}

/* Exportados para o teste de regressão do `data-tip` preexistente (#688). */
export {arm,restoreTitle};

export function init(){
 if(started)return;
 started=true;
 document.addEventListener('pointerover',onEnter);
 document.addEventListener('pointerout',onLeave);
 document.addEventListener('focusin',onEnter);
 document.addEventListener('focusout',onLeave);
 document.addEventListener('pointerdown',onPress,true);
 document.addEventListener('mousedown',hide);
 document.addEventListener('click',onClick,true);
 document.addEventListener('keydown',onKey,true);
 window.addEventListener('pointerup',onRelease,true);
 window.addEventListener('pointercancel',onRelease,true);
 window.addEventListener('blur',reset);
 window.addEventListener('scroll',reposition,{passive:true,capture:true});
 window.addEventListener('resize',reposition,{passive:true});
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
