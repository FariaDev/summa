// @ts-check
/* B.11 export-where — captura FIEL do diálogo de exportar (DECISÃO nº 1
   das capturas-porte): o par fiel×porte tem de nascer nos dois temas, no
   MESMO tamanho (2382×1526), com a pasta inicial igual (`Summa`) e a
   barra da mesa igual (mesa limpa). Este roteiro fotografa a 1.5.3 real
   (`/tmp/summa-nativo-ref/desk`, só leitura na origem) exportando a
   conversa sintética: clica o item real Exportar do menu ⋯, o painel
   nativo de salvar abre na pasta sugerida pela fiel
   (`chat-export-host.cjs:69` — `<vaultPath>/Summa` com o cofre sintético
   semeado), fotografa, salva pelo botão Salvar e fotografa o toast.
   Isolamento obrigatório (scripts/isolamento-captura.mjs): base
   temporária própria com --user-data-dir, HOME/TMPDIR temporários e
   cofre sintético; a guarda exige `Estudo (B.1)` no DOM antes de
   qualquer clique ou foto — sem o marcador, aborta (incidente de
   12/12, 05:55 BRT). Diálogo nativo só sobre pastas sintéticas desta
   base. A mesa nasce limpa como a fiel nasce: desk.json sem studyPlan e
   sem revisão (chip `Plano` seco, Caderno sem selo).
   Saída: capturas-prova-b11exportwhere/153-{claro,escuro}-export-dialogo.png
   (+ -toast.png). Uso: node scripts/capturar-153-exportwhere.mjs [claro|escuro|ambos] */
import {execFile, spawn} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {definirTemaExportwhereFiel, presetExportwhereFiel} from './semente-estado-travado.mjs';

const execFileP = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const REF = '/tmp/summa-nativo-ref/desk';
const SAIDA = path.join(RAIZ, 'capturas-prova-b11exportwhere');
const GESTOS = path.join(RAIZ, 'scripts/gestos.swift');
const argTema = process.argv[2] || 'ambos';
const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
  : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
if (!TEMAS.length) {
  console.error(`tema=${JSON.stringify(argTema)}; esperado claro|escuro|ambos`);
  process.exit(2);
}
const NOME_CURSO = 'Estudo (B.1)';
/* Sessão sintética às 05:57 de hoje: o cabeçalho do chat nos dois lados
   lê o mesmo instante (`Sessão de 12/12, 05:57`), sem depender do relógio
   da captura. */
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
 * @param {number} pid @param {string[]} args gestos por fração/tecla
 */
async function gestosPid(pid, ...args) {
  await execFileP('/usr/bin/swift', [GESTOS, String(pid), ...args], {timeout: 30000});
}

/**
 * Prepara a cópia de trabalho da fiel dentro da base isolada (a origem
 * /tmp/summa-nativo-ref fica só-leitura): npm ci + Electron.
 * @param {string} fonte
 */
async function prepararFonte(fonte) {
  cpSync(REF, fonte, {recursive: true});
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
 * Roda um tema: lança a fiel isolada, exporta pela UI real e salva.
 * @param {string} fonte @param {string} tema @param {{base: string, userDataDir: string, runtimeDir: string}} iso
 * @param {{vault: string, runtime: string, fake: string, sessao: string}} paths
 * @returns {Promise<{arquivo: string, topo: string}>}
 */
async function fotografarTema(fonte, tema, iso, paths) {
  /* Pasta Summa sintética vazia por tema: sem isso, o segundo tema no
     mesmo minuto colide no nome do arquivo e o painel pede Replace. */
  for (const nome of readdirSync(path.join(paths.vault, 'Summa'))) {
    rmSync(path.join(paths.vault, 'Summa', nome), {recursive: true, force: true});
  }
  /* O tema mora no desk.json desta execução (padrão dos capturar-153 da
     casa): reescreve antes do spawn, sem tocar no resto da semente. */
  definirTemaExportwhereFiel({runtimeDir: paths.runtime, inicioSessao, tema});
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
  const saidaDialogo = path.join(SAIDA, `153-${tema}-export-dialogo.png`);
  const saidaToast = path.join(SAIDA, `153-${tema}-export-toast.png`);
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
       sintética antes de qualquer clique ou foto. */
    const textoDom = String(await cliente.ev(`document.body.innerText`) || '');
    exigirMateriaSintetica(textoDom, NOME_CURSO);
    console.log(`[153-${tema}] guarda sintética OK (DOM isolado)`);
    await cliente.ev(`document.querySelector('#chat-more').click()`);
    await esperar(`[...document.querySelectorAll('#chat-more-pop button')].some(b=>/export/i.test(b.textContent||''))`, 'item Exportar do menu');
    await cliente.ev(`[...document.querySelectorAll('#chat-more-pop button')].find(b=>/export/i.test(b.textContent||'')).click()`);
    await dormir(2500);
    const pid = filho.pid;
    if (!pid) throw new Error('processo Electron sem pid para os gestos');
    const janela = await fotoJanela(pid, saidaDialogo);
    console.log(`[153-${tema}] janela principal: ${JSON.stringify(janela)}`);
    console.log(`[153-${tema}] foto do diálogo: ${saidaDialogo}`);
    /* Salva pelo botão Salvar (fração calibrada do par anterior); se o
       painel já fechou com arquivo na pasta Summa, segue.
       O Return confirma o Salvar do painel nativo. */
    const antes = new Set(readdirSync(path.join(paths.vault, 'Summa')));
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      await gestosPid(pid, 'click', String(0.605), String(0.577));
      await dormir(500);
      await gestosPid(pid, 'key', 'return');
      await dormir(500);
      const novos = readdirSync(path.join(paths.vault, 'Summa')).filter((f) => !antes.has(f));
      if (novos.length) break;
    }
    try {
      await fotoJanela(pid, saidaToast);
      console.log(`[153-${tema}] foto do toast: ${saidaToast}`);
    } catch { /* toast pode ter sumido: o arquivo é a prova */ }
    const arquivos = readdirSync(path.join(paths.vault, 'Summa'));
    const arquivo = arquivos.find((f) => /\.(md|html|txt)$/i.test(f)) || arquivos[0];
    const topo = arquivo ? readFileSync(path.join(paths.vault, 'Summa', arquivo), 'utf8').slice(0, 600) : '';
    await cliente.ev(`document.querySelector('#toast')?.textContent||''`).catch(() => '');
    return {arquivo: arquivo || '(nenhum)', topo};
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
  const iso = criarBaseIsolada('capturar-153-exportwhere');
  const fonte = path.join(iso.base, 'ref153');
  const fake = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
  const paths = presetExportwhereFiel({...iso, opencodePath: fake, inicioSessao});
  /* Guarda de semente antes do spawn: o config isolado é o sintético. */
  conferirSementeSintetica(iso.userDataDir, NOME_CURSO);
  console.log(`[isolamento] base=${iso.base} userData=${iso.userDataDir} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    await prepararFonte(fonte);
    for (const tema of TEMAS) {
      const {arquivo, topo} = await fotografarTema(fonte, tema, iso, paths);
      console.log(`[153-${tema}] arquivo exportado em Summa: ${arquivo}`);
      console.log(`[153-${tema}] topo= ${JSON.stringify(topo.slice(0, 300))}`);
    }
  } finally {
    rmSync(iso.base, {recursive: true, force: true});
    console.log('[isolamento] bases e cópia da fiel apagadas');
  }
}

principal().catch((erro) => {
  console.error(`ERRO capturar-153-exportwhere: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
