// @ts-check
/* B.11 capturas-followup — lado porte (WKWebView real): sonda da casca
   (SUMMA_NATIVO_LADO_PROVA=fimpar|notapar|notaguard|histpar) conduz o
   estado real (cliques reais nos elementos do renderer) e este roteiro
   espera o marcador no desk.log, tira o cursor do caminho e fotografa
   só a janela (screencapture -l, 2382×1526 @2x). Sementes sintéticas
   nos formatos que o porte lê (tutor-sessoes/cards/fake-seed).
   Uso: node scripts/provar-tauri-b11follow.mjs <fimpar|notapar|notaguard|histpar> <claro|escuro> <foto.png> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {presetB11followPorte} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const [modo, temaArg, foto] = process.argv.slice(2);
const tema = temaArg === 'escuro' ? 'escuro' : 'claro';
if (!['fimpar', 'notapar', 'notaguard', 'histpar'].includes(modo || '') || !foto) {
  throw new Error(`uso: provar-tauri-b11follow.mjs <fimpar|notapar|notaguard|histpar> <claro|escuro> <foto.png>; recebido modo=${modo}`);
}
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11follow-prova';
const BASE = path.join(BASE_PROVA, `tauri-${modo}-${tema}`);
const APP_NOVO = path.join(BASE, 'SummaTauriB11Follow.app');
const BUNDLE = process.env.SUMMA_B11FOLLOW_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const runtime = path.join(BASE, 'casca');
const iso = criarBaseIsolada('provar-tauri-b11follow');
const T1 = 1780000000000;
const MARCADOR = {
  fimpar: 'fimpar-dialog-aberto',
  notapar: 'notapar-pendente',
  notaguard: 'notaguard-salvo=sim',
  histpar: 'histpar-img-ok=sim',
}[modo];

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* CRC32 mínimo para montar o PNG sintético sem dependência (mesmo desenho do lado fiel). */
const TABELA_CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
/** @param {Buffer} buf @returns {number} */
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABELA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** @param {string} tipo @param {Buffer} dados @returns {Buffer} */
function chunkPng(tipo, dados) {
  const tipoBuf = Buffer.from(tipo, 'ascii');
  const cab = Buffer.alloc(4);
  cab.writeUInt32BE(dados.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tipoBuf, dados])), 0);
  return Buffer.concat([cab, tipoBuf, dados, crc]);
}
/** PNG sintético 640×360 idêntico ao do lado fiel. */
function gerarPngSintetico() {
  const W = 640, H = 360;
  const linhas = [];
  for (let y = 0; y < H; y += 1) {
    const linha = Buffer.alloc(1 + W * 3);
    linha[0] = 0;
    for (let x = 0; x < W; x += 1) {
      let r = 24 + Math.floor((x / W) * 40);
      let g = 110 + Math.floor((y / H) * 70);
      let b = 150;
      const dx = x - 200, dy = y - 150;
      if (dx * dx + dy * dy < 90 * 90) { r = 232; g = 122; b = 38; }
      if (y >= 292 && y <= 324 && x >= 40 && x < 600 && Math.floor((x - 40) / 56) % 2 === 0) { r = 245; g = 240; b = 220; }
      if (x < 4 || y < 4 || x >= W - 4 || y >= H - 4) { r = 18; g = 30; b = 44; }
      const o = 1 + x * 3;
      linha[o] = r; linha[o + 1] = g; linha[o + 2] = b;
    }
    linhas.push(linha);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunkPng('IHDR', ihdr),
    chunkPng('IDAT', deflateSync(Buffer.concat(linhas))),
    chunkPng('IEND', Buffer.alloc(0)),
  ]);
}

/** O caminho do fake do OpenCode do repositório. */
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}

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

/** @param {number} pid @param {string} destino @param {string[]} linhas */
async function fotografarJanela(pid, destino, linhas) {
  mkdirSync(path.dirname(destino), {recursive: true});
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]).catch(() => null);
  await esperar(800);
  const geo = await geometriaJanela(pid);
  const [wid] = geo.split(/\s+/);
  linhas.push(`janela: ${geo}`);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  const dims = await execFileP('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino]);
  const m = String(dims.stdout).match(/pixelWidth:\s*(\d+)[\s\S]*pixelHeight:\s*(\d+)/);
  const w = Number(m?.[1]), h = Number(m?.[2]);
  linhas.push(`foto ${destino}: ${w}x${h}`);
  console.log(`foto-janela: ${destino} ${w}x${h}`);
  if (w !== 2382 || h !== 1526) throw new Error(`foto fora do tamanho do par (2382x1526): ${w}x${h} em ${destino}`);
}

/** @param {number} pid @param {string[]} gestos uma leva do gestos.swift */
async function gestos(pid, ...args) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...args], {timeout: 60000});
}

if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (build assinado antes)`);
rmSync(APP_NOVO, {recursive: true, force: true});
cpSync(BUNDLE, APP_NOVO, {recursive: true});
mkdirSync(BASE, {recursive: true});
const {caminhoSeed, pastaCurso: PASTA_CURSO} = presetB11followPorte({
  base: BASE, runtime, tema, opencodePath: ambiente_fake_path(), modo, instanteMs: T1,
  pngBase64: modo === 'histpar' ? gerarPngSintetico().toString('base64') : '',
});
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
    SUMMA_NATIVO_LADO_PROVA: modo,
    ...(caminhoSeed ? {FAKE_OPENCODE_SEED: caminhoSeed} : {}),
  }),
  stdio: ['ignore', 'pipe', 'pipe'],
});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** O desk.log do runtime isolado (linhas SUMMA_CASCA do shim). */
function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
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

const linhas = [`modo=${modo} tema=${tema}`];
try {
  const limiteJanela = Date.now() + 45000;
  let geo = '';
  for (;;) {
    geo = await geometriaJanela(filho.pid).catch(() => '');
    if (geo) break;
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu; log: ${log.join('').slice(-600)}`);
    await esperar(500);
  }
  linhas.push(`janela: ${geo}`);
  const limiteSonda = Date.now() + 240000;
  let pronto = false;
  while (Date.now() < limiteSonda && !pronto) {
    pronto = `${lerDeskLog()}\n${log.join('')}`.includes(MARCADOR);
    if (!pronto) await esperar(500);
  }
  linhas.push(`marcador ${MARCADOR}: ${pronto ? 'sim' : 'NÃO (timeout)'}`);
  if (!pronto) throw new Error(`sonda ${modo} não atingiu o estado (${MARCADOR})`);
  await esperar(1500);
  await gestos(filho.pid, 'moveabs', '0.5', '0.97', 'wait', '400').catch(() => null);
  await fotografarJanela(filho.pid, foto, linhas);
  if (modo === 'notaguard') {
    const dirNotas = path.join(PASTA_CURSO, 'Notas');
    const arquivos = existsSync(dirNotas) ? readdirSync(dirNotas) : [];
    linhas.push(`Notas/: ${JSON.stringify(arquivos)}`);
  }
} finally {
  await derrubar();
  const todas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /sonda(FimPar|NotaPar|NotaGuard|HistPar)|fimpar-|notapar-|notaguard-|histpar-|desk\.connect|noteCardSave/.test(l));
  const destinoLog = `${foto}.log`;
  writeFileSync(destinoLog, `${[...linhas, ...todas].join('\n')}\n`);
  console.log(`--- linhas (${todas.length}) em ${destinoLog} ---`);
  for (const linha of todas) console.log(linha);
}
