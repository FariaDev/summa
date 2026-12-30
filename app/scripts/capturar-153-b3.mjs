// @ts-check
/* Captura 1.5.3 isolada da B.3: sobe a cópia do `desk` da tag 1.5.3
   (~/Library/Caches/summa-nativo/ref153-b3/desk, npm ci próprio) com o
   tutor apontado ao fake local (LEARNING_DESK_OPENCODE), dirige o composer
   real por CDP (mouse + insertText, como um gesto) e salva meio/completo
   do streaming pelos quadros do screencast. DESK_TEST=1: janela oculta,
   sem tráfego de provedor real (a lista pública do Zen aponta para a
   porta morta do loopback) e sem tocar config/credencial do usuário.
   Uso: node scripts/capturar-153-b3.mjs <claro|escuro> <destinoMeio> <destinoCompleto> */
import {spawn} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {montarRuntimeEstudoB1} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const destinoMeio = process.argv[3];
const destinoCompleto = process.argv[4];
if (!destinoMeio || !destinoCompleto) throw new Error('uso: capturar-153-b3.mjs <claro|escuro> <meio.png> <completo.png>');

const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/ref153-b3');
const COPIA = path.join(BASE, 'desk');
const BINARIO = path.join(COPIA, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RAIZ_PORT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FAKE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const RUNTIME = path.join(BASE, `runtime-${tema}`);
const iso = criarBaseIsolada('capturar-153-b3');
const PDF_ORIGEM = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b2-prova/sintetico-1000.pdf');
const PROMPT = 'stream longo: explique Pitagoras com formulas';

const criarSessao = (opcoes) => createRequire(path.join(COPIA, 'package.json'))('./src/agents/conversations.cjs')
  .createNativeConversation(opcoes);

class ClienteCdp {
  /** @param {string} url ws do alvo */
  constructor(url) {
    this.ws = new WebSocket(url);
    this.sequencia = 0;
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
    this.pendentes = new Map();
    /** @type {Map<string, Array<(params: any) => void>>} */
    this.ouvintes = new Map();
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pendentes.has(msg.id)) {
        const pendente = this.pendentes.get(msg.id);
        this.pendentes.delete(msg.id);
        if (msg.error) pendente.reject(new Error(`CDP ${msg.error.message}`));
        else pendente.resolve(msg.result);
        return;
      }
      for (const fn of this.ouvintes.get(msg.method) || []) fn(msg.params);
    });
  }

  /** @returns {Promise<void>} */
  conectar() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), {once: true});
      this.ws.addEventListener('error', () => reject(new Error('CDP: websocket falhou ao abrir')), {once: true});
    });
  }

  /** @param {string} metodo @param {string} evento @param {(p: any) => void} fn */
  ao(methodEvent, fn) {
    if (!this.ouvintes.has(methodEvent)) this.ouvintes.set(methodEvent, []);
    this.ouvintes.get(methodEvent).push(fn);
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

  /** @param {string} seletor @returns {Promise<{x: number, y: number}>} centro do elemento */
  async centro(seletor) {
    const rect = await this.avaliar(`(() => { const el = document.querySelector(${JSON.stringify(seletor)}); if (!el) return null; const r = el.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; })()`);
    if (!rect) throw new Error(`CDP: elemento ${seletor} não achado para clicar`);
    return rect;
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

montarRuntimeEstudoB1({raiz: RUNTIME, tema, pdfOrigem: PDF_ORIGEM, pdfObrigatorio: true, criarSessao});
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_OPENCODE: FAKE,
  LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
  DESK_TEST: '1',
  FAKE_OPENCODE_STREAM: 'long',
  FAKE_OPENCODE_STREAM_DELTAS: '240',
  FAKE_OPENCODE_STREAM_DELTA_MS: '25',
  FAKE_OPENCODE_LOG: path.join(RUNTIME, 'serve.jsonl'),
});

console.log(`[capturar-153] tema=${tema} runtime=${RUNTIME}`);
const filho = lancarAppIsolado(iso, BINARIO, [COPIA, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0'], {
  env: ambiente, stdio: ['ignore', 'pipe', 'pipe'], detached: true,
});
let saida = '';
filho.stdout.on('data', (chunk) => { saida += String(chunk); });
filho.stderr.on('data', (chunk) => { saida += String(chunk); });

/** Encerra o grupo do Electron (espera curta, depois força). */
async function derrubar() {
  try { process.kill(-filho.pid, 'SIGTERM'); } catch { filho.kill('SIGTERM'); }
  await Promise.race([
    new Promise((resolve) => filho.once('exit', resolve)),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  try { process.kill(-filho.pid, 'SIGKILL'); } catch { /* já saiu */ }
}

try {
  let wsDevtools = '';
  const limiteDevtools = Date.now() + 45000;
  while (!wsDevtools && Date.now() < limiteDevtools) {
    wsDevtools = saida.match(/DevTools listening on (ws:\/\/\S+)/)?.[1] || '';
    if (!wsDevtools) await new Promise((r) => setTimeout(r, 250));
  }
  if (!wsDevtools) throw new Error(`DevTools não anunciou em 45 s. Saída:\n${saida.slice(-2000)}`);
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  /** @type {any} */
  let alvo = null;
  const limiteAlvo = Date.now() + 30000;
  while (!alvo && Date.now() < limiteAlvo) {
    try {
      const lista = await (await fetch(`${baseHttp}/json/list`)).json();
      alvo = lista.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    } catch { /* porta ainda abrindo */ }
    if (!alvo) await new Promise((r) => setTimeout(r, 500));
  }
  if (!alvo) throw new Error('CDP: nenhum alvo page no /json/list em 30 s');

  const cdp = new ClienteCdp(alvo.webSocketDebuggerUrl);
  await cdp.conectar();
  await cdp.enviar('Page.enable');
  await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes('Estudo (B.1)')`, 45000).catch(() => null);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Estudo (B.1)');

  await cdp.enviar('Runtime.enable');
  /** @type {Buffer | null} */
  let quadroAtual = null;
  cdp.ao('Page.screencastFrame', (params) => {
    quadroAtual = Buffer.from(params.data, 'base64');
    void cdp.enviar('Page.screencastFrameAck', {sessionId: params.sessionId}).catch(() => {});
  });
  await cdp.enviar('Page.startScreencast', {format: 'png', maxWidth: 1600, maxHeight: 1000, everyNthFrame: 1});

  await cdp.esperar('composer montado', `document.readyState === 'complete' && !!document.getElementById('composer-field')`);
  const logServe = path.join(RUNTIME, 'serve.jsonl');
  const limiteTutor = Date.now() + 45000;
  let tutorOk = false;
  while (!tutorOk && Date.now() < limiteTutor) {
    const texto = String(await cdp.avaliar(`document.body.innerText`).catch(() => ''));
    tutorOk = !texto.includes('não atendeu')
      && (texto.includes('DeepSeek') || (existsSync(logServe) && texto.includes('Pergunte aqui')));
    if (!tutorOk) await new Promise((r) => setTimeout(r, 500));
  }
  if (!tutorOk) throw new Error('CDP: tutor não conectou em 45 s (chip/servidor fake)');
  console.log('[capturar-153] tutor conectado');

  const centroCampo = await cdp.centro('#composer-field');
  await cdp.clicar(centroCampo.x, centroCampo.y);
  await cdp.enviar('Input.insertText', {text: PROMPT});
  await new Promise((r) => setTimeout(r, 600));
  const digitado = await cdp.avaliar(`document.getElementById('composer-field')?.value || ''`);
  if (!String(digitado).includes('stream longo')) {
    throw new Error(`CDP: prompt não entrou no composer (veio ${JSON.stringify(digitado)})`);
  }
  const centroEnvio = await cdp.centro('#send');
  await cdp.clicar(centroEnvio.x, centroEnvio.y);
  console.log('[capturar-153] prompt enviado');

  const comprimentoMeio = await cdp.esperar(
    'meio do streaming',
    `(() => { const a = [...document.querySelectorAll('.message.assistant')].at(-1); const n = a ? a.innerText.length : 0; return n > 700 && n < 3200 ? n : 0; })()`,
    30000,
  );
  await new Promise((r) => setTimeout(r, 150));
  if (!quadroAtual) throw new Error('CDP: nenhum quadro de screencast para o meio do streaming');
  writeFileSync(destinoMeio, quadroAtual);
  console.log(`[capturar-153] meio salvo (${comprimentoMeio} chars na bolha)`);

  await cdp.esperar(
    'fim do turno',
    `document.body.innerText.includes('Fim da resposta longa do tutor')`,
    30000,
  );
  await new Promise((r) => setTimeout(r, 900));
  if (!quadroAtual) throw new Error('CDP: nenhum quadro de screencast para o turno completo');
  writeFileSync(destinoCompleto, quadroAtual);
  console.log('[capturar-153] completo salvo');
  const logDesk = path.join(RUNTIME, 'logs/desk.log');
  if (existsSync(logDesk)) {
    const ultimas = readFileSync(logDesk, 'utf8').split('\n').filter(Boolean).slice(-12);
    console.log(`[capturar-153] desk.log (últimas):\n${ultimas.join('\n')}`);
  }
} finally {
  await derrubar();
}
console.log('[capturar-153] fim sem erro');
