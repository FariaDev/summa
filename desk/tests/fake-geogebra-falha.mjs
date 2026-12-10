/* Fake nomeado da carga do GeoGebra que falha (rodada 3, achado 1): roda no
   processo principal do teste (via `app.evaluate`) e substitui os handlers
   `ggb-view`/`ggb-retry` do host real. Abrir a aba não responde nada — o
   applet fica "carregando" até o teste mandar falhar ou ficar pronto pelo
   canal de verdade (`ggb-ready`), e o retry conta a tentativa e responde
   pronto, como um documento que recarrega e carrega. O renderer exercita o
   caminho inteiro (carregando → falha → tentar de novo → pronto) sem a view
   nativa nem rede. Estado em `globalThis.__fakeGeogebraFalha`. */

export function instalarGeogebraQueFalha({ipcMain, BrowserWindow}) {
  const estado = {
    tentativas: 0,
    aberturas: 0,
    /** @param {boolean} ok */
    avisar(ok) {
      const win = BrowserWindow.getAllWindows().find((janela) => !janela.isDestroyed());
      win?.webContents.send('ggb-ready', {ok});
    },
    falhar() { this.avisar(false); },
    ficarPronto() { this.avisar(true); },
    /* Documento novo no applet (o reload que o resize dispara no `ggb.html`):
       o host real anuncia `ggb-loading` no `did-finish-load` com a aba aberta. */
    recarregar() {
      const win = BrowserWindow.getAllWindows().find((janela) => !janela.isDestroyed());
      win?.webContents.send('ggb-loading');
    },
  };
  globalThis.__fakeGeogebraFalha = estado;
  ipcMain.removeHandler('ggb-view');
  ipcMain.removeHandler('ggb-retry');
  ipcMain.handle('ggb-view', (_evento, payload) => {
    if (payload?.visible) estado.aberturas += 1;
  });
  ipcMain.handle('ggb-retry', () => {
    estado.tentativas += 1;
    setTimeout(() => estado.ficarPronto(), 150);
    return {ok: true};
  });
}
