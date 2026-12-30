// @ts-check
/* B.11 par visual R3 backup/share — lado PORTE (Tauri): lança o binário
   do bundle (cópia na base isolada, nunca muta o bundle) com a sonda
   `backuppar` (shim-boot) clicando os botões REAIS do painel de backup
   byte-fiel, na ordem dos fluxos visíveis da R3: painel → criar backup
   → lista de versões → verificar → prévia de restauração → aplicar
   (confirmação nativa dirigida por gestos) → compartilhar → exportar
   matéria → importar (dois pickers nativos dirigidos por gestos) →
   prévia → confirmar. A sonda registra cada etapa pronta no desk.log
   e pausa 10 s; este roteiro fotografa a janela do app em cada etapa,
   nos dois temas, em 2382×1526 (bounds 1191×763 semeados).
   Isolamento obrigatório (scripts/isolamento-captura.mjs):
   SUMMA_NATIVO_CASCA_DIR/HOME/TMPDIR temporários, cofre sintético,
   destino de backup sintético dentro da base e guarda de matéria
   sintética na semente e no log da sonda antes de qualquer foto.
   Sem a costura SUMMA_NATIVO_CASCA_CONFIRMAR: a confirmação é a nativa
   real (casca_confirmar → diálogo do sistema).
   SUMMA_R3PAR_PARAR_APOS=previa|confirmar|enter|esc|picker1 para
   reconhecimento dos diálogos nativos (enter/esc provam a DECISÃO nº 35).
   Enter/Esc (DEC 35) e o confirmar ("Restaurar") agem por Accessibility
   na janela do alerta (ax-pressionar.swift: --default-title, --default,
   --cancel, Restaurar): a UserNotificationCenter é .accessory e ignora
   activate, então tecla/clique HID cego não a alcança. O diálogo aberto e
   ainda não respondido é fechado no finally (AX "Cancelar" e poll do id em
   janelas.swift <pidDono> --alerta) antes de derrubar o filho — nunca por
   nome de processo.
   Bundle: SUMMA_R3PAR_BUNDLE_APP ou o padrão do cache compartilhado.
   Saída: capturas-prova-b11r3par/tauri-{tema}-r3-{etapa}.png
   Uso: node scripts/provar-tauri-r3par.mjs [claro|escuro|ambos] */
import {execFile, spawn} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {homedir, tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {prepararTemaR3parPorte, presetR3parPorte} from './semente-estado-travado.mjs';

const execFileP = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SAIDA = path.join(RAIZ, 'capturas-prova-b11r3par');
const GESTOS = path.join(RAIZ, 'scripts/gestos.swift');
const JANELAS = path.join(RAIZ, 'scripts/janelas.swift');
const ATIVAR = path.join(RAIZ, 'scripts/ativar-app.swift');
const AX_PRESSIONAR = path.join(RAIZ, 'scripts/ax-pressionar.swift');
const argTema = process.argv[2] || 'ambos';
const BUNDLE_APP = process.env.SUMMA_R3PAR_BUNDLE_APP
  || path.join(homedir(), 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app');
const NOME_CURSO = 'Estudo (B.1)';
const FAKE = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
const PARAR_APOS = process.env.SUMMA_R3PAR_PARAR_APOS || '';
/* Limpeza determinística do diálogo de confirmação no finally: intervalo e
   teto do poll do id em janelas.swift <pidDono> --alerta depois do AX
   "Cancelar"; se o id ficar, avisa sem nunca matar processo por nome. */
const LIMPEZA_DIALOGO_INTERVALO_MS = 300;
const LIMPEZA_DIALOGO_LIMITE_MS = 10000;
const inicioSessao = (() => {
  const d = new Date();
  d.setHours(5, 57, 0, 0);
  return d.getTime();
})();

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** @param {unknown} erro @returns {string} */
const mensagemDeErro = (erro) => erro instanceof Error ? erro.message : String(erro);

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
 * Saída do modo --alerta do janelas.swift ("<numero> <pidDono> x,y,w,h"
 * por linha), ignorando janelas de área 0.
 * @param {string} stdout
 * @returns {Array<{id: number, pidDono: number, x: number, y: number, w: number, h: number}>}
 */
export function analisarJanelasAlerta(stdout) {
  const janelas = [];
  for (const linha of String(stdout || '').split('\n')) {
    const campos = linha.trim().split(/\s+/);
    if (campos.length < 3) continue;
    const [id, pidDono, ret] = campos;
    const [x, y, w, h] = (ret || '').split(',').map(Number);
    const janela = {id: Number(id), pidDono: Number(pidDono), x, y, w, h};
    if (![janela.id, janela.pidDono, janela.x, janela.y, janela.w, janela.h].every(Number.isFinite)) continue;
    if (janela.w * janela.h <= 0) continue;
    janelas.push(janela);
  }
  return janelas;
}

/**
 * Janelas da UserNotificationCenter (alertas nativos; janelas.swift --alerta),
 * opcionalmente só as do pidDono dado (janelas.swift <pidDono> --alerta).
 * @param {number} [pidDono]
 * @returns {Promise<Array<{id: number, pidDono: number, x: number, y: number, w: number, h: number}>>}
 */
async function janelasDoAlerta(pidDono) {
  const args = pidDono == null ? [JANELAS, '--alerta'] : [JANELAS, String(pidDono), '--alerta'];
  const {stdout} = await execFileP('/usr/bin/swift', args, {timeout: 30000});
  return analisarJanelasAlerta(stdout);
}

/**
 * Dimensões em pixels de um PNG (sips).
 * @param {string} arquivo @returns {Promise<string>}
 */
async function dimensoesPng(arquivo) {
  const {stdout} = await execFileP('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', arquivo], {timeout: 15000});
  return stdout.trim().split('\n').slice(1).join(' ').trim();
}

/**
 * Fotografa a janela do app (maior janela do pid, screencapture -l).
 * @param {number} pid @param {string} destino
 */
async function fotoJanelaApp(pid, destino) {
  await execFileP('/usr/bin/swift', [ATIVAR, String(pid)], {timeout: 30000}).catch(() => null);
  await dormir(700);
  const janela = await janelaDoPid(pid);
  await execFileP('/usr/sbin/screencapture', ['-l', String(janela.id), '-o', '-x', destino], {timeout: 30000});
  console.log(`[foto] ${destino} :: ${await dimensoesPng(destino)}`);
}

/**
 * Fotografa uma janela específica do pid pelo id (diálogo nativo).
 * @param {number} pid @param {number} idJanela @param {string} destino
 */
async function fotoJanelaId(pid, idJanela, destino) {
  await execFileP('/usr/bin/swift', [ATIVAR, String(pid)], {timeout: 30000}).catch(() => null);
  await dormir(700);
  await execFileP('/usr/sbin/screencapture', ['-l', String(idJanela), '-o', '-x', destino], {timeout: 30000});
  console.log(`[foto] ${destino} :: ${await dimensoesPng(destino)}`);
}

/**
 * Gestos reais sobre o pid do app (clique/tecla/digitação).
 * @param {number} pid @param {...string} args gestos
 */
async function gestosPid(pid, ...args) {
  await execFileP('/usr/bin/swift', [GESTOS, String(pid), ...args], {timeout: 30000});
}

/**
 * Ação AX via ax-pressionar.swift (botão por título ou modos de alerta:
 * --default-title, --default <titulo>, --cancel, com [--quadro x,y,w,h]).
 * @param {number} pid @param {...string} args
 * @returns {Promise<string>} stdout aparado
 */
async function axPressionar(pid, ...args) {
  const {stdout} = await execFileP('/usr/bin/swift', [AX_PRESSIONAR, String(pid), ...args], {timeout: 30000});
  return stdout.trim();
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
 * Fecha o diálogo de confirmação nativo que esta prova abriu e ainda não
 * respondeu (chamada do `finally`, sucesso ou erro, antes de derrubar o
 * filho). Se o id ainda estiver em janelas.swift <pidDono> --alerta, dispara
 * `ax-pressionar.swift <pidDono> "Cancelar"` e faz poll do id até sumir;
 * nunca mata processo por nome — só age no diálogo aberto por esta execução.
 * Nunca lança: falhas e diálogo teimoso viram aviso no log.
 * @param {{id: number, pidDono: number} | null} dialogo
 * @param {{
 *   listarAlerta?: (pidDono: number) => Promise<Array<{id: number, pidDono: number}>>,
 *   pressionarCancelar?: (pidDono: number) => Promise<unknown>,
 *   dormir?: (ms: number) => Promise<void>,
 *   avisar?: (mensagem: string) => void,
 *   intervaloMs?: number, limiteMs?: number,
 * }} [opcoes]
 * @returns {Promise<'sem-dialogo'|'ja-fechado'|'fechado'|'persistiu'|'erro-listagem'>}
 */
export async function fecharDialogoConfirmarPendente(dialogo, opcoes = {}) {
  if (!dialogo) return 'sem-dialogo';
  const listarAlerta = opcoes.listarAlerta ?? janelasDoAlerta;
  const pressionarCancelar = opcoes.pressionarCancelar ?? ((pidDono) => axPressionar(pidDono, 'Cancelar'));
  const dormirMs = opcoes.dormir ?? dormir;
  const avisar = opcoes.avisar ?? ((mensagem) => console.warn(mensagem));
  const intervaloMs = opcoes.intervaloMs ?? LIMPEZA_DIALOGO_INTERVALO_MS;
  const limiteMs = opcoes.limiteMs ?? LIMPEZA_DIALOGO_LIMITE_MS;
  const {id, pidDono} = dialogo;
  /**
   * Só o id do pidDono dono conta: id igual em outra UserNotificationCenter
   * não é o diálogo aberto por esta prova.
   * @returns {Promise<boolean>}
   */
  const presente = async () => {
    const janelas = await listarAlerta(pidDono);
    return janelas.some((j) => Number(j.id) === Number(id) && Number(j.pidDono) === Number(pidDono));
  };
  let aindaPresente;
  try {
    aindaPresente = await presente();
  } catch (erro) {
    avisar(`[r3par] limpeza: não consegui listar os alertas do pidDono ${pidDono} (diálogo ${id}): ${mensagemDeErro(erro)}`);
    return 'erro-listagem';
  }
  if (!aindaPresente) return 'ja-fechado';
  try {
    await pressionarCancelar(pidDono);
  } catch (erro) {
    avisar(`[r3par] limpeza: AX "Cancelar" falhou no diálogo ${id} (pidDono ${pidDono}): ${mensagemDeErro(erro)}`);
  }
  const tentativas = Math.max(1, Math.ceil(limiteMs / intervaloMs));
  for (let tentativa = 0; tentativa < tentativas; tentativa++) {
    let presenteAgora = true;
    try {
      presenteAgora = await presente();
    } catch { /* listagem transitória: segue no poll até o teto */ }
    if (presenteAgora === false) return 'fechado';
    if (tentativa < tentativas - 1) await dormirMs(intervaloMs);
  }
  avisar(`[r3par] limpeza: diálogo ${id} (pidDono ${pidDono}) continua em janelas.swift --alerta após AX "Cancelar" (${limiteMs} ms)`);
  return 'persistiu';
}

/**
 * Primeira janela nova: do pid do app OU da UserNotificationCenter (id fora
 * dos conjuntos de antes), ignorando área 0; devolve com o pidDono certo.
 * @param {{pid: number, idsAntes: Iterable<number>, idsAlertaAntes?: Iterable<number>,
 *   janelasApp?: Array<{id: number, x: number, y: number, w: number, h: number}>,
 *   janelasAlerta?: Array<{id: number, pidDono: number, x: number, y: number, w: number, h: number}>}} opcoes
 * @returns {{id: number, pidDono: number, x: number, y: number, w: number, h: number} | null}
 */
export function selecionarJanelaNova({pid, idsAntes, idsAlertaAntes = [], janelasApp = [], janelasAlerta = []}) {
  const antes = new Set(idsAntes);
  const antesAlerta = new Set(idsAlertaAntes);
  const doApp = janelasApp
    .filter((j) => !antes.has(j.id) && j.w * j.h > 0)
    .map((j) => ({...j, pidDono: pid}));
  const doAlerta = janelasAlerta
    .filter((j) => !antes.has(j.id) && !antesAlerta.has(j.id) && j.w * j.h > 0);
  return doApp[0] || doAlerta[0] || null;
}

/**
 * Espera a janela NOVA do pid do app ou da UserNotificationCenter (id fora
 * dos conjuntos de antes, ignorando área 0).
 * @param {number} pid @param {Set<number>} idsAntes @param {number} [limiteMs]
 * @param {Set<number>} [idsAlertaAntes]
 * @returns {Promise<{id: number, pidDono: number, x: number, y: number, w: number, h: number} | null>}
 */
async function esperarJanelaNova(pid, idsAntes, limiteMs = 30000, idsAlertaAntes = new Set()) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    const [janelasApp, janelasAlerta] = await Promise.all([
      janelasDoPid(pid).catch(() => []),
      janelasDoAlerta().catch(() => []),
    ]);
    const nova = selecionarJanelaNova({pid, idsAntes, idsAlertaAntes, janelasApp, janelasAlerta});
    if (nova) return nova;
    await dormir(500);
  }
  return null;
}

/**
 * Espera uma janela NOVA da UserNotificationCenter (alerta nativo): id fora
 * de `idsAlertaAntes`, ignorando área 0.
 * @param {Set<number>} idsAlertaAntes @param {number} [limiteMs]
 * @returns {Promise<{id: number, pidDono: number, x: number, y: number, w: number, h: number} | null>}
 */
async function esperarAlerta(idsAlertaAntes, limiteMs = 30000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    const janelasAlerta = await janelasDoAlerta().catch(() => []);
    const nova = selecionarJanelaNova({pid: 0, idsAntes: [], idsAlertaAntes, janelasAlerta});
    if (nova) return nova;
    await dormir(500);
  }
  return null;
}

/**
 * Dirige um picker nativo (NSOpenPanel) pelo caminho completo: ⌘⇧G abre
 * "Ir para a pasta", digita o caminho absoluto sintético e Return
 * navega/seleciona; o segundo Return aciona o botão padrão (Abrir).
 * @param {number} pid @param {string} caminhoAbsolutoSintetico
 */
async function dirigirPicker(pid, caminhoAbsolutoSintetico) {
  await gestosPid(pid, 'activate');
  await gestosPid(pid, 'cmdshift', '5');
  await dormir(800);
  await gestosPid(pid, 'type', caminhoAbsolutoSintetico);
  await dormir(400);
  await gestosPid(pid, 'key', 'return');
  await dormir(1000);
  await gestosPid(pid, 'key', 'return');
  await dormir(1000);
}

/**
 * Roda um tema: destino de backup fresco, porte isolado com a sonda
 * backuppar, foto em cada etapa pronta registrada no desk.log; nos
 * diálogos nativos, este roteiro fotografa e clica/dirige por gestos.
 * @param {string} bin @param {string} tema
 * @param {{base: string, runtimeDir: string}} iso
 * @param {{runtime: string, destino: string, importada: string}} paths
 * @returns {Promise<string>} caminho do pacote exportado neste tema
 */
async function fotografarTema(bin, tema, iso, paths) {
  prepararTemaR3parPorte({runtimeDir: paths.runtime, destino: paths.destino, importada: paths.importada});
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: paths.runtime,
    SUMMA_NATIVO_LADO_PROVA: 'backuppar',
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  delete env.SUMMA_NATIVO_CASCA_CONFIRMAR;
  const filho = lancarAppIsolado(iso, bin, [], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let log = '';
  filho.stdout.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  const foto = (/** @type {string} */ etapa) => path.join(SAIDA, `tauri-${tema}-r3-${etapa}.png`);
  /** @type {{id: number, pidDono: number, x: number, y: number, w: number, h: number} | null} */
  let dialogoConfirmar = null;
  try {
    const textoLog = () => {
      const deskLog = path.join(paths.runtime, 'desk.log');
      return (existsSync(deskLog) ? readFileSync(deskLog, 'utf8') : '') + log;
    };
    const esperarNoLog = async (/** @type {string} */ trecho, /** @type {string} */ rotulo, /** @type {number} */ limiteMs = 240000) => {
      const fim = Date.now() + limiteMs;
      while (Date.now() < fim) {
        const texto = textoLog();
        if (texto.includes('sondaBackupPar erro=')) {
          const linha = texto.split('\n').filter((l) => l.includes('sondaBackupPar erro=')).pop() || '';
          throw new Error(`sonda backuppar falhou: ${linha.trim()}`);
        }
        if (texto.includes(trecho)) return texto;
        if (filho.exitCode !== null) break;
        await dormir(400);
      }
      const linhasSonda = textoLog().split('\n')
        .filter((l) => l.includes('sondaBackupPar')).join('\n').slice(-1500);
      throw new Error(`timeout esperando ${rotulo} (${JSON.stringify(trecho)}); sonda:\n${linhasSonda}\nstdout=${log.slice(-500)}`);
    };
    /* Guarda dura: a sonda só clica com a matéria sintética visível; o
       log dela é a prova lida antes de qualquer foto. */
    const textoGuarda = await esperarNoLog('guarda sintetica visivel=', 'guarda de matéria da sonda');
    try {
      exigirMateriaSintetica(textoGuarda, 'guarda sintetica visivel=sim');
    } catch (erroGuarda) {
      const linhasSonda = textoGuarda.split('\n')
        .filter((l) => l.includes('sondaBackupPar') || l.includes('sondaDispatch'))
        .join('\n').slice(-2000);
      throw new Error(`${erroGuarda instanceof Error ? erroGuarda.message : String(erroGuarda)}; linhas da sonda:\n${linhasSonda}`);
    }
    console.log(`[tauri-${tema}] guarda sintética OK (log da sonda)`);
    const pid = filho.pid;
    if (!pid) throw new Error('processo do porte sem pid para as fotos');
    const idsIniciais = new Set((await janelasDoPid(pid).catch(() => [])).map((j) => j.id));
    /**
     * @param {string} etapaSonda @param {string} etapaFoto
     */
    const fotografarEtapa = async (etapaSonda, etapaFoto) => {
      await esperarNoLog(`etapa ${etapaSonda} pronta`, `etapa ${etapaSonda}`);
      await fotoJanelaApp(pid, foto(etapaFoto));
    };
    await fotografarEtapa('painel', 'painel');
    await fotografarEtapa('criado', 'criado');
    await fotografarEtapa('restaurar', 'restaurar');
    await fotografarEtapa('verificado', 'verificar');
    await fotografarEtapa('previa', 'previa');
    const idsAlertaAntes = new Set((await janelasDoAlerta().catch(() => [])).map((j) => j.id));
    if (PARAR_APOS === 'previa') { console.log('[scout] parando após a prévia'); return ''; }
    await esperarNoLog('confirmando restaurar', 'confirmação de restaurar');
    const alertaConfirmar = await esperarAlerta(idsAlertaAntes, 30000);
    if (!alertaConfirmar) throw new Error('diálogo nativo de confirmação não apareceu (30s)');
    dialogoConfirmar = alertaConfirmar;
    console.log(`[tauri-${tema}] diálogo de confirmação: ${JSON.stringify(dialogoConfirmar)}`);
    await fotoJanelaId(dialogoConfirmar.pidDono, dialogoConfirmar.id, foto('confirmar-dialogo'));
    if (PARAR_APOS === 'confirmar') { console.log('[scout] parando no diálogo de confirmação'); return ''; }
    const quadroConfirmar = `${Math.round(dialogoConfirmar.x)},${Math.round(dialogoConfirmar.y)},${Math.round(dialogoConfirmar.w)},${Math.round(dialogoConfirmar.h)}`;
    /* DECISÃO nº 35 (P2-13): Enter cai no botão padrão (Cancelar) e Esc nunca
       confirma. A UserNotificationCenter é .accessory e ignora activate: tecla
       HID cega não chega; age-se pela janela AX do alerta (AXDefaultButton
       confere "Cancelar" antes de pressionar; AXCancel é o Esc). */
    if (PARAR_APOS === 'enter' || PARAR_APOS === 'esc') {
      if (PARAR_APOS === 'enter') {
        const tituloPadrao = await axPressionar(dialogoConfirmar.pidDono, '--default-title', '--quadro', quadroConfirmar);
        if (tituloPadrao !== 'Cancelar') {
          throw new Error(`DEC 35 enter: AXDefaultButton=${JSON.stringify(tituloPadrao)}; esperado "Cancelar"`);
        }
        const pressionado = await axPressionar(dialogoConfirmar.pidDono, '--default', 'Cancelar', '--quadro', quadroConfirmar);
        console.log(`[tauri-${tema}] DEC 35 enter: AXDefaultButton=${JSON.stringify(tituloPadrao)} ${pressionado}`);
      } else {
        const cancelado = await axPressionar(dialogoConfirmar.pidDono, '--cancel', '--quadro', quadroConfirmar);
        console.log(`[tauri-${tema}] DEC 35 esc: ${cancelado}`);
      }
      await esperarNoLog('[casca-confirmar] via=nativo', `DEC 35 ${PARAR_APOS}`, 30000);
      await dormir(150);
      const linha = textoLog().split('\n').filter((l) => l.includes('[casca-confirmar] via=nativo')).pop() || '';
      const rotulo = PARAR_APOS === 'enter' ? 'rotulo=Some("Cancelar")' : 'rotulo=None';
      if (!linha.includes(rotulo) || !linha.includes('confirmado=false')) {
        throw new Error(`DEC 35 ${PARAR_APOS}: esperado ${rotulo} confirmado=false; recebido ${JSON.stringify(linha.trim())}`);
      }
      console.log(`[tauri-${tema}] DEC 35 ${PARAR_APOS} ok: ${linha.trim()}`);
      return '';
    }
    console.log(`[tauri-${tema}] pressionando 'Restaurar' via AX no diálogo de confirmação`);
    const restaurarPressionado = await axPressionar(dialogoConfirmar.pidDono, 'Restaurar');
    console.log(`[tauri-${tema}] ${restaurarPressionado}`);
    await fotografarEtapa('aplicado', 'aplicado');
    await fotografarEtapa('compartilhar', 'compartilhar');
    await fotografarEtapa('exportado', 'exportado');
    const pacote = readdirSync(paths.destino).find((n) => n.endsWith('.mesa-materia')) || '';
    console.log(`[tauri-${tema}] pacote exportado: ${pacote}`);
    if (!pacote) throw new Error(`nenhum .mesa-materia no destino ${paths.destino}`);
    await esperarNoLog('importar-clicando', 'pickers de importar');
    await dormir(1500);
    const pickerArquivo = await esperarJanelaNova(pid, idsIniciais, 10000, idsAlertaAntes);
    if (pickerArquivo) await fotoJanelaId(pickerArquivo.pidDono, pickerArquivo.id, foto('picker-arquivo')).catch(() => null);
    if (PARAR_APOS === 'picker1') { console.log('[scout] parando no picker de arquivo'); return pacote; }
    await dirigirPicker(pid, path.join(paths.destino, pacote));
    const idsDepoisArquivo = new Set((await janelasDoPid(pid).catch(() => [])).map((j) => j.id));
    const pickerPasta = await esperarJanelaNova(pid, idsDepoisArquivo, 10000, idsAlertaAntes);
    if (pickerPasta) await fotoJanelaId(pickerPasta.pidDono, pickerPasta.id, foto('picker-pasta')).catch(() => null);
    await dirigirPicker(pid, paths.importada);
    await fotografarEtapa('importar-previa', 'importar-previa');
    await fotografarEtapa('importado', 'importado');
    return pacote;
  } finally {
    try {
      let limpeza = 'erro';
      try {
        limpeza = await fecharDialogoConfirmarPendente(dialogoConfirmar);
      } catch (erroLimpeza) {
        console.warn(`[tauri-${tema}] limpeza do diálogo falhou: ${mensagemDeErro(erroLimpeza)}`);
      }
      if (dialogoConfirmar) console.log(`[tauri-${tema}] limpeza do diálogo de confirmação: ${limpeza}`);
    } catch {}
    await derrubarFilho(/** @type {import('node:child_process').ChildProcessWithoutNullStreams} */ (filho));
  }
}

async function principal() {
  const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
    : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
  if (!TEMAS.length) {
    console.error(`tema=${JSON.stringify(argTema)}; esperado claro|escuro|ambos`);
    process.exit(2);
  }
  const binOrigem = path.join(BUNDLE_APP, 'Contents/MacOS/summa-nativo-tauri');
  if (!existsSync(binOrigem)) {
    throw new Error(`bundle do porte ausente: ${binOrigem} esperado; recebido: sem o binário — build via scripts/build-macos-assinado.sh direto antes da captura`);
  }
  const iso = criarBaseIsolada('r3par');
  const areaDestino = mkdtempSync(path.join(tmpdir(), 'summa-r3par-destino-'));
  const paths = {...presetR3parPorte({...iso, opencodePath: FAKE, inicioSessao, areaDestino}), importada: path.join(areaDestino, 'importada-sintetica')};
  /* Guarda de semente antes do spawn: o config isolado é o sintético. */
  conferirSementeSintetica(paths.runtime, NOME_CURSO);
  const app = path.join(iso.base, 'bundle-meu.app');
  cpSync(BUNDLE_APP, app, {recursive: true});
  const bin = path.join(app, 'Contents/MacOS/summa-nativo-tauri');
  console.log(`[isolamento] base=${iso.base} casca=${paths.runtime} destino=${paths.destino} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    for (const tema of TEMAS) {
      const pacote = await fotografarTema(bin, tema, iso, paths);
      console.log(`[tauri-${tema}] pacote: ${pacote}`);
    }
  } finally {
    rmSync(iso.base, {recursive: true, force: true});
    rmSync(areaDestino, {recursive: true, force: true});
    console.log('[isolamento] base, cópia do bundle e área de destino apagadas');
  }
}

const ehRoteiroPrincipal = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehRoteiroPrincipal) {
  principal().catch((erro) => {
    console.error(`ERRO provar-tauri-r3par: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exit(1);
  });
}
