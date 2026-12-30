// @ts-check
/* B.11 R5 — foto do menu nativo aberto na FIEL 1.5.3 isolada (cópia descartável
   em ~/Library/Caches/summa-nativo/b11sel-prova/ref153, a mesma das fatias
   anteriores; runtime e HOME isolados por caso). Semente virgem de idioma:
   desk.json/estado.json SEM uiLanguage; o papel do "sistema" é simulado como
   no harness fiel — `--lang=<lang>` no spawn do Electron (fixa o locale do
   app) + LEARNING_DESK_LOCALE (o seam de main.cjs:329). Bounds semeados
   1191×763 nos dois temas, como na recaptura B.11.
   Uso:
     node scripts/capturar-153-b11r5.mjs faixa <claro|escuro> <en|pt-BR>
     node scripts/capturar-153-b11r5.mjs abrir <claro|escuro> <en|pt-BR> <x> <y>
   `faixa` fotografa só a faixa da barra de menus (para medir o centro do
   título Estudar/Study); `abrir` clica o título (CGEvent) e fotografa a
   janela inteira + a região do dropdown. */
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfComOutline} from './gerar-pdf-outline-b11f15.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const RAIZ_PORT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11r5');
const BASE_REF = path.join(homedir(), 'Library/Caches/summa-nativo/b11sel-prova');
const REF_DESK = path.join(BASE_REF, 'ref153');
const FONTE_REF = '/tmp/summa-nativo-ref/desk';
const ELECTRON_BIN = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const FAKE = path.join(RAIZ_PORT, 'testes-fakes/fake-opencode.mjs');
const PORTA_CDP = 9347;
const MODO = process.argv[2] || 'faixa';
const TEMA = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
const TEMA_NOME = TEMA === 'escuro' ? 'dark' : 'light';
const LANG = process.argv[4] === 'pt-BR' ? 'pt-BR' : 'en';
const LOCALE = LANG === 'pt-BR' ? 'pt-BR' : 'en-US';
const MENU_X = Number(process.argv[5] || 212);
const MENU_Y = Number(process.argv[6] || 12);
const APP_ROOT = path.join(homedir(), 'Library/Caches/summa-nativo/b11r5-prova', `app-${TEMA}-${LANG}`);
const RUNTIME = path.join(APP_ROOT, 'runtime');
const HOME_PROVA = path.join(APP_ROOT, 'home');
const iso = criarBaseIsolada('capturar-153-b11r5');
const PDF_AULA = path.join(RUNTIME, 'curso-b1/livro-outline.pdf');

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
  const curso = path.join(RUNTIME, 'curso-b1');
  mkdirSync(path.join(curso, 'material'), {recursive: true});
  mkdirSync(HOME_PROVA, {recursive: true});
  writeFileSync(PDF_AULA, gerarPdfComOutline());
  writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: RUNTIME, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: FAKE,
    courses: [{id: 'curso-b1', name: 'Curso B11 R5', path: curso, color: '#graphite'}],
    hiddenCourses: [],
  }, null, 1)}\n`);
  /* Virgem de idioma de propósito: nenhum uiLanguage/tutorLanguage aqui. */
  writeFileSync(path.join(RUNTIME, 'desk.json'), `${JSON.stringify({
    theme: TEMA_NOME, chatWidth: 390, pdfSplit: 0.5, passivityNotice: true,
    releaseNotesSeen: '1.5.3',
    bounds: {x: 69, y: 49, width: 1191, height: 763},
  }, null, 1)}\n`);
  writeFileSync(path.join(RUNTIME, 'estado.json'), `${JSON.stringify({
    theme: TEMA_NOME, chatWidth: 390, pdfSplit: 0.5, passivityNotice: true,
    pdfs: [{
      path: PDF_AULA, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false,
      cursoId: 'curso-b1',
    }],
    releaseNotesSeen: '1.5.3',
  }, null, 1)}\n`);
  writeFileSync(path.join(RUNTIME, 'pdf-notes.json'), '{"curso-b1": []}\n');
}

function lancarFiel() {
  const env = ambienteIsolado(iso, {});
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.LEARNING_DESK_RUNTIME;
  env.LEARNING_DESK_RUNTIME = RUNTIME;
  env.LEARNING_DESK_DIR = REF_DESK;
  env.LEARNING_DESK_OPENCODE = FAKE;
  env.LEARNING_DESK_LOCALE = LOCALE;
  env.SUMMA_NATIVO_RUNTIME = RUNTIME;
  env.SUMMA_NATIVO_FAKE_OPENCODE = FAKE;
  env.SUMMA_NATIVO_TUTOR_FAKE = '1';
  env.FAKE_OPENCODE_LOG = path.join(RUNTIME, 'fake-serve.jsonl');
  env.SUMMA_DESK_SUPPRESS_FIRST_RUN = '1';
  const filho = lancarAppIsolado(iso, ELECTRON_BIN, [REF_DESK, ...argumentosElectronIsolados(iso), `--lang=${LANG}`, `--remote-debugging-port=${PORTA_CDP}`], {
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

async function esperarCdp() {
  const fim = Date.now() + 45000;
  while (Date.now() < fim) {
    try {
      const resposta = await fetch(`http://127.0.0.1:${PORTA_CDP}/json/list`);
      const alvos = await resposta.json();
      if (alvos.some((a) => a.type === 'page')) return;
    } catch { /* porta ainda não abriu */ }
    await esperar(800);
  }
  throw new Error('CDP da fiel isolada não abriu em 45s');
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

/** @param {string} destino @param {string[]} argsScreencapture */
function fotografar(destino, argsScreencapture) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const r = spawnSync('/usr/sbin/screencapture', ['-x', '-o', ...argsScreencapture, destino], {encoding: 'utf8', timeout: 20000});
  if (r.status !== 0 || !existsSync(destino)) throw new Error(`screencapture ${destino} falhou: ${r.stderr || ''}`);
  console.log(`CAPTURA ${destino}`);
}

prepararCopia();
semearRuntime();
console.log(`R5 fiel modo=${MODO} tema=${TEMA} lang=${LANG} locale=${LOCALE} runtime=${RUNTIME}`);
conferirSementeSintetica(RUNTIME, 'Curso B11 R5');
const filho = lancarFiel();
try {
  await esperarCdp();
  await esperar(4000);
  /* O dono da janela é o próprio processo Electron lançado (filho.pid);
     o primeiro filho via pgrep -P é helper sem janela (medido: gestos
     janela não achava pid para o filho). */
  const pidElectron = filho.pid;
  console.log(`pidElectron=${pidElectron}`);
  ativar(pidElectron);
  await esperar(1200);
  if (MODO === 'faixa') {
    fotografar(path.join(CAPTURAS, `153-${TEMA}-${LANG}-faixa.png`), ['-R0,0,760,34']);
  } else {
    const info = await janelaInfoComEspera(pidElectron);
    fotografar(path.join(CAPTURAS, `153-${TEMA}-${LANG}-janela.png`), [`-l${info.id}`]);
    const gestos = path.join(RAIZ_SCRIPTS, 'gestos.swift');
    const clique = spawnSync('swift', [gestos, String(pidElectron), 'clickabs', String(MENU_X), String(MENU_Y)], {encoding: 'utf8', timeout: 30000});
    console.log(`clique menu (${MENU_X},${MENU_Y}) status=${clique.status} ${String(clique.stdout || '').trim()}`);
    await esperar(900);
    /* Região fixa nos dois idiomas/temas (o par fiel×porte usa a mesma). */
    fotografar(path.join(CAPTURAS, `153-${TEMA}-${LANG}-menu.png`), ['-R150,28,500,240']);
    /* Fecha o dropdown sem invocar nenhum item. */
    spawnSync('swift', [gestos, String(pidElectron), 'key', 'escape'], {encoding: 'utf8', timeout: 30000});
  }
  console.log(`RESULTADO-R5 fiel ${MODO} ${TEMA} ${LANG} ok`);
} finally {
  await derrubar(filho, true);
}
