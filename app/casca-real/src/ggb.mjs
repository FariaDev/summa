// @ts-check
import {$,S,markCourseTab,updateContextSummary,toast} from './state.mjs';
import {text,t} from './ui-text.mjs';
import boardCore from './generated/ggbboard.core.js';
import {addAttachments} from './chat/chat.mjs';
import {applyIcons} from './view-host.mjs';
import {icon} from '../icons.mjs';
import overlayCore from './generated/overlay.core.js';
import {toNat} from './bend-nat.mjs';
import {overlayWatch} from './overlay-watch.mjs';
export function activateGeogebra(){
 if(S.ggbActive)return;
 S.ggbActive=true;
 $('#references').classList.add('ggb');
 $('#ggb-bar').hidden=false;
 connectOverlayObserver();
 showBoardLoading();
 markCourseTab('geogebra');
 updateContextSummary();
 sendGgbRect();
}
export function deactivateGeogebra(){
 if(!S.ggbActive)return;
 S.ggbActive=false;
 disconnectOverlayObserver();
 $('#references').classList.remove('ggb');
 $('#ggb-bar').hidden=true;
 hideBoardLoading();
 /* Ao fechar a aba a barra some: o aviso do host não aparece, então a mesma
    frase volta pelo `toast` quando o salvamento falha de verdade (#689). */
 window.desk.ggbSnapshot().then((result)=>{
  if(result?.reason==='tooBig'||result?.reason==='saveRefused')toast(t('ggb.bar.saveFailed'));
 }).catch(()=>{});
 window.desk.ggbShow({visible:false}).catch(()=>{});
}
/* WebContentsView fica acima do DOM: toda sobreposição de página inteira
   precisa tirar a view de cima, senão ela tampa a tela cheia, o diálogo ou a
   imagem (#52). UMA lista de seletores vale para todas; sobreposição nova entra
   aqui (ou ganha `dialog[open]`), nunca num caso por tela. A decisão é do núcleo
   (`core/overlay.bend`): "coberta" esconde a view sem fechar, então a construção
   e o retângulo ficam e ela volta no mesmo lugar. */
export const OVERLAY_SELECTOR='dialog[open],#command-palette:not([hidden]),.activity-fullscreen,body.chat-full,#update-panel:popover-open';
const openOverlays=()=>document.querySelectorAll(OVERLAY_SELECTOR).length;
/* Arrasto do divisor do chat (ajustes do GeoGebra): a view nativa não segue o
   DOM e recarrega o applet a cada tamanho, então durante o arrasto ela vira uma
   captura parada (`ggbFreeze` no host) e o retângulo só vai uma vez, no fim. */
/** @type {{frozen: boolean, shot: HTMLImageElement | null, freezing: Promise<any>}} */
const ggbDrag={frozen:false,shot:null,freezing:Promise.resolve()};
/* Carga do applet (rodada 3, achado 1): enquanto carrega ou depois da falha, o
   miolo mostra o estado no padrão do vazio do Caderno em vez do branco da view
   nativa — para isso a view fica coberta (ver `sendGgbRect`). */
let boardLoading=false;
let boardFailed=false;
function renderGgbState(){
 const state=$('#ggb-state');
 if(!state)return;
 state.hidden=!boardLoading&&!boardFailed;
 if(state.hidden)return;
 $('#stage').style.setProperty('--ggb-bar-h',`${ggbArea().top}px`);
 const title=$('#ggb-state-title'),body=$('#ggb-state-body'),retry=$('#ggb-state-retry');
 if(boardFailed){
  title.textContent=t('ggb.state.failed.title');
  body.textContent=t('ggb.state.failed.body');
  retry.hidden=false;
 }else{
  title.textContent=t('ggb.bar.loading');
  body.textContent=t('ggb.bar.note');
  retry.hidden=true;
 }
 syncBoardNote();
}
function ggbArea(){
 const ref=$('#stage').getBoundingClientRect(),bar=$('#ggb-bar');
 return {x:Math.round(ref.left),y:Math.round(ref.top+bar.offsetHeight),width:Math.round(ref.width),height:Math.round(Math.max(0,ref.height-bar.offsetHeight)),top:bar.offsetHeight};
}
function showFreezeShot(dataUrl,area){
 const shot=document.createElement('img');
 shot.className='ggb-freeze';
 shot.alt='';
 shot.setAttribute('aria-hidden','true');
 shot.src=dataUrl;
 shot.style.cssText=`top:${area.top}px;width:${area.width}px;height:${area.height}px`;
 $('#stage').append(shot);
 return shot;
}
export async function freezeGgbView(){
 if(!S.ggbActive||ggbDrag.frozen)return;
 ggbDrag.frozen=true;
 const area=ggbArea();
 ggbDrag.freezing=window.desk.ggbFreeze().catch(()=>({dataUrl:''}));
 const {dataUrl}=await ggbDrag.freezing;
 if(ggbDrag.frozen&&dataUrl)ggbDrag.shot=showFreezeShot(dataUrl,area);
}
/* Espera o congelamento: num clique rápido no divisor, o host esconderia a
   view DEPOIS de o retângulo final tê-la mostrado. */
export async function thawGgbView(){
 if(!ggbDrag.frozen)return;
 await ggbDrag.freezing;
 ggbDrag.frozen=false;
 const shot=ggbDrag.shot;ggbDrag.shot=null;
 if(S.ggbActive)await sendGgbRect();
 shot?.remove();
}
export function sendGgbRect(){
 if(ggbDrag.frozen)return Promise.resolve();
 if(boardLoading||boardFailed)renderGgbState();
 const state=overlayCore.viewState(!!S.ggbActive,openOverlays()).$;
 if(state==='ViewOff')return Promise.resolve();
 const {x,y,width,height}=ggbArea();
 /* A tela inteira do tutor tira as referências do layout: mandar esse retângulo
    (0×0) faria o host encostar a view em 1×1 e o applet recarregaria (#98).
    Sem área, a view só se cobre e guarda o último retângulo para a volta. */
 const rect=width>0&&height>0?{x,y,width,height}:null;
 /* Carregando ou falho: a view fica coberta e o miolo mostra o estado do DOM
    por baixo — a view nativa por cima dele apagaria o aviso (o branco da
    captura da rodada 3). Coberta, a sonda do host segue e o `ggb-ready`
    tardio descobre a view no mesmo retângulo. */
 return window.desk.ggbShow({visible:true,covered:state==='ViewCovered'||!rect||boardLoading||boardFailed,...(rect?{rect}:{})}).catch(()=>{});
}
window.addEventListener('resize',()=>{if(S.ggbActive)sendGgbRect();});
/* A coluna das referências muda de largura sem `resize` da janela (divisor pelo
   teclado, chat recolhido, fim do arrasto): a view acompanha, um quadro por vez. */
if(typeof ResizeObserver==='function'){
 let pending=0,last='';
 new ResizeObserver(()=>{
  if(!S.ggbActive||pending)return;
  pending=requestAnimationFrame(()=>{
   pending=0;
   const area=ggbArea(),key=`${area.x},${area.y},${area.width},${area.height}`;
   if(key===last)return;
   last=key;sendGgbRect();
  });
 }).observe($('#stage'));
}
const watchOverlays=overlayWatch({active:()=>!!S.ggbActive,count:openOverlays,onChange:sendGgbRect});
/* Conecta o MutationObserver de overlays só enquanto a aba GeoGebra está ativa:
   evita acordar em toda mutação de `class`/`hidden`/`open` da página inteira
   (chat em streaming, tooltips, busca, PDF) com o GeoGebra fechado. */
let overlayObserver=null;
function connectOverlayObserver(){
 if(overlayObserver||typeof MutationObserver!=='function'||!document.body)return;
 overlayObserver=new MutationObserver(watchOverlays);
 overlayObserver.observe(document.body,{subtree:true,attributes:true,attributeFilter:['hidden','open','class']});
}
function disconnectOverlayObserver(){
 if(!overlayObserver)return;
 overlayObserver.disconnect();
 overlayObserver=null;
}
document.addEventListener('toggle',event=>{
 if(S.ggbActive&&event.target instanceof Element&&event.target.id==='update-panel')watchOverlays();
},true);
/* O print chega em data URL. O CSP do renderer (`connect-src 'self'`)
   barra `fetch(data:...)` — o caminho antigo caía em "Failed to fetch" e o
   anexo nunca entrava. Decodificar o base64 em bytes resolve sem afrouxar o
   CSP; o `addAttachments` do chat usa FileReader e segue lendo o File. */
function dataUrlFile(dataUrl,name='geogebra.png'){
 const match=/^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(String(dataUrl||''));
 if(!match)return null;
 const type=match[1]||'image/png';
 let bytes;
 try{
  bytes=match[2]?Uint8Array.from(atob(match[3]),character=>character.charCodeAt(0)):new TextEncoder().encode(decodeURIComponent(match[3]));
 }catch{return null;}
 return new File([bytes],name,{type});
}
/* Quadro limpo por uso (#53): o host avisa quando o tutor limpou o quadro e
   quantas construções ficaram guardadas; o botão só existe com algo a voltar.
   O aviso é discreto e some sozinho (a trilha do que foi guardado é o botão). */
let noteTimer=0;
/* Com o estado à vista no miolo (carregando ou falha), a barra não o repete. */
function syncBoardNote(){
 const note=$('#ggb-board-note');
 if(note&&(boardLoading||boardFailed))note.hidden=true;
}
function showBoardNote(note){
 const el=$('#ggb-board-note');
 clearTimeout(noteTimer);
 delete el.dataset.i18n;
 el.textContent=note?text(note):'';
 el.hidden=!note;
 if(note)noteTimer=/** @type {any} */ (setTimeout(()=>{el.hidden=true;el.textContent='';syncBoardNote();},12000));
 syncBoardNote();
}
/* A barra espelha o carregamento do applet (auditoria de UI/UX, rodada 1,
   A4): "Carregando…" desde a abertura até o `ggb-ready` chegar; falha fica à
   vista (sem o temporizador do aviso de uso) até a aba fechar ou reabrir. */
function showBoardLoading(){
 boardLoading=true;
 boardFailed=false;
 const el=$('#ggb-board-note');
 clearTimeout(noteTimer);
 el.dataset.i18n='ggb.bar.loading';
 el.textContent=t(el.dataset.i18n);
 el.hidden=false;
 syncBoardNote();
 renderGgbState();
}
function hideBoardLoading(){
 if(!boardLoading&&!boardFailed)return;
 boardLoading=false;
 boardFailed=false;
 const el=$('#ggb-board-note');
 clearTimeout(noteTimer);
 delete el.dataset.i18n;
 el.textContent='';
 el.hidden=true;
 syncBoardNote();
 renderGgbState();
}
window.desk.onGgbReady?.((status)=>{
 /* Só a transição manda o retângulo: o host anuncia de novo a cada `ggb-view`
    com o applet pronto, e reenviar a cada anúncio viraria um vai-e-vem sem
    fim — que ainda por cima reabria a view depois de um `visible:false`
    explícito e deixava a captura do fechamento assentar na frente da
    atrasada (`ggb-snapshot-course-ui`). */
 if(status?.ok){
  const uncover=boardLoading||boardFailed;
  hideBoardLoading();
  if(uncover&&S.ggbActive)sendGgbRect();
  return;
 }
 if(!S.ggbActive)return;
 const alreadyFailed=boardFailed;
 boardLoading=false;
 boardFailed=true;
 clearTimeout(noteTimer);
 const el=$('#ggb-board-note');
 el.dataset.i18n='ggb.bar.failed';
 el.textContent=t(el.dataset.i18n);
 el.hidden=false;
 syncBoardNote();
 renderGgbState();
 if(!alreadyFailed)sendGgbRect();
});
/* Documento novo do applet (reload no resize, primeira carga com a aba
   aberta): o host avisa a carga outra vez e o miolo volta ao carregando até
   o `ggb-ready` deste documento — sem isto, o reload descobria a view nativa
   em branco no meio da carga (rodada 4, letra L). */
window.desk.onGgbLoading?.(()=>{
 if(!S.ggbActive)return;
 showBoardLoading();
 sendGgbRect();
});
export function showBoardStatus(status){
 const back=$('#ggb-back');
 const kept=Math.max(0,Number(status?.kept)||0);
 back.hidden=!status?.canGoBack;
 back.textContent=text(boardCore.backLabel());
 back.title=text(boardCore.backTitle(toNat(kept)));
 if(status?.note)showBoardNote(status.note);
}
window.desk.onGgbBoard?.(showBoardStatus);
window.desk.ggbBoard?.().then(showBoardStatus).catch(()=>{});
window.addEventListener('desk-language',()=>{renderGgbState();window.desk.ggbBoard?.().then(showBoardStatus).catch(()=>{});});
/* Tentar de novo (rodada 3, achado 1): o host recarrega o documento do applet
   e o `ggb-ready` do documento novo é o sinal real de pronto ou de nova
   falha — sem timer no renderer. */
$('#ggb-state-retry').onclick=async()=>{
 showBoardLoading();
 sendGgbRect();
 try{await window.desk.ggbRetry?.();}catch(e){toast(e.message);}
};
applyIcons($('#ggb-bar'),icon);
$('#ggb-back').onclick=async()=>{
 try{
  const result=await window.desk.ggbRestore();
  if(result&&result.restored===false)showBoardNote(boardCore.nothingToRestoreNote());
 }catch(e){toast(e.message);}
};
$('#ggb-shot').onclick=async()=>{
 try{
  const shot=await window.desk.ggbShot();
  if(!shot?.dataUrl)return;
  const file=dataUrlFile(shot.dataUrl);
  if(!file)return;
  const added=await addAttachments([file]);
  if(added)toast(t('ggb.shotAttached'));
 }catch(e){toast(e.message);}
};
