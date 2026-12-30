// @ts-check
/* B.11 par visual attachChatPDF — lado FIEL (1.5.3): lança a 1.5.3
   isolada (cópia temporária de /tmp/summa-nativo-ref/desk v1.5.3 em
   cache de projeto fora do repo, com npm ci + Electron; a instalada
   em /Applications é a 1.5.2 e nunca é lançada), anexa o arquivo
   sintético pelo `<input id="attach-input">` REAL do composer via
   CDP (`DOM.setFileInputFiles` + change): o renderer chama
   `addAttachments` -> `desk.attachChatPDF(file)` real, o preload
   resolve o caminho com `webUtils.getPathForFile` e o host valida,
   conta e concede. O diálogo nativo do menu Anexar não é o gesto
   fotografado (limite registrado no RESULTADO).
   Isolamento obrigatório (scripts/isolamento-captura.mjs):
   --user-data-dir/HOME/TMPDIR temporários, matéria sintética exigida
   no DOM antes do gesto e da foto; bounds 1191×763 (=2382×1526 px).
   Saída: capturas-prova-b11attach/153-{tema}-{attach,imagem}.png
   Uso: node scripts/capturar-153-b11attach.mjs [claro|escuro|ambos] [pdf|imagem] */
import {execFile, spawn} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {gerarPdfSintetico} from './gerar-pdf-sintetico.mjs';
import {definirTemaB11attachFiel, presetB11attachFiel} from './semente-estado-travado.mjs';

const execFileP = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const REF = '/tmp/summa-nativo-ref/desk';
const SAIDA = path.join(RAIZ, 'capturas-prova-b11attach');
const GESTOS = path.join(RAIZ, 'scripts/gestos.swift');
const ATIVAR = path.join(RAIZ, 'scripts/ativar-app.swift');
const GERADOR_PNG = path.join(RAIZ, 'scripts/gerar-png-openimage.py');
const CACHE_FONTE = process.platform === 'darwin'
  ? path.join(homedir(), 'Library/Caches/summa-nativo/attachpar-ref153')
  : '/tmp/summa-attachpar-ref153';
const FONTE = path.join(CACHE_FONTE, 'ref153');
const argTema = process.argv[2] || 'ambos';
const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
  : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
const GESTO = process.argv[3] || 'pdf';
if (!TEMAS.length || (GESTO !== 'pdf' && GESTO !== 'imagem')) {
  console.error(`uso: tema=${JSON.stringify(argTema)} gesto=${JSON.stringify(GESTO)}; esperado tema claro|escuro|ambos e gesto pdf|imagem`);
  process.exit(2);
}
const NOME_CURSO = 'Estudo (B.1)';
const NOME_PDF = 'aula-sintetica.pdf';
const NOME_PNG = 'figura-sintetica.png';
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
 * Cliente CDP mínimo sobre o WebSocket do alvo.
 * @param {string} wsUrl
 * @returns {{enviar: (metodo: string, params?: object) => Promise<any>, ev: (expr: string) => Promise<any>, fechar: () => void}}
 */
function clienteCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  /** @type {Map<number, {res: (v: any) => void, rej: (e: Error) => void}>} */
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
  /**
   * @param {string} metodo @param {object} [params]
   * @returns {Promise<any>} o result do CDP
   */
  const enviar = async (metodo, params = {}) => {
    await aberto;
    const id = ++seq;
    const promessa = new Promise((res, rej) => pendentes.set(id, {res, rej}));
    ws.send(JSON.stringify({id, method: metodo, params}));
    return await promessa;
  };
  return {
    enviar,
    ev: async (expr) => {
      const r = await enviar('Runtime.evaluate', {expression: expr, returnByValue: true, awaitPromise: true});
      if (r?.exceptionDetails) throw new Error(`evaluate falhou: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
      return r?.result?.value;
    },
    fechar: () => { try { ws.close(); } catch { /* já fechado */ } },
  };
}

/**
 * Prepara a cópia de trabalho da fiel uma única vez (ditto da consulta
 * v1.5.3 para o cache de projeto + npm ci + Electron). Origem só-leitura.
 */
async function prepararFonte() {
  const bin = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  if (existsSync(bin)) {
    console.log(`[fonte] cópia 1.5.3 reaproveitada em ${FONTE}`);
    return;
  }
  console.log('[fonte] ditto da consulta v1.5.3 para o cache de projeto...');
  rmSync(CACHE_FONTE, {recursive: true, force: true});
  mkdirSync(CACHE_FONTE, {recursive: true});
  await execFileP('/usr/bin/ditto', [REF, FONTE], {timeout: 120000});
  console.log('[fonte] npm ci...');
  await execFileP('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: FONTE, timeout: 600000});
  console.log('[fonte] electron install...');
  await execFileP(process.execPath, [path.join(FONTE, 'node_modules/electron/install.js')], {cwd: FONTE, timeout: 600000});
  if (!existsSync(bin)) throw new Error('Electron não instalado na cópia da fiel (dist ausente)');
}

/**
 * Roda um tema: desk.json do tema, Electron isolado, CDP anexa pelo
 * input real, espera o chip e fotografa a janela do app.
 * @param {string} tema
 * @param {{base: string, userDataDir: string, runtimeDir: string}} iso
 * @param {{runtime: string, caminhoAnexo: string}} paths
 * @returns {Promise<string>} caminho da foto
 */
async function fotografarTema(tema, iso, paths) {
  definirTemaB11attachFiel({runtimeDir: paths.runtime, inicioSessao, tema});
  const porta = 20000 + Math.floor(Math.random() * 20000);
  const titulo = `Summa — ${NOME_CURSO}`;
  const electron = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_TEMA: tema,
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  delete env.LEARNING_DESK_RUNTIME;
  const filho = lancarAppIsolado(iso, electron, [FONTE, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${porta}`, '--lang=pt-BR'],
    {env, stdio: ['ignore', 'pipe', 'pipe']});
  let logErr = '';
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { logErr += String(c); });
  filho.stdout.on('data', (/** @type {Buffer} */ c) => { logErr += String(c); });
  const rotuloFoto = GESTO === 'imagem' ? 'imagem' : 'attach';
  const saidaApp = path.join(SAIDA, `153-${tema}-${rotuloFoto}.png`);
  let cliente = null;
  try {
    const wsUrl = await alvoCdp(porta, titulo);
    cliente = clienteCdp(wsUrl);
    const ev = cliente.ev;
    const esperarChip = async (/** @type {number} */ limiteMs) => {
      const nome = GESTO === 'imagem' ? NOME_PNG : NOME_PDF;
      const fim = Date.now() + limiteMs;
      while (Date.now() < fim) {
        const achou = await ev(`(() => { const c = document.querySelector('#attachments'); if (!c || c.hidden) return false; return (c.textContent || '').includes(${JSON.stringify(nome)}) || [...c.querySelectorAll('img')].some((i) => (i.alt || '').includes(${JSON.stringify(nome)})); })()`).catch(() => false);
        if (achou) return true;
        await dormir(350);
      }
      return false;
    };
    const fimMesa = Date.now() + 60000;
    let mesa = false;
    while (Date.now() < fimMesa && !mesa) {
      mesa = await ev(`!!document.querySelector('#chat-more') && !!document.querySelector('#attach-input')`).catch(() => false) === true;
      if (!mesa) await dormir(350);
    }
    if (!mesa) throw new Error(`mesa/composer não prontos (#chat-more/#attach-input); log=${logErr.slice(-600)}`);
    /* Guarda dura do isolamento: o DOM tem de mostrar a matéria
       sintética antes de qualquer gesto ou foto. */
    exigirMateriaSintetica(String(await ev(`document.body.innerText`) || ''), NOME_CURSO);
    console.log(`[153-${tema}] guarda sintética OK (DOM isolado)`);
    await dormir(1200);
    await cliente.enviar('DOM.enable');
    const doc = await cliente.enviar('DOM.getDocument', {depth: 0});
    const consulta = await cliente.enviar('DOM.querySelector', {nodeId: doc.root.nodeId, selector: '#attach-input'});
    if (!consulta?.nodeId) throw new Error('#attach-input não encontrado via DOM.querySelector');
    await cliente.enviar('DOM.setFileInputFiles', {nodeId: consulta.nodeId, files: [paths.caminhoAnexo]});
    console.log(`[153-${tema}] DOM.setFileInputFiles -> ${paths.caminhoAnexo}`);
    let chip = await esperarChip(8000);
    let viaChange = 'setFileInputFiles';
    if (!chip) {
      await ev(`document.querySelector('#attach-input').dispatchEvent(new Event('change', {bubbles: true}))`);
      viaChange = 'change manual após setFileInputFiles';
      chip = await esperarChip(30000);
    }
    const textoChip = String(await ev(`(document.querySelector('#attachments')?.textContent || '')`) || '').replace(/\s+/g, ' ').trim();
    const altChip = String(await ev(`[...(document.querySelector('#attachments')?.querySelectorAll('img') || [])].map((i) => i.alt).join('|')`) || '');
    const toast = String(await ev(`document.querySelector('#toast')?.textContent || ''`) || '').trim();
    console.log(`[153-${tema}] chip=${chip ? 'sim' : 'NAO'} via=${viaChange} texto=${JSON.stringify(textoChip)} alt=${JSON.stringify(altChip)} toast=${JSON.stringify(toast)}`);
    if (!chip) throw new Error(`chip do anexo não apareceu; toast=${JSON.stringify(toast)} log=${logErr.slice(-800)}`);
    const grants = path.join(paths.runtime, 'chat-pdf-grants.json');
    if (existsSync(grants)) console.log(`[153-${tema}] grants: ${readFileSync(grants, 'utf8').trim().slice(0, 300)}`);
    await dormir(700);
    const pid = filho.pid;
    if (!pid) throw new Error('processo Electron sem pid para a foto');
    await execFileP('/usr/bin/swift', [ATIVAR, String(pid)], {timeout: 30000}).catch(() => null);
    await dormir(700);
    const janela = await janelaDoPid(pid);
    console.log(`[153-${tema}] janela: ${JSON.stringify(janela)}`);
    await execFileP('/usr/sbin/screencapture', ['-l', String(janela.id), '-o', '-x', saidaApp], {timeout: 30000});
    const dims = await dimensoesPng(saidaApp);
    console.log(`[foto] ${saidaApp} :: ${dims}`);
    if (!dims.includes('2382') || !dims.includes('1526')) {
      throw new Error(`foto fora do tamanho do par: ${dims}; esperado 2382 1526`);
    }
    return saidaApp;
  } finally {
    cliente?.fechar();
    try { filho.kill('SIGKILL'); } catch { /* já morto */ }
    await dormir(500);
  }
}

async function principal() {
  if (!existsSync(path.join(REF, 'package.json'))) {
    throw new Error(`cópia de consulta ausente: ${REF}/package.json esperado; recebido: sem o arquivo`);
  }
  const iso = criarBaseIsolada('capturar-153-b11attach');
  const fake = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
  const paths = presetB11attachFiel({
    ...iso, opencodePath: fake, inicioSessao, nomeAnexo: GESTO === 'imagem' ? NOME_PNG : NOME_PDF,
  });
  if (GESTO === 'imagem') {
    await execFileP('/opt/homebrew/bin/python3', [GERADOR_PNG, paths.caminhoAnexo], {timeout: 60000});
    if (!existsSync(paths.caminhoAnexo)) throw new Error(`PNG sintético ausente após gerar: ${paths.caminhoAnexo} esperado`);
  } else {
    writeFileSync(paths.caminhoAnexo, gerarPdfSintetico());
    console.log(`[semente] PDF sintético: ${paths.caminhoAnexo} (${existsSync(paths.caminhoAnexo)})`);
  }
  conferirSementeSintetica(iso.userDataDir, NOME_CURSO);
  console.log(`[isolamento] base=${iso.base} userData=${iso.userDataDir} anexo=${paths.caminhoAnexo} (temporários, apagados no fim; fonte em cache fora da base)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    await prepararFonte();
    for (const tema of TEMAS) {
      const foto = await fotografarTema(tema, iso, paths);
      console.log(`[153-${tema}] foto: ${foto}`);
    }
  } finally {
    rmSync(iso.base, {recursive: true, force: true});
    console.log('[isolamento] base isolada apagada (cache da fonte 1.5.3 fica para reuso e é limpo no fim da fatia)');
  }
}

principal().catch((erro) => {
  console.error(`ERRO capturar-153-b11attach: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
