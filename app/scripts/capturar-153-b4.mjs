// @ts-check
/* Captura da aba GeoGebra da Summa 1.5.3 isolada (Etapa B.4): cópia do
   `Summa.app` 1.5.3 em cache isolado, HOME/`LEARNING_DESK_RUNTIME`
   próprios, runtime semeado como o da B.3 (config + desk com tema), CDP
   para clicar a aba e construir A, B e a reta pela API do applet.
   Uso: node scripts/capturar-153-b4.mjs <claro|escuro> <destino.png> */
import {spawn, execFile} from 'node:child_process';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {montarRuntimeEstudoB1} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const destino = process.argv[3];
if (!destino) throw new Error('uso: capturar-153-b4.mjs <claro|escuro> <destino.png>');

const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b4-prova');
const APP = path.join(BASE, 'Summa153.app');
const BINARIO = path.join(APP, 'Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-b4-${tema}`);
const iso = criarBaseIsolada('capturar-153-b4');
const PDF_ORIGEM = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b2-prova/sintetico-1000.pdf');
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));

const criarSessao = (opcoes) => createRequire(path.join(APP, 'Contents/Resources/app/package.json'))('./src/agents/conversations.cjs')
  .createNativeConversation(opcoes);

class ClienteCdp {
  /** @param {string} url ws do alvo */
  constructor(url) {
    this.ws = new WebSocket(url);
    this.sequencia = 0;
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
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

  /**
   * @param {string} metodo @param {Record<string, unknown>} [params]
   * @returns {Promise<any>}
   */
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

  /** @param {string} expressao @returns {Promise<any>} o valor por valor */
  async avaliar(expressao) {
    const resultado = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
    if (resultado?.exceptionDetails) {
      throw new Error(`CDP avaliar falhou: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    }
    return resultado?.result?.value;
  }

  /** @param {number} x @param {number} y */
  async clicar(x, y) {
    await this.enviar('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: 1});
    await this.enviar('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', clickCount: 1});
  }

  /**
   * Espera a expressão ficar verdadeira (com valor devolvido).
   * @param {string} nome @param {string} expressao @param {number} timeoutMs
   * @returns {Promise<any>}
   */
  async esperar(nome, expressao, timeoutMs = 30000) {
    const limite = Date.now() + timeoutMs;
    for (;;) {
      try {
        const valor = await this.avaliar(expressao);
        if (valor) return valor;
      } catch { /* alvo ainda subindo: tenta de novo */ }
      if (Date.now() > limite) throw new Error(`CDP: tempo esgotado esperando ${nome}`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
}

/** @param {number} pid @returns {Promise<string>} o id da janela */
function idDaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const wid = String(saida).trim().split(/\s+/)[0];
      if (!wid) return reject(new Error(`janela.swift não achou janela do pid ${pid}`));
      resolve(wid);
    });
  });
}

/** @param {number} pid @param {string} destinoPng @returns {Promise<void>} */
function capturarJanela(pid, destinoPng) {
  return idDaJanela(pid).then((wid) => new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destinoPng], (erro) => (erro ? reject(erro) : resolve()));
  }));
}

montarRuntimeEstudoB1({raiz: RUNTIME, tema, pdfOrigem: PDF_ORIGEM, pdfObrigatorio: true, criarSessao});
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
});
const filho = lancarAppIsolado(iso, BINARIO, [...argumentosElectronIsolados(iso), '--remote-debugging-port=0'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
filho.stderr.on('data', (pedaco) => { saidaDevtools += String(pedaco); });

async function derrubar() {
  await encerrarArvoreDoFilho(filho);
}

try {
  const wsDevtools = await new Promise((resolve, reject) => {
    const limite = Date.now() + 45000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(saidaDevtools);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (Date.now() > limite) { clearInterval(sondar); reject(new Error(`CDP: DevTools não anunciou a porta; stderr: ${saidaDevtools.slice(-400)}`)); }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');

  /** @returns {Promise<any[]>} os alvos correntes */
  async function listarAlvos() {
    const resposta = await fetch(`${baseHttp}/json/list`);
    return resposta.json();
  }

  const alvoPrincipal = await (async () => {
    const limite = Date.now() + 45000;
    for (;;) {
      const lista = await listarAlvos().catch(() => []);
      const achado = lista.find((t) => t.type === 'page' && /Summa/.test(t.title || ''));
      if (achado) return achado;
      if (Date.now() > limite) throw new Error('CDP: página principal não apareceu');
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  console.log(`alvo principal: ${alvoPrincipal.title}`);
  const cdp = new ClienteCdp(alvoPrincipal.webSocketDebuggerUrl);
  await cdp.conectar();
  await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes('Estudo (B.1)')`, 45000).catch(() => null);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Estudo (B.1)');

  await cdp.esperar('a aba GeoGebra habilitada', `(() => { const el = document.querySelector('.ggb-tab'); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && !el.disabled; })()`, 45000);
  console.log(`texto da casca: ${(await cdp.avaliar(`document.body.innerText.slice(0, 200)`).catch(() => '')).replace(/\n/g, ' | ')}`);

  const centroAba = await cdp.avaliar(`(() => {
    const candidatos = [...document.querySelectorAll('button, [role="tab"], a, [data-view], [data-tab]')]
      .filter((el) => (el.textContent || '').includes('GeoGebra'));
    const descricoes = candidatos.map((el) => {
      const r = el.getBoundingClientRect();
      const attrs = [...el.attributes].map((a) => \`\${a.name}=\${a.value.slice(0, 30)}\`).join(' ');
      return \`\${el.tagName} [\${attrs}] \${Math.round(r.width)}x\${Math.round(r.height)}@\${Math.round(r.left)},\${Math.round(r.top)} pai=\${el.parentElement?.className || ''}\`;
    });
    const visivel = candidatos.find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!visivel) return {erro: 'sem aba GeoGebra visível', candidatos: descricoes};
    const r = visivel.getBoundingClientRect();
    return {x: r.left + r.width / 2, y: r.top + r.height / 2, candidatos: descricoes};
  })()`);
  console.log(`candidatos da aba: ${JSON.stringify(centroAba?.candidatos || [])}`);
  if (!centroAba || typeof centroAba.x !== 'number') throw new Error(`aba GeoGebra não achada na casca 1.5.3: ${JSON.stringify(centroAba)}`);
  await cdp.clicar(centroAba.x, centroAba.y);
  console.log(`clique na aba GeoGebra em ${Math.round(centroAba.x)},${Math.round(centroAba.y)}`);
  const clicouDom = await cdp.avaliar(`(() => {
    const botoes = [...document.querySelectorAll('button, [role="tab"], a, [data-view]')]
      .filter((el) => (el.textContent || '').includes('GeoGebra'));
    const visivel = botoes.find((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    if (!visivel) return false;
    visivel.click();
    return true;
  })()`);
  console.log(`clique DOM na aba: ${clicouDom}`);
  await new Promise((r) => setTimeout(r, 6000));
  const estadoAposClique = await cdp.avaliar(`(() => ({
    referencias: document.querySelector('#references')?.className || '',
    barraVisivel: document.querySelector('#ggb-bar') ? !document.querySelector('#ggb-bar').hidden : null,
    nota: (document.querySelector('#ggb-board-note')?.textContent || '').slice(0, 80),
  }))()`).catch((e) => ({erro: e.message}));
  console.log(`após o clique: ${JSON.stringify(estadoAposClique)}`);
  console.log(`alvos: ${JSON.stringify((await listarAlvos()).map((t) => `${t.type}|${(t.url || '').slice(-60)}`))}`);

  const alvoGgb = await (async () => {
    const limite = Date.now() + 60000;
    for (;;) {
      const lista = await listarAlvos().catch(() => []);
      const achado = lista.find((t) => t.type === 'page' && /ggb\.html/.test(t.url || ''));
      if (achado) return achado;
      if (Date.now() > limite) throw new Error('CDP: alvo do ggb.html não apareceu');
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  console.log(`alvo ggb: ${alvoGgb.url}`);
  const cdpGgb = new ClienteCdp(alvoGgb.webSocketDebuggerUrl);
  await cdpGgb.conectar();
  await cdpGgb.esperar('applet pronto', `window.__ggbReady === true`, 60000);

  for (const comando of ['A=(1, 2)', 'B=(4, 1)', 'Line(A, B)']) {
    const ok = await cdpGgb.avaliar(`window.ggbApplet.evalCommand(${JSON.stringify(comando)})`);
    console.log(`comando ${comando} -> ${ok}`);
    if (ok !== true) throw new Error(`comando recusado pelo applet: ${comando}`);
  }
  await new Promise((r) => setTimeout(r, 2500));
  const nomes = await cdpGgb.avaliar(`String(window.ggbApplet.getAllObjectNames() || '')`);
  console.log(`objetos no applet 1.5.3: ${nomes}`);

  /* O modal de novidades do primeiro boot cobre a view: fecha antes. */
  const fechouNovidades = await cdp.avaliar(`(() => {
    const botoes = [...document.querySelectorAll('button')];
    const entendi = botoes.find((el) => (el.textContent || '').trim() === 'Entendi');
    if (!entendi) return false;
    entendi.click();
    return true;
  })()`).catch(() => false);
  console.log(`modal de novidades fechado: ${fechouNovidades}`);
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: 30, y: 500}).catch(() => {});
  await cdp.avaliar(`document.activeElement instanceof HTMLElement && document.activeElement.blur()`).catch(() => {});
  await new Promise((r) => setTimeout(r, 2500));

  if (!filho.pid) throw new Error('processo do Electron sem pid');
  await capturarJanela(filho.pid, destino);
  console.log(`captura salva: ${destino} (tema ${tema})`);
} finally {
  await derrubar();
}
