// @ts-check
/* Phone par estrutural — lado FIEL 1.5.3: par travado do popover com QR
   (estado waiting) e da página do telefone nos dois temas. Estende
   capturar-153-b11d23phone.mjs (mesma semente sintética "Estudo (B.1)",
   mesmo boot real, mesma fase página em 127.0.0.1) despejando a
   estrutura via CDP (`despejarEstrutura` do shim, pela fonte entre
   marcadores) no popover aberto e na página servida no viewer Electron
   isolado (janela 1191×763, CDP, fontes carregadas). A fiel sobe de
   f1-ref153-base (só leitura; user-data/HOME/TMPDIR isolados; cópia
   local opcional via SUMMA153_REF_DESK). Fatias phone-estados-sonda e
   phone-expired-sonda: os estados `seen`, `received` e `error` usam
   loopback/TEST-NET-1 nas costuras da fiel (`DESK_TEST=1` +
   `LEARNING_DESK_PHONE_HOST`), mostram a janela oculta pelo inspector do
   main (`win.show()`) e despejam de novo depois da mudança de estado;
   `expired` não faz GET/POST e espera a ociosidade real do host (600 s,
   teto LIMITE_OCIOSIDADE_MS) pintar o texto e o estado no renderer. Saída:
   capturas-phone-par-estrutural/fiel-{tema}-{popover,pagina,seen,received,error,expired}.{json,png}
   Uso: node scripts/capturar-153-phonepar.mjs [claro|escuro|ambos] [popover,pagina,seen,received,error,expired] */
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {networkInterfaces} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {ClienteCdp} from './captura-cdp.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados,
  conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {portaLivre} from './par-estrutural.mjs';
import {
  ESTADOS_SONDA_PHONE, HOST_PHONE_LOOPBACK, LIMITE_OCIOSIDADE_MS, TEXTO_ESTADO_PHONE,
  exigirUrlLoopback, hostDoSondaPhone, jpegSintetico, resolverEstadosPhonepar,
  resolverTemasPhonepar, urlDoPost, validarDespejoPhone,
} from './par-telas/phone-apoio.mjs';
import {extrairFonteDespejo} from './estrutural.mjs';

const execFileP = promisify(execFile);
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.dirname(RAIZ_SCRIPTS);
const REF = process.env.SUMMA153_REF_DESK || 'ref153';
const ELECTRON = path.join(REF, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const SAIDA = path.join(RAIZ, 'capturas-phone-par-estrutural');
const GESTOS = path.join(RAIZ_SCRIPTS, 'gestos.swift');
const VIEWER = path.join(RAIZ_SCRIPTS, 'phonepar-pagina-viewer.cjs');
const CURSO_ID = 'curso-b1';
const NOME_CURSO = 'Estudo (B.1)';
const inicioSessao = (() => { const d = new Date(); d.setHours(5, 57, 0, 0); return d.getTime(); })();
const fonteDespejo = extrairFonteDespejo(readFileSync(path.join(RAIZ, 'casca-real/shim-boot.mjs'), 'utf8'));

/** Ambiente extra do cenário por fase (o resto vem de ambienteIsolado). @param {string} fase */
export function opcoesAmbientePhoneparFiel(fase) {
  if (fase === 'popover') return {};
  if (fase === 'pagina') return {DESK_TEST: '1', LEARNING_DESK_PHONE_HOST: HOST_PHONE_LOOPBACK};
  return {DESK_TEST: '1', LEARNING_DESK_PHONE_HOST: hostDoSondaPhone(fase)};
}

/** Expressão do inspector do main para mostrar a janela oculta do DESK_TEST
 *  (`show:!TEST_MODE`, main.cjs:181) via `BrowserWindow.getAllWindows()[0].show()`. */
export function expressaoMostrarJanela() {
  return `(() => {
    const obter = () => {
      try { if (typeof require === 'function') return require('electron'); } catch {}
      try { return process.mainModule.require('electron'); } catch {}
      return null;
    };
    const electron = obter();
    if (!electron || !electron.BrowserWindow) return {ok: false, motivo: 'BrowserWindow indisponível no inspector do main'};
    const janelas = electron.BrowserWindow.getAllWindows();
    if (!janelas.length) return {ok: false, motivo: 'nenhuma janela da fiel no main'};
    for (const janela of janelas) { try { janela.show(); } catch {} }
    const visiveis = janelas.filter((janela) => janela.isVisible()).length;
    return {ok: visiveis > 0, janelas: janelas.length, visiveis};
  })()`;
}

/** @returns {string} endereço IPv4 LAN da máquina (en0 preferido). */
function enderecoLan() {
  const ifaces = networkInterfaces();
  for (const preferido of ['en0', 'en1']) {
    for (const e of ifaces[preferido] || []) {
      if ((e.family === 'IPv4' || e.family === 4) && !e.internal) return e.address;
    }
  }
  throw new Error(`endereço LAN não achado em ${JSON.stringify(Object.keys(ifaces))}; esperado um IPv4 não-interno (en0)`);
}
/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** @param {number} pid @returns {Promise<{id: number, x: number, y: number, w: number, h: number}>} */
async function janelaDoPid(pid) {
  let ultimoErro = null;
  for (let tentativa = 0; tentativa < 20; tentativa++) {
    try {
      const {stdout} = await execFileP('/usr/bin/swift', [GESTOS, String(pid), 'janela'], {timeout: 30000});
      const [id, x, y, w, h] = stdout.trim().split(/\s+/).map(Number);
      if (id > 0) return {id, x, y, w, h};
    } catch (erroJanela) { ultimoErro = erroJanela; }
    await dormir(700);
  }
  throw new Error(`janela do pid ${pid} não apareceu em 14s: ${ultimoErro instanceof Error ? ultimoErro.message : String(ultimoErro)}`);
}

/** @param {number} pid @param {string} destino @param {{id: number, x: number, y: number, w: number, h: number}|null} [janelaPronta] @returns {Promise<object>} */
async function fotoJanela(pid, destino, janelaPronta = null) {
  const janela = janelaPronta || await janelaDoPid(pid);
  if (!janelaPronta) console.log(`[foto] janela pid=${pid} ${JSON.stringify(janela)}`);
  const tFoto = Date.now();
  await execFileP('/usr/sbin/screencapture', ['-l', String(janela.id), '-o', '-x', destino], {timeout: 30000});
  const {stdout} = await execFileP('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino], {timeout: 15000});
  console.log(`[foto] ${destino} em=${tFoto} delta=${Date.now() - tFoto}ms :: ${stdout.trim().split('\n').slice(1).join(' ')}`);
  return janela;
}

/** Cliente CDP mínimo (Runtime.evaluate) sobre o WebSocket do alvo. */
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
      if (msg.error) p.rej(new Error(JSON.stringify(msg.error))); else p.res(msg.result);
    }
  });
  const aberto = new Promise((res, rej) => {
    ws.addEventListener('open', () => res(undefined), {once: true});
    ws.addEventListener('error', () => rej(new Error('WebSocket CDP falhou ao abrir')), {once: true});
  });
  /** @type {(p: Promise<unknown>, rotulo: string) => Promise<unknown>} */
  const teto = (promessa, rotulo) => Promise.race([promessa, dormir(20000).then(() => { throw new Error(`CDP ${rotulo} estourou 20s`); })]);
  return {
    /** @param {string} expr @returns {Promise<unknown>} */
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

/** @param {number} porta @param {(t: {title?: string, type?: string, webSocketDebuggerUrl?: string}) => boolean} achar @returns {Promise<string>} */
async function alvoCdp(porta, achar) {
  const fim = Date.now() + 180000;
  while (Date.now() < fim) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${porta}/json/list`, {signal: AbortSignal.timeout(5000)})).json();
      const alvo = lista.find((/** @type {{title?: string, type?: string, webSocketDebuggerUrl?: string}} */ a) => achar(a) && a.webSocketDebuggerUrl);
      if (alvo?.webSocketDebuggerUrl) return alvo.webSocketDebuggerUrl;
    } catch { /* CDP ainda não de pé */ }
    await dormir(400);
  }
  throw new Error(`CDP não apresentou o alvo em 180s (porta ${porta})`);
}

/**
 * Mostra a janela oculta da fiel (DESK_TEST=1, `show:!TEST_MODE`) pelo
 * inspector do processo main já aberto (`--inspect=`), como o padrão de
 * `capturar-par-tela.mjs`. Se falhar, para com recebido/esperado (DECISÃO).
 * @param {number} portaInspector @returns {Promise<object>}
 */
export async function mostrarJanelaFiel(portaInspector) {
  const baseHttp = `http://127.0.0.1:${portaInspector}`;
  let wsUrl = '';
  const limite = Date.now() + 45000;
  for (;;) {
    const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
    const alvo = lista.find((/** @type {{type?: string, webSocketDebuggerUrl?: string}} */ t) => t.type === 'node' && t.webSocketDebuggerUrl);
    if (alvo) { wsUrl = alvo.webSocketDebuggerUrl; break; }
    if (Date.now() > limite) {
      throw new Error(`win.show() pelo inspector falhou: recebido sem alvo node em ${baseHttp}; esperado o main da fiel para BrowserWindow.getAllWindows()[0].show()`);
    }
    await dormir(300);
  }
  const cliente = new ClienteCdp(wsUrl);
  await cliente.conectar();
  try {
    await cliente.enviar('Debugger.enable').catch(() => null);
    const expressao = expressaoMostrarJanela();
    let resultado = await cliente.avaliar(expressao).catch(() => null);
    if (!resultado?.ok) {
      await cliente.enviar('Debugger.resume').catch(() => null);
      resultado = await cliente.avaliar(expressao).catch((erro) => ({ok: false, motivo: erro instanceof Error ? erro.message : String(erro)}));
    }
    if (!resultado?.ok) {
      throw new Error(`win.show() pelo inspector falhou: recebido ${JSON.stringify(resultado)}; esperado janela visível via BrowserWindow.getAllWindows()[0].show()`);
    }
    console.log(`[fiel] janela mostrada pelo inspector: ${JSON.stringify(resultado)}`);
    return resultado;
  } finally {
    await cliente.enviar('Debugger.resume').catch(() => null);
    cliente.ws.close();
  }
}

/**
 * Abre a página servida no viewer Electron isolado (1191×763), espera
 * fontes carregadas, despeja a estrutura via CDP e fotografa a janela
 * — o equivalente ao par Helium headless do B.11 (ausente nesta
 * máquina), mesmo método dos dois lados.
 * @param {{base: string, runtimeDir: string, homeIso: string, tmpDir: string, userDataDir: string}} iso
 * @param {string} url @param {string} perfilDir
 * @param {string} destinoPng @returns {Promise<object>}
 */
async function despejarEFotografarPagina(iso, url, perfilDir, destinoPng) {
  mkdirSync(perfilDir, {recursive: true});
  const porta = 20000 + Math.floor(Math.random() * 20000);
  /* O viewer roda também pelo lançamento isolado (HOME/TMPDIR e
     --user-data-dir sob a base; nunca o ambiente real do shell). */
  const envViewer = ambienteIsolado(iso, {PHONEPAR_URL: url, PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin'});
  const filho = lancarAppIsolado(iso, ELECTRON, [VIEWER, `--remote-debugging-port=${porta}`, `--user-data-dir=${perfilDir}`, '-AppleShowScrollBars', 'WhenScrolling'],
    {env: envViewer, stdio: 'ignore', detached: true});
  try {
    const wsUrl = await alvoCdp(porta, (a) => a.type === 'page');
    const cliente = clienteCdp(wsUrl);
    let despejo;
    try {
      const fim = Date.now() + 120000;
      let pronto = false;
      while (Date.now() < fim && !pronto) {
        try {
          pronto = Boolean(await cliente.ev(
            `document.readyState === 'complete' && !!document.querySelector('h1') && document.fonts.status === 'loaded' && document.fonts.check('600 18px "IBM Plex Sans"') && document.fonts.check('400 21px "STIX Two Text"')`));
        } catch { /* subindo */ }
        if (!pronto) await dormir(350);
      }
      if (!pronto) throw new Error('página do telefone não completou o carregamento no viewer em 120s');
      /* Retry: o alvo page pode aparecer antes da navegação (body ainda
         nulo) — o despejo lê document.body direto e lançaria. */
      let erroDespejo = null;
      for (let tentativa = 0; tentativa < 20 && !despejo; tentativa++) {
        try {
          /** @type {{locale?: string, linhas?: unknown[]}} */
          despejo = /** @type {{locale?: string, linhas?: unknown[]}} */ (await cliente.ev(`(${fonteDespejo})()`));
        } catch (erroAvaliar) { erroDespejo = erroAvaliar; await dormir(500); }
      }
      if (!despejo) throw new Error(`despejo da página falhou após 20 tentativas: ${erroDespejo instanceof Error ? erroDespejo.message : String(erroDespejo)}`);
      if (!Array.isArray(despejo.linhas) || !despejo.linhas.length) throw new Error(`despejo da página vazio: recebido ${despejo.linhas?.length ?? 'sem linhas'}; esperado linhas não-vazio`);
    } finally { cliente.fechar(); }
    /* A foto sai com o viewer ainda no ar, pela janela do pid (como o
       popover): screencapture -l no Retina dá 2382×1526. */
    const pid = filho.pid;
    if (!pid) throw new Error('viewer sem pid para a foto da página');
    await fotoJanela(pid, destinoPng);
    return despejo;
  } finally {
    if (filho.pid) { try { process.kill(-filho.pid, 'SIGKILL'); } catch { /* já morto */ } }
    await dormir(500);
  }
}

/** @param {{base: string, userDataDir: string, runtimeDir: string}} iso */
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
  writeFileSync(path.join(iso.userDataDir, 'config.json'), JSON.stringify({
    vaultPath: vault, runtimePath: runtime, opencodePath: fake,
    courses: [{id: CURSO_ID, name: NOME_CURSO, path: pastaCurso}],
  }, null, 1));
  return {runtime, sessao};
}

/** @param {{runtime: string, sessao: string}} paths @param {string} tema */
function escreverDeskTema(paths, tema) {
  writeFileSync(path.join(paths.runtime, 'desk.json'), JSON.stringify({
    courseStates: {[CURSO_ID]: {session: paths.sessao, sessions: [{path: paths.sessao, started: inicioSessao, preview: 'sessão'}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    /* Dentro da área útil (Dock à esquerda encolhe o `workArea`): com
       x/y em 0 o `placeWindow` da fiel descarta os bounds e cai no
       tamanho adaptado (1190×763 com a Dock à esquerda); em 20/40 a
       janela mantém 1191×763, o mesmo viewport do porte. */
    bounds: {x: 20, y: 40, width: 1191, height: 763},
    uiLanguage: 'pt-BR', releaseNotesSeen: '1.5.3',
  }));
}

/**
 * Uma fase de um tema: popover (waiting, boot real) ou página (boot
 * DESK_TEST em 127.0.0.1, dump viewer + foto) ou um dos estados da sonda
 * (seen/received/error: DESK_TEST + loopback/TEST-NET-1, janela mostrada
 * pelo inspector, segundo despejo depois da mudança de estado).
 * @param {string} tema @param {'popover'|'pagina'|'seen'|'received'|'error'|'expired'} fase
 * @param {{base: string, userDataDir: string, runtimeDir: string}} iso
 * @param {{runtime: string, sessao: string}} paths
 * @returns {Promise<{url: string}>}
 */
async function fotografarTema(tema, fase, iso, paths) {
  escreverDeskTema(paths, tema);
  const extra = ESTADOS_SONDA_PHONE.includes(fase);
  const porta = 20000 + Math.floor(Math.random() * 20000);
  const portaInspector = extra ? await portaLivre() : 0;
  const titulo = `Summa — ${NOME_CURSO}`;
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_TEMA: tema,
    LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
    ...opcoesAmbientePhoneparFiel(fase),
  });
  delete env.LEARNING_DESK_RUNTIME;
  const args = [REF, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${porta}`, '--lang=pt-BR', '-AppleShowScrollBars', 'WhenScrolling'];
  if (extra) args.push(`--inspect=${portaInspector}`);
  const filho = lancarAppIsolado(iso, ELECTRON, args, {env, stdio: ['ignore', 'pipe', 'pipe']});
  let logErr = '';
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { logErr += String(c); });
  filho.stdout.on('data', (/** @type {Buffer} */ c) => { logErr += String(c); });
  const saidaPopPng = path.join(SAIDA, `fiel-${tema}-popover.png`);
  const saidaPagPng = path.join(SAIDA, `fiel-${tema}-pagina.png`);
  let cliente = null;
  try {
    let wsUrl;
    try {
      wsUrl = await alvoCdp(porta, (a) => a.title === titulo);
    } catch (erroCdp) {
      throw new Error(`${erroCdp instanceof Error ? erroCdp.message : String(erroCdp)}; exit=${filho.exitCode}; logErr=${logErr.slice(-1500)}`);
    }
    cliente = clienteCdp(wsUrl);
    const esperar = async (/** @type {string} */ expr, /** @type {string} */ rotulo, /** @type {number} */ limiteMs = 60000) => {
      const fim = Date.now() + limiteMs;
      while (Date.now() < fim) {
        if (filho.exitCode !== null) throw new Error(`Electron morreu (exit=${filho.exitCode}) esperando ${rotulo}; logErr=${logErr.slice(-800)}`);
        if (await cliente.ev(expr)) return true;
        await dormir(350);
      }
      throw new Error(`timeout esperando ${rotulo}; logErr=${logErr.slice(-500)}`);
    };
    await esperar(`!!document.querySelector('#phone-photo') && !document.querySelector('#phone-photo').hidden`, 'botão #phone-photo visível');
    exigirMateriaSintetica(String(await cliente.ev(`document.body.innerText`) || ''), NOME_CURSO);
    console.log(`[153-${tema}] guarda sintética OK (DOM isolado)`);
    if (extra) await mostrarJanelaFiel(portaInspector);
    /** @type {{id: number, x: number, y: number, w: number, h: number}|null} */
    let janelaRecebida = null;
    if (fase === 'received') {
      const pidR = filho.pid;
      if (!pidR) throw new Error('processo Electron sem pid para os gestos');
      janelaRecebida = await janelaDoPid(pidR);
      console.log(`[foto] janela pid=${pidR} ${JSON.stringify(janelaRecebida)}`);
    }
    await cliente.ev(`document.querySelector('#phone-photo').click()`);
    const exprAssentou = `(() => { const pop = document.querySelector('#phone-pop'); const e = pop ? getComputedStyle(pop) : null; return !!pop && !pop.hidden && !!e && e.opacity === '1' && e.transform === 'none'; })()`;
    if (fase === 'error') {
      await esperar(`(async () => { const s = await window.desk.phoneStatus(); return !!s && s.state === 'error' && (document.querySelector('#phone-state')?.textContent || '').trim() === ${JSON.stringify(TEXTO_ESTADO_PHONE.error)}; })()`, 'estado error pintado');
      await esperar(exprAssentou, 'popover assentado (error)');
      await dormir(300);
      /** @type {{locale?: string, linhas?: unknown[]}} */
      const despejo = /** @type {{locale?: string, linhas?: unknown[]}} */ (await cliente.ev(`(${fonteDespejo})()`));
      if (!String(despejo.locale || '').startsWith('pt')) throw new Error(`locale da fiel ≠ pt-BR em ${tema}/${fase} (recebido: ${JSON.stringify(despejo.locale)}; despejo recusado)`);
      validarDespejoPhone('error', despejo, {lado: 'fiel'});
      const destinoJson = path.join(SAIDA, `fiel-${tema}-error.json`);
      writeFileSync(destinoJson, `${JSON.stringify(despejo, null, 2)}\n`);
      console.log(`[153-${tema}] estrutura ${fase}: ${destinoJson} (${despejo.linhas?.length} linhas)`);
      const pid = filho.pid;
      if (!pid) throw new Error('processo Electron sem pid para os gestos');
      await fotoJanela(pid, path.join(SAIDA, `fiel-${tema}-error.png`));
      return {url: ''};
    }
    await esperar(`!!document.querySelector('#phone-qr svg')`, 'QR pintado no popover');
    const estado = String(await cliente.ev(`document.querySelector('#phone-state')?.textContent||''`) || '').trim();
    const status = /** @type {{url?: string, state?: string}} */ (await cliente.ev(`window.desk.phoneStatus()`));
    const url = String(status?.url || await cliente.ev(`document.querySelector('#phone-address')?.textContent||''`) || '').trim();
    console.log(`[153-${tema}] popover estado=${JSON.stringify(estado)} state=${status?.state} url=${url}`);
    if (!/^http:\/\//.test(url)) throw new Error(`URL do QR inválida: recebido ${JSON.stringify(url)}; esperado http://<endereço>:<porta>/<token>`);
    if (fase === 'popover') {
      /* Assentar a transição de entrada (@starting-style opacity 0 +
         transform) antes do despejo — mesmo repouso da sonda do porte. */
      await esperar(exprAssentou, 'popover assentado (opacity 1, sem transform)');
      /** @type {{locale?: string, linhas?: unknown[]}} */
      const despejo = /** @type {{locale?: string, linhas?: unknown[]}} */ (await cliente.ev(`(${fonteDespejo})()`));
      if (!String(despejo.locale || '').startsWith('pt')) throw new Error(`locale da fiel ≠ pt-BR em ${tema}/${fase} (recebido: ${JSON.stringify(despejo.locale)}; despejo recusado)`);
      const destinoJson = path.join(SAIDA, `fiel-${tema}-popover.json`);
      writeFileSync(destinoJson, `${JSON.stringify(despejo, null, 2)}\n`);
      console.log(`[153-${tema}] estrutura popover: ${destinoJson} (${despejo.linhas?.length} linhas)`);
      const pid = filho.pid;
      if (!pid) throw new Error('processo Electron sem pid para os gestos');
      await fotoJanela(pid, saidaPopPng);
      return {url};
    }
    if (fase === 'pagina') {
      if (!url.startsWith('http://127.0.0.1:')) throw new Error(`URL da fase página fora do loopback: recebido ${JSON.stringify(url)}; esperado http://127.0.0.1:<porta>/<token>`);
      const despejoPag = await despejarEFotografarPagina(iso, url, path.join(iso.base, `viewer-${tema}`), saidaPagPng);
      writeFileSync(path.join(SAIDA, `fiel-${tema}-pagina.json`), `${JSON.stringify(despejoPag, null, 2)}\n`);
      console.log(`[153-${tema}] estrutura pagina (viewer): ${despejoPag.linhas?.length} linhas`);
      return {url};
    }
    /* seen/received: loopback nas costuras da fiel; GET marca seen e limpa a
       dica de isolamento de 30 s (phone-photo.mjs:90-96); POST sintético
       (mesmo JPEG do teste Rust) recebe a foto; segundo despejo depois.
       expired: nenhum GET/POST (pedido válido reinicia o timer via touch());
       a ociosidade real de 600 s (phone-host.cjs:157, core.idleMs() 600000)
       desliga o host e dispara EvIdle → PhoneExpired (phone-host.cjs:255-260);
       o renderer pinta "Desligou depois de 10 minutos sem uso." (stateText
       phone-photo.mjs:59-65) e mostra "Ligar de novo". */
    exigirUrlLoopback(url);
    await esperar(exprAssentou, `popover assentado (${fase})`);
    if (fase === 'expired') {
      await esperar(`(async () => { const s = await window.desk.phoneStatus(); return !!s && s.state === 'expired' && (document.querySelector('#phone-state')?.textContent || '').trim() === ${JSON.stringify(TEXTO_ESTADO_PHONE.expired)}; })()`, 'expired pintado (ociosidade 600 s)', LIMITE_OCIOSIDADE_MS);
    } else if (fase === 'seen') {
      const respGet = await fetch(url, {signal: AbortSignal.timeout(15000)});
      if (respGet.status !== 200) throw new Error(`GET loopback (seen): recebido HTTP ${respGet.status}; esperado 200 da página do celular`);
      await respGet.text();
      await esperar(`(async () => { const s = await window.desk.phoneStatus(); return !!s && s.state === 'waiting' && s.seen === true && (document.querySelector('#phone-state')?.textContent || '').trim() === ${JSON.stringify(TEXTO_ESTADO_PHONE.seen)}; })()`, 'seen pintado');
    } else {
      const respGet = await fetch(url, {signal: AbortSignal.timeout(15000)});
      if (respGet.status !== 200) throw new Error(`GET loopback (received): recebido HTTP ${respGet.status}; esperado 200 da página do celular`);
      await respGet.text();
      await esperar(`(async () => { const s = await window.desk.phoneStatus(); return !!s && s.state === 'waiting' && s.seen === true; })()`, 'seen marcado pelo GET');
      const respPost = await fetch(urlDoPost(url), {method: 'POST', headers: {'Content-Type': 'image/jpeg'}, body: jpegSintetico(), signal: AbortSignal.timeout(15000)});
      const tPost = Date.now();
      const corpo = await respPost.json().catch(() => ({}));
      if (respPost.status !== 201 || corpo?.ok !== true || Number(corpo?.count) < 1) {
        throw new Error(`POST sintético (received): recebido HTTP ${respPost.status} corpo=${JSON.stringify(corpo)}; esperado 201 {ok:true,count:1}`);
      }
      await dormir(500);
      await fotoJanela(/** @type {number} */ (filho.pid), path.join(SAIDA, `fiel-${tema}-received.png`), janelaRecebida);
      console.log(`[received] post=${tPost} foto=${Date.now()} delta=${Date.now() - tPost}ms`);
      await esperar(`(async () => { const s = await window.desk.phoneStatus(); return !!s && s.state === 'received' && Number(s.count) >= 1 && (document.querySelector('#phone-state')?.textContent || '').trim() === ${JSON.stringify(TEXTO_ESTADO_PHONE.received)}; })()`, 'received pintado');
    }
    await esperar(exprAssentou, `popover assentado (${fase})`);
    await dormir(300);
    /** @type {{locale?: string, linhas?: unknown[]}} */
    const despejo = /** @type {{locale?: string, linhas?: unknown[]}} */ (await cliente.ev(`(${fonteDespejo})()`));
    if (!String(despejo.locale || '').startsWith('pt')) throw new Error(`locale da fiel ≠ pt-BR em ${tema}/${fase} (recebido: ${JSON.stringify(despejo.locale)}; despejo recusado)`);
    validarDespejoPhone(fase, despejo, {lado: 'fiel'});
    const destinoJson = path.join(SAIDA, `fiel-${tema}-${fase}.json`);
    writeFileSync(destinoJson, `${JSON.stringify(despejo, null, 2)}\n`);
    console.log(`[153-${tema}] estrutura ${fase}: ${destinoJson} (${despejo.linhas?.length} linhas)`);
    const pid = filho.pid;
    if (!pid) throw new Error('processo Electron sem pid para os gestos');
    if (fase !== 'received') await fotoJanela(pid, path.join(SAIDA, `fiel-${tema}-${fase}.png`));
    return {url};
  } finally {
    cliente?.fechar();
    try { filho.kill('SIGKILL'); } catch { /* já morto */ }
    await dormir(500);
  }
}

async function principal() {
  if (!existsSync(path.join(REF, 'package.json'))) throw new Error(`cópia da fiel ausente: ${REF}/package.json esperado; recebido: sem o arquivo`);
  if (!existsSync(ELECTRON)) throw new Error(`Electron da fiel ausente: ${ELECTRON} esperado; recebido: sem o binário`);
  let temas;
  let estados;
  try {
    temas = resolverTemasPhonepar(process.argv[2] || 'ambos');
    estados = resolverEstadosPhonepar(process.argv[3]);
  } catch (erro) {
    console.error(erro instanceof Error ? erro.message : String(erro));
    process.exit(2);
  }
  const iso = criarBaseIsolada('capturar-153-phonepar');
  const paths = semear(iso);
  escreverDeskTema(paths, 'claro');
  conferirSementeSintetica(iso.userDataDir, NOME_CURSO);
  console.log(`[isolamento] base=${iso.base} lan=${enderecoLan()} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    for (const tema of temas) {
      if (estados.includes('popover')) await fotografarTema(tema, 'popover', iso, paths);
      if (estados.includes('pagina')) {
        const {url} = await fotografarTema(tema, 'pagina', iso, paths);
        console.log(`[153-${tema}] página aberta de ${url}`);
      }
      for (const estado of ESTADOS_SONDA_PHONE) {
        if (estados.includes(estado)) await fotografarTema(tema, estado, iso, paths);
      }
    }
  } finally {
    const {rm} = await import('node:fs/promises');
    await rm(iso.base, {recursive: true, force: true});
    console.log('[isolamento] bases apagadas');
  }
}

const ehPrincipal = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  principal().catch((erro) => {
    console.error(`ERRO capturar-153-phonepar: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exit(1);
  });
}
