// @ts-check
/* Captura do fluxo Conferir da Summa 1.5.3 isolada (Etapa B.5): cópia do
   `Summa.app` 1.5.3 de /tmp/summa-nativo-base em cache isolado, HOME/
   `LEARNING_DESK_RUNTIME` próprios, `env -u ELECTRON_RUN_AS_NODE`, CDP
   para clicar #attach e o item #check do popover, esperar a miniatura
   da captura na bandeja do composer e fotografar a janela.
   Uso: node scripts/capturar-153-b5.mjs <claro|escuro> <destino.png> */
import {spawn, execFile, execFileSync} from 'node:child_process';
import {existsSync, mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {montarRuntimeEstudoB1Chat} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const destino = process.argv[3];
if (!destino) throw new Error('uso: capturar-153-b5.mjs <claro|escuro> <destino.png>');

const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b5-prova');
const ORIGEM_APP = '/tmp/summa-nativo-base/Summa.app';
const APP = path.join(BASE, 'Summa153.app');
const BINARIO = path.join(APP, 'Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-b5-${tema}`);
const iso = criarBaseIsolada('capturar-153-b5');
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));

if (!existsSync(BINARIO)) {
  /* ditto preserva os symlinks do framework; cpSync do Node os resolve
     para caminhos absolutos da origem e o Electron não acha o icudtl.dat. */
  mkdirSync(BASE, {recursive: true});
  execFileSync('ditto', [ORIGEM_APP, APP]);
}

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
    await this.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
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

montarRuntimeEstudoB1Chat({raiz: RUNTIME, tema, criarSessao});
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

  await cdp.esperar('o #attach visível', `(() => { const el = document.querySelector('#attach'); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`, 45000);

  /* O modal de novidades do primeiro boot cobre a view: fecha antes. */
  const fechouNovidades = await cdp.avaliar(`(() => {
    const botoes = [...document.querySelectorAll('button')];
    const entendi = botoes.find((el) => (el.textContent || '').trim() === 'Entendi');
    if (!entendi) return false;
    entendi.click();
    return true;
  })()`).catch(() => false);
  console.log(`modal de novidades fechado: ${fechouNovidades}`);

  /** @param {string} seletor @returns {Promise<{x:number,y:number}>} centro do elemento */
  async function centroDe(seletor) {
    const centro = await cdp.avaliar(`(() => {
      const el = document.querySelector(${JSON.stringify(seletor)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return null;
      return {x: r.left + r.width / 2, y: r.top + r.height / 2};
    })()`);
    if (!centro || typeof centro.x !== 'number') throw new Error(`elemento ${seletor} não visível`);
    return centro;
  }

  const centroAttach = await centroDe('#attach');
  await cdp.clicar(centroAttach.x, centroAttach.y);
  console.log(`clique em #attach em ${Math.round(centroAttach.x)},${Math.round(centroAttach.y)}`);
  await cdp.esperar('o item #check visível no popover', `(() => { const el = document.querySelector('#check'); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && !el.hidden; })()`, 10000);
  const centroCheck = await centroDe('#check');
  await cdp.clicar(centroCheck.x, centroCheck.y);
  console.log(`clique em #check em ${Math.round(centroCheck.x)},${Math.round(centroCheck.y)}`);

  let miniatura = null;
  try {
    miniatura = await cdp.esperar('a miniatura da captura na bandeja', `(() => {
      const img = document.querySelector('#attachments img[src^="data:image"], .attachment img[src^="data:image"]');
      if (!img) return false;
      return {srcInicio: img.getAttribute('src').slice(0, 30), largura: img.naturalWidth};
    })()`, 45000);
  } catch (erroAgenda) {
    const diagnostico = await cdp.avaliar(`(() => ({
      bandeja: document.querySelector('#attachments')?.innerHTML.slice(0, 300) || '',
      cauda: document.body.innerText.slice(-400),
    }))()`).catch(() => null);
    console.log(`sem miniatura: ${erroAgenda.message}; diagnóstico: ${JSON.stringify(diagnostico)}`);
    throw erroAgenda;
  }
  console.log(`miniatura na bandeja: ${JSON.stringify(miniatura)}`);
  await new Promise((r) => setTimeout(r, 1500));

  if (!filho.pid) throw new Error('processo do Electron sem pid');
  await capturarJanela(filho.pid, destino);
  console.log(`captura salva: ${destino} (tema ${tema})`);
} finally {
  await derrubar();
}
