// @ts-check
import {S} from '../state.mjs';

/* A linha "Vai junto" embaixo da caixa de mensagem aparece ou não conforme o
   estado (`desk.json`). A chave mora nas Configurações, em Tutor. */
window.addEventListener('desk-composer-along', () => {
  document.body.classList.toggle('no-goes-line', S.composerAlong === false);
});
