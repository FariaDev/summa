// @ts-check
/* B.11 fatia 16 — lado porte (WKWebView real): auditoria de
   acessibilidade. A sonda acess16 do shim inventaria os tabbables,
   liga a vigia de foco e, 25 s depois, abre as Configurações pelo
   alternador e pelo item do menu (cliques reais). Neste intervalo o
   script dirige Tab por CGEvent (gestos.swift, uma leva por chamada:
   3 para a foto do anel, 27 para a ordem) e despeja a árvore AX da
   janela principal (ax-arvore.swift). Bundle copiado para base
   própria em /tmp; HOME/runtime isolados. Uso:
   node scripts/provar-tauri-b11f16.mjs <claro|escuro> */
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
const BASE_PROVA = '/tmp/summa-b11f16-prova';
const BASE = path.join(BASE_PROVA, `tauri-${tema}`);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f16');
const APP_NOVO = path.join(BASE, 'SummaTauriB11F16.app');
const BUNDLE = process.env.SUMMA_B11F16_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');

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

/** Quantas paradas de foco a vigia já logou (desk.log + stdout). */
function contarFocos16() {
  let texto = '';
  try {
    texto = readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch { /* desk.log ainda não existe */ }
  return `${texto}\n${log.join('')}`.split('\n').filter((l) => /sondaA11y16/.test(l) && /foco=/.test(l)).length;
}

/** Uma leva de Tab reais (CGEvent) numa chamada só do gestos.swift:
    abre com clique dentro da página (área vazia do chat) — medido na
    fatia 16 que clique na barra de título não põe o WKWebView em
    travessia e um clique dentro põe; a GUI é compartilhada e outra
    app pode roubar o foco no meio, daí o script completar depois. */
async function dirigirTabs(pid, quantos, pausaMs) {
  const gestos = path.join(RAIZ_SCRIPTS, 'gestos.swift');
  const args = [gestos, String(pid), 'click', '0.87', '0.35', 'wait', '500'];
  for (let i = 0; i < quantos; i += 1) args.push('key', 'tab', 'wait', String(pausaMs));
  args.push('wait', '700');
  const res = await execFileP('swift', args, {timeout: 120000});
  console.log(`tabs x${quantos}: ${String(res.stdout || res.stderr || '').trim().split('\n')[0] || 'ok'}`);
}

if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build antes)`);
rmSync(APP_NOVO, {recursive: true, force: true});
cpSync(BUNDLE, APP_NOVO, {recursive: true});
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});

const runtime = path.join(BASE, 'casca');
const iso = criarBaseIsolada('provar-tauri-b11f16');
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
  releaseNotesSeen: '1.5.3',
})}\n`);
writeFileSync(path.join(runtime, 'janela-limites.json'), `${JSON.stringify({x: 120, y: 40, width: 1600, height: 1020})}\n`);

const homeIso = path.join(BASE, 'home');
rmSync(homeIso, {recursive: true, force: true});
mkdirSync(homeIso, {recursive: true});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_LADO_PROVA: 'acess16',
  SUMMA_NATIVO_FAKE_OPENCODE: ambiente_fake_path(),
});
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

/* Auditoria parcial ou diálogo ausente vira exit 1 (revisão Shim 2.3). */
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

  const vigia = await esperarMarco(/sondaA11y16.+vigia-ligada/, 120000);
  console.log(`sonda ligou a vigia: ${vigia ? 'sim' : 'NÃO (timeout)'}`);
  if (!vigia) throw new Error('a sonda acess16 não ligou a vigia');

  /* Primeira leva: 3 Tab (a leva abre com clique dentro da página
     que põe o WKWebView em travessia) e a foto do anel. */
  await dirigirTabs(filho.pid, 3, 500);
  await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-anel-tab3.png`));

  /* Segunda leva: a ordem inteira antes de a sonda abrir o diálogo. */
  await dirigirTabs(filho.pid, 27, 350);
  /* A GUI é compartilhada: leva roubada rende poucas paradas. Cada
     leva extra recomeça do corpo (clique dentro) e anda até juntar
     as 30 paradas da prova; teto de 3 levas para não girar à toa. */
  await esperar(1200);
  for (let tentativa = 0; tentativa < 3 && contarFocos16() < 30; tentativa += 1) {
    console.log(`completar tabs ${tentativa + 1}: paradas=${contarFocos16()}`);
    await dirigirTabs(filho.pid, 10, 300);
    await esperar(1200);
  }
  if (contarFocos16() < 30) falhas.push(`auditoria parcial: ${contarFocos16()} paradas de foco (< 30)`);
  const destinoAx = path.join(CAPTURAS, `tauri-${tema}-ax.txt`);
  try {
    const ax = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ax-arvore.swift'), String(filho.pid), '500'], {timeout: 90000});
    writeFileSync(destinoAx, `${ax.stdout}\n${ax.stderr}`);
    console.log(`ax: ${destinoAx} linhas=${String(ax.stdout).split('\n').length}`);
  } catch (erro) {
    const detalhe = erro && typeof erro === 'object' && 'stderr' in erro ? String(erro.stderr).trim() : String(erro);
    writeFileSync(destinoAx, `AX FALHOU: ${detalhe}\n`);
    console.log(`ax FALHOU: ${detalhe.split('\n')[0]}`);
    falhas.push('AX (acessibilidade) falhou ao enumerar os elementos');
  }

  const dialogo = await esperarMarco(/sondaA11y16.+pronta-tab-dialogo/, 90000);
  console.log(`dialogo de configurações aberto pela sonda: ${dialogo ? 'sim' : 'NÃO (timeout)'}`);
  if (!dialogo) falhas.push('diálogo de configurações não abriu (pronta-tab-dialogo ausente)');
  await esperar(1200);
  await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-dialogo.png`));
  if (dialogo) {
    await dirigirTabs(filho.pid, 20, 300);
    await esperar(700);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-dialogo-tab20.png`));
  }
} finally {
  await derrubar();
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /sondaA11y16/.test(l));
  const destinoLog = path.join(CAPTURAS, `tauri-${tema}-sonda16.log`);
  writeFileSync(destinoLog, `${linhas.join('\n')}\n`);
  console.log(`--- sondaA11y16 (${linhas.length} linhas em ${destinoLog}) ---`);
  for (const linha of linhas) console.log(linha);
}
if (falhas.length) {
  console.log(`FALHOU (${falhas.length}): ${falhas.join('; ')}`);
  process.exit(1);
}
