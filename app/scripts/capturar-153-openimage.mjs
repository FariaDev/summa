// @ts-check
/* B.11 par visual openImage — lado FIEL (1.5.3) do par: lança a 1.5.3
   isolada em cópia temporária (ditto de /tmp/summa-nativo-ref/desk
   v1.5.3 + npm ci + Electron, dentro da base isolada; a Summa instalada
   em /Applications é a 1.5.2 e nunca é lançada), chama o método real
   `window.desk.openImage(<PNG sintético>)` via CDP (o mesmo gesto do
   botão Abrir de chat-assets.mjs:119) e fotografa a janela do Preview
   com a imagem aberta + a janela do app, nos dois temas. O PNG é
   gerado por scripts/gerar-png-openimage.py sob <runtime>/learning/
   (o learningRoot fiel, boot-host.mts:74) — nada real é tocado.
   Isolamento obrigatório (scripts/isolamento-captura.mjs): base
   temporária própria com --user-data-dir, HOME/TMPDIR temporários e
   guarda de matéria sintética no DOM antes de qualquer chamada ou
   foto. O tema escuro do Preview segue o sistema: o roteiro liga o
   modo escuro do sistema só durante o tema escuro e restaura no fim
   (se o Preview já estiver aberto, ele não muda — limite registrado).
   Saída: capturas-prova-b11openimage/153-{claro,escuro}-openimage-{preview,app}.png
   Uso: node scripts/capturar-153-openimage.mjs [claro|escuro|ambos] */
import {execFile, spawn} from 'node:child_process';
import {existsSync, mkdirSync, rmSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {definirTemaOpenimageFiel, presetOpenimageFiel} from './semente-estado-travado.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';

const execFileP = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const REF = '/tmp/summa-nativo-ref/desk';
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
const NOME_CURSO = 'Estudo (B.1)';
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
 * Prepara a cópia de trabalho da fiel (ditto da consulta v1.5.3 para
 * dentro da base isolada) + npm ci + Electron. Origem só-leitura.
 * @param {string} fonte
 */
async function prepararFonte(fonte) {
  console.log('[fonte] ditto da consulta v1.5.3 para a base isolada...');
  await execFileP('/usr/bin/ditto', [REF, fonte], {timeout: 120000});
  console.log('[fonte] npm ci...');
  await execFileP('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: fonte, timeout: 600000});
  console.log('[fonte] electron install...');
  await execFileP(process.execPath, [path.join(fonte, 'node_modules/electron/install.js')], {cwd: fonte, timeout: 600000});
  if (!existsSync(path.join(fonte, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'))) {
    throw new Error('Electron não instalado na cópia da fiel (dist ausente)');
  }
}

/**
 * @param {number} porta @param {string} titulo
 * @returns {Promise<string>} URL ws do alvo
 */
async function alvoCdp(porta, titulo) {
  const fim = Date.now() + 60000;
  while (Date.now() < fim) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json();
      const alvo = lista.find((/** @type {{title?: string, webSocketDebuggerUrl?: string}} */ a) =>
        a.title === titulo && a.webSocketDebuggerUrl);
      if (alvo?.webSocketDebuggerUrl) return alvo.webSocketDebuggerUrl;
    } catch { /* CDP ainda não de pé */ }
    await dormir(400);
  }
  throw new Error(`CDP não apresentou a janela ${JSON.stringify(titulo)} em 60s (porta ${porta})`);
}

/**
 * Cliente CDP mínimo sobre o WebSocket do alvo (Runtime.evaluate).
 * @param {string} wsUrl
 * @returns {{ev: (expr: string) => Promise<unknown>, fechar: () => void}}
 */
function clienteCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  /** @type {Map<number, {res: (v: unknown) => void, rej: (e: Error) => void}>} */
  const pendentes = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    const p = pendentes.get(msg.id);
    if (p) {
      pendentes.delete(msg.id);
      if (msg.error) p.rej(new Error(JSON.stringify(msg.error)));
      else p.res(msg.result);
    }
  });
  const aberto = new Promise((res, rej) => {
    ws.addEventListener('open', () => res(undefined), {once: true});
    ws.addEventListener('error', () => rej(new Error('WebSocket CDP falhou ao abrir')), {once: true});
  });
  return {
    ev: async (expr) => {
      await aberto;
      const id = ++seq;
      const promessa = new Promise((res, rej) => pendentes.set(id, {res, rej}));
      ws.send(JSON.stringify({id, method: 'Runtime.evaluate', params: {expression: expr, returnByValue: true, awaitPromise: true}}));
      const r = /** @type {{result?: {value?: unknown}, exceptionDetails?: unknown}} */ (await promessa);
      if (r.exceptionDetails) throw new Error(`evaluate falhou: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
      return r.result?.value;
    },
    fechar: () => { try { ws.close(); } catch { /* já fechado */ } },
  };
}

/**
 * Roda um tema: desk.json do tema, Electron isolado, CDP abre a imagem,
 * fotos do Preview e do app, limpeza do Preview aberto.
 * @param {string} fonte @param {string} tema
 * @param {{base: string, userDataDir: string, runtimeDir: string}} iso
 * @param {{runtime: string, caminhoPng: string}} paths
 * @param {number|null} previewPidAntes
 * @returns {Promise<{preview: string, app: string}>}
 */
async function fotografarTema(fonte, tema, iso, paths, previewPidAntes) {
  definirTemaOpenimageFiel({runtimeDir: paths.runtime, inicioSessao, tema});
  const porta = 20000 + Math.floor(Math.random() * 20000);
  const titulo = `Summa — ${NOME_CURSO}`;
  const electron = path.join(fonte, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_TEMA: tema,
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  delete env.LEARNING_DESK_RUNTIME;
  const filho = lancarAppIsolado(iso, electron, [fonte, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${porta}`],
    {env, stdio: ['ignore', 'pipe', 'pipe']});
  let logErr = '';
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { logErr += String(c); });
  const saidaPreview = path.join(SAIDA, `153-${tema}-openimage-preview.png`);
  const saidaApp = path.join(SAIDA, `153-${tema}-openimage-app.png`);
  let cliente = null;
  try {
    const wsUrl = await alvoCdp(porta, titulo);
    cliente = clienteCdp(wsUrl);
    const esperar = async (/** @type {string} */ expr, /** @type {string} */ rotulo) => {
      const fim = Date.now() + 45000;
      while (Date.now() < fim) {
        if (await cliente.ev(expr)) return true;
        await dormir(350);
      }
      throw new Error(`timeout esperando ${rotulo}; logErr=${logErr.slice(-500)}`);
    };
    await esperar(`!!document.querySelector('#chat-more')`, 'mesa pronta (#chat-more)');
    /* Guarda dura do isolamento: o DOM tem de mostrar a matéria
       sintética antes de qualquer chamada ou foto. */
    const textoDom = String(await cliente.ev(`document.body.innerText`) || '');
    exigirMateriaSintetica(textoDom, NOME_CURSO);
    console.log(`[153-${tema}] guarda sintética OK (DOM isolado)`);
    await dormir(1500);
    const pidAntesPreview = await pidPreview();
    const idsAntes = new Set(pidAntesPreview
      ? (await janelasDoPid(pidAntesPreview).catch(() => [])).map((j) => j.id) : []);
    console.log(`[153-${tema}] Preview antes: pid=${pidAntesPreview} janelas=${idsAntes.size}`);
    const exprAbrir = `window.desk.openImage(${JSON.stringify(paths.caminhoPng)}).then(()=>'abriu').catch(e=>'erro:'+(e&&e.message||e))`;
    const resultado = await cliente.ev(exprAbrir);
    console.log(`[153-${tema}] desk.openImage(${paths.caminhoPng}) -> ${JSON.stringify(resultado)}`);
    if (resultado !== 'abriu') {
      throw new Error(`openImage fiel recusou/falhou: ${JSON.stringify(resultado)}`);
    }
    const preview = await esperarJanelaPreview(idsAntes, pidAntesPreview);
    console.log(`[153-${tema}] janela do Preview: ${JSON.stringify(preview)}`);
    await fotoJanelaPreview(preview.pid, preview.id, saidaPreview);
    const pid = filho.pid;
    if (!pid) throw new Error('processo Electron sem pid para a foto do app');
    await fotoJanelaApp(pid, saidaApp);
    await fecharPreviewAberto(preview.pid, pidAntesPreview);
    return {preview: saidaPreview, app: saidaApp};
  } finally {
    cliente?.fechar();
    await encerrarArvoreDoFilho(filho);
  }
}

async function principal() {
  if (!existsSync(path.join(REF, 'package.json'))) {
    throw new Error(`cópia de consulta ausente: ${REF}/package.json esperado; recebido: sem o arquivo`);
  }
  const iso = criarBaseIsolada('capturar-153-openimage');
  const fonte = path.join(iso.base, 'ref153');
  const fake = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
  const paths = presetOpenimageFiel({...iso, opencodePath: fake, inicioSessao});
  /* O gerador do PNG é síncrono no efeito (arquivo precisa existir
     antes do spawn): roda e confere aqui, sem fire-and-forget. */
  await execFileP('/opt/homebrew/bin/python3', [GERADOR_PNG, paths.caminhoPng], {timeout: 60000});
  if (!existsSync(paths.caminhoPng)) {
    throw new Error(`PNG sintético ausente após gerar: ${paths.caminhoPng} esperado`);
  }
  conferirSementeSintetica(iso.userDataDir, NOME_CURSO);
  console.log(`[isolamento] base=${iso.base} userData=${iso.userDataDir} png=${paths.caminhoPng} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  const previewPidAntes = await pidPreview();
  const modoAnterior = await modoSistemaAtual();
  console.log(`[sistema] AppleInterfaceStyle antes=${JSON.stringify(modoAnterior)}; Preview antes=${previewPidAntes}`);
  try {
    await prepararFonte(fonte);
    for (const tema of TEMAS) {
      await definirModoSistema(tema === 'escuro', modoAnterior);
      const {preview, app} = await fotografarTema(fonte, tema, iso, paths, previewPidAntes);
      console.log(`[153-${tema}] fotos: ${preview} :: ${app}`);
    }
  } finally {
    await definirModoSistema(false, modoAnterior).catch(() => null);
    rmSync(iso.base, {recursive: true, force: true});
    console.log('[isolamento] base e cópia da fiel apagadas; modo do sistema restaurado');
  }
}

principal().catch((erro) => {
  console.error(`ERRO capturar-153-openimage: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
