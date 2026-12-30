// @ts-check
/* Provas da casca Tauri na Etapa B.9 (boot/casca final): sobe o bundle
   copiado com envs de prova isoladas (cópia da pasta virgem completa da
   B.6), fotografa (janela.swift + screencapture) e dirige por gestos reais
   (gestos.swift). Uso: node scripts/provar-tauri-b9.mjs <cenario> [tema]
   Cenários:
   - novidades <claro|escuro>: estado com releaseNotesSeen antigo → modal.
   - menu: janela aberta e parada (o menu é aberto por gestos de fora).
   - janela: limites guardados semeados → geometria de abertura no log.
   - bandeja: pending.json semeado → anexos da bandeja após reinício.
   - foco: sequência de Tab fotografada (acessibilidade por teclado).
   - paleta: ⌘K abre a paleta (accelerator do menu nativo).
   - drop: janela aberta e parada para o arrastar real de fora.
   - log: Configurações → Sobre → Ver o log (desk-legivel.log em disco). */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const cenario = process.argv[2] || 'novidades';
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const CASA = process.env.HOME || '';
const BASE = path.join(CASA, 'Library/Caches/summa-nativo/casca-b9-prova');
const BINARIO = path.join(BASE, 'SummaTauriB9.app/Contents/MacOS/summa-nativo-tauri');
const SAIDA = BASE;
const iso = criarBaseIsolada('provar-tauri-b9');
if (!existsSync(BINARIO)) throw new Error(`binário B.9 ausente: ${BINARIO} (copie o provado pelo caminho exato summa-nativo-tauri)`);

const DIR_ORIGEM = path.join(CASA, 'Library/Caches/summa-nativo/casca-b6-prova/virgem');

/** @param {string} rotulo @returns {string} a pasta de prova deste cenário */
function prepararCaso(rotulo) {
  const dir = path.join(BASE, `caso-${rotulo}`);
  rmSync(dir, {recursive: true, force: true});
  mkdirSync(dir, {recursive: true});
  if (existsSync(path.join(DIR_ORIGEM, 'estado.json'))) {
    cpSync(DIR_ORIGEM, dir, {recursive: true});
  }
  return dir;
}

/** @param {string} dir @param {Record<string, unknown>} patch */
function remendarEstado(dir, patch) {
  const caminho = path.join(dir, 'estado.json');
  const atual = existsSync(caminho) ? JSON.parse(readFileSync(caminho, 'utf8')) : {};
  writeFileSync(caminho, `${JSON.stringify({...atual, ...patch}, null, 2)}\n`);
}

/**
 * @param {number} pid @returns {Promise<string>} "id x,y,w,h"
 */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const texto = String(saida).trim();
      if (!texto) return reject(new Error(`janela.swift: nenhuma janela do pid ${pid}`));
      resolve(texto);
    });
  });
}

/**
 * @param {number} pid @param {string} destino @returns {Promise<void>}
 */
async function fotografar(pid, destino) {
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destino], (erro) => (erro ? reject(erro) : resolve()));
  });
  console.log(`foto: ${destino}`);
}

/**
 * @param {number} pid @param {string[]} gestos @returns {Promise<void>}
 */
function gestos(pid, ...operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'gestos.swift'), String(pid), ...operacoes], (erro, _saida, stderr) => {
      if (erro) reject(new Error(`gestos falhou: ${stderr}`));
      else resolve();
    });
  });
}

/** @param {number} ms @returns {Promise<void>} */
function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * @param {Record<string, string>} extras
 * @returns {Promise<{filho: import('node:child_process').ChildProcess, dir: string}>}
 */
async function subir(extras) {
  const dir = extras.SUMMA_NATIVO_CASCA_DIR || prepararCaso('padrao');
  mkdirSync(dir, {recursive: true});
  conferirSementeSintetica(dir, 'releaseNotesSeen');
const filho = lancarAppIsolado(iso, BINARIO, [], {
    env: ambienteIsolado(iso, {SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: dir, ...extras}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stderr.on('data', (pedaco) => process.stderr.write(`[casca] ${pedaco}`));
  if (!filho.pid) throw new Error('binário da casca sem pid');
  const limite = Date.now() + 45000;
  for (;;) {
    try {
      const geo = await geometriaJanela(filho.pid).catch(() => '');
      if (geo) break;
    } catch { /* janela ainda não abriu */ }
    if (Date.now() > limite) throw new Error('janela da casca não apareceu em 45 s');
    await esperar(500);
  }
  await esperar(3500);
  return {filho, dir};
}

/** @param {import('node:child_process').ChildProcess} filho */
async function derrubar(filho) {
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  await esperar(400);
}

/** @param {string | undefined} bruto @returns {'claro' | 'escuro'} */
function temaDe(bruto) {
  return bruto === 'escuro' ? 'escuro' : 'claro';
}

if (cenario === 'novidades') {
  const tema = temaDe(process.argv[3]);
  const dir = prepararCaso(`novidades-${tema}`);
  remendarEstado(dir, {releaseNotesSeen: '1.4.0', theme: tema === 'escuro' ? 'dark' : 'light'});
  const {filho} = await subir({SUMMA_NATIVO_CASCA_DIR: dir, SUMMA_NATIVO_TEMA: tema});
  try {
    await fotografar(filho.pid, path.join(SAIDA, `tauri-b9-novidades-${tema}.png`));
  } finally { await derrubar(filho); }
} else if (cenario === 'menu') {
  const dir = prepararCaso('menu');
  remendarEstado(dir, {releaseNotesSeen: '1.5.3'});
  const {filho} = await subir({SUMMA_NATIVO_CASCA_DIR: dir, SUMMA_NATIVO_TEMA: 'claro'});
  // Parada: o orquestrador abre o menu por gestos reais e fotografa a tela.
  writeFileSync(path.join(BASE, 'menu-pronto-tauri.txt'), String(filho.pid));
  console.log(`pronta para o menu (pid ${filho.pid}); aguardando 240 s`);
  await esperar(240000);
  await derrubar(filho);
} else if (cenario === 'janela') {
  const dir = prepararCaso('janela');
  remendarEstado(dir, {releaseNotesSeen: '1.5.3'});
  writeFileSync(path.join(dir, 'janela-limites.json'), `${JSON.stringify({x: 100, y: 60, width: 1000, height: 650})}\n`);
  const {filho} = await subir({SUMMA_NATIVO_CASCA_DIR: dir, SUMMA_NATIVO_TEMA: 'claro'});
  try {
    console.log(`geometria: ${await geometriaJanela(filho.pid)}`);
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b9-janela.png'));
  } finally { await derrubar(filho); }
} else if (cenario === 'bandeja') {
  const dir = prepararCaso('bandeja');
  remendarEstado(dir, {releaseNotesSeen: '1.5.3', session: 'sessao-b7'});
  const imagem = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  writeFileSync(path.join(dir, 'pending.json'), `${JSON.stringify({
    'sessao-b7': {
      items: [], held: false,
      attachments: [{dataUrl: imagem, mimeType: 'image/png', name: 'captura-b9.png'}],
      pdfs: [{path: '/tmp/Apostila-b9.pdf', name: 'Apostila-b9.pdf', pages: 3}],
      notebooks: [],
    },
  })}\n`);
  const {filho} = await subir({SUMMA_NATIVO_CASCA_DIR: dir, SUMMA_NATIVO_TEMA: 'claro'});
  try {
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b9-bandeja.png'));
    console.log(`pending em disco: ${readFileSync(path.join(dir, 'pending.json'), 'utf8').slice(0, 300)}`);
  } finally { await derrubar(filho); }
} else if (cenario === 'foco') {
  const dir = prepararCaso('foco');
  remendarEstado(dir, {releaseNotesSeen: '1.5.3'});
  const {filho} = await subir({SUMMA_NATIVO_CASCA_DIR: dir, SUMMA_NATIVO_TEMA: 'claro'});
  try {
    for (let passo = 1; passo <= 4; passo++) {
      await gestos(filho.pid, 'key', 'tab', 'wait', '700');
      await fotografar(filho.pid, path.join(SAIDA, `tauri-b9-foco-${passo}.png`));
    }
  } finally { await derrubar(filho); }
} else if (cenario === 'paleta') {
  const dir = prepararCaso('paleta');
  remendarEstado(dir, {releaseNotesSeen: '1.5.3'});
  const {filho} = await subir({SUMMA_NATIVO_CASCA_DIR: dir, SUMMA_NATIVO_TEMA: 'claro'});
  try {
    await gestos(filho.pid, 'cmd', '40', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b9-paleta.png'));
  } finally { await derrubar(filho); }
} else if (cenario === 'drop') {
  const dir = prepararCaso('drop');
  remendarEstado(dir, {releaseNotesSeen: '1.5.3'});
  const {filho} = await subir({SUMMA_NATIVO_CASCA_DIR: dir, SUMMA_NATIVO_TEMA: 'claro'});
  writeFileSync(path.join(BASE, 'drop-pronto-tauri.txt'), String(filho.pid));
  console.log(`pronta para o drop (pid ${filho.pid}, dir ${dir}); aguardando 300 s`);
  await esperar(300000);
  await derrubar(filho);
} else if (cenario === 'log') {
  const dir = prepararCaso('log');
  remendarEstado(dir, {releaseNotesSeen: '1.5.3'});
  const {filho} = await subir({
    SUMMA_NATIVO_CASCA_DIR: dir, SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_CASCA_LOG_SEM_ABRIR: '1',
  });
  try {
    await gestos(filho.pid, 'cmd', '43', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b9-log-01-config.png'));
    // A aba Sobre e o botão «Ver o log» são clicados pelo orquestrador a
    // partir desta foto (coordenadas medidas nela).
    console.log(`legivel existe? ${existsSync(path.join(dir, 'desk-legivel.log'))}`);
  } finally { await derrubar(filho); }
} else {
  throw new Error(`cenário desconhecido: ${cenario}`);
}
