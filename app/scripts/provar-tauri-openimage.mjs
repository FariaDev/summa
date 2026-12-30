// @ts-check
/* B.11 par visual openImage — lado PORTE do par: lança o binário do
   bundle (cópia na base isolada, nunca muta o bundle) SEM a costura
   SUMMA_NATIVO_CASCA_MIDIA_SEM_ABRIR e com a sonda `openimagepar`
   (shim-boot) chamando o método público real `desk.openImage` sobre o
   PNG sintético semeado em <runtime>/saida/, sob o comando Rust
   `casca_midia_imagem_abrir` → /usr/bin/open → Preview. Fotografa a
   janela do Preview com a imagem aberta + a janela do app, nos dois
   temas. Isolamento obrigatório (scripts/isolamento-captura.mjs):
   --user-data-dir não se aplica ao Tauri; SUMMA_NATIVO_CASCA_DIR/HOME/
   TMPDIR temporários, cofre sintético, guarda de matéria sintética na
   semente e no log da sonda antes de qualquer foto. O tema escuro do
   Preview segue o sistema (restaura no fim; Preview já aberto não
   muda — limite registrado).
   Bundle: SUMMA_OPENIMAGE_BUNDLE_APP ou o padrão do cache compartilhado.
   Saída: capturas-prova-b11openimage/tauri-{claro,escuro}-openimage-{preview,app}.png
   Uso: node scripts/provar-tauri-openimage.mjs [claro|escuro|ambos] */
import {execFile, spawn, spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {presetOpenimagePorte} from './semente-estado-travado.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';

const execFileP = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SAIDA = path.join(RAIZ, 'capturas-prova-b11openimage');
const GESTOS = path.join(RAIZ, 'scripts/gestos.swift');
const JANELAS = path.join(RAIZ, 'scripts/janelas.swift');
const ATIVAR = path.join(RAIZ, 'scripts/ativar-app.swift');
const GERADOR_PNG = path.join(RAIZ, 'scripts/gerar-png-openimage.py');
const argTema = process.argv[2] || 'ambos';
const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
  : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
if (!TEMAS.length) {
  console.error(`tema=${JSON.stringify(argTema)}; esperado claro|escuro|ambos`);
  process.exit(2);
}
const BUNDLE_APP = process.env.SUMMA_OPENIMAGE_BUNDLE_APP
  || path.join(homedir(), 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app');
const NOME_CURSO = 'Estudo (B.1)';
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
 * Todas as janelas do pid (janelas.swift, maior→menor).
 * @param {number} pid
 * @returns {Promise<Array<{id: number, x: number, y: number, w: number, h: number}>>}
 */
async function janelasDoPid(pid) {
  const {stdout} = await execFileP('/usr/bin/swift', [JANELAS, String(pid)], {timeout: 30000});
  return stdout.trim().split('\n').filter(Boolean).map((linha) => {
    const [id, ret] = linha.trim().split(/\s+/);
    const [x, y, w, h] = (ret || '').split(',').map(Number);
    return {id: Number(id), x, y, w, h};
  });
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
 * Fotografa a janela do app do pid (screencapture -l pelo id).
 * @param {number} pid @param {string} destino
 */
async function fotoJanelaApp(pid, destino) {
  await execFileP('/usr/bin/swift', [ATIVAR, String(pid)], {timeout: 30000}).catch(() => null);
  await dormir(700);
  const janela = await janelaDoPid(pid);
  await execFileP('/usr/sbin/screencapture', ['-l', String(janela.id), '-o', '-x', destino], {timeout: 30000});
  console.log(`[foto] ${destino} :: ${await dimensoesPng(destino)}`);
}

/** @returns {Promise<number|null>} pid do Preview, se estiver rodando */
async function pidPreview() {
  try {
    const {stdout} = await execFileP('/usr/bin/pgrep', ['-x', 'Preview'], {timeout: 10000});
    const pid = Number(stdout.trim().split('\n')[0]);
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch { return null; }
}

/**
 * Espera a janela NOVA do Preview (id fora do conjunto de antes).
 * @param {Set<number>} idsAntes @param {number} pidAntes
 * @returns {Promise<{pid: number, id: number, w: number, h: number}>}
 */
async function esperarJanelaPreview(idsAntes, pidAntes) {
  const fim = Date.now() + 30000;
  let ultima = '(sem Preview)';
  while (Date.now() < fim) {
    const pid = await pidPreview();
    if (pid) {
      const janelas = await janelasDoPid(pid).catch(() => []);
      ultima = `pid=${pid} janelas=${JSON.stringify(janelas)}`;
      const nova = pidAntes === null ? janelas[0]
        : janelas.find((j) => !idsAntes.has(j.id)) || null;
      if (nova) return {pid, id: nova.id, w: nova.w, h: nova.h};
    }
    await dormir(600);
  }
  throw new Error(`janela do Preview não apareceu em 30s; estado: ${ultima}`);
}

/**
 * Fotografa a janela do Preview com a imagem aberta.
 * @param {number} pidPreviewPid @param {number} idJanela @param {string} destino
 */
async function fotoJanelaPreview(pidPreviewPid, idJanela, destino) {
  await execFileP('/usr/bin/swift', [ATIVAR, String(pidPreviewPid)], {timeout: 30000}).catch(() => null);
  await dormir(900);
  await execFileP('/usr/sbin/screencapture', ['-l', String(idJanela), '-o', '-x', destino], {timeout: 30000});
  console.log(`[foto] ${destino} :: ${await dimensoesPng(destino)}`);
}

/**
 * Fecha a JANELA que o roteiro abriu (⌘W), nunca o processo do Preview.
 * Se o Preview já rodava antes do roteiro, não fecha janela do usuário.
 * @param {number} pid @param {number|null} pidAntes
 */
async function fecharPreviewAberto(pid, pidAntes) {
  if (pidAntes !== null) {
    console.log(`[preview] Preview já rodava antes (pid=${pidAntes}); janela nova deixada aberta (Preview não é encerrado)`);
    return;
  }
  try {
    await execFileP('/usr/bin/swift', [GESTOS, String(pid), 'cmd', '13'], {timeout: 30000}).catch(() => null);
    console.log(`[preview] ⌘W na janela do Preview que o roteiro abriu (pid=${pid}); Preview deixado aberto`);
  } catch { /* Preview já fechou sozinho */ }
  await dormir(600);
}

/**
 * Lê o modo escuro do sistema (-g AppleInterfaceStyle); ausente = claro.
 * @returns {Promise<string>} 'Dark', outro valor, ou '' (ausente)
 */
async function modoSistemaAtual() {
  try {
    const {stdout} = await execFileP('/usr/bin/defaults', ['read', '-g', 'AppleInterfaceStyle'], {timeout: 10000});
    return stdout.trim();
  } catch { return ''; }
}

/**
 * Liga/desliga o modo escuro do sistema para o Preview do tema escuro.
 * @param {boolean} escuro @param {string} anterior valor lido antes
 */
async function definirModoSistema(escuro, anterior) {
  if (escuro) {
    await execFileP('/usr/bin/defaults', ['write', '-g', 'AppleInterfaceStyle', 'Dark'], {timeout: 10000});
    console.log('[sistema] modo escuro ligado para o Preview (tema escuro)');
  } else if (anterior === '') {
    await execFileP('/usr/bin/defaults', ['delete', '-g', 'AppleInterfaceStyle'], {timeout: 10000}).catch(() => null);
    console.log('[sistema] AppleInterfaceStyle removido (volta ao claro)');
  } else {
    await execFileP('/usr/bin/defaults', ['write', '-g', 'AppleInterfaceStyle', anterior], {timeout: 10000});
    console.log(`[sistema] AppleInterfaceStyle restaurado para ${JSON.stringify(anterior)}`);
  }
}

/**
 * Gera o PNG sintético sob a raiz do porte (dirCasca), de onde o comando
 * `casca_midia_imagem_abrir` o resolve.
 * @param {string} caminhoPng
 */
function gerarPng(caminhoPng) {
  const gerado = spawnSync('/opt/homebrew/bin/python3', [GERADOR_PNG, caminhoPng], {encoding: 'utf8', timeout: 60000});
  if (gerado.status !== 0 || !existsSync(caminhoPng)) {
    throw new Error(`gerador do PNG falhou: status=${gerado.status} stderr=${JSON.stringify(gerado.stderr)}`);
  }
  console.log(`[semente] PNG sintético: ${caminhoPng} (${gerado.stdout.trim()})`);
}

/**
 * Roda um tema: lança o porte isolado com a sonda openimagepar (sem a
 * costura SEM_ABRIR), espera a abertura no log, fotografa Preview+app.
 * @param {string} bin @param {string} tema
 * @param {{base: string, runtimeDir: string}} iso
 * @param {{runtime: string, caminhoPng: string}} paths
 * @param {number|null} previewPidAntes
 * @returns {Promise<{preview: string, app: string}>}
 */
async function fotografarTema(bin, tema, iso, paths, previewPidAntes) {
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: paths.runtime,
    SUMMA_NATIVO_LADO_PROVA: 'openimagepar',
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  /* A costura que impede a abertura real fica fora de propósito: o par
     prova o gesto de verdade (Preview abrindo pelo /usr/bin/open). */
  delete env.SUMMA_NATIVO_CASCA_MIDIA_SEM_ABRIR;
  /* Janelas do Preview ANTES do spawn: a sonda chama openImage logo
     após o boot, então capturar depois da guarda perderia a corrida —
     a janela nova já estaria no conjunto de "antes". */
  const pidAntesPreview = await pidPreview();
  const idsAntes = new Set(pidAntesPreview
    ? (await janelasDoPid(pidAntesPreview).catch(() => [])).map((j) => j.id) : []);
  console.log(`[tauri-${tema}] Preview antes do spawn: pid=${pidAntesPreview} janelas=${idsAntes.size}`);
  const filho = lancarAppIsolado(iso, bin, [], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let log = '';
  filho.stdout.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  const saidaPreview = path.join(SAIDA, `tauri-${tema}-openimage-preview.png`);
  const saidaApp = path.join(SAIDA, `tauri-${tema}-openimage-app.png`);
  try {
    const esperarNoLog = async (/** @type {string} */ trecho, /** @type {string} */ rotulo) => {
      const fim = Date.now() + 90000;
      while (Date.now() < fim) {
        const deskLog = path.join(paths.runtime, 'desk.log');
        const texto = (existsSync(deskLog) ? readFileSync(deskLog, 'utf8') : '') + log;
        if (texto.includes(trecho)) return texto;
        if (texto.includes('sondaOpenImagePar erro=')) break;
        if (filho.exitCode !== null) break;
        await dormir(400);
      }
      const deskLog = path.join(paths.runtime, 'desk.log');
      const tail = existsSync(deskLog) ? readFileSync(deskLog, 'utf8').slice(-1500) : '(sem desk.log)';
      throw new Error(`timeout esperando ${rotulo} (${JSON.stringify(trecho)}); desk.log=${tail}; stdout=${log.slice(-800)}`);
    };
    /* Guarda dura: a sonda só chama openImage com a matéria sintética
       visível; o log dela é a prova lida antes de qualquer foto. */
    const textoGuarda = await esperarNoLog('guarda sintetica visivel=', 'guarda de matéria da sonda');
    try {
      exigirMateriaSintetica(textoGuarda, 'guarda sintetica visivel=sim');
    } catch (erroGuarda) {
      const linhasSonda = textoGuarda.split('\n')
        .filter((l) => l.includes('sondaOpenImagePar') || l.includes('sondaDispatch'))
        .join('\n').slice(-2000);
      throw new Error(`${erroGuarda instanceof Error ? erroGuarda.message : String(erroGuarda)}; linhas da sonda:\n${linhasSonda}`);
    }
    console.log(`[tauri-${tema}] guarda sintética OK (log da sonda)`);
    const textoAbriu = await esperarNoLog('abriu caminho=', 'abertura do openImage').then((texto) => {
      const linha = texto.split('\n').filter((l) => l.includes('abriu caminho=')).pop() || '';
      console.log(`[tauri-${tema}] ${linha.trim()}`);
      return texto;
    });
    if (textoAbriu.includes('sondaOpenImagePar erro=')) {
      const linhaErro = textoAbriu.split('\n').filter((l) => l.includes('sondaOpenImagePar erro=')).pop() || '';
      throw new Error(`sonda openimagepar falhou: ${linhaErro.trim()}`);
    }
    const preview = await esperarJanelaPreview(idsAntes, pidAntesPreview);
    console.log(`[tauri-${tema}] janela do Preview: ${JSON.stringify(preview)}`);
    await fotoJanelaPreview(preview.pid, preview.id, saidaPreview);
    const pid = filho.pid;
    if (!pid) throw new Error('processo do porte sem pid para a foto do app');
    await fotoJanelaApp(pid, saidaApp);
    await fecharPreviewAberto(preview.pid, pidAntesPreview);
    return {preview: saidaPreview, app: saidaApp};
  } finally {
    await encerrarArvoreDoFilho(filho);
  }
}

async function principal() {
  const binOrigem = path.join(BUNDLE_APP, 'Contents/MacOS/summa-nativo-tauri');
  if (!existsSync(binOrigem)) {
    throw new Error(`bundle do porte ausente: ${binOrigem} esperado; recebido: sem o binário — build via scripts/build-macos-assinado.sh direto antes da captura`);
  }
  const iso = criarBaseIsolada('provar-tauri-openimage');
  const paths = presetOpenimagePorte({...iso, opencodePath: FAKE, inicioSessao});
  gerarPng(paths.caminhoPng);
  /* Guarda de semente antes do spawn: o config isolado é o sintético. */
  conferirSementeSintetica(paths.runtime, NOME_CURSO);
  const app = path.join(iso.base, 'bundle-meu.app');
  cpSync(BUNDLE_APP, app, {recursive: true});
  const bin = path.join(app, 'Contents/MacOS/summa-nativo-tauri');
  console.log(`[isolamento] base=${iso.base} casca=${paths.runtime} png=${paths.caminhoPng} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  const previewPidAntes = await pidPreview();
  const modoAnterior = await modoSistemaAtual();
  console.log(`[sistema] AppleInterfaceStyle antes=${JSON.stringify(modoAnterior)}; Preview antes=${previewPidAntes}`);
  try {
    for (const tema of TEMAS) {
      await definirModoSistema(tema === 'escuro', modoAnterior);
      const {preview, app: fotoApp} = await fotografarTema(bin, tema, iso, paths, previewPidAntes);
      console.log(`[tauri-${tema}] fotos: ${preview} :: ${fotoApp}`);
    }
  } finally {
    await definirModoSistema(false, modoAnterior).catch(() => null);
    rmSync(iso.base, {recursive: true, force: true});
    console.log('[isolamento] base e cópia do bundle apagadas; modo do sistema restaurado');
  }
}

principal().catch((erro) => {
  console.error(`ERRO provar-tauri-openimage: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
