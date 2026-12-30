// @ts-check
/* B.11 D23 capturas — captura FIEL do popover do celular e da página do
   telefone (DECISÃO D23): o par fiel×porte nos dois temas, no MESMO
   tamanho (2382×1526), só janela do app. Este roteiro fotografa a 1.5.3
   real (`/tmp/summa-nativo-ref/desk`, só leitura na origem) com matéria
   sintética: clica o botão real `#phone-photo` (ao lado do Anexar), o
   popover sobe o servidor da fiel, pinta o QR e mostra o endereço; a
   foto da janela é a prova do popover. Com o servidor ainda no ar, abre
   a URL do QR num navegador headless (Helium, `--screenshot` em janela
   1191×763 ×2) — a página que o celular veria; a foto é a prova da
   página. O endereço sai do candidato LAN real (en0); token e porta
   nascem aleatórios
   a cada start, como no produto. O boot é o real (sem DESK_TEST: em
   teste a janela nasce escondida, `show:!TEST_MODE` do main.cjs, e o
   popover não tem como ser fotografado); o endereço sai do candidato
   LAN real (en0), o mesmo que o porte força pela costura dele.
   Isolamento obrigatório (scripts/isolamento-captura.mjs): base
   temporária própria com --user-data-dir, HOME/TMPDIR temporários e
   cofre sintético; a guarda exige `Estudo (B.1)` no DOM antes de
   qualquer clique ou foto — sem o marcador, aborta (incidente de
   12/12, 05:55 BRT). `SUMMA_D23_ISO_BASE` aponta a base para disco com
   folga (o npm ci da cópia da fiel pesa); sem ela, base no cache.
   Saída: capturas-prova-b11d23phone/153-{claro,escuro}-phone-popover.png
   (+ -phone-pagina.png). Uso: node scripts/capturar-153-b11d23phone.mjs [claro|escuro|ambos] */
import {execFile, spawn} from 'node:child_process';
import {closeSync, cpSync, existsSync, mkdirSync, openSync, statSync, writeFileSync} from 'node:fs';
import {networkInterfaces} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, 
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const REF = '/tmp/summa-nativo-ref/desk';
const SAIDA = path.join(RAIZ, 'capturas-prova-b11d23phone');
const GESTOS = path.join(RAIZ, 'scripts/gestos.swift');
const HELIUM = '/Applications/Helium.app/Contents/MacOS/Helium';
const argTema = process.argv[2] || 'ambos';
const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
  : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
if (!TEMAS.length) {
  console.error(`tema=${JSON.stringify(argTema)}; esperado claro|escuro|ambos`);
  process.exit(2);
}
const CURSO_ID = 'curso-b1';
const NOME_CURSO = 'Estudo (B.1)';
const inicioSessao = (() => {
  const d = new Date();
  d.setHours(5, 57, 0, 0);
  return d.getTime();
})();

/* Endereço IPv4 LAN real da máquina (a interface que o celular alcança):
   o mesmo en0 que os candidatos reais elegeriam, fixado dos dois lados
   pela costura de teste de cada host. */
/** @returns {string} */
function enderecoLan() {
  const ifaces = networkInterfaces();
  for (const preferido of ['en0', 'en1']) {
    for (const e of ifaces[preferido] || []) {
      if ((e.family === 'IPv4' || e.family === 4) && !e.internal) return e.address;
    }
  }
  for (const lista of Object.values(ifaces)) {
    for (const e of lista || []) {
      if ((e.family === 'IPv4' || e.family === 4) && !e.internal && /^192\.168\./.test(e.address)) return e.address;
    }
  }
  throw new Error(`endereço LAN não achado em ${JSON.stringify(Object.keys(ifaces))}; esperado um IPv4 não-interno (en0)`);
}
const ENDERECO_LAN = enderecoLan();

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Maior janela do pid (op `janela` do gestos.swift da casa: id + retângulo).
 * @param {number} pid
 * @returns {Promise<{id: number, x: number, y: number, w: number, h: number}>}
 */
async function janelaDoPid(pid) {
  /* Retry: a janela pode demorar a aparecer na lista do CGWindowList
     mesmo com o DOM pronto (medido nesta fatia: "janela do pid não
     achada" logo após o QR pintado). */
  let ultimoErro = null;
  for (let tentativa = 0; tentativa < 20; tentativa++) {
    try {
      const {stdout} = await execFileP('/usr/bin/swift', [GESTOS, String(pid), 'janela'], {timeout: 30000});
      const [id, x, y, w, h] = stdout.trim().split(/\s+/).map(Number);
      if (id > 0) return {id, x, y, w, h};
    } catch (erroJanela) {
      ultimoErro = erroJanela;
    }
    await dormir(700);
  }
  throw new Error(`janela do pid ${pid} não apareceu em 14s: ${ultimoErro instanceof Error ? ultimoErro.message : String(ultimoErro)}`);
}

/**
 * Fotografa a janela do pid (screencapture -l pelo id que o gestos achou).
 * @param {number} pid @param {string} destino
 * @returns {Promise<{id: number, x: number, y: number, w: number, h: number}>}
 */
async function fotoJanela(pid, destino) {
  const janela = await janelaDoPid(pid);
  await execFileP('/usr/sbin/screencapture', ['-l', String(janela.id), '-o', '-x', destino], {timeout: 30000});
  const {stdout} = await execFileP('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino], {timeout: 15000});
  console.log(`[foto] ${destino} :: ${stdout.trim().split('\n').slice(1).join(' ')}`);
  return janela;
}

/**
 * Fotografa a página do telefone num navegador headless (Helium):
 * janela 1191×763 com fator 2 = 2382×1526, o mesmo tamanho do par.
 * @param {string} url @param {string} destino @param {string} perfilDir
 */
async function fotoPagina(url, destino, perfilDir) {
  mkdirSync(perfilDir, {recursive: true});
  /* Sem --virtual-time-budget: com ele, a navegação http://LAN pode
     expirar em tempo virtual e o Helium sai 0 sem escrever (ou com
     arquivo vazio) — medido nesta fatia. Conferimos o tamanho. */
  const {stdout: saidaHelium} = await execFileP(HELIUM, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--force-device-scale-factor=2', '--window-size=1191,763',
    `--user-data-dir=${perfilDir}`,
    `--screenshot=${destino}`, url,
  ], {timeout: 90000});
  if (!existsSync(destino) || statSync(destino).size === 0) {
    throw new Error(`Helium não escreveu a foto da página: recebido destino ausente/vazio em ${destino}; saída=${saidaHelium.slice(-400)}`);
  }
  const {stdout} = await execFileP('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino], {timeout: 15000});
  console.log(`[foto-pagina] ${destino} :: ${stdout.trim().split('\n').slice(1).join(' ')}`);
}

/**
 * Roda um comando da preparação com a saída em arquivo de log (nunca
 * pipe): um neto do npm ci / do install do Electron herda o stdout e o
 * `execFile`/`close` nunca resolve mesmo com o filho morto (medido
 * nesta fatia: três rodadas paradas >10 min sem filho vivo). O sh com
 * redirecionamento interno e stdio ignorado sai quando o comando sai,
 * carregue o neto o fd que carregar.
 * @param {string} comando @param {string[]} args @param {string} cwd @param {string} logPath
 * @returns {Promise<void>}
 */
async function rodarParaLog(comando, args, cwd, logPath) {
  const citado = [comando, ...args].map((a) => `'${a.replaceAll("'", `'\\''`)}'`).join(' ');
  const fd = openSync(logPath, 'w');
  closeSync(fd);
  await new Promise((resolvePromise, rejectPromise) => {
    /* detached: o timeout mata o GRUPO (sh + comando + netos) — matar
       só o sh deixa o `npm ci` órfão escrevendo na fonte enquanto o
       `finally` tenta apagá-la (ENOTEMPTY medido nesta fatia). O teto
       é 25 min: o ci da fiel levou >12 min sob contenção (8 min sozinho). */
    const filho = spawn('/bin/sh', ['-c', `${citado} >>'${logPath.replaceAll("'", `'\\''`)}' 2>&1`], {cwd, stdio: 'ignore', detached: true});
    const timer = setTimeout(() => {
      try { if (filho.pid) process.kill(-filho.pid, 'SIGKILL'); } catch { /* grupo já morto */ }
      rejectPromise(new Error(`${comando} ${args.join(' ')} estourou 25 min (log=${logPath})`));
    }, 1500000);
    filho.on('error', (erro) => { clearTimeout(timer); rejectPromise(erro); });
    filho.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolvePromise(undefined);
      else rejectPromise(new Error(`${comando} ${args.join(' ')} saiu com código ${code} (log=${logPath})`));
    });
  });
}

/**
 * Prepara a cópia de trabalho da fiel dentro da base isolada (a origem
 * /tmp/summa-nativo-ref fica só-leitura): npm ci + Electron.
 * @param {string} fonte @param {string} baseIso
 */
async function prepararFonte(fonte, baseIso) {
  cpSync(REF, fonte, {recursive: true});
  console.log('[fonte] npm ci...');
  await rodarParaLog('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], fonte, path.join(baseIso, 'fonte-ci.log'));
  console.log('[fonte] electron install...');
  await rodarParaLog(process.execPath, [path.join(fonte, 'node_modules/electron/install.js')], fonte, path.join(baseIso, 'fonte-electron.log'));
  if (!existsSync(path.join(fonte, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'))) {
    throw new Error('Electron não instalado na cópia da fiel (dist ausente)');
  }
}

/**
 * Semeia a base isolada da fiel: runtime com desk.json SEM studyPlan
 * (mesa limpa fiel), userData com o config do cofre sintético.
 * @param {{base: string, userDataDir: string, runtimeDir: string}} iso
 * @returns {{runtime: string, vault: string, pastaCurso: string, fake: string, sessao: string}}
 */
function semear(iso) {
  const runtime = iso.runtimeDir;
  const vault = path.join(iso.base, 'vault-sintetico');
  const pastaCurso = path.join(iso.base, 'curso-sintetico');
  const fake = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
  mkdirSync(vault, {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  const sessao = path.join(runtime, `pi-${inicioSessao}.jsonl`);
  writeFileSync(sessao, '');
  writeFileSync(path.join(runtime, 'desk-ui.json'), JSON.stringify({sidebarWidth: 392}));
  const config = {
    vaultPath: vault, runtimePath: runtime, opencodePath: fake,
    courses: [{id: CURSO_ID, name: NOME_CURSO, path: pastaCurso}],
  };
  writeFileSync(path.join(iso.userDataDir, 'config.json'), JSON.stringify(config, null, 1));
  return {runtime, vault, pastaCurso, fake, sessao};
}

/**
 * Reescreve o desk.json do tema (padrão dos capturar-153 da casa).
 * @param {{runtime: string, sessao: string}} paths @param {string} tema
 */
function escreverDeskTema(paths, tema) {
  writeFileSync(path.join(paths.runtime, 'desk.json'), JSON.stringify({
    courseStates: {[CURSO_ID]: {session: paths.sessao, sessions: [{path: paths.sessao, started: inicioSessao, preview: 'sessão'}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    bounds: {x: 0, y: 0, width: 1191, height: 763},
    uiLanguage: 'pt-BR', releaseNotesSeen: '1.5.3',
  }));
}

/**
 * @param {number} porta @param {string} titulo
 * @returns {Promise<string>} URL ws do alvo
 */
async function alvoCdp(porta, titulo) {
  const fim = Date.now() + 60000;
  while (Date.now() < fim) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${porta}/json/list`, {signal: AbortSignal.timeout(5000)})).json();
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
  /* Teto no `aberto` e em cada resposta: sem isto, um handshake pela
     metade ou um alvo que morre no meio pendura o `esperar` para
     sempre, com o processo-filho já morto (medido nesta fatia). */
  const teto = (/** @type {Promise<unknown>} */ promessa, /** @type {string} */ rotulo) =>
    Promise.race([promessa, dormir(15000).then(() => { throw new Error(`CDP ${rotulo} estourou 15s`); })]);
  return {
    ev: async (expr) => {
      await teto(aberto, 'não abriu o WebSocket');
      const id = ++seq;
      const promessa = teto(new Promise((res, rej) => pendentes.set(id, {res, rej})), `não respondeu a ${expr.slice(0, 60)}`);
      ws.send(JSON.stringify({id, method: 'Runtime.evaluate', params: {expression: expr, returnByValue: true, awaitPromise: true}}));
      const r = /** @type {{result?: {value?: unknown}, exceptionDetails?: unknown}} */ (await promessa);
      if (r.exceptionDetails) throw new Error(`evaluate falhou: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
      return r.result?.value;
    },
    fechar: () => { try { ws.close(); } catch { /* já fechado */ } },
  };
}

/**
 * Roda uma fase de um tema. Fase popover: boot real (janela mostrada,
 * candidatos LAN reais) e foto da janela. Fase página: relança com a
 * costura de teste (`DESK_TEST=1` + host 127.0.0.1 forçado) e
 * fotografa a página no navegador — o hairpin LAN→LAN deste Mac é
 * inalcançável (curl/Helium/Firefox medidos), e a página servida é a
 * mesma função de tema+acento nos dois boots.
 * @param {string} fonte @param {string} tema @param {'popover'|'pagina'} fase
 * @param {{base: string, userDataDir: string, runtimeDir: string}} iso
 * @param {{runtime: string, sessao: string}} paths
 * @returns {Promise<{estado: string, url: string}>}
 */
async function fotografarTema(fonte, tema, fase, iso, paths) {
  escreverDeskTema(paths, tema);
  const porta = 20000 + Math.floor(Math.random() * 20000);
  const titulo = `Summa — ${NOME_CURSO}`;
  const electron = path.join(fonte, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_TEMA: tema,
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
    ...(fase === 'pagina' ? {DESK_TEST: '1', LEARNING_DESK_PHONE_HOST: '127.0.0.1'} : {}),
  });
  delete env.LEARNING_DESK_RUNTIME;
  const filho = lancarAppIsolado(iso, electron, [fonte, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${porta}`],
    {env, stdio: ['ignore', 'pipe', 'pipe']});
  let logErr = '';
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { logErr += String(c); });
  const saidaPop = path.join(SAIDA, `153-${tema}-phone-popover.png`);
  const saidaPag = path.join(SAIDA, `153-${tema}-phone-pagina.png`);
  let cliente = null;
  try {
    const wsUrl = await alvoCdp(porta, titulo);
    cliente = clienteCdp(wsUrl);
    const esperar = async (/** @type {string} */ expr, /** @type {string} */ rotulo) => {
      const fim = Date.now() + 45000;
      while (Date.now() < fim) {
        if (filho.exitCode !== null) throw new Error(`Electron morreu (exit=${filho.exitCode}) esperando ${rotulo}; logErr=${logErr.slice(-800)}`);
        if (await cliente.ev(expr)) return true;
        await dormir(350);
      }
      throw new Error(`timeout esperando ${rotulo}; logErr=${logErr.slice(-500)}`);
    };
    await esperar(`!!document.querySelector('#phone-photo') && !document.querySelector('#phone-photo').hidden`, 'botão #phone-photo visível');
    const textoDom = String(await cliente.ev(`document.body.innerText`) || '');
    exigirMateriaSintetica(textoDom, NOME_CURSO);
    console.log(`[153-${tema}] guarda sintética OK (DOM isolado)`);
    await cliente.ev(`document.querySelector('#phone-photo').click()`);
    await esperar(`!!document.querySelector('#phone-qr svg')`, 'QR pintado no popover');
    const estado = String(await cliente.ev(`document.querySelector('#phone-state')?.textContent||''`) || '').trim();
    const status = /** @type {{url?: string, state?: string}} */ (await cliente.ev(`window.desk.phoneStatus()`));
    const url = String(status?.url || await cliente.ev(`document.querySelector('#phone-address')?.textContent||''`) || '').trim();
    console.log(`[153-${tema}] popover estado=${JSON.stringify(estado)} state=${status?.state} url=${url}`);
    if (!/^http:\/\//.test(url)) throw new Error(`URL do QR inválida: recebido ${JSON.stringify(url)}; esperado http://<endereço>:<porta>/<token>`);
    if (fase === 'popover') {
      const pid = filho.pid;
      if (!pid) throw new Error('processo Electron sem pid para os gestos');
      const janela = await fotoJanela(pid, saidaPop);
      console.log(`[153-${tema}] janela principal: ${JSON.stringify(janela)}`);
    } else {
      if (!url.startsWith('http://127.0.0.1:')) {
        throw new Error(`URL da fase página fora do loopback: recebido ${JSON.stringify(url)}; esperado http://127.0.0.1:<porta>/<token>`);
      }
      await fotoPagina(url, saidaPag, path.join(iso.base, `helium-${tema}`));
    }
    return {estado, url};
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
  if (!existsSync(HELIUM)) {
    throw new Error(`navegador headless ausente: ${HELIUM} esperado; recebido: sem o binário`);
  }
  const baseInformada = process.env.SUMMA_D23_ISO_BASE || null;
  if (baseInformada) mkdirSync(path.dirname(baseInformada), {recursive: true});
  const iso = criarBaseIsolada('capturar-153-b11d23phone', baseInformada);
  const fonte = path.join(iso.base, 'ref153');
  const paths = semear(iso);
  escreverDeskTema(paths, 'claro');
  conferirSementeSintetica(iso.userDataDir, NOME_CURSO);
  console.log(`[isolamento] base=${iso.base} userData=${iso.userDataDir} lan=${ENDERECO_LAN} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    await prepararFonte(fonte, iso.base);
    for (const tema of TEMAS) {
      await fotografarTema(fonte, tema, 'popover', iso, paths);
      const {url} = await fotografarTema(fonte, tema, 'pagina', iso, paths);
      console.log(`[153-${tema}] página aberta de ${url}`);
    }
  } finally {
    /* rm assíncrono: o `rmSync` recursivo sobre a árvore da fonte
       (node_modules + Electron) trava o loop por minutos e segura o
       flush do log — o erro real ficava invisível atrás da remoção
       (medido nesta fatia com lsof/sample). */
    const {rm} = await import('node:fs/promises');
    await rm(iso.base, {recursive: true, force: true});
    console.log('[isolamento] bases e cópia da fiel apagadas');
  }
}

principal().catch((erro) => {
  console.error(`ERRO capturar-153-b11d23phone: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
