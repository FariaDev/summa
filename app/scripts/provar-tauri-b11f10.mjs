// @ts-check
/* B.11 fatia 10 (porte): prova GUI das DECISÃOs nº 27 (mtime do caderno
   conta tentativa na passividade) e nº 28 (recusa de rodada travada).
   Sobe o bundle com SUMMA_NATIVO_LADO_PROVA=passividade2|rodada (HOME e
   casca isolados, fake do repo); a sonda do shim-boot clica os botões
   reais e registra marcos `sondaF10` no desk.log; este script fotografa
   só a janela (`screencapture -l` via janela.swift) a cada marco e, no
   modo passividade2, avança o mtime do `.xopp` SINTÉTICO da semente
   (manipulação de fixture, nomeada).
   Uso: node scripts/provar-tauri-b11f10.mjs passividade2|rodada [escuro|claro] */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, utimesSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfSintetico} from './gerar-pdf-sintetico.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirAntesDoGesto, executarModoSeco, gravarEstadoPosGestoLado} from './estado-par-captura.mjs';
import {OPCOES_RODADA_TRAVADA} from './par-telas/sidechat-apoio.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2] === 'rodada' ? 'rodada' : 'passividade2';
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f10-prova');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f10');
const APP_NOVO = path.join(BASE, 'SummaTauriB11F10.app');
const BUNDLE = path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const PDF_SINTETICO = path.join(BASE, 'leitura-teste.pdf');

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {number} pid @param {string} destino @returns {Promise<void>} */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)]);
  const wid = String(saida.stdout).trim().split(/\s+/)[0];
  if (!wid) throw new Error(`janela.swift não achou janela do pid ${pid}`);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

const ESTUDO_B11F10 = Object.freeze({title: 'Lista de teste — limites', xopp: 'caderno-b11f10.xopp'});
function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  /* Mesma semente `OPCOES_RODADA_TRAVADA` (sidechat-apoio.mjs) do fiel, com a
     rodada em Tentando só no cenário `rodada`; detalhe da fatia 10: caderno
     sintético em curso-b11f10 para o toque de mtime contar tentativa. */
  return {
    ...OPCOES_RODADA_TRAVADA,
    ...(cenario === 'rodada' ? {} : {rodada: null}),
    instanteMs,
    cursoId: 'curso-b1', nomeCurso: 'Cálculo ILucas',
    opencodePath: process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs'),
    estudo: ESTUDO_B11F10,
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'provar-tauri-b11f10', estado: 'mesa-limpa', lado: 'porte', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build --bundles app antes)`);
rmSync(APP_NOVO, {recursive: true, force: true});
cpSync(BUNDLE, APP_NOVO, {recursive: true});
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
writeFileSync(PDF_SINTETICO, gerarPdfSintetico());

const runtime = path.join(BASE, `casca-${cenario}-${tema}`);
const CAMINHO_ESTADO = path.join(CAPTURAS, `estado-${cenario}-${tema}.json`);
const iso = criarBaseIsolada('provar-tauri-b11f10');
let estadoMontado = null;
let conferenciaAntes = null;
rmSync(runtime, {recursive: true, force: true});
const caderno = path.join(runtime, 'curso-b11f10', 'caderno-b11f10.xopp');
estadoMontado = montarEstadoTravado('mesa-limpa', {
  ...opcoesEstadoTravado(runtime, tema), lado: 'porte', raiz: runtime, tema,
});
conferenciaAntes = conferirAntesDoGesto({
  estado: 'mesa-limpa', lado: 'porte', raiz: runtime, hashSemente: estadoMontado.hash,
});
rmSync(path.join(runtime, 'desk.log'), {force: true});
console.log(`estado travado B11f10: hash=${estadoMontado.hash}`);

const homeIso = path.join(BASE, `home-${cenario}-${tema}`);
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_CASCA_PDF: PDF_SINTETICO,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_LADO_PROVA: cenario,
  SUMMA_NATIVO_FAKE_OPENCODE: process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs'),
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
});
mkdirSync(homeIso, {recursive: true});
mkdirSync(ambiente.TMPDIR, {recursive: true});
conferirSementeSintetica(runtime, 'Cálculo ILucas');
const filho = lancarAppIsolado(iso, BIN, ['-AppleShowScrollBars', 'WhenScrolling'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
const logStdout = [];
filho.stderr.on('data', (pedaco) => logStdout.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => logStdout.push(String(pedaco)));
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

/* Marcos ausentes viram exit 1 (revisão Testes A1): sem isto o harness
   fecha 0 sem foto nem erro quando o app está quebrado. */
const falhas = [];
try {
  console.log(`subiu pid=${filho.pid} cenário=${cenario} tema=${tema}`);
  if (cenario === 'passividade2') {
    const aviso = await esperarMarco('passividade2 aviso-sim');
    console.log('marco aviso-sim:', aviso);
    if (!aviso) falhas.push('passividade2 aviso-sim ausente');
    if (aviso) await fotografarJanela(filho.pid, path.join(CAPTURAS, `casca-b11f10-passividade2-aviso-${tema}.png`));
    /* Manipulação de fixture: avança o mtime do .xopp sintético +60 s. */
    const futuro = new Date(Date.now() + 60000);
    utimesSync(caderno, futuro, futuro);
    console.log(`mtime do caderno sintético avançado para ${futuro.toISOString()}`);
    const semAviso = await esperarMarco('passividade2 aviso-nao', 240000);
    console.log('marco aviso-nao:', semAviso);
    if (!semAviso) falhas.push('passividade2 aviso-nao ausente');
    await esperar(700);
    if (semAviso) await fotografarJanela(filho.pid, path.join(CAPTURAS, `casca-b11f10-passividade2-semaviso-${tema}.png`));
  } else {
    const travada = await esperarMarco('rodada travada-recusada');
    console.log('marco travada-recusada:', travada);
    if (!travada) falhas.push('rodada travada-recusada ausente');
    await esperar(500);
    if (travada) await fotografarJanela(filho.pid, path.join(CAPTURAS, `casca-b11f10-rodada-travada-${tema}.png`));
    const livre = await esperarMarco('rodada destravada-enviada');
    console.log('marco destravada-enviada:', livre);
    if (!livre) falhas.push('rodada destravada-enviada ausente');
    await esperar(700);
    if (livre) await fotografarJanela(filho.pid, path.join(CAPTURAS, `casca-b11f10-rodada-livre-${tema}.png`));
  }
  console.log('--- desk.log (sondaF10) ---');
  try {
    for (const l of readFileSync(caminhoLog, 'utf8').split('\n')) {
      if (l.includes('sondaF10')) console.log(l.slice(0, 300));
    }
  } catch { /* sem log */ }
  gravarEstadoPosGestoLado({
    estado: 'mesa-limpa', lado: 'porte', raiz: runtime, hashSemente: estadoMontado.hash,
    roteiro: `b11f10/${cenario}`, antes: conferenciaAntes, caminhoPar: CAMINHO_ESTADO,
  });
} finally {
  await derrubar();
}
console.log('processo encerrado; runtime preservado em', runtime);
if (falhas.length) {
  console.log(`FALHOU (${falhas.length}): ${falhas.join('; ')}`);
  process.exit(1);
}
