// @ts-check
/* Prova GUI da fatia 11 (executor: figura impressa + diálogo de revisão):
   cópia isolada do bundle sob ~/Library/Caches/summa-nativo/casca-b11f11-prova/,
   SUMMA_NATIVO_LADO_PROVA=figura11|revisao11, tema por SUMMA_NATIVO_TEMA,
   marcos `sondaF11` no desk.log, janela fotografada por pid. A sonda
   `revisao11` abre o diálogo pelo executor de verdade e clica Aprovar
   (botão real) segundos depois da foto — o `revisao-ok` do log e o item em
   review.json nos dados isolados fecham a prova. Uso:
   node scripts/provar-tauri-b11f11.mjs <figura11|revisao11> <claro|escuro>
   B15: sem o marco `...-ok: true` no log o script sai com código 1 (o
   clique/marco é a prova automática, não só a foto). SUMMA_B11_PROVA_BASE
   troca a base isolada (padrão: a cópia sob o cache); SUMMA_B11_PROVA_ROTULO
   troca o prefixo dos arquivos em capturas/ (padrão casca-b11f11). */
import {spawn} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo');
const BUNDLE_COPIA = path.join(CACHE, 'casca-b11f11-prova/app/Summa.app');
const BUNDLE = existsSync(path.join(BUNDLE_COPIA, 'Contents/MacOS/summa-nativo-tauri'))
  ? BUNDLE_COPIA
  : path.join(CACHE, 'target-tauri/release/bundle/macos/Summa.app');
const BIN = path.join(BUNDLE, 'Contents/MacOS/summa-nativo-tauri');
const BASE = process.env.SUMMA_B11_PROVA_BASE || path.join(CACHE, 'casca-b11f11-prova');
const ROTULO = process.env.SUMMA_B11_PROVA_ROTULO || 'casca-b11f11';
const CAPTURAS = path.join(RAIZ_TAURI, 'capturas');
const modo = process.argv[2] === 'revisao11' ? 'revisao11' : 'figura11';
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';

if (!existsSync(BIN)) {
  console.error(`bundle da fatia 11 não encontrado: ${BIN} (rode o build assinado antes)`);
  process.exit(2);
}
mkdirSync(path.join(BASE, 'dados-isolados'), {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
const perfil = path.join(BASE, 'perfil');
const runtime = path.join(BASE, 'runtime');
const iso = criarBaseIsolada('provar-tauri-b11f11');
mkdirSync(perfil, {recursive: true});
mkdirSync(runtime, {recursive: true});
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_DIR: path.join(BASE, 'dados-isolados'),
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_MODO_VISUAL: '1',
  SUMMA_NATIVO_LADO_PROVA: modo,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_MEDIR: '1',
  SUMMA_NATIVO_FAKE_OPENCODE: process.env.SUMMA_NATIVO_FAKE_OPENCODE ||
    path.join(RAIZ_TAURI, 'testes-fakes', 'fake-opencode.mjs'),
});
mkdirSync(ambiente.TMPDIR, {recursive: true});
/* Fatia curta: bounds forçados iguais aos do lado fiel (1191×763 lógicos,
   2382×1526 px) — sem isto o par blob saía 1800×1336 × 2382×1526. O estado
   reaproveitado é fundido, não substituído; o arquivo de limites antigo sai. */
try { rmSync(path.join(runtime, 'janela-limites.json'), {force: true}); } catch {}
/* Fatia curta: sem config/curso semeados o boot trava após o registro do
   shim (a prova manual com runtime semeado marcava figura-ok: true). */
mkdirSync(path.join(runtime, 'curso-b1', 'material'), {recursive: true});
mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
try {
  const cfg = path.join(runtime, 'config.json');
  if (!existsSync(cfg)) {
    writeFileSync(cfg, JSON.stringify({
      vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
      opencodePath: '', courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: path.join(runtime, 'curso-b1'), color: '#graphite'}],
      hiddenCourses: [],
    }));
  }
} catch {}
{
  const destino = path.join(runtime, 'estado.json');
  let estado = {};
  try { estado = JSON.parse(readFileSync(destino, 'utf8')); } catch {}
  estado.bounds = {x: 69, y: 49, width: 1191, height: 763};
  writeFileSync(destino, JSON.stringify(estado));
}

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** @param {number} pid @param {string} destino */
/* O6: `screencapture -l` quer o id da JANELA, não o pid — o helper
   `janela.swift` das fatias anteriores resolve pid → window id. */
async function fotografarJanela(pid, destino) {
  const {execFileSync} = await import('node:child_process');
  mkdirSync(path.dirname(destino), {recursive: true});
  const saida = execFileSync('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], {encoding: 'utf8'});
  const wid = String(saida).trim().split(/\s+/)[0];
  if (!wid) throw new Error(`janela.swift não achou janela do pid ${pid}`);
  /* Fatia curta: ativa o app antes da foto — com a janela oculta o
     WKWebView não pinta e o screencapture sai preto. */
  try { execFileSync('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)], {encoding: 'utf8'}); } catch {}
  await new Promise((r) => setTimeout(r, 800));
  execFileSync('/usr/sbin/screencapture', ['-x', '-o', '-l', wid, destino], {encoding: 'utf8'});
  console.log(`foto-janela: ${destino}`);
}

/** @param {string} trecho @param {number} limiteMs @returns {Promise<boolean>} */
async function esperarMarco(trecho, limiteMs = 240000) {
  const caminhoLog = path.join(runtime, 'desk.log');
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    try {
      if (readFileSync(caminhoLog, 'utf8').includes(trecho)) return true;
    } catch { /* desk.log ainda não existe */ }
    await esperar(400);
  }
  return false;
}

const caminhoLog = path.join(runtime, 'desk.log');
/* Log limpo por corrida: o marco é da sonda DESTA subida, não de uma manual. */
try { unlinkSync(caminhoLog); } catch { /* ainda não existe */ }
conferirSementeSintetica(runtime, 'Cálculo ILucas');
const filho = lancarAppIsolado(iso, BIN, [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
/* Fatia curta: ativa em laço enquanto a sonda imprime a prévia — com a
   janela oculta a impressão trava e o marco nunca chega; uma ativação só
   no início também não basta (outra janela pode tomar o foco depois). O
   helper casa pelo pid e é no-op antes de o app existir. */
/* Na figura11 o laço cobre a espera inteira do marco (240 voltas): com 60
   voltas a impressão seguia travada aqui — a janela disputada por outra
   app perdia a visibilidade sustentada de que a impressão precisa, mesmo
   com ativações no arranque. Recaptura B.11 (rodadas medidas no log). */
const voltasLimite = modo === 'figura11' ? 240 : 60;
for (let tentativaA = 0; tentativaA < voltasLimite; tentativaA++) {
  try {
    execFileSync('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(filho.pid)], {encoding: 'utf8'});
  } catch { /* helper indisponível nesta volta */ }
  try { if (readFileSync(caminhoLog, 'utf8').includes('figura-ok')) break; } catch { /* sem log ainda */ }
  await esperar(500);
}
const logStdout = [];
filho.stderr.on('data', (pedaco) => logStdout.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => logStdout.push(String(pedaco)));

/** @returns {Promise<void>} */
async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
}

/* B15: marco presente não basta — a linha tem de afirmar `true`. Sem
   isso o script sai 1: a prova é automática, não só a foto. */
let falhou = false;
/** @param {string} trecho @returns {boolean} */
function marcoAfirmado(trecho) {
  try {
    return readFileSync(caminhoLog, 'utf8').includes(trecho);
  } catch { return false; }
}

try {
  console.log(`subiu pid=${filho.pid} modo=${modo} tema=${tema}`);
  if (modo === 'figura11') {
    const ok = await esperarMarco('figura-ok');
    console.log('marco figura-ok:', ok);
    await esperar(600);
    if (ok) await fotografarJanela(filho.pid, path.join(CAPTURAS, `${ROTULO}-figura-${tema}.png`));
    falhou = !marcoAfirmado('figura-ok: true');
  } else {
    const aberta = await esperarMarco('revisao-aberta');
    console.log('marco revisao-aberta:', aberta);
    await esperar(600);
    if (aberta) await fotografarJanela(filho.pid, path.join(CAPTURAS, `${ROTULO}-revisao-${tema}.png`));
    const fim = await esperarMarco('revisao-ok', 60000);
    console.log('marco revisao-ok:', fim);
    await esperar(700);
    if (fim) await fotografarJanela(filho.pid, path.join(CAPTURAS, `${ROTULO}-revisao-aprovada-${tema}.png`));
    falhou = !fim || !marcoAfirmado('revisao-ok: true');
  }
  console.log('--- desk.log (sondaF11) ---');
  try {
    for (const l of readFileSync(caminhoLog, 'utf8').split('\n')) {
      if (l.includes('sondaF11')) console.log(l.slice(0, 300));
    }
  } catch { /* sem log */ }
} finally {
  await derrubar();
}
console.log('processo encerrado; runtime preservado em', runtime);
if (falhou) {
  console.error(`prova GUI reprovada: marco da sonda não afirmou true (modo=${modo} tema=${tema})`);
  process.exit(1);
}
