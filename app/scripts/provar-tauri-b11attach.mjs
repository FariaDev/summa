// @ts-check
/* B.11 par visual attachChatPDF — lado PORTE: lança o binário do
   bundle (cópia na base isolada, nunca muta o bundle) com a sonda
   `attachpar` (shim-boot), que entrega o PDF sintético à bandeja do
   chat pela entrega real do drop nativo (`tratarPdfSoltado` sobre
   `#chat`): o handler fiel do renderer chama `desk.attachChatPDF`
   real (Rust validar → contar pdf.js → conceder) e o chip aparece
   no composer. O gesto `attachparimg` entrega a imagem sintética
   pelo mesmo drop DOM (imagem solta pelo SO não é roteada pelo
   porte — DECISÃO R4 nº 6, limite da foto). Isolamento obrigatório
   (scripts/isolamento-captura.mjs): SUMMA_NATIVO_CASCA_DIR/HOME/
   TMPDIR temporários, semente sintética conferida antes do spawn e
   guarda de matéria sintética no log da sonda antes da foto; bounds
   1191×763 (=2382×1526 px @2x, o padrão do porte).
   Bundle: SUMMA_ATTACH_BUNDLE_APP ou o padrão do cache compartilhado.
   Saída: capturas-prova-b11attach/tauri-{tema}-{attach,imagem}.png
   Uso: node scripts/provar-tauri-b11attach.mjs [claro|escuro|ambos] [pdf|imagem] */
import {execFile, spawn, spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {definirTemaB11attachPorte, presetB11attachPorte} from './semente-estado-travado.mjs';
import {gerarPdfSintetico} from './gerar-pdf-sintetico.mjs';

const execFileP = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SAIDA = path.join(RAIZ, 'capturas-prova-b11attach');
const GESTOS = path.join(RAIZ, 'scripts/gestos.swift');
const ATIVAR = path.join(RAIZ, 'scripts/ativar-app.swift');
const GERADOR_PNG = path.join(RAIZ, 'scripts/gerar-png-openimage.py');
const argTema = process.argv[2] || 'ambos';
const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
  : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
const GESTO = process.argv[3] || 'pdf';
if (!TEMAS.length || (GESTO !== 'pdf' && GESTO !== 'imagem')) {
  console.error(`uso: tema=${JSON.stringify(argTema)} gesto=${JSON.stringify(GESTO)}; esperado tema claro|escuro|ambos e gesto pdf|imagem`);
  process.exit(2);
}
const BUNDLE_APP = process.env.SUMMA_ATTACH_BUNDLE_APP
  || path.join(homedir(), 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app');
const NOME_CURSO = 'Estudo (B.1)';
const NOME_PDF = 'aula-sintetica.pdf';
const NOME_PNG = 'figura-sintetica.png';
const FAKE = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
const inicioSessao = (() => {
  const d = new Date();
  d.setHours(5, 57, 0, 0);
  return d.getTime();
})();

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Maior janela do pid (op `janela` do gestos.swift: id + retângulo).
 * @param {number} pid
 * @returns {Promise<{id: number, x: number, y: number, w: number, h: number}>}
 */
async function janelaDoPid(pid) {
  const {stdout} = await execFileP('/usr/bin/swift', [GESTOS, String(pid), 'janela'], {timeout: 30000});
  const [id, x, y, w, h] = stdout.trim().split(/\s+/).map(Number);
  return {id, x, y, w, h};
}

/**
 * Dimensões em pixels de um PNG recém-capturado (sips).
 * @param {string} arquivo @returns {Promise<string>}
 */
async function dimensoesPng(arquivo) {
  const {stdout} = await execFileP('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', arquivo], {timeout: 15000});
  return stdout.trim().split('\n').slice(1).join(' ').trim();
}

/**
 * Gera o arquivo sintético do gesto sob anexo-sintetico/ (PNG ou PDF).
 * @param {string} caminhoAnexo
 */
function gerarAnexo(caminhoAnexo) {
  if (GESTO === 'imagem') {
    const gerado = spawnSync('/opt/homebrew/bin/python3', [GERADOR_PNG, caminhoAnexo], {encoding: 'utf8', timeout: 60000});
    if (gerado.status !== 0 || !existsSync(caminhoAnexo)) {
      throw new Error(`gerador do PNG falhou: status=${gerado.status} stderr=${JSON.stringify(gerado.stderr)}`);
    }
    console.log(`[semente] PNG sintético: ${caminhoAnexo} (${gerado.stdout.trim()})`);
    return;
  }
  writeFileSync(caminhoAnexo, gerarPdfSintetico());
  console.log(`[semente] PDF sintético: ${caminhoAnexo}`);
}

/**
 * Derruba o binário do porte pela árvore de processos (o filho sai junto).
 * @param {import('node:child_process').ChildProcessWithoutNullStreams | null} filho
 */
async function derrubarFilho(filho) {
  if (!filho?.pid) return;
  try {
    const {stdout} = await execFileP('/bin/ps', ['-o', 'pid=,ppid=', '-ax'], {timeout: 15000});
    const filhos = new Map();
    for (const linha of stdout.split('\n')) {
      const m = linha.trim().match(/^(\d+)\s+(\d+)$/);
      if (m) filhos.set(Number(m[2]), Number(m[1]));
    }
    const alvos = [filho.pid];
    let achou = true;
    while (achou) {
      achou = false;
      for (const [ppid, pid] of filhos) {
        if (alvos.includes(ppid) && !alvos.includes(pid)) { alvos.push(pid); achou = true; }
      }
    }
    for (const pid of alvos) { try { process.kill(pid, 'SIGKILL'); } catch { /* já morto */ } }
  } catch { /* ps falhou: mata o filho direto abaixo */ }
  try { filho.kill('SIGKILL'); } catch { /* já morto */ }
  await dormir(800);
}

/**
 * Roda um tema: lança o porte isolado com a sonda attachpar, espera o
 * chip no log da sonda e fotografa a janela do app.
 * @param {string} bin @param {string} tema
 * @param {{runtime: string, caminhoAnexo: string}} paths
 * @returns {Promise<string>} caminho da foto
 */
async function fotografarTema(bin, tema, iso, paths) {
  /* O tema entra no estado.json semeado (tema por execução, como no R2). */
  definirTemaB11attachPorte({runtimeDir: paths.runtime, tema});
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: paths.runtime,
    SUMMA_NATIVO_LADO_PROVA: GESTO === 'imagem' ? 'attachparimg' : 'attachpar',
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  const filho = lancarAppIsolado(iso, bin, [], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let log = '';
  filho.stdout.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  const rotuloFoto = GESTO === 'imagem' ? 'imagem' : 'attach';
  const saidaApp = path.join(SAIDA, `tauri-${tema}-${rotuloFoto}.png`);
  try {
    const textoCompleto = () => {
      const deskLog = path.join(paths.runtime, 'desk.log');
      return (existsSync(deskLog) ? readFileSync(deskLog, 'utf8') : '') + log;
    };
    const esperarNoLog = async (/** @type {string} */ trecho, /** @type {string} */ rotulo) => {
      const fim = Date.now() + 120000;
      while (Date.now() < fim) {
        const texto = textoCompleto();
        if (texto.includes(trecho)) return texto;
        if (texto.includes('sondaAttachPar erro=') || texto.includes('sondaAttachPar "erro:') || texto.includes('chip visivel=NÃO')) break;
        if (filho.exitCode !== null) break;
        await dormir(400);
      }
      const linhasSonda = textoCompleto().split('\n').filter((l) => l.includes('sondaAttachPar') || l.includes('sondaDispatch') || l.includes('desk.readImage') || l.includes('attachChatPDF')).join('\n').slice(-2000);
      throw new Error(`timeout esperando ${rotulo} (${JSON.stringify(trecho)}); linhas da sonda/readImage:\n${linhasSonda || '(nenhuma)'}\nlog=${textoCompleto().slice(-800)}`);
    };
    /* Guarda dura: a sonda só entrega com a matéria sintética visível;
       o log dela é a prova lida antes de qualquer foto. */
    const textoGuarda = await esperarNoLog('guarda sintetica visivel=', 'guarda de matéria da sonda');
    exigirMateriaSintetica(textoGuarda, 'guarda sintetica visivel=sim');
    console.log(`[tauri-${tema}] guarda sintética OK (log da sonda)`);
    const textoChip = await esperarNoLog('chip visivel=', 'chip do anexo na bandeja');
    const linhaChip = textoChip.split('\n').filter((l) => l.includes('sondaAttachPar') && l.includes('chip visivel=')).pop() || '';
    console.log(`[tauri-${tema}] ${linhaChip.trim()}`);
    if (linhaChip.includes('chip visivel=NÃO')) {
      throw new Error(`sonda attachpar sem chip: ${linhaChip.trim()}; log=${textoCompleto().slice(-1500)}`);
    }
    if (GESTO === 'pdf') {
      const linhaReal = textoChip.split('\n').filter((l) => l.includes('REAL desk.attachChatPDF')).pop() || '';
      console.log(`[tauri-${tema}] ${linhaReal.trim() || '(linha REAL attachChatPDF ausente no log lido)'}`);
      if (!linhaReal.includes(NOME_PDF)) throw new Error(`método real attachChatPDF não logou o PDF sintético; log=${textoCompleto().slice(-1500)}`);
    }
    const pid = filho.pid;
    if (!pid) throw new Error('processo do porte sem pid para a foto');
    await execFileP('/usr/bin/swift', [ATIVAR, String(pid)], {timeout: 30000}).catch(() => null);
    await dormir(700);
    const janela = await janelaDoPid(pid);
    console.log(`[tauri-${tema}] janela: ${JSON.stringify(janela)}`);
    await execFileP('/usr/sbin/screencapture', ['-l', String(janela.id), '-o', '-x', saidaApp], {timeout: 30000});
    const dims = await dimensoesPng(saidaApp);
    console.log(`[foto] ${saidaApp} :: ${dims}`);
    if (!dims.includes('2382') || !dims.includes('1526')) {
      throw new Error(`foto fora do tamanho do par: ${dims}; esperado 2382 1526`);
    }
    return saidaApp;
  } finally {
    await derrubarFilho(/** @type {import('node:child_process').ChildProcessWithoutNullStreams} */ (filho));
  }
}

async function principal() {
  const binOrigem = path.join(BUNDLE_APP, 'Contents/MacOS/summa-nativo-tauri');
  if (!existsSync(binOrigem)) {
    throw new Error(`bundle do porte ausente: ${binOrigem} esperado; recebido: sem o binário — build via scripts/build-macos-assinado.sh direto antes da captura`);
  }
  const iso = criarBaseIsolada('provar-tauri-b11attach');
  const paths = presetB11attachPorte({
    ...iso, opencodePath: FAKE, inicioSessao, nomeAnexo: GESTO === 'imagem' ? NOME_PNG : NOME_PDF,
  });
  gerarAnexo(paths.caminhoAnexo);
  /* Guarda de semente antes do spawn: o config isolado é o sintético. */
  conferirSementeSintetica(paths.runtime, NOME_CURSO);
  const app = path.join(iso.base, 'bundle-meu.app');
  cpSync(BUNDLE_APP, app, {recursive: true});
  const bin = path.join(app, 'Contents/MacOS/summa-nativo-tauri');
  console.log(`[isolamento] base=${iso.base} casca=${paths.runtime} anexo=${paths.caminhoAnexo} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    for (const tema of TEMAS) {
      const foto = await fotografarTema(bin, tema, iso, paths);
      console.log(`[tauri-${tema}] foto: ${foto}`);
    }
  } finally {
    rmSync(iso.base, {recursive: true, force: true});
    console.log('[isolamento] base e cópia do bundle apagadas');
  }
}

principal().catch((erro) => {
  console.error(`ERRO provar-tauri-b11attach: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
