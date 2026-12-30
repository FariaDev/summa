// @ts-check
/* Lado 1.5.3 do par B8 (ramo blob: da impressão): o Electron 45.6.1 do
   cache roda um harness numa pasta isolada em /tmp (SUMMA_B11_BLOB_BASE
   troca; apagar ao fim) cuja página sintética cria um canvas xadrez
   magenta/limão, vira Blob+objectURL e põe NUM <img src="blob:...">. A
   prévia fiel imprime a janela viva com capturePage
   (`desk/activity-preview.cjs:205`), então a imagem aparece nela; a
   captura guarda o par com o lado do porte (sonda figura11 do
   provar-tauri-b11f11.mjs, que imprime pelo snapshot foreignObject).
   Só dados sintéticos. Uso: node scripts/capturar-153-b11-blob.mjs */
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {executarAppIsoladoSincrono, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada} from './isolamento-captura.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CAPTURAS = path.join(RAIZ_TAURI, 'capturas');
const BASE = process.env.SUMMA_B11_BLOB_BASE || '/tmp/summa-b11-blob-prova153';
const iso = criarBaseIsolada('capturar-153-b11-blob');

/** Localiza o zip do Electron 45.6.1 no cache do electron (pasta por hash). */
function acharZipElectron() {
  const cacheElectron = path.join(process.env.HOME || '', 'Library/Caches/electron');
  for (const entrada of readdirSync(cacheElectron, {withFileTypes: true})) {
    if (!entrada.isDirectory()) continue;
    const pasta = path.join(cacheElectron, entrada.name);
    for (const nome of readdirSync(pasta)) {
      if (nome === 'electron-v45.6.1-darwin-arm64.zip') return path.join(pasta, nome);
    }
  }
  throw new Error('zip do Electron 45.6.1 não encontrado em ~/Library/Caches/electron');
}

mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
mkdirSync(path.join(BASE, 'home'), {recursive: true});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
const distElectron = path.join(BASE, 'electron-dist');
const binarioElectron = path.join(distElectron, 'Electron.app/Contents/MacOS/Electron');
if (!existsSync(binarioElectron)) {
  execFileSync('/usr/bin/ditto', ['-x', '-k', acharZipElectron(), distElectron], {stdio: 'inherit'});
}
let tamanhoPng = 0;
try {
  tamanhoPng = statSync(binarioElectron).size;
} catch { /* o ditto acima já falhou se o binário não existisse */ }
console.log('electron isolado em', distElectron, `(${tamanhoPng} bytes)`);

const pagina = `<!doctype html><html lang="pt-BR" data-theme="light"><head><meta charset="utf-8">
<style>
  body { font-family: sans-serif; margin: 32px; }
  html[data-theme="light"] body { background: #f7f5f0; color: #222; }
  html[data-theme="dark"] body { background: #17171c; color: #eee; }
</style></head><body>
<h1>Imagem da atividade</h1>
<img id="b8img" width="400" height="240" alt="xadrez magenta e limao">
<p>xadrez magenta e limao (sonda blob B8, dados sinteticos)</p>
<script>
  const tela = document.createElement('canvas');
  tela.width = 200; tela.height = 120;
  const ctx = tela.getContext('2d');
  for (let linha = 0; linha < 6; linha++) {
    for (let coluna = 0; coluna < 10; coluna++) {
      ctx.fillStyle = (linha + coluna) % 2 ? '#c0ff00' : '#ff00ff';
      ctx.fillRect(coluna * 20, linha * 20, 20, 20);
    }
  }
  const imagem = document.querySelector('#b8img');
  imagem.addEventListener('load', () => { window.__blobPronta = true; });
  tela.toBlob((blob) => {
    window.__blobUrl = URL.createObjectURL(blob);
    imagem.src = window.__blobUrl;
  }, 'image/png');
</script></body></html>`;
const paginaPath = path.join(BASE, 'blob-153.html');
writeFileSync(paginaPath, pagina);

const harness = `
const fs = require('node:fs');
const path = require('node:path');
const {app, BrowserWindow, nativeImage} = require('electron');
app.setPath('userData', ${JSON.stringify(iso.userDataDir)});
app.on('window-all-closed', () => {});
/** @param {Buffer} bitmap @returns {boolean} */
function temMagenta(bitmap) {
  for (let i = 0; i + 2 < bitmap.length; i += 4 * 37) {
    if (bitmap[i] > 200 && bitmap[i + 1] < 80 && bitmap[i + 2] > 200) return true;
  }
  return false;
}
app.whenReady().then(async () => {
  let falhou = false;
  for (const tema of ['claro', 'escuro']) {
    /* Fatia curta: janela lógica igual à do porte (1191×763). O
       capturePage mede o conteúdo (sem a barra de título de 32 px lógicos),
       então a altura da janela é 763+32 para o PNG sair em 2382×1526. */
    const janela = new BrowserWindow({width: 1191, height: 795, show: false,
      webPreferences: {nodeIntegration: false, contextIsolation: true, sandbox: false}});
    /* A segunda janela pode perder a corrida com a destruição da primeira
       (ERR_FAILED no loadFile medido na 1ª corrida): pausa + uma repetição. */
    if (tema !== 'claro') await new Promise((r) => setTimeout(r, 800));
    try {
      await janela.loadFile(${JSON.stringify(paginaPath)});
    } catch {
      await new Promise((r) => setTimeout(r, 800));
      await janela.loadFile(${JSON.stringify(paginaPath)});
    }
    await janela.webContents.executeJavaScript(
      'document.documentElement.dataset.theme = ' + JSON.stringify(tema === 'escuro' ? 'dark' : 'light'));
    const fim = Date.now() + 15000;
    let pronta = false;
    while (Date.now() < fim && !pronta) {
      pronta = await janela.webContents.executeJavaScript(
        'window.__blobPronta === true && document.querySelector("#b8img").complete' +
        ' && document.querySelector("#b8img").naturalWidth > 0').catch(() => false);
      if (!pronta) await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 700));
    const imagem = await janela.webContents.capturePage();
    const destino = path.join(${JSON.stringify(CAPTURAS)}, 'casca-b11-blob-153-' + tema + '.png');
    fs.writeFileSync(destino, imagem.toPNG());
    const pixelMagenta = temMagenta(imagem.toBitmap());
    console.log('blob153 tema=' + tema + ' pronta=' + pronta + ' pixelMagenta=' + pixelMagenta + ' -> ' + destino);
    if (!pronta || !pixelMagenta) falhou = true;
    janela.destroy();
  }
  app.exit(falhou ? 1 : 0);
}).catch((erro) => { console.error('ARNEZ harness blob153:', erro); app.exit(3); });
`;
const caminhoHarness = path.join(BASE, 'harness.cjs');
writeFileSync(caminhoHarness, harness);
const ambienteHarness = ambienteIsolado(iso, {});
mkdirSync(path.join(BASE, 'user-data'), {recursive: true});
try {
  executarAppIsoladoSincrono(iso, binarioElectron, [...argumentosElectronIsolados(iso), caminhoHarness], {env: ambienteHarness, stdio: 'inherit'});
} catch (erro) {
  console.error('harness 1.5.3 blob falhou (exit acima); pasta isolada em', BASE);
  process.exit(typeof erro?.status === 'number' ? erro.status : 3);
}
console.log('harness 1.5.3 blob encerrado; pasta isolada em', BASE);
