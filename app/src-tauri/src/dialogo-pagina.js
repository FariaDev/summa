/* `alert`/`confirm` nativos da página, síncronos como no Electron 1.5.3.
   O init script do tauri-plugin-dialog troca os dois por versões que pedem
   `plugin:dialog|message` e devolvem Promise: `if (!confirm(...)) return`
   nunca cancela (Promise é verdadeira) e, sem `dialog:allow-message`, o
   pedido é recusado. Este script roda antes do dele e mantém os nativos;
   a escrita do plugin cai no setter vazio. */
(() => {
  for (const nome of ['alert', 'confirm']) {
    const nativo = window[nome];
    Object.defineProperty(window, nome, {configurable: true, enumerable: true, get: () => nativo, set: () => {}});
  }
})();
