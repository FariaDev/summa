// @ts-check
/* B.11 capturas pendentes — lado porte (WKWebView real): pares mesmo
   tamanho (bounds 1191×763 lógicos = 2382×1526 px @2x) nos dois temas.
   Frentes: export (sonda exportpend: item real do ⋯; no porte atual
   pré-correção o toast é o erro da recusa do estudoGravar), mini
   (tecla real ⌘⇧M por gestos), quadro (sonda quadropend: peça pela
   rota piece-publish + caminho do botão Abrir no quadro), blob
   (sonda figura11 da fatia curta, com a casca semeada configurada —
   sem o assistente de primeira execução atrás da prévia).
   Uso: node scripts/provar-tauri-b11pend.mjs <export|mini|quadro|blob> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {presetB11pendPorte} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, criarBaseIsolada, registrarDirCascaDaProva, registrarRaizDaProva} from './isolamento-captura.mjs';
import {fileURLToPath} from 'node:url';

const execFileP = promisify(execFile);
const frente = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (!['export', 'mini', 'quadro', 'blob', 'estatico'].includes(frente || '')) {
  throw new Error(`frente inválida: ${frente} (export|mini|quadro|blob|estatico)`);
}
/* exportpend/quadropend fora da allowlist Rust `lado_prova_de` (janela.rs):
   casca_lado_prova devolve "" e a sonda nunca dispara. Estender a lista é
   mudança de produto (src-tauri) — frentes paradas por DECISÃO B.11 nº 1 e
   nº 3; export/quadro usam `estatico` (foto do estado) como evidência. */
const SONDA = {export: 'exportpend', mini: '', quadro: 'quadropend', blob: 'figura11', estatico: ''}[frente];
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11pend-prova';
const BASE = path.join(BASE_PROVA, `casca-${frente}-${tema}`);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11pend');
const BUNDLE = path.join(BASE_PROVA, 'bundle-meu.app');
const APP_NOVO = path.join(BASE, 'SummaTauriB11Pend.app');
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const runtime = path.join(BASE, 'casca');
/* Base comum (fix-isolamento): raiz + pasta da casca registradas
   para o gancho de saída encerrar o serve e apagar o
   armazenamento webview desta prova. */
const iso = criarBaseIsolada('provar-tauri-b11pend', BASE);
registrarRaizDaProva(iso, BASE);
registrarDirCascaDaProva(iso, runtime);
const T1 = 1780000000000;
const T2 = 1780086400000;

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Caminho do fake do OpenCode do repositório. */
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}

/** Geometria da janela do pid via janela.swift. @param {number} pid @returns {Promise<string>} */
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

/** Foto só da janela (ativa o app antes — janela oculta sai preta). @param {number} pid @param {string} destino */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]).catch(() => null);
  await esperar(800);
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  const dims = await execFileP('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino]);
  console.log(`foto-janela: ${destino} :: ${String(dims.stdout).replace(/\s+/g, ' ').trim()}`);
}

/** @param {number} pid @param {string[]} args uma leva do gestos.swift */
async function gestos(pid, ...args) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...args], {timeout: 60000});
}

/** Linhas do desk.log do runtime isolado (SUMMA_CASCA do shim). */
function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/** Espera um padrão no desk.log (sonda/boot) com teto. @param {RegExp} padrao @param {number} ms @returns {Promise<boolean>} */
async function esperarNoLog(padrao, ms) {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    if (padrao.test(lerDeskLog())) return true;
    await esperar(400);
  }
  return padrao.test(lerDeskLog());
}

if (!existsSync(BIN) && !existsSync(BUNDLE)) throw new Error(`bundle de prova ausente: ${BUNDLE} (build + ditto antes)`);
rmSync(APP_NOVO, {recursive: true, force: true});
cpSync(BUNDLE, APP_NOVO, {recursive: true});
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
presetB11pendPorte({runtime, tema, opencodePath: ambiente_fake_path(), instanteMs: T1, instante2Ms: T2});
const homeIso = path.join(BASE, 'home');
rmSync(homeIso, {recursive: true, force: true});
mkdirSync(homeIso, {recursive: true});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
const filho = lancarAppIsolado(iso, BIN, [], {
  env: ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_LADO_PROVA: SONDA,
    SUMMA_NATIVO_FAKE_OPENCODE: ambiente_fake_path(),
    SUMMA_NATIVO_RELOGIO_FIXO_MS: '1752700000000',
    CORES_FORCADAS: tema === 'escuro'
      ? 'fundo:#1f1d1a;superficie:#33302a;'
      : 'fundo:#f7f4ec;superficie:#ffffff;',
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

const resumo = [];
try {
  const limiteJanela = Date.now() + 45000;
  let geo = '';
  for (;;) {
    geo = await geometriaJanela(filho.pid).catch(() => '');
    if (geo) break;
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu; log: ${log.join('').slice(-600)}`);
    await esperar(500);
  }
  console.log(`janela: ${geo} frente=${frente} tema=${tema} sonda=${SONDA || '(mini por gesto)'}`);

  if (frente === 'export') {
    const ok = await esperarNoLog(/sondaExportPend toast=/, 90000);
    resumo.push(`sondaExportPend toast logado: ${ok ? 'sim' : 'NÃO (timeout)'}`);
    console.log(resumo[resumo.length - 1]);
    if (!ok) throw new Error('sonda de exportar não concluiu (sem toast no log)');
    /* Foto rápida do toast (sem a espera de ativação): ativa e captura. */
    await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(filho.pid)]).catch(() => null);
    await esperar(350);
    {
      const [wid] = (await geometriaJanela(filho.pid)).split(/\s+/);
      const destino = path.join(CAPTURAS, `tauri-${tema}-export-erro.png`);
      await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
      const dims = await execFileP('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino]);
      console.log(`foto-janela (toast erro, rápida): ${destino} :: ${String(dims.stdout).replace(/\s+/g, ' ').trim()}`);
    }
  } else if (frente === 'mini') {
    const boot = await esperarNoLog(/REAL desk\.connect/, 90000);
    resumo.push(`boot connect real: ${boot ? 'sim' : 'NÃO (timeout)'}`);
    console.log(resumo[resumo.length - 1]);
    if (!boot) throw new Error('connect do tutor boot não logou');
    await esperar(3000);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-mini-desligada.png`));
    /* ⌘⇧M real (gestos cmdshift, virtualKey 46 = M): o renderer entra em
       mini-mode; no porte o host é stub e a janela NÃO encolhe. */
    await gestos(filho.pid, 'cmdshift', '46', 'wait', '2500');
    const stub = /STUB desk\.miniMode/.test(lerDeskLog());
    resumo.push(`STUB desk.miniMode no log: ${stub ? 'sim' : 'não'}`);
    console.log(resumo[resumo.length - 1]);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-mini-ligada.png`));
  } else if (frente === 'quadro') {
    const ok = await esperarNoLog(/sondaQuadroPend (livre apos clique|erro:)/, 120000);
    resumo.push(`sondaQuadroPend concluiu: ${ok ? 'sim' : 'NÃO (timeout)'}`);
    console.log(resumo[resumo.length - 1]);
    if (!ok) throw new Error('sonda do quadro não concluiu');
    await esperar(1800);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-quadro.png`));
  } else if (frente === 'estatico') {
    /* Foto do estado semeado (mesa), para frentes paradas por DECISÃO:
       prova o tamanho e o tema do porte, sem fluxo de produto. */
    const boot = await esperarNoLog(/REAL desk\.connect/, 90000);
    resumo.push(`boot connect real: ${boot ? 'sim' : 'NÃO (timeout)'}`);
    console.log(resumo[resumo.length - 1]);
    if (!boot) throw new Error('connect do tutor boot não logou');
    await esperar(3000);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-estatico.png`));
  } else {
    const ok = await esperarNoLog(/sondaF11.*figura-ok: true png=true pixelMagenta=true/, 120000);
    resumo.push(`figura11 png+magenta no DOM: ${ok ? 'sim' : 'NÃO (timeout)'}`);
    console.log(resumo[resumo.length - 1]);
    if (!ok) throw new Error('sonda blob figura11 não confirmou png/magenta');
    await esperar(800);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-blob.png`));
  }
} finally {
  await derrubar();
  const padrao = {
    export: /exportChat|estudoGravar|exportacao|sondaExportPend/,
    mini: /miniMode|sondaMini|desk\.connect/,
    quadro: /sondaQuadroPend|quadroOpenFromCourse|quadroOpen|listaQuadro|desk\.connect/,
    blob: /sondaF11|figura/,
    estatico: /desk\.init|desk\.connect/,
  }[frente];
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n').filter((l) => padrao.test(l));
  const destinoLog = path.join(CAPTURAS, `tauri-${tema}-${frente}.log`);
  writeFileSync(destinoLog, [`frente=${frente} tema=${tema}`, ...resumo, ...linhas].join('\n') + '\n');
  console.log(`--- linhas ${frente} (${linhas.length}) em ${destinoLog} ---`);
  for (const linha of [`frente=${frente} tema=${tema}`, ...resumo, ...linhas]) console.log(linha);
}

