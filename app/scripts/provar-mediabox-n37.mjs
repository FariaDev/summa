// @ts-check
/* Prova da decisão nº 37 (MediaBox A4): a MESMA matéria sintética
   (sonda d2d3 do porte: 'Aula de óptica', 60 parágrafos) é gerada em
   PDF pela 1.5.3 isolada (fonte própria em /tmp/summa-n37-prova/ref153,
   desk copiado + npm ci + electron, como em capturar-153-*) e pelo
   porte isolado (bundle em CARGO_TARGET_DIR, sonda d2d3 via
   SUMMA_NATIVO_LADO_PROVA). Os dois lados lançam com base isolada de
   isolamento-captura.mjs (--user-data-dir temporário na fiel,
   HOME/TMPDIR temporários nos dois, runtime semeado no porte) e a
   guarda exigirMateriaSintetica/conferirSementeSintetica aborta se o
   marcador sintético não aparecer. No fim, `pdfinfo` dos dois PDFs é
   impresso lado a lado (MediaBox e páginas). Saída 1 se algum lado
   não gerar PDF ou se o MediaBox do porte divergir do da fiel;
   contagem de páginas divergente avisa sem falhar (registrar a causa
   é trabalho do RESULTADO, não igualdade forçada aqui).
   Uso: node scripts/provar-mediabox-n37.mjs */
import {spawn, execFile, execFileSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {INSTANTE_CONGELADO_MS, semearRuntimeMediaboxN37} from './semente-estado-travado.mjs';

const execFileP = promisify(execFile);
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-n37-prova';
const FONTE = path.join(BASE_PROVA, 'ref153');
const BIN_ELECTRON = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const SCRIPT_FIEL = path.join(RAIZ_SCRIPTS, 'sondar-fiel-material-pdf.cjs');
const PDF_FIEL = path.join(BASE_PROVA, 'fiel-aula-de-optica.pdf');
const BUNDLE = process.env.SUMMA_N37_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BASE_PORTE = path.join(BASE_PROVA, 'porte');
const APP_PORTE = path.join(BASE_PORTE, 'SummaTauriN37.app');
const BIN_PORTE = path.join(APP_PORTE, 'Contents/MacOS/summa-nativo-tauri');
const RUNTIME = path.join(BASE_PORTE, 'casca');
const PDF_PORTE = path.join(RUNTIME, 'free/s1/materials/Aula de óptica.pdf');
const MARCADOR = 'Aula de prova: óptica geométrica';

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Prepara a fonte fiel própria (desk copiado + electron), uma vez. */
async function prepararFonte() {
  if (existsSync(BIN_ELECTRON)) return;
  mkdirSync(BASE_PROVA, {recursive: true});
  rmSync(FONTE, {recursive: true, force: true});
  cpSync('/tmp/summa-nativo-ref/desk', FONTE, {recursive: true});
  await execFileP('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: FONTE, timeout: 240000});
  await execFileP('node', ['node_modules/electron/install.js'], {cwd: FONTE, timeout: 240000});
  console.log(`fonte fiel preparada em ${FONTE}`);
}

/** @param {string} caminho @returns {{paginas: string, tamanho: string, caixaCrua: string}} */
function medirPdf(caminho) {
  const saida = execFileSync('pdfinfo', [caminho], {encoding: 'utf8'});
  const paginas = /^Pages:\s*(.+)$/m.exec(saida)?.[1] || '?';
  const tamanho = /^Page size:\s*(.+)$/m.exec(saida)?.[1] || '?';
  const cru = readFileSync(caminho).toString('latin1');
  const caixaCrua = /\/MediaBox \[([^\]]+)\]/.exec(cru)?.[1] || '?';
  return {paginas, tamanho, caixaCrua};
}

/** Lado fiel: Electron isolado chamando o renderPdf da 1.5.3. */
async function rodarFiel() {
  const iso = criarBaseIsolada('mediabox-n37-fiel');
  console.log(`[fiel] base isolada ${iso.base}`);
  const filho = lancarAppIsolado(iso, BIN_ELECTRON, [SCRIPT_FIEL, ...argumentosElectronIsolados(iso)], {
    env: ambienteIsolado(iso, {SUMMA_N37_DESK: FONTE, SUMMA_N37_OUT: PDF_FIEL}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  filho.stdout.on('data', (pedaco) => { log += String(pedaco); });
  filho.stderr.on('data', (pedaco) => { log += String(pedaco); });
  const codigo = await new Promise((resolve) => {
    const timer = setTimeout(() => { filho.kill('SIGKILL'); resolve('timeout'); }, 120000);
    filho.on('close', (c) => { clearTimeout(timer); resolve(c); });
  });
  console.log(`[fiel] exit=${codigo}\n${log.trim()}`);
  exigirMateriaSintetica(log, MARCADOR);
  if (codigo !== 0 || !existsSync(PDF_FIEL)) {
    throw new Error(`[fiel] sem PDF gerado (exit=${codigo}); log acima`);
  }
  return medirPdf(PDF_FIEL);
}

/** Lado porte: app real isolado, sonda d2d3 gera o PDF do material. */
async function rodarPorte() {
  if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (build antes)`);
  mkdirSync(BASE_PORTE, {recursive: true});
  rmSync(APP_PORTE, {recursive: true, force: true});
  cpSync(BUNDLE, APP_PORTE, {recursive: true});
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  semearRuntimeMediaboxN37(RUNTIME, instanteMs);
  conferirSementeSintetica(RUNTIME, 'Cálculo ILucas');
  const iso = criarBaseIsolada('mediabox-n37-porte');
  const paiEscolhido = path.join(BASE_PORTE, 'pai-escolhido');
  mkdirSync(paiEscolhido, {recursive: true});
  console.log(`[porte] base isolada ${iso.base}; runtime ${RUNTIME}`);
  const filho = lancarAppIsolado(iso, BIN_PORTE, [], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_LIVRE: '1',
      SUMMA_NATIVO_CASCA_DIR: RUNTIME,
      SUMMA_NATIVO_TEMA: 'light',
      SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_LADO_PROVA: 'd2d3',
      SUMMA_NATIVO_CASCA_ESCOLHA: paiEscolhido,
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  filho.stdout.on('data', (pedaco) => { log += String(pedaco); });
  filho.stderr.on('data', (pedaco) => { log += String(pedaco); });
  const lerDeskLog = () => {
    try { return readFileSync(path.join(RUNTIME, 'desk.log'), 'utf8'); } catch { return ''; }
  };
  try {
    const limite = Date.now() + 180000;
    let fim = false;
    while (Date.now() < limite && !fim) {
      const texto = `${lerDeskLog()}\n${log}`;
      fim = /sondaD2D3/.test(texto) && /sondaD2D3.*fim/.test(texto);
      if (!fim) await esperar(500);
    }
    console.log(`[porte] sonda d2d3 terminou: ${fim ? 'sim' : 'NÃO (timeout)'}`);
    const linhas = `${lerDeskLog()}\n${log}`.split('\n')
      .filter((l) => /sondaD2D3|casca-material-pdf/.test(l));
    for (const linha of linhas) console.log(`[porte] ${linha}`);
    exigirMateriaSintetica(linhas.join('\n'), 'Aula de óptica.pdf');
  } finally {
    try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
    await esperar(900);
    if (filho.exitCode === null && filho.signalCode === null) {
      try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
      await esperar(400);
    }
  }
  if (!existsSync(PDF_PORTE)) throw new Error(`[porte] PDF não gerado: ${PDF_PORTE}`);
  return medirPdf(PDF_PORTE);
}

await prepararFonte();
const fiel = await rodarFiel();
const porte = await rodarPorte();
console.log('--- comparação (pdfinfo dos dois lados, mesma matéria) ---');
console.log(`fiel : páginas=${fiel.paginas} tamanho=${fiel.tamanho} MediaBox=[${fiel.caixaCrua}]`);
console.log(`porte: páginas=${porte.paginas} tamanho=${porte.tamanho} MediaBox=[${porte.caixaCrua}]`);
const mesmaCaixa = fiel.caixaCrua.split(/\s+/).join(' ') === porte.caixaCrua.split(/\s+/).join(' ')
  || fiel.tamanho === porte.tamanho;
if (!mesmaCaixa) {
  console.log('RESULTADO: MediaBox DIVERGE entre fiel e porte');
  process.exit(1);
}
if (fiel.paginas !== porte.paginas) {
  console.log(`AVISO: número de páginas diverge (fiel=${fiel.paginas} porte=${porte.paginas}); investigar a causa no RESULTADO, sem forçar igualdade`);
} else {
  console.log(`RESULTADO: mesmo número de páginas (${fiel.paginas}) e MediaBox igual`);
}
