// @ts-check
/* Capturas da Summa 1.5.3 isolada para a B.11 fatia 12 (nº 7): a peça
   sintética é publicada na loja da fiel pela API do próprio host
   (`activity-store.cjs` da cópia isolada — fixture nomeado, como a
   manipulação de fixture das fatias anteriores) e o documento gravado é
   aberto em tela cheia por CDP — a mesma superfície que o card do chat
   embute. O par do porte publica pela rota real `piece-publish` do
   executor (sonda `peca12`).
   Preparar a fonte uma vez (ditto de /tmp/summa-nativo-ref/desk + npm ci +
   electron install.js na cópia), depois:
   Uso: node scripts/capturar-153-b11f12.mjs <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {existsSync, mkdirSync, rmSync, writeFileSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const CASA = process.env.HOME || '';
const BASE = path.join(CASA, 'Library/Caches/summa-nativo/casca-b11f12-prova');
const FONTE = path.join(BASE, 'ref153');
const BINARIO = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-b11f12-${tema}`);
const iso = criarBaseIsolada('capturar-153-b11f12');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f12');
const FAKE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const CURSO_ID = 'curso-b1';

if (!existsSync(BINARIO)) {
  throw new Error(`fonte 1.5.3 isolada ausente em ${FONTE} (ditto de /tmp/summa-nativo-ref/desk + npm ci + electron install.js)`);
}
if (!existsSync(FAKE)) throw new Error(`fake OpenCode ausente: ${FAKE}`);

const PECA_SINTETICA = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '    if (v[i] === alvo) return i;', '  }', '  return -1;', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4, 1, 5]); k.linha(1, "comeca no indice 0"); v.marcar(0, "atual"); k.linha(3, "achou o 5 no indice 4"); v.marcar(4, "achado"); }',
};

/** @returns {Promise<{sessao: string, id: string, version: number}>} */
async function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  const pastaCurso = path.join(RUNTIME, 'curso-b11f12');
  mkdirSync(path.join(RUNTIME, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  mkdirSync(path.join(RUNTIME, 'home'), {recursive: true});
  mkdirSync(path.join(RUNTIME, 'tmp'), {recursive: true});
  const config = {
    vaultPath: RUNTIME,
    courses: [{
      id: CURSO_ID, name: 'Cálculo ILucas', path: pastaCurso, folder: pastaCurso,
      workspaceId: CURSO_ID, kind: 'course',
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]},
    }],
    desk: {panels: {[CURSO_ID]: [{label: 'Enunciado', toggle: 'Formulário'}]}},
  };
  writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  const requireFonte = createRequire(path.join(FONTE, 'package.json'));
  const conversations = requireFonte('./src/agents/conversations.cjs');
  const sessao = conversations.createNativeConversation({runtime: RUNTIME, courseId: CURSO_ID, engine: 'opencode'});
  const desk = {
    courseId: CURSO_ID, session: sessao,
    courseStates: {[CURSO_ID]: {session: sessao, sessions: [{path: sessao}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR',
    pdfs: [],
  };
  writeFileSync(path.join(RUNTIME, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
  /* Fixture nomeada: publica a peça sintética na loja da fiel com a API do
     próprio host da cópia isolada (publicação sem janela oculta: o
     `recordPiece` da prévia não roda aqui; o documento sai do mesmo
     `activity-document.cjs` que o card embute). */
  const {createActivityStore} = requireFonte('./activity-store.cjs');
  const store = createActivityStore({runtime: RUNTIME});
  const publicado = await store.publish({
    conversationId: sessao,
    spec: {
      title: 'Busca linear', objective: 'Achar o alvo num vetor', alternativeMarkdown: 'Busca linear passo a passo',
      html: '', css: '', js: '', peca: PECA_SINTETICA,
    },
  });
  console.log(`peça semeada na loja da fiel: ${publicado.id} v${publicado.version}`);
  return {sessao, id: publicado.id, version: publicado.version};
}

class ClienteCdp {
  /** @param {string} url */
  constructor(url) {
    this.ws = new WebSocket(url);
    this.sequencia = 0;
    this.pendentes = new Map();
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pendentes.has(msg.id)) {
        const pendente = this.pendentes.get(msg.id);
        this.pendentes.delete(msg.id);
        if (msg.error) pendente.reject(new Error(`CDP ${msg.error.message}`));
        else pendente.resolve(msg.result);
      }
    });
  }

  /** @returns {Promise<void>} */
  conectar() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), {once: true});
      this.ws.addEventListener('error', () => reject(new Error('CDP: websocket falhou ao abrir')), {once: true});
    });
  }

  /** @param {string} metodo @param {object} [params] @returns {Promise<any>} */
  enviar(metodo, params = {}) {
    const id = ++this.sequencia;
    const promessa = new Promise((resolve, reject) => {
      this.pendentes.set(id, {resolve, reject});
      setTimeout(() => {
        if (this.pendentes.delete(id)) reject(new Error(`CDP ${metodo} sem resposta em 15 s`));
      }, 15000).unref?.();
    });
    this.ws.send(JSON.stringify({id, method: metodo, params}));
    return promessa;
  }

  /** @param {string} expressao @returns {Promise<any>} */
  async avaliar(expressao) {
    const resultado = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
    if (resultado?.exceptionDetails) {
      throw new Error(`CDP avaliar falhou: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    }
    return resultado?.result?.value;
  }

  /** @param {string} nome @param {string} expressao @param {number} [timeoutMs] @returns {Promise<any>} */
  async esperar(nome, expressao, timeoutMs = 60000) {
    const limite = Date.now() + timeoutMs;
    for (;;) {
      try {
        const valor = await this.avaliar(expressao);
        if (valor) return valor;
      } catch { /* alvo ainda subindo */ }
      if (Date.now() > limite) throw new Error(`CDP: tempo esgotado esperando ${nome}`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
}

/** @param {number} pid @param {string} destinoPng */
async function capturarJanela(pid, destinoPng) {
  mkdirSync(path.dirname(destinoPng), {recursive: true});
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)]);
  const wid = String(saida.stdout).trim().split(/\s+/)[0];
  if (!wid) throw new Error(`janela.swift não achou janela do pid ${pid}`);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destinoPng]);
  console.log(`captura salva: ${destinoPng} (tema ${tema})`);
}

const semente = await semearRuntime();
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_OPENCODE: FAKE,
  LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
  FAKE_OPENCODE_LOG: path.join(BASE, `fake153-b11f12-${tema}.log`),
});
const filho = lancarAppIsolado(iso, BINARIO, [FONTE, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
const despejo = (pedaco) => { saidaDevtools += String(pedaco); };
filho.stderr.on('data', despejo);
filho.stdout.on('data', despejo);

async function derrubar() {
  await encerrarArvoreDoFilho(filho);
}

try {
  const wsDevtools = await new Promise((resolve, reject) => {
    const limite = Date.now() + 45000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(saidaDevtools);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (Date.now() > limite) {
        clearInterval(sondar);
        reject(new Error(`CDP: DevTools não anunciou a porta; stderr: ${saidaDevtools.slice(-500)}`));
      }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  const alvoPrincipal = await (async () => {
    const limite = Date.now() + 45000;
    for (;;) {
      const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
      const achado = lista.find((t) => t.type === 'page' && /Summa/.test(t.title || ''));
      if (achado) return achado;
      if (Date.now() > limite) throw new Error('CDP: página principal não apareceu');
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  console.log(`alvo principal: ${alvoPrincipal.title}`);
  const cdp = new ClienteCdp(alvoPrincipal.webSocketDebuggerUrl);
  await cdp.conectar();
  await cdp.enviar('Page.enable');
  await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes('Cálculo ILucas')`, 45000).catch(() => null);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Cálculo ILucas');

  await cdp.esperar('boot da casca', `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Caderno'))`, 45000);
  const novidades = await cdp.avaliar(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === 'Entendi' && x.offsetParent !== null);
    if (!b) return 'sem aviso';
    b.click();
    return 'clicou Entendi';
  })()`).catch((e) => `erro cdp: ${e.message}`);
  console.log(`aviso novidades: ${novidades}`);
  await new Promise((r) => setTimeout(r, 900));
  /* O protocolo da fiel serve do registro em memória, alimentado pelo
     `activityRead` do preload (o mesmo que o card chama ao montar). */
  const registro = await cdp.avaliar(`(async () => { try { const sc = await window.desk.activityScope(); const r = await window.desk.activityRead({id: ${JSON.stringify(semente.id)}, version: ${semente.version}, scopeRef: sc.scopeRef}); return 'registrado: ' + r.item.title + ' conv=' + sc.conversationId; } catch (e) { return 'erro: ' + e.message; } })()`);
  console.log(`activityRead: ${registro}`);
  const urlDocumento = `mesa-activity://${semente.id}--v${semente.version}/index.html?theme=${tema === 'escuro' ? 'dark' : 'light'}`;
  const aberta = await cdp.avaliar(`(() => {
    const moldura = document.createElement('iframe');
    moldura.src = ${JSON.stringify(urlDocumento)};
    moldura.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483647;background:transparent';
    document.body.appendChild(moldura);
    return 'moldura inserida';
  })()`);
  console.log(aberta);
  await new Promise((r) => setTimeout(r, 1500));
  const diagnostico = await cdp.avaliar(`(async () => {
    const moldura = document.querySelector('iframe[src^="mesa-activity:"]');
    if (!moldura) return 'moldura sumiu do DOM';
    const url = moldura.src;
    let busca = 'sem busca';
    try { const r = await fetch(url); busca = 'fetch ' + r.status + ' ' + (await r.text()).slice(0, 80); } catch (e) { busca = 'fetch erro: ' + e.message; }
    return {url, rect: JSON.stringify(moldura.getBoundingClientRect()), busca};
  })()`).catch((e) => `erro cdp: ${e.message}`);
  console.log(`diagnóstico da moldura: ${JSON.stringify(diagnostico)}`);
  await new Promise((r) => setTimeout(r, 4000));
  await capturarJanela(filho.pid, path.join(CAPTURAS, `153-b11f12-peca-${tema}.png`));
} finally {
  await derrubar();
}
void readFileSync;
