// @ts-check
/* Quando o alvo do balão de dica deixa de comportá-lo (#550). O balão é um nó
   fora do alvo, então esconder/remover/desabilitar o alvo não o fecha sozinho:
   o `tooltip.mjs` consulta este predicado no `show`, no `place` e no observer
   do alvo enquanto o balão está aberto. */

/**
 * O alvo não pode mais sustentar o balão: saiu do DOM, está `hidden`/`inert`
 * (nele ou num ancestral), foi desabilitado ou deixou de ser visível.
 * @param {Element|null} el
 * @returns {boolean} `true` quando o balão deve fechar
 * @example targetGone(document.querySelector('#stop')) // false durante o turno
 */
export function targetGone(el){
 if(!el||!el.isConnected)return true;
 if(el.closest('[hidden],[inert]'))return true;
 if(el.matches(':disabled'))return true;
 /* `checkVisibility` cobre display:none, visibility:hidden, opacity:0 e
    content-visibility. O retângulo é a rede para um DOM que não a tenha. */
 if(typeof el.checkVisibility==='function'){
  return !el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
 }
 const rect=el.getBoundingClientRect();
 return !rect.width&&!rect.height;
}
