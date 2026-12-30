// Viewer mínimo do par estrutural do Phone (equivalente isolado ao
// Helium headless dos harnesses B.11, ausente nesta máquina): abre a
// página servida pelo host (fiel ou porte) numa janela 1191×763 para o
// harness despejar a estrutura e fotografar via CDP. A URL vem de
// PHONEPAR_URL; o user-data-dir isolado vai pela linha de comando do
// harness. Sem perfil, sem rede além da URL dada.
const {app, BrowserWindow} = require('electron');

const url = process.env.PHONEPAR_URL || '';
if (!/^http:\/\//.test(url)) {
  console.error(`PHONEPAR_URL inválida: recebido ${JSON.stringify(url)}; esperado http://<host>:<porta>/<token>`);
  process.exit(2);
}
app.whenReady().then(() => {
  const janela = new BrowserWindow({
    width: 1191, height: 763, x: 0, y: 0,
    show: true, backgroundColor: '#ffffff',
    webPreferences: {contextIsolation: true, nodeIntegration: false},
  });
  janela.loadURL(url).catch((erro) => {
    console.error(`loadURL falhou: ${erro instanceof Error ? erro.message : String(erro)}`);
  });
});
