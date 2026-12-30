// @ts-check
/* B.11 fatia 16 — título/zoom por janela: a sonda detach (fatia 5)
   solta o chat lateral pela casca real; o dump AX do pid lista as
   duas janelas com seus títulos nativos. Esperado (espelho do fiel,
   sidechat-detach.mjs:150): a lateral solta intitula-se pelo texto de
   #sidechat-title (ou "Chat lateral") e a principal segue
   "Summa — matéria" — antes desta fatia a lateral nascia fixa
   "Chat lateral" e o título/zoom dela pintavam na principal.
   Bundle copiado para base própria em /tmp. Uso:
   node scripts/provar-tauri-b11f16-lateral.mjs */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE = '/tmp/summa-b11f16-prova/tauri-lateral';
const APP_NOVO = path.join(BASE, 'SummaTauriB11F16.app');
const BUNDLE = process.env.SUMMA_B11F16_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f16');

const esperar = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build antes)`);
rmSync(APP_NOVO, {recursive: true, force: true});
cpSync(BUNDLE, APP_NOVO, {recursive: true});
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});

const runtime = path.join(BASE, 'casca');
const iso = criarBaseIsolada('provar-tauri-b11f16-lateral');
rmSync(runtime, {recursive: true, force: true});
mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
const PASTA_CURSO = path.join(runtime, 'curso-b1');
mkdirSync(path.join(PASTA_CURSO, 'material'), {recursive: true});
const caminhoFake = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
  vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
  opencodePath: caminhoFake,
  courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: PASTA_CURSO, color: '#graphite'}],
  hiddenCourses: [],
})}\n`);
writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
  theme: 'light', chatWidth: 390, pdfSplit: 0.5,
  releaseNotesSeen: '1.5.3',
})}\n`);
writeFileSync(path.join(runtime, 'janela-limites.json'), `${JSON.stringify({x: 120, y: 40, width: 1600, height: 1020})}\n`);

const homeIso = path.join(BASE, 'home');
rmSync(homeIso, {recursive: true, force: true});
mkdirSync(homeIso, {recursive: true});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
conferirSementeSintetica(runtime, 'Cálculo ILucas');
const filho = lancarAppIsolado(iso, BIN, [], {
  env: ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TEMA: 'claro',
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_LADO_PROVA: 'detach',
    SUMMA_NATIVO_FAKE_OPENCODE: caminhoFake,
  }),
  stdio: ['ignore', 'pipe', 'pipe'],
});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

try {
  const limite = Date.now() + 120000;
  let soltou = false;
  while (Date.now() < limite && !soltou) {
    soltou = /janela lateral solta/.test(`${lerDeskLog()}\n${log.join('')}`);
    if (!soltou) await esperar(500);
  }
  console.log(`lateral solta pela sonda: ${soltou ? 'sim' : 'NÃO (timeout)'}`);
  if (!soltou) throw new Error(`a sonda detach não soltou a lateral; fim do log: ${log.join('').slice(-800)}`);
  /* Folga para o shim da lateral publicar título/ocultar a mesa. */
  await esperar(4000);
  const destinoAx = path.join(CAPTURAS, 'tauri-lateral-ax.txt');
  try {
    const ax = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ax-arvore.swift'), String(filho.pid), '200'], {timeout: 90000});
    const cabecalhos = String(ax.stdout).split('\n').filter((l) => /^JANELA/.test(l));
    writeFileSync(destinoAx, `${ax.stdout}\n${ax.stderr}`);
    console.log(`ax: ${destinoAx}`);
    for (const linha of cabecalhos) console.log(linha);
  } catch (erro) {
    const detalhe = erro && typeof erro === 'object' && 'stderr' in erro ? String(erro.stderr).trim() : String(erro);
    writeFileSync(destinoAx, `AX FALHOU: ${detalhe}\n`);
    console.log(`ax FALHOU: ${detalhe.split('\n')[0]}`);
  }
} finally {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
  const marcos = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /sondaSidechatDetach|lateral solta|titulo/i.test(l));
  console.log(`--- marcos (${marcos.length}) ---`);
  for (const linha of marcos.slice(-30)) console.log(linha);
}
