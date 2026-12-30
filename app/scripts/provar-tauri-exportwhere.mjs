// @ts-check
/* B.11 export-where — captura do PORTE do diálogo de exportar (DECISÃO
   nº 1 das capturas-porte): o par fiel×porte nos dois temas, no MESMO
   tamanho (2382×1526), com a pasta inicial igual (`Summa`, agora pela
   regra do produto espelhada da fiel: `<vaultPath>/Summa` do config
   isolado) e a barra da mesa limpa igual à fiel — a semente de revisão e
   o plano limpo de scripts/semente-estado-travado.mjs ocupam as lojas que o
   shim semearia no boot (chip `Plano · agora: …` e selo `Caderno 1` das
   fotos anteriores). A sonda `exportpend` (shim-boot) clica o item real
   Exportar do menu ⋯ e registra a barra da mesa antes do clique; o
   painel nativo abre na pasta sugerida do Rust, este roteiro fotografa,
   salva pelo botão Salvar e fotografa o toast.
   Isolamento obrigatório (scripts/isolamento-captura.mjs): base
   temporária própria (--user-data-dir não se aplica ao Tauri;
   SUMMA_NATIVO_CASCA_DIR/HOME/TMPDIR temporários, cofre sintético) e
   guarda de matéria sintética antes do spawn e no desk.log da sonda.
   Diálogo nativo só sobre pastas sintéticas desta base.
   Bundle: SUMMA_EXPORTWHERE_BUNDLE_APP (o .app assinado recém-buildado;
   o script copia para a base isolada, nunca muta o bundle).
   Saída: capturas-prova-b11exportwhere/tauri-{claro,escuro}-export-dialogo.png
   (+ -toast.png). Uso: node scripts/provar-tauri-exportwhere.mjs [claro|escuro|ambos] */
import {execFile, spawn} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {presetExportwherePorte} from './semente-estado-travado.mjs';

const execFileP = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SAIDA = path.join(RAIZ, 'capturas-prova-b11exportwhere');
const GESTOS = path.join(RAIZ, 'scripts/gestos.swift');
const argTema = process.argv[2] || 'ambos';
const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
  : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
if (!TEMAS.length) {
  console.error(`tema=${JSON.stringify(argTema)}; esperado claro|escuro|ambos`);
  process.exit(2);
}
const BUNDLE_APP = process.env.SUMMA_EXPORTWHERE_BUNDLE_APP || '/tmp/export-where-prova/bundle-meu.app';
const NOME_CURSO = 'Estudo (B.1)';
const FAKE = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
/* A sessão sintética às 05:57 de hoje: o cabeçalho lê o mesmo rótulo que
   o da fiel (`Sessão de 12/12, 05:57`), sem depender do relógio da captura. */
const inicioSessao = (() => {
  const d = new Date();
  d.setHours(5, 57, 0, 0);
  return d.getTime();
})();

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Maior janela do pid (op `janela` do gestos.swift da casa: id + retângulo).
 * @param {number} pid
 * @returns {Promise<{id: number, x: number, y: number, w: number, h: number}>}
 */
async function janelaDoPid(pid) {
  const {stdout} = await execFileP('/usr/bin/swift', [GESTOS, String(pid), 'janela'], {timeout: 30000});
  const [id, x, y, w, h] = stdout.trim().split(/\s+/).map(Number);
  return {id, x, y, w, h};
}

/**
 * Fotografa a janela do pid (screencapture -l pelo id que o gestos achou).
 * @param {number} pid @param {string} destino
 * @returns {Promise<{id: number, x: number, y: number, w: number, h: number}>}
 */
async function fotoJanela(pid, destino) {
  const janela = await janelaDoPid(pid);
  await execFileP('/usr/sbin/screencapture', ['-l', String(janela.id), '-o', '-x', destino], {timeout: 30000});
  return janela;
}

/**
 * Fotografa a área da janela principal (screencapture -R): o painel
 * nativo de salvar do Tauri é janela separada centrada sobre ela —
 * a captura por janela (-l) o perderia. O retângulo vai em pontos (o
 * screencapture escala para a retina: 1191×763pt viram 2382×1526px,
 * o mesmo tamanho do par fiel). Ativa o app antes: sem isto, uma
 * janela do Finder por cima tampa o painel na foto.
 * @param {number} pid @param {{x: number, y: number, w: number, h: number}} janela @param {string} destino
 */
async function fotoArea(pid, janela, destino) {
  await execFileP('/usr/bin/swift', [path.join(RAIZ, 'scripts/ativar-app.swift'), String(pid)], {timeout: 30000}).catch(() => null);
  await dormir(800);
  /* Retângulo em pontos: sai 2382×1526 exatos (a fiel mede a janela
     1191×763pt ×2). Em pixels o -R desvia e sai 2480×1504 (medido).
     A faixa do Dock na borda esquerda é o custo do tiro único. */
  const ret = [janela.x, janela.y, janela.w, janela.h].join(',');
  await execFileP('/usr/sbin/screencapture', ['-R', ret, '-o', '-x', destino], {timeout: 30000});
  const {stdout} = await execFileP('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino], {timeout: 15000});
  console.log(`[foto-area] ${destino} :: ${stdout.trim().split('\n').slice(1).join(' ')}`);
}

/**
 * @param {number} pid @param {string[]} args gestos por fração/tecla
 */
async function gestosPid(pid, ...args) {
  await execFileP('/usr/bin/swift', [GESTOS, String(pid), ...args], {timeout: 30000});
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
 * Roda um tema: lança o porte isolado com a sonda exportpend, espera o
 * diálogo, fotografa, salva e fotografa o toast.
 * @param {string} bin @param {string} tema
 * @param {{base: string, runtimeDir: string}} iso
 * @param {{runtime: string, vault: string}} paths
 * @returns {Promise<{arquivo: string, barra: string}>}
 */
async function fotografarTema(bin, tema, iso, paths) {
  /* Pasta Summa sintética vazia por tema: sem isso, o segundo tema no
     mesmo minuto colide no nome do arquivo e o painel pede Replace. */
  for (const nome of readdirSync(path.join(paths.vault, 'Summa'))) {
    rmSync(path.join(paths.vault, 'Summa', nome), {recursive: true, force: true});
  }
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: paths.runtime,
    SUMMA_NATIVO_LADO_PROVA: 'exportpend',
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  const filho = lancarAppIsolado(iso, bin, [], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let log = '';
  filho.stdout.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  const saidaDialogo = path.join(SAIDA, `tauri-${tema}-export-dialogo.png`);
  const saidaToast = path.join(SAIDA, `tauri-${tema}-export-toast.png`);
  try {
    const esperarNoLog = async (/** @type {string} */ trecho, /** @type {string} */ rotulo) => {
      const fim = Date.now() + 90000;
      while (Date.now() < fim) {
        const deskLog = path.join(paths.runtime, 'desk.log');
        const texto = (existsSync(deskLog) ? readFileSync(deskLog, 'utf8') : '') + log;
        if (texto.includes(trecho)) return texto;
        if (filho.exitCode !== null) break;
        await dormir(400);
      }
      const deskLog = path.join(paths.runtime, 'desk.log');
      const tail = existsSync(deskLog) ? readFileSync(deskLog, 'utf8').slice(-1500) : '(sem desk.log)';
      throw new Error(`timeout esperando ${rotulo} (${JSON.stringify(trecho)}); desk.log=${tail}; stdout=${log.slice(-800)}`);
    };
    /* Guarda dura: a sonda só clica com a matéria sintética visível; o
       log dela é a prova lida antes de qualquer foto. */
    const textoGuarda = await esperarNoLog('guarda sintetica visivel=', 'guarda de matéria da sonda');
    try {
      exigirMateriaSintetica(textoGuarda, 'guarda sintetica visivel=sim');
    } catch (erroGuarda) {
      const linhasSonda = textoGuarda.split('\n')
        .filter((l) => l.includes('sondaExportPend') || l.includes('sondaDispatch'))
        .join('\n').slice(-2000);
      throw new Error(`${erroGuarda instanceof Error ? erroGuarda.message : String(erroGuarda)}; linhas da sonda:\n${linhasSonda}`);
    }
    const linhaBarra = textoGuarda.split('\n').filter((l) => l.includes('barra mesa')).pop() || '';
    console.log(`[tauri-${tema}] ${linhaBarra.trim()}`);
    await esperarNoLog('item clicado', 'clique no Exportar');
    await esperarNoLog('pasta sugerida=', 'pasta sugerida do diálogo').then((texto) => {
      const linha = texto.split('\n').filter((l) => l.includes('pasta sugerida=')).pop() || '';
      console.log(`[tauri-${tema}] ${linha.trim()}`);
    }).catch(() => console.log(`[tauri-${tema}] pasta sugerida não logada (diálogo não abriu?)`));
    await dormir(1500);
    const pid = filho.pid;
    if (!pid) throw new Error('processo do porte sem pid para os gestos');
    const janela = await janelaDoPid(pid);
    await fotoArea(pid, janela, saidaDialogo);
    console.log(`[tauri-${tema}] janela principal: ${JSON.stringify(janela)}`);
    console.log(`[tauri-${tema}] foto do diálogo: ${saidaDialogo}`);
    /* Salva pelo botão Salvar (mesmas frações calibradas do par fiel);
       o Return confirma o Salvar do painel nativo. */
    const pastaSumma = path.join(paths.vault, 'Summa');
    const antes = new Set(readdirSync(pastaSumma));
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      await gestosPid(pid, 'click', String(0.605), String(0.577));
      await dormir(500);
      await gestosPid(pid, 'key', 'return');
      await dormir(500);
      if (readdirSync(pastaSumma).some((f) => !antes.has(f))) break;
    }
    await esperarNoLog('toast=', 'toast da sonda').then((texto) => {
      const linha = texto.split('\n').filter((l) => l.includes('toast=')).pop() || '';
      console.log(`[tauri-${tema}] ${linha.trim()}`);
    }).catch(() => console.log(`[tauri-${tema}] toast da sonda não logado`));
    console.log(`[tauri-${tema}] linhas exportChat: ${log.split('\n').filter((l) => l.includes('exportChat') || l.includes('tutorHttp') || l.includes('sessaoCorrente')).join(' | ').slice(0, 1200)}`);
    try {
      await fotoJanela(pid, saidaToast);
      console.log(`[tauri-${tema}] foto do toast: ${saidaToast}`);
    } catch { /* toast pode ter sumido: o arquivo é a prova */ }
    const novos = readdirSync(pastaSumma).filter((f) => !antes.has(f));
    const arquivo = novos[0] || '(nenhum novo em vault/Summa)';
    return {arquivo, barra: linhaBarra.trim()};
  } finally {
    await derrubarFilho(/** @type {import('node:child_process').ChildProcessWithoutNullStreams} */ (filho));
  }
}

async function principal() {
  const binOrigem = path.join(BUNDLE_APP, 'Contents/MacOS/summa-nativo-tauri');
  if (!existsSync(binOrigem)) {
    throw new Error(`bundle do porte ausente: ${binOrigem} esperado; recebido: sem o binário — build via scripts/build-macos-assinado.sh (pesado.sh) antes da captura`);
  }
  const iso = criarBaseIsolada('provar-tauri-exportwhere');
  const paths = presetExportwherePorte({...iso, opencodePath: FAKE, inicioSessao});
  console.log(`[semente] mesa limpa: plano só marcado; revisão due=${paths.mesaLimpa.due} (hoje=${paths.mesaLimpa.hoje})`);
  /* Guarda de semente antes do spawn: o config isolado é o sintético. */
  conferirSementeSintetica(paths.runtime, NOME_CURSO);
  const app = path.join(iso.base, 'bundle-meu.app');
  cpSync(BUNDLE_APP, app, {recursive: true});
  const bin = path.join(app, 'Contents/MacOS/summa-nativo-tauri');
  console.log(`[isolamento] base=${iso.base} casca=${paths.runtime} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    for (const tema of TEMAS) {
      const {arquivo} = await fotografarTema(bin, tema, iso, paths);
      console.log(`[tauri-${tema}] arquivo exportado em vault/Summa: ${arquivo}`);
    }
  } finally {
    rmSync(iso.base, {recursive: true, force: true});
    console.log('[isolamento] bases e cópia do bundle apagadas');
  }
}

principal().catch((erro) => {
  console.error(`ERRO provar-tauri-exportwhere: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
