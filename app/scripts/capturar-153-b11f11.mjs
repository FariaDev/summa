// @ts-check
/* Capturas do lado 1.5.3 da fatia 11, sem tocar no tarball de referência:
   o Electron 45.6.1 do cache (`~/Library/Caches/electron`) roda um harness
   isolado em `~/Library/Caches/summa-nativo/casca-b11f11-prova153/` que
   importa o `figure-preview.cjs` fiel de uma cópia isolada do desk de
   `/tmp/summa-nativo-ref` (tarball sem `node_modules`: `marked` e
   `dompurify` das mesmas versões do `package.json` fiel entram só na cópia)
   (janela escondida + `capturePage`, o caminho real) para gerar os PNGs da
   figura nos dois temas, e monta o diálogo de revisão com o DOM e o CSS
   da 1.5.3, os campos do `renderReview` fiel (`src/review-dialog.mjs`)
   abertos pelo `showProposal` fiel (`src/review-proposal.mjs`) — o mesmo
   que o loader chama quando o host propõe (sem o `paintReviewRef`, que
   puxa o estado inteiro do app). Os PNGs finais vão
   para `capturas/`. Apague a pasta isolada ao fim. */
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {executarAppIsoladoSincrono, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada} from './isolamento-captura.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CACHE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo');
const BASE = path.join(CACHE, 'casca-b11f11-prova153');
const iso = criarBaseIsolada('capturar-153-b11f11');
const CAPTURAS = path.join(RAIZ_TAURI, 'capturas');
const REF_DESK = '/tmp/summa-nativo-ref/desk';

mkdirSync(path.join(BASE, 'home'), {recursive: true});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});

/** Localiza o zip do Electron 45.6.1 no cache do electron (pasta por hash). */
function zipDoElectron() {
  const cacheElectron = path.join(process.env.HOME || '', 'Library/Caches/electron');
  for (const pasta of readdirSync(cacheElectron, {withFileTypes: true})) {
    if (!pasta.isDirectory()) continue;
    for (const nome of readdirSync(path.join(cacheElectron, pasta.name))) {
      if (nome === 'electron-v45.6.1-darwin-arm64.zip') {
        return path.join(cacheElectron, pasta.name, nome);
      }
    }
  }
  return null;
}

const distElectron = path.join(BASE, 'electron-dist');
const binarioElectron = path.join(distElectron, 'Electron.app/Contents/MacOS/Electron');
if (!existsSync(binarioElectron)) {
  const zip = zipDoElectron();
  if (!zip) {
    console.error('zip do Electron 45.6.1 não encontrado em ~/Library/Caches/electron');
    process.exit(2);
  }
  mkdirSync(distElectron, {recursive: true});
  execFileSync('/usr/bin/ditto', ['-x', '-k', zip, distElectron], {stdio: 'inherit'});
  console.log(`Electron extraído de ${zip}`);
}

const COPIA_DESK = path.join(BASE, 'desk153');
if (!existsSync(path.join(COPIA_DESK, 'figure-preview.cjs'))) {
  execFileSync('/bin/cp', ['-R', REF_DESK, COPIA_DESK], {stdio: 'inherit'});
}
if (!existsSync(path.join(COPIA_DESK, 'node_modules/marked/lib/marked.esm.js'))) {
  execFileSync('npm', ['install', '--prefix', COPIA_DESK, '--ignore-scripts', '--no-audit', '--no-fund',
    /* Versões exatas provadas na captura (package.json fiel pede faixas;
       o par instalado aqui é o que desenhou as fotos de referência). */
    'marked@18.4.1', 'dompurify@3.5.1'], {stdio: 'inherit', env: {...process.env, HOME: path.join(BASE, 'home')}});
}

const harness = String.raw`
const {app, BrowserWindow} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const REF = ${JSON.stringify(path.join(BASE, 'desk153'))};
const CAPTURAS = ${JSON.stringify(CAPTURAS)};
const FONTE_PLOT = ['x: -2..2', 'funcao: x^2 - 1', 'titulo: Sonda fatia 11'].join('\n');
app.disableHardwareAcceleration();
app.setPath('userData', ${JSON.stringify(iso.userDataDir)});
/* Sem este ouvinte o Electron sai no primeiro fechamento de janela
   (o preview destrói a janela escondida entre temas) e as demais
   capturas nunca acontecem. */
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  const {createFigurePreview} = require(path.join(REF, 'figure-preview.cjs'));
  for (const tema of ['claro', 'escuro']) {
    /* Instância nova por tema: reusar a mesma derruba o segundo loadFile. */
    const {preview} = createFigurePreview({});
    const resultado = await preview({kind: 'plot', source: FONTE_PLOT, theme: tema, width: 560});
    await new Promise((r) => setTimeout(r, 600));
    const destino = path.join(CAPTURAS, 'casca-b11f11-figura-153-' + tema + '.png');
    fs.writeFileSync(destino, Buffer.from(resultado.screenshot.data, 'base64'));
    console.log('figura153 tema=' + tema + ' plots=' + resultado.plots + ' avisos=' + resultado.warnings.length +
      ' removidos=' + resultado.removed.length + ' -> ' + destino +
      ' (' + resultado.screenshot.width + 'x' + resultado.screenshot.height + ')');
  }
  // Diálogo: DOM e CSS da 1.5.3 abertos pelo showProposal fiel, com os
  // campos montados pelo renderReview fiel (o form estático é vazio; quem
  // constrói os campos é o núcleo Bend via review-dialog.mjs).
  const indice = fs.readFileSync(path.join(REF, 'index.html'), 'utf8');
  const comeco = indice.indexOf('<dialog id="review-dialog"');
  const fim = comeco >= 0 ? indice.indexOf('</dialog>', comeco) + '</dialog>'.length : -1;
  if (comeco < 0 || fim <= comeco) throw new Error('dialogo #review-dialog nao achado no index.html fiel');
  const dialogoHtml = indice.slice(comeco, fim);
  const locale = JSON.parse(fs.readFileSync(path.join(REF, 'src/locales/pt-BR.json'), 'utf8'));
  const buscarChave = (obj, chave) => obj[chave] ?? chave.split('.').reduce((acc, parte) => acc?.[parte], obj);
  const traducoes = {};
  for (const chave of ['review.proposal.lead', 'review.proposal.discard']) {
    const valor = buscarChave(locale, chave);
    if (typeof valor !== 'string') throw new Error('chave de locale ausente na 1.5.3: ' + chave);
    traducoes[chave] = valor;
  }
  const pagina = '<!doctype html><html lang="pt-BR" data-theme="light"><head><meta charset="utf-8">' +
    '<link rel="stylesheet" href="file://' + REF + '/style.css">' +
    '<link rel="stylesheet" href="file://' + REF + '/src/review-notebook.css">' +
    '<link rel="stylesheet" href="file://' + REF + '/src/desk-areas.css">' +
    '<link rel="stylesheet" href="file://' + REF + '/src/summa-qol.css">' +
    '<script>window.__respostas = []; window.__erroPagina = null;' +
    'window.addEventListener("error", (e) => { window.__erroPagina = String(e.message || e.error || "erro"); });</' + 'script></head><body>' + dialogoHtml +
    '<script type="module">' +
    'const TRADUCOES = ' + JSON.stringify(traducoes) + ';' +
    'const t = (k) => TRADUCOES[k] ?? k;' +
    'try {' +
    '  const ui = await import("file://' + REF + '/src/ui-text.mjs");' +
    '  await ui.uiTextReady;' +
    '  const mod = await import("file://' + REF + '/src/review-proposal.mjs");' +
    '  const dlg = await import("file://' + REF + '/src/review-dialog.mjs");' +
    '  const dialogo = document.querySelector("#review-dialog");' +
    '  const fill = ({item}) => dlg.renderReview(' +
    '    String(item?.question || ""), String(item?.attempt || ""), String(item?.difficulty || ""), "", "", () => {});' +
    '  mod.showProposal(dialogo, {id: "harness-f11", question: "Quanto é 7 × 8?", attempt: "", difficulty: ""}, {' +
    '    fill, respond: async (r) => { window.__respostas.push(r); }, t: ui.t });' +
    '  window.__dialogoAberto = dialogo.open;' +
    '} catch (erro) { window.__erroPagina = String(erro?.stack || erro); }' +
    '</' + 'script></body></html>';
  const paginaPath = path.join(${JSON.stringify(BASE)}, 'dialogo-153.html');
  fs.writeFileSync(paginaPath, pagina);
  for (const tema of ['claro', 'escuro']) {
    const janela = new BrowserWindow({width: 900, height: 700, show: false,
      webPreferences: {nodeIntegration: false, contextIsolation: true, sandbox: false}});
    await janela.loadFile(paginaPath);
    await janela.webContents.executeJavaScript(
      'document.documentElement.dataset.theme = ' + JSON.stringify(tema === 'escuro' ? 'dark' : 'light') + ';' +
      'window.__tema153 = ' + JSON.stringify(tema));
    await new Promise((r) => setTimeout(r, 900));
    const estado = await janela.webContents.executeJavaScript(
      '({aberto: window.__dialogoAberto === true && document.querySelector("#review-dialog").open,' +
      ' erro: window.__erroPagina, campos: document.querySelectorAll("#review-form input, #review-form textarea").length})');
    if (estado.erro) throw new Error('pagina do dialogo153 falhou: ' + estado.erro);
    const aberto = estado.aberto && estado.campos > 0;
    const imagem = await janela.webContents.capturePage();
    const destino = path.join(CAPTURAS, 'casca-b11f11-revisao-153-' + tema + '.png');
    fs.writeFileSync(destino, imagem.toPNG());
    console.log('dialogo153 tema=' + tema + ' aberto=' + aberto + ' -> ' + destino);
    janela.destroy();
  }
  app.quit();
}).catch((erro) => { console.error('ARNEZ harness153:', erro); app.exit(3); });
`;
const caminhoHarness = path.join(BASE, 'harness.cjs');
writeFileSync(caminhoHarness, harness);
const ambienteHarness = ambienteIsolado(iso, {});
executarAppIsoladoSincrono(iso, binarioElectron, [...argumentosElectronIsolados(iso), caminhoHarness], {env: ambienteHarness, stdio: 'inherit'});
console.log('harness 1.5.3 encerrado; pasta isolada em', BASE);
