// @ts-check
/* B.11 fatia 14 — lado porte (WKWebView real): o atalho ⌘⇧G (CGEvent
   real via gestos.swift cmdshift) e o item de menu "Conferir GeoGebra"
   (clique real no menu nativo via System Events) no modo OFFLINE
   (mesa-ggb://), com a figura A/B/reta dos comandos de prova. A sonda
   do shim (SUMMA_NATIVO_LADO_PROVA=ggb) abre a aba, espera os objetos
   e lê os marcos; este script dispara os gestos externos entre um
   marco e outro e fotografa a janela. Bundle copiado para base
   própria em /tmp; HOME/runtime isolados; pack de
   /tmp/summa-b11f14-prova/pack938 (sha conferido). Uso:
   node scripts/provar-tauri-b11f14.mjs <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11f14-prova';
const BASE = path.join(BASE_PROVA, `tauri-${tema}`);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f14');
const APP_NOVO = path.join(BASE, 'SummaTauriB11F14.app');
// Fatia 14B: SUMMA_B11F14_BUNDLE aponta para a cópia salva do bundle
// recém-construído — o target é compartilhado e outros agentes
// reconstruem por cima entre o build e a prova (medido nesta sessão).
const BUNDLE = process.env.SUMMA_B11F14_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const PACK = path.join(BASE_PROVA, 'pack938');

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {number} pid @returns {Promise<string>} */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const texto = String(saida).trim();
      if (!texto) return reject(new Error(`janela.swift: nenhuma janela do pid ${pid}`));
      resolve(texto);
    });
  });
}

/** @param {number} pid @param {string} destino */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build antes)`);
if (!existsSync(path.join(PACK, 'pack.json'))) throw new Error(`pack ausente: ${PACK}`);
rmSync(APP_NOVO, {recursive: true, force: true});
cpSync(BUNDLE, APP_NOVO, {recursive: true});
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});

const runtime = path.join(BASE, 'casca');
const iso = criarBaseIsolada('provar-tauri-b11f14');
rmSync(runtime, {recursive: true, force: true});
mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
const PASTA_CURSO = path.join(runtime, 'curso-b1');
mkdirSync(path.join(PASTA_CURSO, 'material'), {recursive: true});
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}
writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
  vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
  opencodePath: ambiente_fake_path(),
  courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: PASTA_CURSO, color: '#graphite'}],
  hiddenCourses: [],
})}\n`);
writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
  theme: tema === 'escuro' ? 'dark' : 'light',
  chatWidth: 390, pdfSplit: 0.5,
  passivityNotice: true,
  releaseNotesSeen: '1.5.3',
})}\n`);
writeFileSync(path.join(runtime, 'janela-limites.json'), `${JSON.stringify({x: 120, y: 40, width: 1600, height: 1020})}\n`);

const homeIso = path.join(BASE, 'home');
rmSync(homeIso, {recursive: true, force: true});
mkdirSync(homeIso, {recursive: true});
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_LADO_PROVA: 'ggb',
  SUMMA_NATIVO_FAKE_OPENCODE: ambiente_fake_path(),
  SUMMA_NATIVO_GGB_PACK: PACK,
  SUMMA_NATIVO_GGB_COMANDO: 'A=(1, 2);B=(4, 1);Line(A, B)',
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
});
mkdirSync(ambiente.TMPDIR, {recursive: true});
conferirSementeSintetica(runtime, 'Cálculo ILucas');
const filho = lancarAppIsolado(iso, BIN, [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** @returns {Promise<void>} */
async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
}

/** O desk.log do runtime isolado (linhas SUMMA_CASCA do shim). */
function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/** Espera um marco da sonda no log combinado (desk.log + stdout). */
async function esperarMarco(padrao, limiteMs = 90000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    if (padrao.test(`${lerDeskLog()}\n${log.join('')}`)) return true;
    await esperar(400);
  }
  return false;
}

/* Coordenadas do menu nativo medidas nesta máquina (barra do SO,
   retina 2x, foto em capturas-prova-b11f14): título "Estudar" e o item
   "Conferir GeoGebra" logo abaixo, segundo item do submenu. O clique
   vai por CGEvent (o osascript não tem autorização de acessibilidade
   para o node aqui — medido: "Not authorized to send Apple events"). */
const MENU_ESTUDAR = {x: 292, y: 12};
const MENU_ITEM_GGB = {x: 365, y: 74};

/** Clica Estudar > Conferir GeoGebra na barra de menus do SO (coords reais). */
async function clicarItemDeMenu(pid) {
  const gestos = path.join(RAIZ_SCRIPTS, 'gestos.swift');
  await execFileP('swift', [gestos, String(pid), 'clickabs', String(MENU_ESTUDAR.x), String(MENU_ESTUDAR.y)], {timeout: 30000});
  await esperar(700);
  const fotoMenu = path.join(CAPTURAS, `tauri-${tema}-menu.png`);
  try {
    await execFileP('screencapture', ['-x', '-o', `-R${MENU_ESTUDAR.x - 10},28,420,240`, fotoMenu]);
  } catch { /* evidência opcional */ }
  await execFileP('swift', [gestos, String(pid), 'clickabs', String(MENU_ITEM_GGB.x), String(MENU_ITEM_GGB.y)], {timeout: 30000});
  return `cliques em Estudar (${MENU_ESTUDAR.x},${MENU_ESTUDAR.y}) e no item (${MENU_ITEM_GGB.x},${MENU_ITEM_GGB.y}); foto ${fotoMenu}`;
}

/* Desfechos ≠ ok viram exit 1 (revisão Shim 2.1): atalho/menu quebrados
   não podem fechar 0 como prova verde. */
const falhas = [];
try {
  const limiteJanela = Date.now() + 45000;
  let geo = '';
  for (;;) {
    geo = await geometriaJanela(filho.pid).catch(() => '');
    if (geo) break;
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu; log: ${log.join('').slice(-600)}`);
    await esperar(500);
  }
  console.log(`janela: ${geo}`);
  await esperar(2000);

  const pronta = await esperarMarco(/pronta-atalho/, 120000);
  console.log(`sonda pronta para o atalho: ${pronta ? 'sim' : 'NÃO (timeout)'}`);
  if (!pronta) throw new Error('a aba GeoGebra offline não ficou pronta');

  // Gesto 1: ⌘⇧G real (CGEvent) com a janela ativa — o accelerator do
  // menu nativo é o produtor, como no Electron.
  const gesto = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(filho.pid), 'cmdshift', '5'], {timeout: 60000});
  console.log(`gesto cmdshift 5: ${String(gesto.stdout || gesto.stderr || '').trim().split('\n')[0]}`);
  const atalhoOk = await esperarMarco(/atalho-ok/, 60000);
  console.log(`atalho ⌘⇧G gerou a captura: ${atalhoOk ? 'sim' : 'NÃO'}`);
  if (!atalhoOk) falhas.push('atalho ⌘⇧G sem captura (atalho-ok ausente)');
  // Fatia 14B: foto própria do gesto do atalho (1 bolha), logo após o marco.
  if (atalhoOk) {
    await esperar(1200);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-janela-atalho.png`));
  }

  // Gesto 2: o clique real no item de menu Estudar > Conferir GeoGebra.
  const prontaMenu = await esperarMarco(/pronta-menu/, 60000);
  console.log(`sonda pronta para o menu: ${prontaMenu ? 'sim' : 'NÃO'}`);
  if (!prontaMenu) falhas.push('sonda não pronta para o menu (pronta-menu ausente)');
  if (prontaMenu) {
    let cliqueMenu = '';
    try {
      cliqueMenu = await clicarItemDeMenu(filho.pid);
    } catch (erro) {
      cliqueMenu = `erro: ${erro instanceof Error ? erro.message : String(erro)}`;
    }
    console.log(`clique no item de menu: ${cliqueMenu || '<sem saída>'}`);
    const menuOk = await esperarMarco(/menu-ok/, 60000);
    console.log(`item de menu gerou a captura: ${menuOk ? 'sim' : 'NÃO'}`);
    if (!menuOk) falhas.push('item de menu sem captura (menu-ok ausente)');
  }
  await esperarMarco(/sondaGgb14.+fim/, 30000);
  await esperar(1500);
  // Fatia 14B: foto própria do gesto do menu (estado pós-clique). A
  // -janela.png da fatia 14 fica intacta no repositório.
  await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-janela-menu.png`));
  // Fatia 14B: salva os PNGs das bolhas gravados pela sonda no runtime
  // isolado (sonda-b11f14b-<gesto>.kept.json) como arquivos por gesto.
  for (const rotulo of ['atalho', 'menu']) {
    const origem = path.join(runtime, 'ggb-kept', `sonda-b11f14b-${rotulo}.kept.json`);
    try {
      const itens = JSON.parse(readFileSync(origem, 'utf8'));
      const b64 = itens[0]?.b64;
      if (typeof b64 !== 'string' || !b64) throw new Error('sem b64 no primeiro item');
      const destino = path.join(CAPTURAS, `tauri-${tema}-${rotulo}.png`);
      writeFileSync(destino, Buffer.from(b64, 'base64'));
      console.log(`png-sonda ${rotulo}: ${destino} bytes=${Buffer.byteLength(b64, 'base64')}`);
    } catch (erro) {
      console.log(`png-sonda ${rotulo} FALHOU: ${erro instanceof Error ? erro.message : String(erro)} (origem ${origem})`);
      falhas.push(`png-sonda ${rotulo} falhou`);
    }
  }
} finally {
  await derrubar();
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /sondaGgb14|ggbShot|casca-menu|ggbPronto|ggbComando/i.test(l));
  console.log(`--- log filtrado (${linhas.length} linhas) ---`);
  for (const linha of linhas.slice(-40)) console.log(linha);
}
if (falhas.length) {
  console.log(`FALHOU (${falhas.length}): ${falhas.join('; ')}`);
  process.exit(1);
}
