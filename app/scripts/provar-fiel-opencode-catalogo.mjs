// @ts-check
/* Mede o lado FIEL 1.5.3 do catálogo OpenCode na cópia isolada (fatia
   opencode-catalogo): Electron do ref153 só leitura, XDG na cópia (nunca os
   reais), dirigido por CDP. Faz quatro connects, testa a seleção de 7 modelos
   grátis ANTES do refresh do seletor (o caminho do Xournal), chama
   settings({}) (refresh), testa DEPOIS, e lê título da sessão e sufixo do
   Plano no DOM. Nunca envia prompt. Uso:
   node scripts/provar-fiel-opencode-catalogo.mjs --copia <xdg> --saida <dir> */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada,
  exigirMateriaSintetica, encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente,
  registrarRaizDaProva,
} from './isolamento-captura.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO_ELECTRON = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const CURSO = 'Curso sintético — opencode real';
const argv = process.argv.slice(2);
const valor = (nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '');
const copia = valor('--copia');
const saida = valor('--saida');
if (!copia || !saida) throw new Error('uso: --copia <pasta xdg> --saida <dir>');
if (!existsSync(BINARIO_ELECTRON)) throw new Error(`Electron ausente: ${BINARIO_ELECTRON}`);
mkdirSync(saida, {recursive: true});
const base = path.join(copia, 'base-probe-fiel');
mkdirSync(base, {recursive: true});
const iso = criarBaseIsolada('cat-fiel', base);
const xdgDataCopia = path.join(copia, 'xdg-data');
const xdgConfigCopia = path.join(copia, 'xdg-config');
registrarRaizDaProva(iso, xdgDataCopia);
registrarRaizDaProva(iso, xdgConfigCopia);
const RUNTIME = path.join(iso.base, 'runtime153');
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode ausente: ${BINARIO_OPENCODE_REAL}`);

function semearRuntime() {
  const pastaCurso = path.join(RUNTIME, 'Estudo (B.1)');
  mkdirSync(path.join(RUNTIME, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  mkdirSync(path.join(RUNTIME, 'home'), {recursive: true});
  mkdirSync(path.join(RUNTIME, 'tmp'), {recursive: true});
  const cursoId = 'curso-opencode-real';
  const config = {
    vaultPath: RUNTIME, opencodePath: BINARIO_OPENCODE_REAL,
    courses: [{id: cursoId, name: CURSO, path: pastaCurso, folder: pastaCurso, workspaceId: cursoId,
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]}}],
    desk: {panels: {[cursoId]: [{label: 'Formulário & apoio', toggle: 'Formulário'}]}},
  };
  writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  const conversations = createRequire(path.join(REF_DESK, 'package.json'))('./src/agents/conversations.cjs');
  const sessao = conversations.createNativeConversation({runtime: RUNTIME, courseId: cursoId, engine: 'opencode'});
  const desk = {
    courseId: cursoId, session: sessao,
    courseStates: {[cursoId]: {session: sessao, sessions: [{path: sessao}]}},
    theme: 'light', uiLanguage: 'pt-BR', state: {releaseNotesSeen: '1.5.3'}, bounds: {x: 40, y: 50, width: 1100, height: 700}, pdfs: [],
  };
  writeFileSync(path.join(RUNTIME, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
  writeFileSync(path.join(RUNTIME, 'estado.json'), `${JSON.stringify({theme: desk.theme, uiLanguage: 'pt-BR', bounds: desk.bounds, releaseNotesSeen: '1.5.3'}, null, 2)}\n`);
}
semearRuntime();
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME, LEARNING_DESK_OPENCODE: BINARIO_OPENCODE_REAL,
  LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8', OPENCODE_DISABLE_AUTOUPDATE: '1', SUMMA_NATIVO_TUTOR_FAKE: '0',
});
ambiente.XDG_DATA_HOME = xdgDataCopia;
ambiente.XDG_CONFIG_HOME = xdgConfigCopia;
delete ambiente.SUMMA_NATIVO_SEM_REDE;
for (const k of Object.keys(ambiente)) {
  if (/^(OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|CONFIG_CONTENT|MODELS_PATH|MODELS_URL|SERVER_PASSWORD|PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE)$/i.test(k)) delete ambiente[k];
}
delete ambiente.ELECTRON_RUN_AS_NODE;

class ClienteCdp {
  constructor(url) {
    this.ws = new WebSocket(url); this.sequencia = 0; this.pendentes = new Map();
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pendentes.has(msg.id)) {
        const p = this.pendentes.get(msg.id); this.pendentes.delete(msg.id);
        if (msg.error) p.reject(new Error(`CDP ${msg.error.message}`)); else p.resolve(msg.result);
      }
    });
  }
  conectar() { return new Promise((res, rej) => { this.ws.addEventListener('open', () => res(), {once: true}); this.ws.addEventListener('error', () => rej(new Error('ws erro')), {once: true}); }); }
  enviar(metodo, params = {}, timeoutMs = 60000) {
    const id = ++this.sequencia;
    const prom = new Promise((res, rej) => {
      this.pendentes.set(id, {resolve: res, reject: rej});
      setTimeout(() => { if (this.pendentes.delete(id)) rej(new Error(`timeout ${metodo}`)); }, timeoutMs).unref?.();
    });
    this.ws.send(JSON.stringify({id, method: metodo, params}));
    return prom;
  }
  async avaliar(expr, timeoutMs = 120000) {
    const r = await this.enviar('Runtime.evaluate', {expression: expr, returnByValue: true, awaitPromise: true}, timeoutMs);
    if (r?.exceptionDetails) throw new Error(`CDP eval: ${r.exceptionDetails.text || JSON.stringify(r.exceptionDetails)}`);
    return r?.result?.value;
  }
  async esperar(nome, expr, timeoutMs = 120000) {
    const lim = Date.now() + timeoutMs;
    for (;;) {
      try { const v = await this.avaliar(expr, 30000); if (v) return v; } catch { /* subindo */ }
      if (Date.now() > lim) throw new Error(`timeout esperando ${nome}`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  fechar() { try { this.ws.close(); } catch {} }
}

async function derrubar(filho, cdp) {
  if (cdp) cdp.fechar();
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia, RUNTIME];
  encerrarOpencodeServeDaBaseSincrono(raizes);
  try { filho?.kill('SIGTERM'); } catch {}
  await new Promise((res) => { const lim = Date.now() + 8000; const iv = setInterval(() => { if (!filho || filho.exitCode !== null || Date.now() > lim) { clearInterval(iv); res(undefined); } }, 200); });
  if (filho && filho.exitCode === null) { try { filho.kill('SIGKILL'); } catch {} }
  encerrarOpencodeServeDaBaseSincrono(raizes);
  exigirSemServeSobrevivente(raizes);
}

let filho; let cdp;
try {
  filho = lancarAppIsolado(iso, BINARIO_ELECTRON, [REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'],
    {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
  let devtools = '';
  filho.stderr?.on('data', (d) => { devtools += String(d); });
  const wsDevtools = await new Promise((res, rej) => {
    const lim = Date.now() + 120000;
    const iv = setInterval(() => {
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(devtools);
      if (m) { clearInterval(iv); res(m[1]); return; }
      if (Date.now() > lim) { clearInterval(iv); rej(new Error(`sem devtools; stderr: ${devtools.slice(-400)}`)); }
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
  await cdp.esperar('shell', `!!document.querySelector('#settings-dialog')`, 120000);
  const textoShell = String(await cdp.esperar('matéria', `document.body && document.body.textContent.includes(${JSON.stringify(CURSO)}) ? document.body.textContent : ''`, 120000));
  exigirMateriaSintetica(textoShell, CURSO);
  // aguarda connect do boot assentar / some dialog
  await cdp.avaliar(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Entendi'); if(b) b.click(); return 'ok'; })()`).catch(() => null);
  await cdp.esperar('sessão estável', `!!document.querySelector('#model-indicator')`, 120000).catch(() => null);
  /* O connect do boot do renderer ainda corre nos primeiros segundos; espera
     ele assentar antes de chamar o primeiro connect da sonda. */
  await new Promise((r) => setTimeout(r, 7000));
  // mede connect repetidamente para ver estabilidade
  const connects = [];
  for (let i = 0; i < 4; i++) {
    const c = await cdp.avaliar(`window.desk.connect()`, 120000).catch((e) => ({erro: String(e)}));
    const list = Array.isArray(c?.models) ? c.models : [];
    const by = {}; for (const m of list) by[m.provider] = (by[m.provider] || 0) + 1;
    const free = list.filter((m) => m.free?.is === true).map((m) => `${m.provider}/${m.id}`);
    connects.push({i, count: list.length, by, free, stateModel: c?.state?.model ?? null, sessions: c?.sessions?.map((s) => ({label: s.label, title: s.title, path: s.path}))});
    console.log('connect', i, list.length, JSON.stringify(by), 'free:', free.length);
    await new Promise((r) => setTimeout(r, 4000));
  }
  const c0 = await cdp.avaliar(`window.desk.connect()`, 120000);
  writeFileSync(path.join(saida, 'fiel-connect-models.json'), JSON.stringify(c0?.models || [], null, 2));
  writeFileSync(path.join(saida, 'fiel-connect-resumo.json'), JSON.stringify({connects, state: c0?.state, session: c0?.session, sessions: c0?.sessions}, null, 2));
  const candidatos = [
    'opencode/nemotron-3.5-super-vl-free',
    'opencode/deepseek-v4.1-flash-free',
    'opencode/muse-ember-1.1-free',
    'opencode/hy4-flash-free',
    'opencode/mimo-v2.6-flash-free',
    'opencode-go/subq-savant-1.4-free',
    'opencode/subq-savant-1.4-free',
  ];
  /* Antes do refresh (o fluxo do Xournal: settings({model}) direto depois do
     connect): a fiel valida contra o catálogo carregado no connect (126). */
  const antesDoRefresh = [];
  for (const cand of candidatos) {
    const [provider, ...rest] = cand.split('/');
    const id = rest.join('/');
    const res = await cdp.avaliar(`(async () => { try {
      const r = await window.desk.settings({model: {provider: ${JSON.stringify(provider)}, id: ${JSON.stringify(id)}}});
      return {ok: true, stateModel: r?.state?.model ?? null};
    } catch (e) { return {ok: false, erro: String(e?.message || e)}; } })()`).catch((e) => ({ok: false, erro: String(e)}));
    console.log('select-antes', cand, JSON.stringify(res));
    antesDoRefresh.push({modelo: cand, ...res});
  }
  writeFileSync(path.join(saida, 'fiel-selecoes-antes.json'), JSON.stringify(antesDoRefresh, null, 2));
  // settings({}) (o refresh do popover)
  const s = await cdp.avaliar(`window.desk.settings({})`, 120000).catch((e) => ({erro: String(e)}));
  const slist = Array.isArray(s?.models) ? s.models : [];
  const sby = {}; for (const m of slist) sby[m.provider] = (sby[m.provider] || 0) + 1;
  console.log('settings({})', slist.length, JSON.stringify(sby), 'free:', slist.filter((m) => m.free?.is === true).length);
  writeFileSync(path.join(saida, 'fiel-settings-models.json'), JSON.stringify(slist, null, 2));
  writeFileSync(path.join(saida, 'fiel-settings-resumo.json'), JSON.stringify({count: slist.length, by: sby, state: s?.state, levels: s?.levels, session: s?.session, sessions: s?.sessions, erro: s?.erro || null}, null, 2));
  // DOM: título da sessão e sufixo do plano
  const dom = await cdp.avaliar(`(() => ({
    sessionTitle: document.querySelector('#session-title')?.textContent?.trim() || '',
    planTrigger: document.querySelector('.study-plan-trigger')?.textContent?.trim() || '',
    planNow: document.querySelector('.study-plan-now')?.textContent?.trim() || '',
    planHidden: document.querySelector('#study-plan-menu')?.hidden ?? null,
    planTip: document.querySelector('.study-plan-trigger')?.getAttribute('data-tip') || '',
  }))()`);
  console.log('dom', JSON.stringify(dom));
  writeFileSync(path.join(saida, 'fiel-dom.json'), JSON.stringify(dom, null, 2));
  // testa seleção de modelos grátis (depois do refresh)
  const selecoes = [];
  for (const cand of candidatos) {
    const [provider, ...rest] = cand.split('/');
    const id = rest.join('/');
    const res = await cdp.avaliar(`(async () => { try {
      const r = await window.desk.settings({model: {provider: ${JSON.stringify(provider)}, id: ${JSON.stringify(id)}}});
      return {ok: true, stateModel: r?.state?.model ?? null};
    } catch (e) { return {ok: false, erro: String(e?.message || e)}; } })()`).catch((e) => ({ok: false, erro: String(e)}));
    console.log('select', cand, JSON.stringify(res));
    selecoes.push({modelo: cand, ...res});
  }
  writeFileSync(path.join(saida, 'fiel-selecoes.json'), JSON.stringify(selecoes, null, 2));
  writeFileSync(path.join(saida, 'fiel-fim.json'), JSON.stringify({ok: true}, null, 2));
  await derrubar(filho, cdp);
  filho = undefined; cdp = undefined;
} finally {
  if (filho) {
    try { await derrubar(filho, cdp); } catch (e) { console.error('limpeza', String(e)); }
  }
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia, RUNTIME];
  try { encerrarOpencodeServeDaBaseSincrono(raizes); } catch {}
}
process.exit(0);
