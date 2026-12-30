// @ts-check
/* B.11 fatia 19 — lado porte (WKWebView real): boot da casca direto
   na aba Livre (SUMMA_NATIVO_CASCA_LIVRE=1) e captura nos dois temas.
   Bundle copiado para base própria em /tmp; HOME/runtime isolados.
   Uso: node scripts/provar-tauri-b11f19.mjs <claro|escuro> */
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
const BASE_PROVA = '/tmp/summa-b11f19-prova';
const BASE = path.join(BASE_PROVA, `tauri-${tema}`);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f19');
const APP_NOVO = path.join(BASE, 'SummaTauriB11F19.app');
const BUNDLE = process.env.SUMMA_B11F19_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const runtime = path.join(BASE, 'casca');
const iso = criarBaseIsolada('provar-tauri-b11f19');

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
  /* Fatia curta: ativa o app antes da foto — com a janela oculta o
     WKWebView não pinta e o screencapture sai preto. */
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]).catch(() => null);
  await esperar(800);
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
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
rmSync(runtime, {recursive: true, force: true});
mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
const PASTA_CURSO = path.join(runtime, 'curso-b1');
mkdirSync(path.join(PASTA_CURSO, 'material'), {recursive: true});
writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
  vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
  opencodePath: '', courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: PASTA_CURSO, color: '#graphite'}],
  hiddenCourses: [],
})}\n`);
writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
  theme: tema === 'escuro' ? 'dark' : 'light',
  chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
  /* Fatia curta (Nº3): mesmos bounds do lado fiel (1191×763 lógicos);
     a semente antiga de limites 1600×1020 nascia cortada pela tela. */
  bounds: {x: 69, y: 49, width: 1191, height: 763},
})}\n`);

const homeIso = path.join(BASE, 'home');
rmSync(homeIso, {recursive: true, force: true});
mkdirSync(homeIso, {recursive: true});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
conferirSementeSintetica(runtime, 'Cálculo ILucas');
const filho = lancarAppIsolado(iso, BIN, [], {
  env: ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_LIVRE: '1',
    SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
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
  let bootLivre = false;
  while (Date.now() < limiteBoot && !bootLivre) {
    bootLivre = /REAL desk\.livre\.boot/.test(`${lerDeskLog()}\n${log.join('')}`);
    if (!bootLivre) await esperar(400);
  }
  console.log(`boot livre real: ${bootLivre ? 'sim' : 'NÃO (timeout)'}`);
  if (!bootLivre) throw new Error('boot da aba Livre não logou');
  /* Fatia curta: 2,5 s fotografaram a janela preta (WKWebView ainda sem
     primeira pintura em arranque a frio); 7 s de assentamento. */
  await esperar(7000);

  await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-livre.png`));
} finally {
  await derrubar();
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /livre\.boot|SUMMA_CASCA REAL desk\.livre\./.test(l));
  const destinoLog = path.join(CAPTURAS, `tauri-${tema}-livre.log`);
  writeFileSync(destinoLog, `${linhas.join('\n')}\n`);
  console.log(`--- linhas livre (${linhas.length}) em ${destinoLog} ---`);
  for (const linha of linhas) console.log(linha);
}
