// @ts-check
/* Sonda de fonte do popover do QR — lado FIEL 1.5.3 (fatia
   phone-sonda-fonte). Mesmo estado travado do par phonepar
   (capturar-153-phonepar.mjs): semente sintética "Estudo (B.1)", boot
   real isolado, clique em #phone-photo, espera do QR pintado e do
   popover assentado (opacity 1, sem transform). Avalia via CDP a fonte
   autônoma `medirFontePopover` extraída do shim (a mesma do porte):
   document.fonts.check('400 11px "IBM Plex Sans"'), FontFace carregado
   (família, peso, status, src), computados do span e do pai
   `.phone-address` e retângulos. Saída:
   capturas-phone-sonda-fonte/fiel-{tema}.json
   Uso: node scripts/capturar-153-phone-sonda-fonte.mjs [claro|escuro|ambos] */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados,
  conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {extrairFonteSondaFontePopover} from './estrutural.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.dirname(RAIZ_SCRIPTS);
const REF = process.env.SUMMA153_REF_DESK || 'ref153';
const ELECTRON = path.join(REF, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const SAIDA = path.join(RAIZ, 'capturas-phone-sonda-fonte');
const argTema = process.argv[2] || 'ambos';
const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
  : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
if (!TEMAS.length) { console.error(`tema=${JSON.stringify(argTema)}; esperado claro|escuro|ambos`); process.exit(2); }
const CURSO_ID = 'curso-b1';
const NOME_CURSO = 'Estudo (B.1)';
const inicioSessao = (() => { const d = new Date(); d.setHours(5, 57, 0, 0); return d.getTime(); })();
const fonteSonda = extrairFonteSondaFontePopover(readFileSync(path.join(RAIZ, 'casca-real/shim-boot.mjs'), 'utf8'));

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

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
    bounds: {x: 20, y: 40, width: 1191, height: 763},
    uiLanguage: 'pt-BR', releaseNotesSeen: '1.5.3',
  }));
}

/**
 * Uma medição de um tema: boot real da fiel, clique em #phone-photo,
 * espera do popover travado (QR + assentado) e sonda por CDP.
 * @param {string} tema
 * @param {{base: string, userDataDir: string, runtimeDir: string}} iso
 * @param {{runtime: string, sessao: string}} paths
 */
async function medirTema(tema, iso, paths) {
  escreverDeskTema(paths, tema);
  const porta = 20000 + Math.floor(Math.random() * 20000);
  const titulo = `Summa — ${NOME_CURSO}`;
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_TEMA: tema,
    LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  delete env.LEARNING_DESK_RUNTIME;
  const filho = lancarAppIsolado(iso, ELECTRON, [REF, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${porta}`, '--lang=pt-BR'],
    {env, stdio: ['ignore', 'pipe', 'pipe']});
  let logErr = '';
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { logErr += String(c); });
  filho.stdout.on('data', (/** @type {Buffer} */ c) => { logErr += String(c); });
  let cliente = null;
  try {
    let wsUrl;
    try {
      wsUrl = await alvoCdp(porta, (a) => a.title === titulo);
    } catch (erroCdp) {
      throw new Error(`${erroCdp instanceof Error ? erroCdp.message : String(erroCdp)}; exit=${filho.exitCode}; logErr=${logErr.slice(-1500)}`);
    }
    cliente = clienteCdp(wsUrl);
    const esperar = async (/** @type {string} */ expr, /** @type {string} */ rotulo) => {
      const fim = Date.now() + 60000;
      while (Date.now() < fim) {
        if (filho.exitCode !== null) throw new Error(`Electron morreu (exit=${filho.exitCode}) esperando ${rotulo}; logErr=${logErr.slice(-800)}`);
        if (await cliente.ev(expr)) return true;
        await dormir(350);
      }
      throw new Error(`timeout esperando ${rotulo}; logErr=${logErr.slice(-500)}`);
    };
    await esperar(`!!document.querySelector('#phone-photo') && !document.querySelector('#phone-photo').hidden`, 'botão #phone-photo visível');
    exigirMateriaSintetica(String(await cliente.ev(`document.body.innerText`) || ''), NOME_CURSO);
    console.log(`[fiel-${tema}] guarda sintética OK (DOM isolado)`);
    await cliente.ev(`document.querySelector('#phone-photo').click()`);
    await esperar(`!!document.querySelector('#phone-qr svg')`, 'QR pintado no popover');
    const estado = String(await cliente.ev(`document.querySelector('#phone-state')?.textContent||''`) || '').trim();
    const status = /** @type {{url?: string, state?: string}} */ (await cliente.ev(`window.desk.phoneStatus()`));
    const url = String(status?.url || await cliente.ev(`document.querySelector('#phone-address')?.textContent||''`) || '').trim();
    console.log(`[fiel-${tema}] popover estado=${JSON.stringify(estado)} state=${status?.state} url=${url}`);
    if (!/^http:\/\//.test(url)) throw new Error(`URL do QR inválida: recebido ${JSON.stringify(url)}; esperado http://<endereço>:<porta>/<token>`);
    await esperar(`(() => { const pop = document.querySelector('#phone-pop'); const e = pop ? getComputedStyle(pop) : null; return e && e.opacity === '1' && e.transform === 'none'; })()`, 'popover assentado (opacity 1, sem transform)');
    const medicao = /** @type {{locale?: string, fontes?: {check?: unknown, efetiva?: {status?: string}} , span?: {caixa?: number[]}, pai?: {caixa?: number[]}}} */ (await cliente.ev(`(${fonteSonda})()`));
    if (!medicao || typeof medicao !== 'object' || !medicao.fontes || !medicao.span || !medicao.pai) {
      throw new Error(`sonda de fonte vazia/inválida na fiel: recebido ${JSON.stringify(medicao)?.slice(0, 300)}; esperado {locale,fontes,span,pai}`);
    }
    if (!String(medicao.locale || '').startsWith('pt')) throw new Error(`locale da fiel ≠ pt-BR em ${tema} (recebido: ${JSON.stringify(medicao.locale)}; medição recusada)`);
    const destino = path.join(SAIDA, `fiel-${tema}.json`);
    writeFileSync(destino, `${JSON.stringify(medicao, null, 2)}\n`);
    console.log(`[fiel-${tema}] sonda: check=${JSON.stringify(medicao.fontes.check)} face=${JSON.stringify(medicao.fontes.efetiva)} span=${JSON.stringify(medicao.span.caixa)} pai=${JSON.stringify(medicao.pai.caixa)} -> ${destino}`);
    return medicao;
  } finally {
    cliente?.fechar();
    try { filho.kill('SIGKILL'); } catch { /* já morto */ }
    await dormir(500);
  }
}

async function principal() {
  if (!existsSync(path.join(REF, 'package.json'))) throw new Error(`cópia da fiel ausente: ${REF}/package.json esperado; recebido: sem o arquivo`);
  if (!existsSync(ELECTRON)) throw new Error(`Electron da fiel ausente: ${ELECTRON} esperado; recebido: sem o binário`);
  const iso = criarBaseIsolada('capturar-153-phone-sonda-fonte');
  const paths = semear(iso);
  escreverDeskTema(paths, 'claro');
  conferirSementeSintetica(iso.userDataDir, NOME_CURSO);
  console.log(`[isolamento] base=${iso.base} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    for (const tema of TEMAS) await medirTema(tema, iso, paths);
  } finally {
    const {rm} = await import('node:fs/promises');
    await rm(iso.base, {recursive: true, force: true});
    console.log('[isolamento] bases apagadas');
  }
}

principal().catch((erro) => {
  console.error(`ERRO capturar-153-phone-sonda-fonte: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
