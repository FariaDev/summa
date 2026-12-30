// @ts-check
/* A janela solta da conversa à parte: quem a abre, fecha e traz de volta é o
   shim (`casca_sidechat_soltar`), que intercepta "Soltar em outra janela" e
   "Trazer de volta à Mesa". Aqui fica só o "Sempre por cima". */
import {$} from '../state.mjs';

let alwaysOnTop = false;

function paintAlwaysOnTop() {
  $('#sidechat-always-on-top')?.setAttribute('aria-pressed', String(alwaysOnTop));
}

/** O que o estado salvo diz. @param {boolean} value @returns {void} @example setAlwaysOnTop(true) */
export function setAlwaysOnTop(value) {
  alwaysOnTop = value === true;
  paintAlwaysOnTop();
}

/** Liga e desliga; se a janela recusar, o botão volta. @returns {Promise<void>} @example await toggleAlwaysOnTop() */
export async function toggleAlwaysOnTop() {
  setAlwaysOnTop(!alwaysOnTop);
  try {
    await window.desk.sidechatAlwaysOnTop?.(alwaysOnTop);
  } catch {
    setAlwaysOnTop(!alwaysOnTop);
  }
}
