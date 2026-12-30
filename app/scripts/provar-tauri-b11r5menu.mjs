// @ts-check
/* B.11 R5 par visual do menu — lado PORTE Tauri (bundle assinado), com o
   locale do SISTEMA em inglês (o caminho sob prova da fatia R5):
   semente VIRGEM de idioma (estado.json sem uiLanguage; config sem
   idioma), SEM ?lang= (o redirect de src/main.js só adiciona ?lang=
   com idioma salvo — virgem não tem), e o inglês vem de
   `-AppleLanguages (en-US)` no argv do binário (preferência de idioma
   por-processo do macOS, a mesma via que o WKWebView lê para
   navigator.language — shim-boot.mjs:69-72 resolve daí) +
   LANG=en_US.UTF-8 no ambiente. Guarda de isolamento
   (isolamento-captura.mjs): HOME/TMPDIR sintéticos,
   SUMMA_NATIVO_CASCA_DIR temporário e conferirSementeSintetica antes
   do spawn (aborta se a matéria sintética não estiver na semente).
   Limites honestos: (1) a janela usa o tamanho estático da config do
   Tauri quando o estado não traz bounds — aqui a semente traz os
   mesmos bounds 1191×763@69,49 da fiel (fatia janela), logo a foto sai
   2382×1526 como no outro lado; (2) o bundle é o do cache
   compartilhado target-tauri (build de 12/12) recopiado para a área de
   prova — se o menu sair em pt-BR, o bundle está velho ou o WebKit não
   seguiu o -AppleLanguages, e o RESULTADO registra a divergência com
   log em vez de forçar o par. Uso:
     node scripts/provar-tauri-b11r5menu.mjs <claro|escuro> [menuX menuY] */
import {spawn, spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {dimensoesPng} from './captura-cdp.mjs';
import {gerarPdfComOutline} from './gerar-pdf-outline-b11f15.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {executarModoSeco, gravarEstadoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const RAIZ_PORT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11r5menu');
const PROVA = '/tmp/summa-b11r5menu-prova';
const APP_ORIGEM = path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const APP_NOVO = path.join(PROVA, 'SummaTauriR5Menu.app');
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const FAKE = path.join(RAIZ_PORT, 'testes-fakes/fake-opencode.mjs');
const ATIVAR_APP = path.join(RAIZ_PORT, 'scripts/ativar-app.swift');
const GESTOS_SWIFT = path.join(RAIZ_PORT, 'scripts/gestos.swift');
const TEMA = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const TEMA_NOME = TEMA === 'escuro' ? 'dark' : 'light';
const MENU_X = Number(process.argv[3] || 212);
const MENU_Y = Number(process.argv[4] || 12);
const RUNTIME = path.join(PROVA, `tauri-${TEMA}`, 'casca');
const HOME_PROVA = path.join(PROVA, `home-tauri-${TEMA}`);
const DESK_LOG = path.join(RUNTIME, 'desk.log');
const CAMINHO_ESTADO = path.join(CAPTURAS, `estado-${TEMA}.json`);
let estadoMontado = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  const pdfAula = path.join(raiz, 'curso-b1/material/livro-outline.pdf');
  return {
    instanteMs,
    cursoId: 'curso-b1', nomeCurso: 'Curso B11 R5', pastaCurso: 'curso-b1', opencodePath: FAKE,
    semUiLanguage: true, bounds: {x: 69, y: 49, width: 1191, height: 763},
    extrasEstado: {passivityNotice: true, pdfs: [{
      path: pdfAula, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, cursoId: 'curso-b1',
    }]},
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'provar-tauri-b11r5menu', estado: 'mesa-limpa', lado: 'porte', tema: TEMA, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada('provar-tauri-b11r5menu');

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  rmSync(HOME_PROVA, {recursive: true, force: true});
  mkdirSync(HOME_PROVA, {recursive: true});
  const pdfAula = path.join(RUNTIME, 'curso-b1/material/livro-outline.pdf');
  mkdirSync(path.dirname(pdfAula), {recursive: true});
  writeFileSync(pdfAula, gerarPdfComOutline());
  estadoMontado = montarEstadoTravado('mesa-limpa', {
    ...opcoesEstadoTravado(RUNTIME, TEMA), lado: 'porte', raiz: RUNTIME, tema: TEMA,
  });
  console.log(`estado travado R5menu: hash=${estadoMontado.hash}`);
}

function prepararApp() {
  const binOrigem = path.join(APP_ORIGEM, 'Contents/MacOS/summa-nativo-tauri');
  if (!existsSync(binOrigem)) {
    throw new Error(`bundle não encontrado em ${APP_ORIGEM} — rode scripts/build-macos-assinado.sh direto antes`);
  }
  /* Sempre recopia: bundle velho na pasta de prova já mascarou fix do shim. */
  mkdirSync(PROVA, {recursive: true});
  rmSync(APP_NOVO, {recursive: true, force: true});
  cpSync(APP_ORIGEM, APP_NOVO, {recursive: true});
  spawnSync('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', APP_NOVO]);
}

/** @param {number} pid */
function ativar(pid) {
  const r = spawnSync('swift', [ATIVAR_APP, String(pid)], {encoding: 'utf8', timeout: 30000});
  if (r.status !== 0) console.log(`ativar-app falhou (${r.status}): ${String(r.stderr || '').slice(0, 200)}`);
}

/** @param {number} pid @returns {{id: number, x: number, y: number, w: number, h: number}} */
function janelaInfo(pid) {
  const r = spawnSync('swift', [GESTOS_SWIFT, String(pid), 'janela'], {encoding: 'utf8', timeout: 30000});
  const nums = (r.stdout || '').trim().split(/\s+/).map(Number);
  if (r.status !== 0 || nums.length !== 5 || !nums.every(Number.isFinite)) {
    throw new Error(`janela do pid ${pid} falhou: ${r.stdout} ${r.stderr || ''}`);
  }
  return {id: nums[0], x: nums[1], y: nums[2], w: nums[3], h: nums[4]};
}

/** @param {number} pid */
async function janelaInfoComEspera(pid) {
  const fim = Date.now() + 30000;
  let ultimoErro = '';
  while (Date.now() < fim) {
    try { return janelaInfo(pid); } catch (erro) { ultimoErro = String(erro); }
    await esperar(1000);
  }
  throw new Error(`janela do pid ${pid} não apareceu em 30s (${ultimoErro})`);
}

function lerDeskLog() {
  try { return readFileSync(DESK_LOG, 'utf8'); } catch { return ''; }
}

/** Espera o boot publicar o menu sincronizado no desk.log (ativa o app
 *  a cada ~2 s: janela oculta estrangula o WKWebView — padrão b11sel). */
async function esperarBootMenu(pid) {
  const fim = Date.now() + 90000;
  let voltas = 0;
  while (Date.now() < fim) {
    const texto = lerDeskLog();
    if (texto.includes('menuNativo') && texto.includes('sincronizado')) return texto;
    if (voltas % 4 === 0) ativar(pid);
    voltas += 1;
    await esperar(500);
  }
  throw new Error(`desk.log sem menuNativo sincronizado em 90s; cauda: ${lerDeskLog().slice(-1500)}`);
}

/** @param {string} destino @param {string[]} argsScreencapture @param {number} [pxLargura] @param {number} [pxAltura] */
function fotografar(destino, argsScreencapture, pxLargura = 0, pxAltura = 0) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const r = spawnSync('/usr/sbin/screencapture', ['-x', '-o', ...argsScreencapture, destino], {encoding: 'utf8', timeout: 20000});
  if (r.status !== 0 || !existsSync(destino)) throw new Error(`screencapture ${destino} falhou: ${r.stderr || ''}`);
  if (pxLargura > 0) {
    const dim = dimensoesPng(readFileSync(destino));
    if (!dim || dim.largura !== pxLargura || dim.altura !== pxAltura) {
      throw new Error(`captura ${destino} mediu ${dim?.largura}x${dim?.altura}; esperado ${pxLargura}x${pxAltura}`);
    }
  }
  console.log(`CAPTURA ${destino}`);
}

function lancarPorte() {
  /* Força do locale do SISTEMA: -AppleLanguages no argv (o WKWebView lê
     navigator.language daí) + LANG; nenhum ?lang= é injetado pelo
     roteiro — o binário só o adiciona com idioma salvo, e a semente é
     virgem. */
  const filho = lancarAppIsolado(iso, BIN, ['-AppleLanguages', '(en-US)'], {
    detached: true,
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: RUNTIME,
      SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
      FAKE_OPENCODE_LOG: path.join(RUNTIME, 'fake-serve.jsonl'),
      SUMMA_NATIVO_TEMA: TEMA_NOME,
      LANG: 'en_US.UTF-8',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stdout.on('data', (d) => process.stdout.write(`[app] ${d}`));
  filho.stderr.on('data', (d) => process.stdout.write(`[app!] ${d}`));
  filho.on('exit', (codigo, sinal) => console.log(`[app] saiu codigo=${codigo} sinal=${sinal}`));
  return filho;
}

/** @param {any} filho */
async function derrubar(filho, sigkill = false) {
  try { process.kill(-filho.pid, sigkill ? 'SIGKILL' : 'SIGTERM'); }
  catch { try { filho.kill(sigkill ? 'SIGKILL' : 'SIGTERM'); } catch { /* já saiu */ } }
  await esperar(sigkill ? 1200 : 2500);
  const r = spawnSync('/usr/bin/pgrep', ['-P', String(filho.pid)], {encoding: 'utf8'});
  for (const pid of (r.stdout || '').split('\n').map(Number).filter((n) => n > 0)) {
    try { process.kill(pid, 'SIGKILL'); } catch { /* já saiu */ }
  }
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
}

prepararApp();
semearRuntime();
console.log(`R5menu porte tema=${TEMA} locale-sistema argv -AppleLanguages (en-US) + LANG=en_US.UTF-8 (semente virgem, sem ?lang=) runtime=${RUNTIME}`);
conferirSementeSintetica(RUNTIME, 'Curso B11 R5');
const filhoDefaults = spawnSync('/usr/bin/defaults', ['read', '-g', 'AppleLanguages'], {encoding: 'utf8', timeout: 15000});
console.log(`sistema defaults AppleLanguages=${String(filhoDefaults.stdout || '').replace(/\s+/g, ' ').trim()}`);
const filho = lancarPorte();
try {
  const pid = filho.pid;
  const logBoot = await esperarBootMenu(pid);
  const linhasBoot = logBoot.split('\n').filter((l) => l.includes('menuNativo') || l.includes('language') || l.includes('configModo') || l.includes('getConfig'));
  console.log(`BOOT desc.log linhas-chave:\n${linhasBoot.slice(-12).join('\n')}`);
  mkdirSync(CAPTURAS, {recursive: true});
  writeFileSync(path.join(CAPTURAS, `tauri-${TEMA}-en-desklog.txt`),
    `tema=${TEMA} via=-AppleLanguages (en-US) argv + LANG=en_US.UTF-8; semente virgem sem uiLanguage\n${linhasBoot.join('\n')}\n`);
  console.log(`LOG-BOOT tauri-${TEMA}-en-desklog.txt gravado (${linhasBoot.length} linhas-chave)`);
  ativar(pid);
  await esperar(1500);
  const info = await janelaInfoComEspera(pid);
  fotografar(path.join(CAPTURAS, `tauri-${TEMA}-en-faixa.png`), ['-R0,0,760,34']);
  fotografar(path.join(CAPTURAS, `tauri-${TEMA}-en-janela.png`), [`-l${info.id}`], 2382, 1526);
  /* Reativa logo antes do clique (barra de menus é do app da frente —
     lição da rodada escura fiel, ver capturar-153-b11r5menu.mjs). */
  ativar(pid);
  await esperar(1500);
  const clique = spawnSync('swift', [GESTOS_SWIFT, String(pid), 'clickabs', String(MENU_X), String(MENU_Y)], {encoding: 'utf8', timeout: 30000});
  console.log(`clique menu (${MENU_X},${MENU_Y}) status=${clique.status} ${String(clique.stdout || '').trim()}`);
  await esperar(900);
  fotografar(path.join(CAPTURAS, `tauri-${TEMA}-en-menu.png`), ['-R150,28,500,240'], 1000, 480);
  spawnSync('swift', [GESTOS_SWIFT, String(pid), 'key', 'escape'], {encoding: 'utf8', timeout: 30000});
  gravarEstadoLado({estado: 'mesa-limpa', lado: 'porte', raiz: RUNTIME, hashDeclarado: estadoMontado.hash, caminhoPar: CAMINHO_ESTADO});
  console.log(`RESULTADO-R5MENU porte ${TEMA} ok`);
} finally {
  await derrubar(filho, true);
}
