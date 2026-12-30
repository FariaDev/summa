// @ts-check
/* B.11 par visual R3 backup/share — lado FIEL (1.5.3): lança a 1.5.3
   isolada em cópia temporária (ditto de /tmp/summa-nativo-ref/desk
   v1.5.3 + npm ci + Electron, dentro da base isolada; a instalada em
   /Applications nunca é lançada) e clica os botões REAIS do painel de
   backup byte-fiel (#mesa-backup-panel) via CDP, na ordem dos fluxos
   visíveis da R3: painel → criar backup → lista de versões →
   verificar → prévia de restauração → aplicar (confirmação nativa
   dirigida por gestos) → compartilhar → exportar matéria → importar
   (dois pickers nativos dirigidos por gestos) → prévia → confirmar.
   Cada etapa é confirmada no DOM antes da foto, nos dois temas, em
   2382×1526 (bounds 1191×763 semeados). Isolamento obrigatório
   (scripts/isolamento-captura.mjs): base temporária própria com
   --user-data-dir, HOME/TMPDIR temporários, destino de backup e cofre
   sintéticos dentro da base, guarda de matéria sintética no DOM antes
   de qualquer clique ou foto. SUMMA_R3PAR_FONTE_DIR reusa uma cópia da
   fiel já preparada (iteração do autor); sem ela, cada execução refaz
   ditto+npm ci. SUMMA_R3PAR_PARAR_APOS=previa|confirmar|picker1 para
   reconhecimento dos diálogos nativos (foto e para, sem clicar).
   Saída: capturas-prova-b11r3par/153-{tema}-r3-{etapa}.png
   Uso: node scripts/capturar-153-r3par.mjs [claro|escuro|ambos] */
import {execFile, spawn} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {prepararTemaR3parFiel, presetR3parFiel} from './semente-estado-travado.mjs';

const execFileP = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const REF = '/tmp/summa-nativo-ref/desk';
const SAIDA = path.join(RAIZ, 'capturas-prova-b11r3par');
const GESTOS = path.join(RAIZ, 'scripts/gestos.swift');
const JANELAS = path.join(RAIZ, 'scripts/janelas.swift');
const ATIVAR = path.join(RAIZ, 'scripts/ativar-app.swift');
const argTema = process.argv[2] || 'ambos';
const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
  : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
if (!TEMAS.length) {
  console.error(`tema=${JSON.stringify(argTema)}; esperado claro|escuro|ambos`);
  process.exit(2);
}
const NOME_CURSO = 'Estudo (B.1)';
const PARAR_APOS = process.env.SUMMA_R3PAR_PARAR_APOS || '';
/* Fração da JANELA PRINCIPAL do centro do botão de confirmação do
   diálogo nativo de restaurar — calibrada na foto de reconhecimento
   confirmar-dialogo (o diálogo é folha centrada sobre a principal;
   o retângulo dele no janelas.swift inclui sombra e não bate com a
   folha visível). */
const CONFIRMAR_FRACAO_JANELA = {x: 0.55, y: 0.646};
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
 * Prepara a cópia de trabalho da fiel (ditto da consulta v1.5.3 para
 * dentro da base isolada) + npm ci + Electron. Origem só-leitura.
 * Com SUMMA_R3PAR_FONTE_DIR apontando para cópia já instalada, reusa.
 * @param {string} fonte
 */
async function prepararFonte(fonte) {
  const reutilizada = process.env.SUMMA_R3PAR_FONTE_DIR || '';
  if (reutilizada && existsSync(path.join(reutilizada, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'))) {
    console.log(`[fonte] reuso da cópia preparada: ${reutilizada} (SUMMA_R3PAR_FONTE_DIR)`);
    return reutilizada;
  }
  console.log('[fonte] ditto da consulta v1.5.3 para a base isolada...');
  await execFileP('/usr/bin/ditto', [REF, fonte], {timeout: 120000});
  console.log('[fonte] npm ci...');
  await execFileP('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: fonte, timeout: 600000});
  console.log('[fonte] electron install...');
  await execFileP(process.execPath, [path.join(fonte, 'node_modules/electron/install.js')], {cwd: fonte, timeout: 600000});
  if (!existsSync(path.join(fonte, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'))) {
    throw new Error('Electron não instalado na cópia da fiel (dist ausente)');
  }
  return fonte;
}

/**
 * @param {number} porta @param {string} titulo
 * @returns {Promise<string>} URL ws do alvo
 */
async function alvoCdp(porta, titulo, /** @type {() => string} */ diagnostico = () => '') {
  const fim = Date.now() + 120000;
  let titulos = '(sem lista CDP)';
  while (Date.now() < fim) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json();
      titulos = JSON.stringify(lista.map((/** @type {{title?: string, type?: string}} */ a) => [a.type, a.title]));
      const alvo = lista.find((/** @type {{title?: string, webSocketDebuggerUrl?: string}} */ a) =>
        (a.title === titulo || (a.title || '').startsWith(titulo)) && a.webSocketDebuggerUrl);
      if (alvo?.webSocketDebuggerUrl) return alvo.webSocketDebuggerUrl;
    } catch { /* CDP ainda não de pé */ }
    await dormir(400);
  }
  throw new Error(`CDP não apresentou a janela ${JSON.stringify(titulo)} em 120s (porta ${porta}); alvos=${titulos}; ${diagnostico()}`);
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
 * Espera a janela NOVA do pid (id fora do conjunto de antes — o diálogo
 * nativo de confirmação do Electron é janela do mesmo processo).
 * @param {number} pid @param {Set<number>} idsAntes
 * @returns {Promise<{id: number, x: number, y: number, w: number, h: number}>}
 */
async function esperarJanelaNova(pid, idsAntes) {
  const fim = Date.now() + 30000;
  let ultima = '(sem janelas)';
  while (Date.now() < fim) {
    const janelas = await janelasDoPid(pid).catch(() => []);
    ultima = JSON.stringify(janelas);
    const nova = janelas.find((j) => !idsAntes.has(j.id)) || null;
    if (nova) return nova;
    await dormir(500);
  }
  throw new Error(`diálogo nativo não apareceu em 30s; janelas do pid: ${ultima}`);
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
 * Roda um tema: desk.json do tema (destino de backup fresco por tema),
 * Electron isolado, sequência de cliques reais do painel com foto em
 * cada etapa confirmada no DOM.
 * @param {string} fonte @param {string} tema
 * @param {{base: string, userDataDir: string, runtimeDir: string}} iso
 * @param {{runtime: string, destino: string, importada: string}} paths
 * @returns {Promise<string>} caminho do pacote exportado neste tema
 */
async function fotografarTema(fonte, tema, iso, paths) {
  prepararTemaR3parFiel({
    runtimeDir: paths.runtime, destino: paths.destino, importada: paths.importada, inicioSessao, tema,
  });
  const porta = 20000 + Math.floor(Math.random() * 20000);
  const titulo = `Summa — ${NOME_CURSO}`;
  const electron = path.join(fonte, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_TEMA: tema,
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  delete env.LEARNING_DESK_RUNTIME;
  const filho = lancarAppIsolado(iso, electron, [fonte, ...argumentosElectronIsolados(iso), '--lang=pt-BR', `--remote-debugging-port=${porta}`],
    {env, stdio: ['ignore', 'pipe', 'pipe']});
  let logErr = '';
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { logErr += String(c); });
  const foto = (/** @type {string} */ etapa) => path.join(SAIDA, `153-${tema}-r3-${etapa}.png`);
  let cliente = null;
  try {
    const wsUrl = await alvoCdp(porta, titulo, () => `exit=${filho.exitCode} logErr=${logErr.slice(-1200)}`);
    cliente = clienteCdp(wsUrl);
    const ev = cliente.ev;
    const esperar = async (/** @type {string} */ expr, /** @type {string} */ rotulo, /** @type {number} */ limiteMs = 60000) => {
      const fim = Date.now() + limiteMs;
      while (Date.now() < fim) {
        if (await ev(expr)) return true;
        await dormir(350);
      }
      const vivo = await ev(`document.querySelector('[data-bkp-live]')?.textContent||''`).catch(() => '');
      throw new Error(`timeout esperando ${rotulo}; vivo=${JSON.stringify(vivo)}; logErr=${logErr.slice(-500)}`);
    };
    const clicar = async (/** @type {string} */ expr, /** @type {string} */ rotulo) => {
      const achou = await ev(expr);
      if (!achou) throw new Error(`alvo ausente: ${rotulo} (${expr})`);
      console.log(`[153-${tema}] clicou ${rotulo}`);
    };
    const vivoExpr = `document.querySelector('[data-bkp-live]')?.textContent||''`;
    await esperar(`!!document.querySelector('#study-menu .nav-trigger')`, 'menu Estudar pronto');
    /* Guarda dura do isolamento: o DOM tem de mostrar a matéria
       sintética antes de qualquer clique ou foto. */
    const textoDom = String(await ev(`document.body.innerText`) || '');
    exigirMateriaSintetica(textoDom, NOME_CURSO);
    console.log(`[153-${tema}] guarda sintética OK (DOM isolado)`);
    const pid = filho.pid;
    if (!pid) throw new Error('processo Electron sem pid para as fotos');
    const fotografar = async (/** @type {string} */ etapa) => {
      await dormir(900);
      await fotoJanelaApp(pid, foto(etapa));
    };
    await clicar(`document.querySelector('#study-menu .nav-trigger')?.click() || true`, 'menu Estudar');
    await esperar(`[...document.querySelectorAll('#study-menu .nav-pop button')].some(b=>(b.textContent||'').trim()==='Backup')`, 'item Backup do menu');
    await clicar(`[...document.querySelectorAll('#study-menu .nav-pop button')].find(b=>(b.textContent||'').trim()==='Backup')?.click() || true`, 'item Backup');
    await esperar(`document.querySelector('#mesa-backup-panel')?.open===true && document.querySelector('#mesa-bkp-dest')?.value?.length>0`, 'painel aberto com destino');
    await fotografar('painel');
    await clicar(`document.querySelector('[data-bkp-act="rodar"]')?.click() || true`, 'Criar backup agora');
    await esperar(`(${vivoExpr}).includes('Backup concluído')`, 'backup criado');
    await fotografar('criado');
    await clicar(`document.querySelector('[data-bkp-nav="restaurar"]')?.click() || true`, 'nav Restaurar');
    await esperar(`document.querySelector('[data-bkp-act="verificar"]')!==null`, 'versão na lista');
    await fotografar('restaurar');
    await clicar(`document.querySelector('[data-bkp-act="verificar"]')?.click() || true`, 'Verificar');
    await esperar(`(${vivoExpr}).includes('Versão íntegra')`, 'versão íntegra');
    await fotografar('verificar');
    await clicar(`document.querySelector('[data-bkp-act="previa"]')?.click() || true`, 'Prévia');
    await esperar(`(()=>{const c=document.querySelector('[data-bkp-preview]');return c&&!c.classList.contains('mesa-bkp-hidden')&&document.querySelector('[data-bkp-act="aplicar"]')})()`, 'prévia de restauração');
    await fotografar('previa');
    if (PARAR_APOS === 'previa') { console.log('[scout] parando após a prévia'); return ''; }
    const idsAntesConfirmar = new Set((await janelasDoPid(pid)).map((j) => j.id));
    await clicar(`document.querySelector('[data-bkp-act="aplicar"]')?.click() || true`, 'Restaurar agora');
    const dialogoConfirmar = await esperarJanelaNova(pid, idsAntesConfirmar);
    console.log(`[153-${tema}] diálogo de confirmação: ${JSON.stringify(dialogoConfirmar)}`);
    await fotoJanelaId(pid, dialogoConfirmar.id, foto('confirmar-dialogo'));
    if (PARAR_APOS === 'confirmar') { console.log('[scout] parando no diálogo de confirmação'); return ''; }
    const janelaPrincipal = await janelaDoPid(pid);
    const pontoConfirmar = {
      x: Math.round(janelaPrincipal.x + CONFIRMAR_FRACAO_JANELA.x * janelaPrincipal.w),
      y: Math.round(janelaPrincipal.y + CONFIRMAR_FRACAO_JANELA.y * janelaPrincipal.h),
    };
    console.log(`[153-${tema}] clicando confirmar em ${JSON.stringify(pontoConfirmar)}`);
    await gestosPid(pid, 'clickabs', String(pontoConfirmar.x), String(pontoConfirmar.y));
    await esperar(`(${vivoExpr}).includes('Restaurado:')`, 'restauração aplicada', 120000);
    await fotografar('aplicado');
    await clicar(`document.querySelector('[data-bkp-nav="compartilhar"]')?.click() || true`, 'nav Compartilhar');
    await esperar(`document.querySelector('#mesa-bkp-share-dest')!==null`, 'seção compartilhar');
    await fotografar('compartilhar');
    await clicar(`document.querySelector('[data-bkp-act="exportar"]')?.click() || true`, 'Exportar matéria');
    await esperar(`(${vivoExpr}).includes('Arquivo pronto:')`, 'matéria exportada');
    await fotografar('exportado');
    const pacote = readdirSync(paths.destino).find((n) => n.endsWith('.mesa-materia')) || '';
    console.log(`[153-${tema}] pacote exportado: ${pacote}`);
    if (!pacote) throw new Error(`nenhum .mesa-materia no destino ${paths.destino}`);
    const idsAntesPickers = new Set((await janelasDoPid(pid)).map((j) => j.id));
    await clicar(`document.querySelector('[data-bkp-act="importar"]')?.click() || true`, 'Importar matéria');
    await dormir(1800);
    const pickerArquivo = await esperarJanelaNova(pid, idsAntesPickers).catch(() => null);
    if (pickerArquivo) await fotoJanelaId(pid, pickerArquivo.id, foto('picker-arquivo')).catch(() => null);
    if (PARAR_APOS === 'picker1') { console.log('[scout] parando no picker de arquivo'); return pacote; }
    await dirigirPicker(pid, path.join(paths.destino, pacote));
    const idsDepoisArquivo = new Set((await janelasDoPid(pid).catch(() => [])).map((j) => j.id));
    const pickerPasta = await esperarJanelaNova(pid, idsDepoisArquivo).catch(() => null);
    if (pickerPasta) await fotoJanelaId(pid, pickerPasta.id, foto('picker-pasta')).catch(() => null);
    await dirigirPicker(pid, pastaImportada);
    await esperar(`(${vivoExpr}).includes('Prévia pronta') && document.querySelector('[data-bkp-import]:not([hidden])')!==null`, 'prévia de importação', 120000);
    await fotografar('importar-previa');
    await clicar(`document.querySelector('[data-bkp-act="importar-confirmar"]')?.click() || true`, 'Importar matéria (confirmação)');
    await esperar(`/Importad[ao] em/.test(${vivoExpr})`, 'matéria importada', 120000);
    await fotografar('importado');
    return pacote;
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
  const iso = criarBaseIsolada('r3par');
  const fonte = path.join(iso.base, 'ref153');
  const areaDestino = mkdtempSync(path.join(tmpdir(), 'summa-r3par-destino-'));
  const fake = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
  const paths = {...presetR3parFiel({...iso, opencodePath: fake, inicioSessao, areaDestino}), importada: path.join(areaDestino, 'importada-sintetica')};
  conferirSementeSintetica(iso.userDataDir, NOME_CURSO);
  console.log(`[isolamento] base=${iso.base} userData=${iso.userDataDir} destino=${paths.destino} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  const fonteUsada = await prepararFonte(fonte);
  try {
    for (const tema of TEMAS) {
      const pacote = await fotografarTema(fonteUsada, tema, iso, paths);
      console.log(`[153-${tema}] pacote: ${pacote}`);
    }
  } finally {
    rmSync(iso.base, {recursive: true, force: true});
    rmSync(areaDestino, {recursive: true, force: true});
    console.log('[isolamento] base, cópia da fiel e área de destino apagadas');
  }
}

principal().catch((erro) => {
  console.error(`ERRO capturar-153-r3par: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
