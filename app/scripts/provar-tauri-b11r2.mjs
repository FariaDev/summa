// @ts-check
/* B.11 R2 — lado porte (WKWebView real): boot da casca na matéria
   sintética com a MESMA semente do lado 1.5.3 (duas sessões em
   `estudo/tutor-sessoes.json`, rótulo favorito+assunto em
   `estudo/chat-library.json`, bounds 1191×763 = 2382×1526 px @2x),
   cliques reais por gestos.swift no título da sessão e no item
   "Organizar sessões" do popover, e foto do diálogo nos dois temas.
   As frações dos cliques são calibráveis por env (a foto do popover,
   `<tema>-biblioteca-pop.png`, fica para calibrar a segunda).
   Uso: node scripts/provar-tauri-b11r2.mjs <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {presetB11r2Porte} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11r2-prova';
const BASE = path.join(BASE_PROVA, `tauri-${tema}`);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11r2');
const APP_NOVO = path.join(BASE, 'SummaTauriB11R2.app');
const BUNDLE = process.env.SUMMA_B11R2_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const runtime = path.join(BASE, 'casca');
const iso = criarBaseIsolada('provar-tauri-b11r2');
/* Os mesmos carimbos e textos do lado 1.5.3. */
const T1 = 1780000000000;
const T2 = 1780086400000;
const FRAC_TITULO = [process.env.SUMMA_R2_TITULO_X || '0.74', process.env.SUMMA_R2_TITULO_Y || '0.13'];
const FRAC_BIB = [process.env.SUMMA_R2_BIB_X || '0.36', process.env.SUMMA_R2_BIB_Y || '0.44'];

/** Caminho do fake do OpenCode do repositório. */
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}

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
  /* Ativa o app antes da foto — com a janela oculta o WKWebView não
     pinta e o screencapture sai preto (padrão f19). */
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]).catch(() => null);
  await esperar(800);
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

/** @param {number} pid @param {string[]} gestos uma leva do gestos.swift */
async function gestos(pid, ...args) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...args], {timeout: 60000});
}

/** O desk.log do runtime isolado (linhas SUMMA_CASCA do shim). */
function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build antes)`);
rmSync(APP_NOVO, {recursive: true, force: true});
cpSync(BUNDLE, APP_NOVO, {recursive: true});
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
presetB11r2Porte({runtime, tema, opencodePath: ambiente_fake_path(), instanteMs: T1, instante2Ms: T2});
const homeIso = path.join(BASE, 'home');
rmSync(homeIso, {recursive: true, force: true});
mkdirSync(homeIso, {recursive: true});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
conferirSementeSintetica(runtime, 'Estudo (B.1)');
const filho = lancarAppIsolado(iso, BIN, [], {
  env: ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: ambiente_fake_path(),
  }),
  stdio: ['ignore', 'pipe', 'pipe'],
});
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

  const limiteBoot = Date.now() + 90000;
  let boot = false;
  while (Date.now() < limiteBoot && !boot) {
    boot = /REAL desk\.connect/.test(`${lerDeskLog()}\n${log.join('')}`);
    if (!boot) await esperar(400);
  }
  console.log(`boot do tutor real: ${boot ? 'sim' : 'NÃO (timeout)'}`);
  if (!boot) throw new Error('connect do tutor boot não logou');
  await esperar(4000);

  /* Clique real no título da sessão (abre o popover de sessões)… */
  await gestos(filho.pid, 'click', FRAC_TITULO[0], FRAC_TITULO[1], 'wait', '1500');
  await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-biblioteca-pop.png`));
  /* …e clique real no item "Organizar sessões" do popover. */
  await gestos(filho.pid, 'click', FRAC_BIB[0], FRAC_BIB[1], 'wait', '2500');
  const limiteLista = Date.now() + 30000;
  let listou = false;
  while (Date.now() < limiteLista && !listou) {
    listou = /REAL desk\.libraryChats/.test(`${lerDeskLog()}\n${log.join('')}`);
    if (!listou) await esperar(400);
  }
  console.log(`libraryChats real logado: ${listou ? 'sim' : 'NÃO (timeout)'}`);
  await esperar(1500);
  /* Tira o cursor de cima das fileiras: sem isso a primeira fileira sai
     sombreada de hover, estado que o lado fiel não tem na foto. */
  await gestos(filho.pid, 'moveabs', '0.5', '0.97', 'wait', '400');
  await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-biblioteca.png`));
} finally {
  await derrubar();
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /libraryChats|libraryChat|desk\.connect|conversations/.test(l));
  const destinoLog = path.join(CAPTURAS, `tauri-${tema}-biblioteca.log`);
  writeFileSync(destinoLog, `${linhas.join('\n')}\n`);
  console.log(`--- linhas biblioteca (${linhas.length}) em ${destinoLog} ---`);
  for (const linha of linhas) console.log(linha);
}
