// @ts-check
/* B.11 fatia 12 (porte): prova GUI do runtime de peças (DECISÃO nº 7).
   Sobe o bundle com SUMMA_NATIVO_LADO_PROVA=peca12 (HOME/casca isolados,
   fake do repo); a sonda publica a peça sintética pela rota real
   `piece-publish` do executor e abre o documento gravado em tela cheia —
   a mesma superfície que o card do chat embute. Este script fotografa só
   a janela ao marco `sondaF12`.
   Uso: node scripts/provar-tauri-b11f12.mjs <claro|escuro> */
import {spawn, execFile, execFileSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f12-prova');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f12');
const APP_NOVO = path.join(BASE, 'SummaTauriB11F12.app');
const BUNDLE = path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const TEMPLATE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f8-prova/casca-lado-claro');

if (!existsSync(path.join(BUNDLE, 'Contents/MacOS/summa-nativo-tauri'))) {
  throw new Error(`bundle ausente: ${BUNDLE} (tauri build --bundles app antes)`);
}
if (!existsSync(TEMPLATE)) throw new Error(`semente modelo ausente: ${TEMPLATE}`);

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {number} pid @param {string} destino @returns {Promise<void>} */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const swift = path.join(RAIZ_PORT, 'scripts', 'janela.swift');
  const {stdout} = await execFileP('swift', [swift, String(pid)]);
  const idJanela = Number(String(stdout).trim().split(/\s+/)[0]);
  if (!Number.isInteger(idJanela) || idJanela <= 0) throw new Error(`janela não achada para pid ${pid}: ${stdout}`);
  await execFileP('screencapture', ['-l', String(idJanela), '-o', destino]);
}

rmSync(APP_NOVO, {recursive: true, force: true});
mkdirSync(BASE, {recursive: true});
execFileSync('ditto', [BUNDLE, APP_NOVO]);

const runtime = path.join(BASE, `casca-peca12-${tema}`);
const iso = criarBaseIsolada('provar-tauri-b11f12');
rmSync(runtime, {recursive: true, force: true});
cpSync(TEMPLATE, runtime, {recursive: true});
rmSync(path.join(runtime, 'desk.log'), {force: true});
{
  const caminhoEstado = path.join(runtime, 'estado.json');
  const estado = JSON.parse(readFileSync(caminhoEstado, 'utf8'));
  estado.theme = tema === 'escuro' ? 'dark' : 'light';
  writeFileSync(caminhoEstado, `${JSON.stringify(estado)}\n`);
}

const homeIso = path.join(BASE, `home-peca12-${tema}`);
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_LADO_PROVA: 'peca12',
  SUMMA_NATIVO_FAKE_OPENCODE: process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs'),
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
});
mkdirSync(homeIso, {recursive: true});
mkdirSync(ambiente.TMPDIR, {recursive: true});
conferirSementeSintetica(runtime, 'Cálculo ILucas');
const filho = lancarAppIsolado(iso, BIN, [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
/* Sem drenar os pipes o buffer do SO enche e o app bloqueia na escrita. */
filho.stderr.on('data', () => {});
filho.stdout.on('data', () => {});
const caminhoLog = path.join(runtime, 'desk.log');

/** @param {string} trecho @param {number} limiteMs @returns {Promise<boolean>} */
async function esperarMarco(trecho, limiteMs = 240000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    try {
      if (readFileSync(caminhoLog, 'utf8').includes(trecho)) return true;
    } catch { /* desk.log ainda não existe */ }
    await esperar(400);
  }
  return false;
}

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
  console.log(`subiu pid=${filho.pid} tema=${tema}`);
  /* A entrada da sonda (B.11 fatia 5) tem corrida de boot conhecida: se o
     invoke inicial perder, a sonda não roda nesta subida — o script
     derruba e sobe de novo (a semente é restaurada a cada subida). */
  let marco = false;
  for (let tentativa = 0; tentativa < 6 && !marco; tentativa++) {
    marco = await esperarMarco('documento da peça em tela cheia', 60000);
    console.log(`tentativa ${tentativa + 1}: marco=${marco}`);
    if (!marco) {
      await derrubar();
      const deNovo = lancarAppIsolado(iso, BIN, [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
      deNovo.stderr.on('data', () => {});
      deNovo.stdout.on('data', () => {});
      filho.pid = deNovo.pid;
      // troca o manipulo sem perder o derrubar(): reinicia o processo filho
      filho.kill = deNovo.kill.bind(deNovo);
      filho.exitCode = null;
      filho.signalCode = null;
      console.log(`subiu de novo pid=${deNovo.pid} tema=${tema}`);
    }
  }
  await esperar(800);
  if (marco) {
    const destino = path.join(CAPTURAS, `casca-b11f12-peca-${tema}.png`);
    await fotografarJanela(filho.pid, destino);
    console.log(`foto: ${destino}`);
  } else {
    try { console.log(readFileSync(caminhoLog, 'utf8').slice(-3000)); } catch { /* sem log */ }
  }
} finally {
  await derrubar();
}
