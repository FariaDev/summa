// @ts-check
/* Captura isolada da FIEL 1.5.3 (Electron do ref153, só leitura) para a
   rodada 3 da fatia opencode-catalogo: título/rótulo da sessão inicial,
   catálogo do connect (com e sem o grátis do Zen conforme o estágio do
   catálogo do serve) e refresco do seletor (`settings({})`) contra o
   `fake-opencode.mjs` da própria fiel em modo executável.
   O fake é semeado com as DUAS primeiras leituras mascarando os grátis do
   Zen (`FAKE_OPENCODE_PARTIAL_CATALOG_READS=1` + `FAKE_OPENCODE_CATALOG_HIDE`):
   o connect do boot recebe só o pago (`gpt-5.5`, como o teste antigo), a
   abertura do seletor (`settings({})`) relê e recebe os três (dois grátis
   anotados), e o connect seguinte mantém os grátis (keepFree do OpenCode).
   Uso: node scripts/capturar-fiel-153-opencode-rotulos.mjs --saida <dir> */
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada,
  exigirMateriaSintetica, encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente,
  registrarRaizDaProva,
} from './isolamento-captura.mjs';
import {presetOpencodeRotulosFiel} from './estado-travado/presets-opencode.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO_ELECTRON = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const FAKE_OPENCODE = path.join(REF_DESK, 'tests', 'fake-opencode.mjs');
const CURSO = 'Curso sintético — rótulos OpenCode 1.5.3';
const argv = process.argv.slice(2);
const valor = (/** @type {string} */ nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '');
const saida = valor('--saida');
const cenario = valor('--cenario') === 'completo' ? 'completo' : 'parcial';
if (!saida) throw new Error('uso: --saida <dir>');
if (!existsSync(BINARIO_ELECTRON)) throw new Error(`Electron ausente: ${BINARIO_ELECTRON}`);
if (!existsSync(FAKE_OPENCODE)) throw new Error(`fake OpenCode da fiel ausente: ${FAKE_OPENCODE}`);
mkdirSync(saida, {recursive: true});

const iso = criarBaseIsolada('fiel-153-rotulos');
const RUNTIME = path.join(iso.base, 'runtime153');
const LOG_FAKE = path.join(iso.base, 'fake-opencode.jsonl');
registrarRaizDaProva(iso, RUNTIME);

const sessaoSemeada = presetOpencodeRotulosFiel({
  runtime: RUNTIME, opencodePath: FAKE_OPENCODE,
  criarSessao: (opcoes) => createRequire(path.join(REF_DESK, 'package.json'))('./src/agents/conversations.cjs').createNativeConversation(opcoes),
});

const ambiente = ambienteIsolado(iso, {
  DESK_TEST: '1',
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_OPENCODE: FAKE_OPENCODE,
  FAKE_OPENCODE_LOG: LOG_FAKE,
  ...(cenario === 'parcial' ? {
    FAKE_OPENCODE_PARTIAL_CATALOG_READS: '1',
    FAKE_OPENCODE_CATALOG_HIDE: 'opencode/deepseek-v4.1-flash-free,opencode/big-pickle',
  } : {}),
  LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
});
for (const k of Object.keys(ambiente)) {
  if (/^(OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|CONFIG_CONTENT|MODELS_PATH|MODELS_URL|SERVER_PASSWORD|PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE)$/i.test(k)) delete ambiente[k];
}
delete ambiente.ELECTRON_RUN_AS_NODE;

class ClienteCdp {
  /** @param {string} url */
  constructor(url) {
    this.ws = new WebSocket(url);
    this.sequencia = 0;
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
    this.pendentes = new Map();
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pendentes.has(msg.id)) {
        const p = this.pendentes.get(msg.id);
        this.pendentes.delete(msg.id);
        if (msg.error) p.reject(new Error(`CDP ${msg.error.message}`));
        else p.resolve(msg.result);
      }
    });
  }
  conectar() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), {once: true});
      this.ws.addEventListener('error', () => reject(new Error('ws erro')), {once: true});
    });
  }
  /**
   * @param {string} metodo @param {Record<string, unknown>} [params] @param {number} [timeoutMs]
   */
  enviar(metodo, params = {}, timeoutMs = 60000) {
    const id = ++this.sequencia;
    const prom = new Promise((resolve, reject) => {
      this.pendentes.set(id, {resolve, reject});
      setTimeout(() => { if (this.pendentes.delete(id)) reject(new Error(`timeout ${metodo}`)); }, timeoutMs).unref?.();
    });
    this.ws.send(JSON.stringify({id, method: metodo, params}));
    return prom;
  }
  /** @param {string} expr @param {number} [timeoutMs] */
  async avaliar(expr, timeoutMs = 120000) {
    const r = await this.enviar('Runtime.evaluate', {expression: expr, returnByValue: true, awaitPromise: true}, timeoutMs);
    if (r?.exceptionDetails) throw new Error(`CDP eval: ${r.exceptionDetails.text || JSON.stringify(r.exceptionDetails)}`);
    return r?.result?.value;
  }
  /** @param {string} nome @param {string} expr @param {number} [timeoutMs] */
  async esperar(nome, expr, timeoutMs = 120000) {
    const lim = Date.now() + timeoutMs;
    for (;;) {
      try { const v = await this.avaliar(expr, 30000); if (v) return v; } catch { /* subindo */ }
      if (Date.now() > lim) throw new Error(`timeout esperando ${nome}`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  fechar() { try { this.ws.close(); } catch { /* fechou */ } }
}

/** @param {string} texto */
function sanitizar(texto) {
  return texto.split(iso.base).join('<BASE>').split(process.env.HOME || '').join('~');
}

/** @param {any} carga */
function resumirCarga(carga) {
  const models = Array.isArray(carga?.models) ? carga.models : [];
  return {
    count: models.length,
    models: models.map((/** @type {any} */ m) => ({
      key: `${m.provider}/${m.id}`, provider: m.provider, id: m.id, name: m.name,
      free: m.free ?? null, input: m.input ?? null, variants: m.variants ?? null,
    })),
    free: models.filter((/** @type {any} */ m) => m.free?.is === true).map((/** @type {any} */ m) => `${m.provider}/${m.id}`),
    state: carga?.state ?? null,
    levels: carga?.levels ?? null,
    session: carga?.session ?? null,
    sessions: carga?.sessions ?? null,
    erro: carga?.erro ?? null,
  };
}

/** @param {any} cdp */
async function dispensarNovidades(cdp) {
  for (let i = 0; i < 6; i++) {
    const aberto = await cdp.avaliar(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Entendi' && x.offsetParent !== null);
      if (b) { b.click(); return true; }
      return false;
    })()`).catch(() => false);
    await new Promise((r) => setTimeout(r, 500));
    if (!aberto) break;
  }
}

let filho; let cdp;
let captura = null;
try {
  filho = lancarAppIsolado(iso, BINARIO_ELECTRON, [REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'],
    {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
  let devtools = '';
  filho.stderr?.on('data', (d) => { devtools += String(d); });
  const wsDevtools = await new Promise((resolve, reject) => {
    const lim = Date.now() + 120000;
    const iv = setInterval(() => {
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(devtools);
      if (m) { clearInterval(iv); resolve(m[1]); return; }
      if (Date.now() > lim) { clearInterval(iv); reject(new Error(`sem devtools; stderr: ${devtools.slice(-500)}`)); }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  const alvo = await (async () => {
    const lim = Date.now() + 120000;
    for (;;) {
      const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
      const a = lista.find((t) => t.type === 'page' && /Summa/.test(t.title || ''));
      if (a) return a;
      if (Date.now() > lim) throw new Error('sem página');
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  cdp = new ClienteCdp(alvo.webSocketDebuggerUrl);
  await cdp.conectar();
  await cdp.enviar('Page.enable');
  await cdp.enviar('Runtime.enable');
  await cdp.esperar('shell', `!!document.querySelector('#session-title')`, 120000);
  const textoShell = String(await cdp.esperar('matéria',
    `document.body && document.body.textContent.includes(${JSON.stringify(CURSO)}) ? document.body.textContent : ''`, 120000));
  exigirMateriaSintetica(textoShell, CURSO);
  await dispensarNovidades(cdp);
  await cdp.esperar('sessão inicial pintada',
    `!!(document.querySelector('#session-title .session-title-text')?.textContent || '').trim()`, 120000);
  await cdp.esperar('connect do boot registrado',
    `!!document.querySelector('#model-indicator')`, 120000).catch(() => null);
  await new Promise((r) => setTimeout(r, 2500));

  const inicial = await cdp.avaliar(`(async () => {
    const d = await window.desk.init();
    const t = document.querySelector('#session-title');
    return {
      session: d?.session ?? null,
      sessions: d?.sessions ?? null,
      studyPlan: d?.state?.studyPlan ?? null,
      domTituloTexto: t?.querySelector('.session-title-text')?.textContent?.trim() || '',
      domTituloTextoCompleto: t?.textContent?.trim() || '',
      domTituloAria: t?.getAttribute('aria-label') || '',
      domTituloEngine: t?.dataset?.engine || '',
      domTituloDatasetSessao: t?.dataset?.session || '',
    };
  })()`);
  const print = await cdp.enviar('Page.captureScreenshot', {format: 'png', fromSurface: true}, 60000);
  const sufixo = cenario === 'completo' ? '-completo' : '';
  const png = path.join(saida, `fiel-sessao-inicial${sufixo}.png`);
  writeFileSync(png, Buffer.from(print.data, 'base64'));

  const connectFrio = await cdp.avaliar(`window.desk.connect('probe-frio').then((c) => ({carga: c})).catch((e) => ({erro: String(e?.message || e)}))`);
  const selectAntes = await cdp.avaliar(`window.desk.settings({model: {provider: 'opencode', id: 'deepseek-v4.1-flash-free'}})
    .then((r) => ({ok: true, stateModel: r?.state?.model ?? null}))
    .catch((e) => ({ok: false, erro: String(e?.message || e), reason: e?.reason ?? null, notSent: e?.notSent ?? null}))`);
  const settingsRefresh = await cdp.avaliar(`window.desk.settings({}).then((c) => ({carga: c})).catch((e) => ({erro: String(e?.message || e)}))`);
  const connectQuente = await cdp.avaliar(`window.desk.connect('probe-quente').then((c) => ({carga: c})).catch((e) => ({erro: String(e?.message || e)}))`);
  const settingsSelect = await cdp.avaliar(`window.desk.settings({model: {provider: 'opencode', id: 'deepseek-v4.1-flash-free'}})
    .then((c) => ({carga: c})).catch((e) => ({erro: String(e?.message || e)}))`);
  const connectChip = await cdp.avaliar(`window.desk.connect('identidade-chip').then((c) => ({carga: c})).catch((e) => ({erro: String(e?.message || e)}))`);
  const domFinal = await cdp.avaliar(`(() => {
    const t = document.querySelector('#session-title');
    const chip = document.querySelector('#model-indicator');
    return {
      domTituloTexto: t?.querySelector('.session-title-text')?.textContent?.trim() || '',
      domTituloAria: t?.getAttribute('aria-label') || '',
      chipTexto: (chip?.textContent || '').replace(/\\s+/g, ' ').trim(),
      chipTitle: chip?.getAttribute('title') || '',
    };
  })()`);

  const logFake = existsSync(LOG_FAKE) ? readFileSync(LOG_FAKE, 'utf8') : '';
  const entradas = logFake.split('\n').filter(Boolean).map((linha) => {
    try { return JSON.parse(linha); } catch { return {bruto: linha}; }
  });
  const pedidos = entradas.filter((e) => !e.start).map((e) => ({
    method: e.method || '', url: e.url || '', bodyTitle: e.body?.title ?? null,
  }));
  const leiturasCatalogo = pedidos.filter((e) => e.method === 'GET' && e.url === '/api/model').length;
  const sessoesCriadas = entradas.filter((e) => !e.start && e.method === 'POST' && e.url === '/api/session')
    .map((e) => ({bodyTitle: e.body?.title ?? null, bodyId: e.body?.id ?? null}));

  captura = {
    lado: 'fiel', tema: 'claro', data: '2026-12-16', cenario,
    refDesk: sanitizar(REF_DESK),
    fake: sanitizar(FAKE_OPENCODE),
    fakeCenario: cenario === 'parcial' ? {
      partialCatalogReads: 1,
      catalogHide: ['opencode/deepseek-v4.1-flash-free', 'opencode/big-pickle'],
      nota: '1ª leitura do /api/model só com gpt-5.5; as seguintes devolvem os 3 modelos do fake',
    } : {
      partialCatalogReads: 0,
      catalogHide: [],
      nota: 'catálogo completo do fake nas duas leituras (3 modelos: 2 grátis do Zen + gpt-5.5)',
    },
    sessaoSemeada: sanitizar(sessaoSemeada),
    inicial,
    connectFrio: connectFrio.erro ? connectFrio : {carga: resumirCarga(connectFrio.carga)},
    selectAntesDoRefresh: selectAntes,
    settingsRefresh: settingsRefresh.erro ? settingsRefresh : {carga: resumirCarga(settingsRefresh.carga)},
    connectQuente: connectQuente.erro ? connectQuente : {carga: resumirCarga(connectQuente.carga)},
    settingsSelect: settingsSelect.erro ? settingsSelect : {carga: resumirCarga(settingsSelect.carga)},
    connectChip: connectChip.erro ? connectChip : {carga: resumirCarga(connectChip.carga)},
    domFinal,
    leiturasCatalogo,
    sessoesCriadas,
    fotos: {viewport: png},
    fakeLog: sanitizar(logFake),
  };
  const arquivoJson = path.join(saida, `fiel-rotulos${cenario === 'completo' ? '-completo' : ''}.json`);
  writeFileSync(arquivoJson, sanitizar(`${JSON.stringify(captura, null, 2)}\n`));
  console.log(JSON.stringify({
    inicial,
    connectFrio: captura.connectFrio,
    selectAntesDoRefresh: selectAntes,
    settingsRefresh: captura.settingsRefresh,
    connectQuente: captura.connectQuente,
    settingsSelect: captura.settingsSelect,
    connectChip: captura.connectChip,
    domFinal,
    leiturasCatalogo,
    sessoesCriadas,
  }, null, 2));
  cdp.fechar(); cdp = undefined;
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await new Promise((resolve) => {
    const lim = Date.now() + 8000;
    const iv = setInterval(() => { if (!filho || filho.exitCode !== null || Date.now() > lim) { clearInterval(iv); resolve(undefined); } }, 200);
  });
  if (filho && filho.exitCode === null) try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  filho = undefined;
  const raizes = [iso.base, iso.homeIso, RUNTIME];
  encerrarOpencodeServeDaBaseSincrono(raizes);
  exigirSemServeSobrevivente(raizes);
} finally {
  if (cdp) cdp.fechar();
  if (filho && filho.exitCode === null) try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  const raizes = [iso.base, iso.homeIso, RUNTIME];
  try { encerrarOpencodeServeDaBaseSincrono(raizes); } catch { /* limpeza best-effort */ }
  try { exigirSemServeSobrevivente(raizes); } catch (e) { console.error(String(e)); process.exitCode = 1; }
  try { rmSync(iso.base, {recursive: true, force: true}); } catch { /* base já removida */ }
}
process.exit(0);
