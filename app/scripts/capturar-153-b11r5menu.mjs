// @ts-check
/* B.11 R5 par visual do menu — lado FIEL 1.5.3 isolada, com o locale do
   SISTEMA em inglês (o caminho sob prova da fatia R5, não o atalho de
   harness): semente VIRGEM de idioma (desk.json/estado.json sem
   uiLanguage), SEM --lang e SEM LEARNING_DESK_LOCALE no spawn; o inglês
   vem pelas vias que o sistema macOS oferece a cada processo —
   `-AppleLanguages (en-US)` no argv (preferência do SO lida pelo
   Foundation/Chromium → app.getLocale(), desk/main.cjs:329) e
   LANG=en_US.UTF-8 no ambiente. Prova do idioma resolvido: CDP lê
   navigator.language + desk.languageGet() (preload.cjs:393) e grava em
   153-<tema>-en-idioma.json ANTES da primeira foto; guarda de isolamento
   (isolamento-captura.mjs): --user-data-dir temporário + HOME/TMPDIR
   sintéticos e exigirMateriaSintetica sobre o DOM via CDP.
   Bounds semeados 1191×763 em 69,49 (janela 2382×1526), como no par da
   recaptura de seleção. Uso:
     node scripts/capturar-153-b11r5menu.mjs <claro|escuro> [menuX menuY] */
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {ClienteCdp, dimensoesPng} from './captura-cdp.mjs';
import {gerarPdfComOutline} from './gerar-pdf-outline-b11f15.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {executarModoSeco, gravarEstadoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

const RAIZ_PORT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11r5menu');
const BASE_REF = path.join(homedir(), 'Library/Caches/summa-nativo/b11sel-prova');
const REF_DESK = path.join(BASE_REF, 'ref153');
const FONTE_REF = '/tmp/summa-nativo-ref/desk';
const ELECTRON_BIN = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const FAKE = path.join(RAIZ_PORT, 'testes-fakes/fake-opencode.mjs');
const PORTA_CDP = 9349;
const TEMA = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const TEMA_NOME = TEMA === 'escuro' ? 'dark' : 'light';
const MENU_X = Number(process.argv[3] || 212);
const MENU_Y = Number(process.argv[4] || 12);
const APP_ROOT = path.join(homedir(), 'Library/Caches/summa-nativo/b11r5menu-prova', `app-${TEMA}-en`);
const RUNTIME = path.join(APP_ROOT, 'runtime');
const HOME_PROVA = path.join(APP_ROOT, 'home');
const PDF_AULA = path.join(RUNTIME, 'curso-b1/livro-outline.pdf');
const CAMINHO_ESTADO = path.join(CAPTURAS, `estado-${TEMA}.json`);
let estadoMontado = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  const pdfAula = path.join(raiz, 'curso-b1/livro-outline.pdf');
  return {
    instanteMs,
    nomeCurso: 'Curso B11 R5', pastaCurso: 'curso-b1', vaultPath: '', opencodePath: FAKE,
    semUiLanguage: true, bounds: {x: 69, y: 49, width: 1191, height: 763},
    extrasDesk: {chatWidth: 390, pdfSplit: 0.5, passivityNotice: true},
    extrasCurso: {pdfs: [{
      path: pdfAula, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, cursoId: 'curso-b1',
    }]},
    extrasEstado: {chatWidth: 390, pdfSplit: 0.5, passivityNotice: true},
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'capturar-153-b11r5menu', estado: 'mesa-limpa', lado: 'fiel', tema: TEMA, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada('capturar-153-b11r5menu');

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function prepararCopia() {
  if (existsSync(ELECTRON_BIN)) return;
  console.log(`cópia isolada da fiel ausente; copiando ${FONTE_REF} → ${REF_DESK} (uma vez)`);
  mkdirSync(BASE_REF, {recursive: true});
  rmSync(REF_DESK, {recursive: true, force: true});
  spawnSync('cp', ['-R', FONTE_REF, REF_DESK], {encoding: 'utf8', timeout: 120000});
  const r = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], {cwd: REF_DESK, encoding: 'utf8', timeout: 600000});
  if (r.status !== 0) throw new Error(`npm ci da cópia fiel falhou (${r.status})`);
  const install = path.join(REF_DESK, 'node_modules/electron/install.js');
  if (!existsSync(path.join(REF_DESK, 'node_modules/electron/dist/Electron.app')) && existsSync(install)) {
    const r2 = spawnSync(process.execPath, [install], {cwd: REF_DESK, encoding: 'utf8', timeout: 600000});
    if (r2.status !== 0) throw new Error(`electron/install.js da cópia fiel falhou (${r2.status})`);
  }
  if (!existsSync(ELECTRON_BIN)) throw new Error(`Electron da cópia fiel não apareceu em ${ELECTRON_BIN}`);
}

function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  rmSync(HOME_PROVA, {recursive: true, force: true});
  mkdirSync(HOME_PROVA, {recursive: true});
  mkdirSync(path.dirname(PDF_AULA), {recursive: true});
  writeFileSync(PDF_AULA, gerarPdfComOutline());
  estadoMontado = montarEstadoTravado('mesa-limpa', {
    ...opcoesEstadoTravado(RUNTIME, TEMA), lado: 'fiel', raiz: RUNTIME, tema: TEMA,
  });
  console.log(`estado travado R5menu: hash=${estadoMontado.hash}`);
}

function lancarFiel() {
  const env = ambienteIsolado(iso, {});
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.LEARNING_DESK_RUNTIME;
  delete env.LEARNING_DESK_LOCALE;
  env.LEARNING_DESK_RUNTIME = RUNTIME;
  env.LEARNING_DESK_DIR = REF_DESK;
  env.LEARNING_DESK_OPENCODE = FAKE;
  /* Força do locale do SISTEMA (sem --lang, sem LEARNING_DESK_LOCALE —
     esses são o atalho de harness que a fatia R5 usava): */
  env.LANG = 'en_US.UTF-8';
  env.SUMMA_NATIVO_RUNTIME = RUNTIME;
  env.SUMMA_NATIVO_FAKE_OPENCODE = FAKE;
  env.SUMMA_NATIVO_TUTOR_FAKE = '1';
  env.FAKE_OPENCODE_LOG = path.join(RUNTIME, 'fake-serve.jsonl');
  env.SUMMA_DESK_SUPPRESS_FIRST_RUN = '1';
  /* -AppleLanguages (en-US): a preferência de idioma por-processo do
     macOS; é o que o Chromium lê para app.getLocale(). */
  const filho = lancarAppIsolado(iso, ELECTRON_BIN, [REF_DESK, '-AppleLanguages', '(en-US)',
    ...argumentosElectronIsolados(iso), `--remote-debugging-port=${PORTA_CDP}`], {
    detached: true, env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stdout.on('data', (d) => process.stdout.write(`[153] ${d}`));
  filho.stderr.on('data', (d) => process.stdout.write(`[153!] ${d}`));
  filho.on('exit', (codigo, sinal) => console.log(`[153] saiu codigo=${codigo} sinal=${sinal}`));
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

/** @returns {Promise<string>} URL websocket do alvo page. */
async function esperarWs() {
  const fim = Date.now() + 60000;
  while (Date.now() < fim) {
    try {
      const resposta = await fetch(`http://127.0.0.1:${PORTA_CDP}/json/list`);
      const alvos = await resposta.json();
      const pagina = alvos.find((a) => a.type === 'page' && a.webSocketDebuggerUrl);
      if (pagina) return pagina.webSocketDebuggerUrl;
    } catch { /* porta ainda não abriu */ }
    await esperar(800);
  }
  throw new Error('CDP da fiel isolada não abriu em 60s');
}

/** @param {number} pid */
function ativar(pid) {
  const r = spawnSync('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)], {encoding: 'utf8', timeout: 30000});
  if (r.status !== 0) console.log(`ativar-app falhou (${r.status}): ${String(r.stderr || '').slice(0, 200)}`);
}

/** @param {number} pid @returns {{id: number, x: number, y: number, w: number, h: number}} */
function janelaInfo(pid) {
  const r = spawnSync('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), 'janela'], {encoding: 'utf8', timeout: 30000});
  const nums = (r.stdout || '').trim().split(/\s+/).map(Number);
  if (r.status !== 0 || nums.length !== 5 || !nums.every(Number.isFinite)) {
    throw new Error(`janela do pid ${pid} falhou: ${r.stdout} ${r.stderr || ''}`);
  }
  return {id: nums[0], x: nums[1], y: nums[2], w: nums[3], h: nums[4]};
}

/** A janela pode demorar a entrar na lista do CGWindow após o CDP abrir. @param {number} pid */
async function janelaInfoComEspera(pid) {
  const fim = Date.now() + 20000;
  let ultimoErro = '';
  while (Date.now() < fim) {
    try { return janelaInfo(pid); } catch (erro) { ultimoErro = String(erro); }
    await esperar(1000);
  }
  throw new Error(`janela do pid ${pid} não apareceu em 20s (${ultimoErro})`);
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

prepararCopia();
semearRuntime();
console.log(`R5menu fiel tema=${TEMA} locale-sistema argv -AppleLanguages (en-US) + LANG=en_US.UTF-8 (sem --lang, sem LEARNING_DESK_LOCALE) runtime=${RUNTIME}`);
conferirSementeSintetica(RUNTIME, 'Curso B11 R5');
const filialLocale = spawnSync('/usr/bin/defaults', ['read', '-g', 'AppleLanguages'], {encoding: 'utf8', timeout: 15000});
console.log(`sistema defaults AppleLanguages=${String(filialLocale.stdout || '').replace(/\s+/g, ' ').trim()}`);
const filho = lancarFiel();
try {
  const wsUrl = await esperarWs();
  await esperar(2000);
  /* Provas do idioma resolvido + guarda sobre o DOM real, ANTES de fotos. */
  const cdp = new ClienteCdp(wsUrl);
  await cdp.conectar();
  const textoDom = await cdp.esperar('dom com matéria sintética',
    `document.body && document.body.innerText.includes('Curso B11 R5')`, 60000);
  const innerText = String(await cdp.avaliar(`document.body.innerText.slice(0, 20000)`) || '');
  exigirMateriaSintetica(innerText, 'Curso B11 R5');
  console.log(`GUARDA DOM ok: marcador sintético presente (${innerText.length} caracteres lidos)`);
  const provaJson = String(await cdp.avaliar(
    `(async () => JSON.stringify({navigatorLanguage: navigator.language,`
    + ` languageGet: window.desk ? await window.desk.languageGet() : null,`
    + ` titulo: document.title}))()`) || '');
  const prova = JSON.parse(provaJson);
  mkdirSync(CAPTURAS, {recursive: true});
  const caminhoProva = path.join(CAPTURAS, `153-${TEMA}-en-idioma.json`);
  writeFileSync(caminhoProva, `${JSON.stringify({tema: TEMA, via: '-AppleLanguages (en-US) argv + LANG=en_US.UTF-8; semente virgem sem uiLanguage', ...prova}, null, 1)}\n`);
  console.log(`IDIOMA-RESOLVIDO ${caminhoProva}: ${provaJson}`);
  if (!prova.languageGet || prova.languageGet.ui !== 'en') {
    throw new Error(`fiel não resolveu en pelo locale do sistema: ${provaJson}; esperado languageGet.ui="en"`);
  }
  cdp.ws.close();

  const pidElectron = filho.pid;
  console.log(`pidElectron=${pidElectron}`);
  ativar(pidElectron);
  await esperar(1200);
  const info = await janelaInfoComEspera(pidElectron);
  fotografar(path.join(CAPTURAS, `153-${TEMA}-en-faixa.png`), ['-R0,0,760,34']);
  fotografar(path.join(CAPTURAS, `153-${TEMA}-en-janela.png`), [`-l${info.id}`], 2382, 1526);
  const gestos = path.join(RAIZ_SCRIPTS, 'gestos.swift');
  /* Reativa logo antes do clique: a barra de menus é do app da frente;
     sem isto o clique cai na barra de outro app (medido na 1ª rodada
     escura: a foto saiu na área de trabalho). */
  ativar(pidElectron);
  await esperar(1500);
  const clique = spawnSync('swift', [gestos, String(pidElectron), 'clickabs', String(MENU_X), String(MENU_Y)], {encoding: 'utf8', timeout: 30000});
  console.log(`clique menu (${MENU_X},${MENU_Y}) status=${clique.status} ${String(clique.stdout || '').trim()}`);
  await esperar(900);
  /* Região fixa do par (a mesma do roteiro R5). */
  fotografar(path.join(CAPTURAS, `153-${TEMA}-en-menu.png`), ['-R150,28,500,240'], 1000, 480);
  spawnSync('swift', [gestos, String(pidElectron), 'key', 'escape'], {encoding: 'utf8', timeout: 30000});
  gravarEstadoLado({estado: 'mesa-limpa', lado: 'fiel', raiz: RUNTIME, hashDeclarado: estadoMontado.hash, caminhoPar: CAMINHO_ESTADO});
  console.log(`RESULTADO-R5MENU fiel ${TEMA} ok`);
} finally {
  await derrubar(filho, true);
}
