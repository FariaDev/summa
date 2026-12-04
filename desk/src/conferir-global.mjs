// @ts-check
import {$,toast} from './state.mjs';
import {LANGUAGE_EVENT} from './ui-text.mjs';
import {message as uiMessage} from './i18n.mjs';
import {platformKeyText} from './platform-key-text.mjs';

/* A chave do atalho global do Conferir (conferir-global-shortcut.cjs), em
   Configurações → Pastas e programas, logo abaixo do programa de escrita. Vale
   na hora, como o programa: Cancelar nas Configurações não a desfaz. Quando
   outro programa já tem a combinação, a chave fica ligada e a nota diz por
   que o atalho não responde. */
const SHORTCUT='⌘⇧C';
/* A marcação nasce aqui, logo depois do bloco do programa de escrita: o
   index.html está no teto de linhas (tests/file-size.test.mjs). */
function mount(){
 if($('#cfg-conferir-global'))return;
 const after=$('#cfg-conferir-wrap');
 if(!after)return;
 const label=document.createElement('label');
 label.className='set-check cfg-conferir-global';
 const input=document.createElement('input');
 input.type='checkbox';input.id='cfg-conferir-global';
 const text=document.createElement('span');
 text.id='cfg-conferir-global-label';
 label.append(input,text);
 const note=document.createElement('p');
 note.id='cfg-conferir-global-note';note.className='fine';
 after.after(label,note);
}
const box=()=>/** @type {HTMLInputElement|null} */ ($('#cfg-conferir-global'));

/** @param {{enabled:boolean, registered:boolean}} status */
function paint(status){
 const input=box(),label=$('#cfg-conferir-global-label'),note=$('#cfg-conferir-global-note');
 if(!input||!label||!note)return;
 const shortcut=platformKeyText(SHORTCUT);
 input.checked=status.enabled;
 label.textContent=uiMessage('conferir.global.label',{shortcut});
 const taken=status.enabled&&!status.registered;
 note.textContent=uiMessage(taken?'conferir.global.taken':'conferir.global.note',{shortcut});
 note.setAttribute('role',taken?'alert':'note');
}

/** Liga a chave ao host e pinta o estado salvo. */
export function initConferirGlobal(){
 if(!window.desk?.conferirGlobalGet)return;
 mount();
 const input=box();
 if(!input)return;
 let status={enabled:false,registered:false};
 const refresh=async()=>{status=await window.desk.conferirGlobalGet();paint(status);};
 refresh().catch(()=>{});
 window.addEventListener(LANGUAGE_EVENT,()=>paint(status));
 input.addEventListener('change',async()=>{
  try{status=await window.desk.conferirGlobalSet(input.checked);paint(status);}
  catch(error){input.checked=status.enabled;toast(error.message);}
 });
}
