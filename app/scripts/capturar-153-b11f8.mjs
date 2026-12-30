// @ts-check
/* Capturas da Summa 1.5.3 isolada para a B.11 fatia 8 (pares 1:1 com o
   porte): fonte 1.5.3 copiada por ditto para o cache de prova (preparada
   na primeira vez: ditto + npm ci + electron install.js) e rodada pelo
   Electron do próprio pacote (a Summa.app instalada é 1.5.2 e nunca é
   executada), HOME/TMPDIR/`LEARNING_DESK_RUNTIME` próprios e o MESMO fake
   OpenCode determinístico via `LEARNING_DESK_OPENCODE`.
   Semente alinhada com o porte por `OPCOES_SIDECHAT_CHIP` (sidechat-apoio.mjs):
   estudoStats iniciado-congelado, semRevisao, estudo/sidechat/lateral com
   sempre-no-topo ligado, chatWidth 390, pdfSplit 0.5 e bounds 1190×763 (a
   coluna do lateral passa de 300px e o chip aparece). Ações por CDP sobre
   botões reais:
   alternador, envio, soltar; na solta, o item "sempre por cima" do menu
   ··· desligado e religado pelo clique real, com sonda do pino/chip.
   Uso: node scripts/capturar-153-b11f8.mjs <lado|detach> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirAntesDoGesto, executarModoSeco, gravarEstadoPosGestoLado} from './estado-par-captura.mjs';
import {OPCOES_SIDECHAT_CHIP} from './par-telas/sidechat-apoio.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (cenario !== 'lado' && cenario !== 'detach') {
  throw new Error(`uso: capturar-153-b11f8.mjs <lado|detach> <claro|escuro>; recebido ${cenario}`);
}
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas');
const CASA = process.env.HOME || '';
const BASE = path.join(CASA, 'Library/Caches/summa-nativo/casca-b11f8-prova');
const FONTE = path.join(BASE, 'ref153');
const BINARIO = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-b11f8-${tema}`);
const FAKE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const CURSO_ID = 'curso-b1';
const CURSO_NOME = 'Cálculo ILucas';
const CAMINHO_ESTADO = path.join(CAPTURAS, `estado-b11f8-${cenario}-${tema}.json`);
let estadoMontado = null;
let conferenciaAntes = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  return {
    ...OPCOES_SIDECHAT_CHIP,
    instanteMs,
    cursoId: CURSO_ID, nomeCurso: CURSO_NOME, opencodePath: FAKE,
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'capturar-153-b11f8', estado: 'mesa-limpa', lado: 'fiel', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada('capturar-153-b11f8');

if (!existsSync(FAKE)) throw new Error(`fake OpenCode ausente: ${FAKE}`);

/** Prepara a cópia isolada da fonte 1.5.3 uma vez (ditto + npm ci). */
async function prepararFonte() {
  if (existsSync(BINARIO)) return;
  console.log(`preparando fonte isolada em ${FONTE} (ditto + npm ci; pode demorar)`);
  mkdirSync(BASE, {recursive: true});
  rmSync(FONTE, {recursive: true, force: true});
  await execFileP('ditto', ['/tmp/summa-nativo-ref/desk', FONTE]);
  await execFileP('npm', ['ci', '--no-audit', '--no-fund'], {cwd: FONTE, timeout: 600000});
  const instalar = path.join(FONTE, 'node_modules/electron/install.js');
  if (existsSync(instalar)) {
    await execFileP(process.execPath, [instalar], {cwd: FONTE, timeout: 600000});
  }
  if (!existsSync(BINARIO)) {
    throw new Error(`fonte 1.5.3 isolada sem o binário do Electron em ${BINARIO} (npm ci + electron install.js)`);
  }
}

/** @returns {void} */
function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  mkdirSync(path.join(RUNTIME, 'home'), {recursive: true});
  mkdirSync(path.join(RUNTIME, 'tmp'), {recursive: true});
  estadoMontado = montarEstadoTravado('mesa-limpa', {
    ...opcoesEstadoTravado(RUNTIME, tema), lado: 'fiel', raiz: RUNTIME, tema,
  });
  conferenciaAntes = conferirAntesDoGesto({
    estado: 'mesa-limpa', lado: 'fiel', raiz: RUNTIME, hashSemente: estadoMontado.hash,
  });
  console.log(`estado travado B11f8: hash=${estadoMontado.hash}`);
}

class ClienteCdp {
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

  conectar() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), {once: true});
      this.ws.addEventListener('error', () => reject(new Error('CDP: websocket falhou ao abrir')), {once: true});
    });
  }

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

  async avaliar(expressao) {
    const resultado = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
    if (resultado?.exceptionDetails) {
      throw new Error(`CDP avaliar falhou: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    }
    return resultado?.result?.value;
  }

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
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)]);
  const wid = String(saida.stdout).trim().split(/\s+/)[0];
  if (!wid) throw new Error(`janela.swift não achou janela do pid ${pid}`);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destinoPng]);
  console.log(`captura salva: ${destinoPng} (tema ${tema})`);
}

/** Foto só da janela filha solta: a menor janela do pid fora a principal. */
async function capturarSolta(pid, destinoPng) {
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janelas.swift'), String(pid)]);
  const linhas = String(saida.stdout).trim().split('\n').filter(Boolean);
  console.log(`janelas do pid: ${linhas.join(' | ')}`);
  const infos = linhas.map((linha) => {
    const partes = linha.trim().split(/\s+/);
    const geom = (partes[1] || '').split(',');
    return {wid: partes[0], w: Number(geom[2]), h: Number(geom[3])};
  });
  const candidatas = infos.slice(1).filter((j) => j.w >= 320 && j.h >= 400)
    .sort((a, b) => a.w * a.h - b.w * b.h);
  const solta = candidatas[0] || infos[1];
  if (!solta) throw new Error(`janela solta não apareceu na lista do pid ${pid}`);
  await execFileP('screencapture', ['-x', '-o', '-l', solta.wid, destinoPng]);
  console.log(`captura salva: ${destinoPng} (solta wid ${solta.wid}, tema ${tema})`);
}

/** Sonda de DOM do cabeçalho do lateral (fatia 8): chip e pino. */
const SONDA_CABECALHO = `(() => {
  const chip = document.querySelector('#sidechat-engine');
  const pino = document.querySelector('#sidechat-pin');
  const cabeca = document.querySelector('.sidechat-head');
  const item = document.querySelector('#sidechat-always-on-top');
  return {
    chipTexto: chip?.textContent ?? '<ausente>',
    chipHidden: chip?.hidden ?? null,
    chipDisplay: chip ? getComputedStyle(chip).display : '<ausente>',
    pinoHidden: pino?.hidden ?? null,
    pinoTitulo: pino?.title || '',
    itemChecked: item?.getAttribute('aria-checked'),
    itemHidden: item?.hidden ?? null,
    cabecaLargura: cabeca?.clientWidth ?? null,
  };
})()`;

await prepararFonte();
mkdirSync(CAPTURAS, {recursive: true});
semearRuntime();
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_OPENCODE: FAKE,
  LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
  FAKE_OPENCODE_LOG: path.join(BASE, `fake153-b11f8-${tema}.log`),
});
const filho = lancarAppIsolado(iso, BINARIO, [FONTE, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '-AppleShowScrollBars', 'WhenScrolling'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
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
  const listarAlvos = async () => fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
  const alvoPrincipal = await (async () => {
    const limite = Date.now() + 45000;
    for (;;) {
      const lista = await listarAlvos();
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
  await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes(${JSON.stringify(CURSO_NOME)})`, 45000).catch(() => null);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), CURSO_NOME);

  await cdp.esperar('boot da casca', `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Caderno'))`, 45000)
    .catch(async () => {
      const diag = await cdp.avaliar(`({
        href: location.href, titulo: document.title,
        texto: (document.body?.innerText || '').slice(0, 600),
      })`).catch((erro) => `avaliar falhou: ${erro.message}`);
      console.log(`diagnóstico sem boot: ${JSON.stringify(diag)}`);
      await capturarJanela(filho.pid, path.join(BASE, `153-b11f8-diagnostico-${tema}.png`)).catch(() => null);
      throw new Error('boot da 1.5.3 isolada não chegou à casca');
    });
  const novidades = await cdp.avaliar(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === 'Entendi' && x.offsetParent !== null);
    if (!b) return 'sem aviso';
    b.click();
    return 'clicou Entendi';
  })()`).catch((e) => `erro cdp: ${e.message}`);
  console.log(`aviso novidades: ${novidades}`);
  await new Promise((r) => setTimeout(r, 900));

  const alternador = await cdp.avaliar(`(() => {
    const b = document.querySelector('#sidechat-toggle');
    if (!b) return 'sem alternador';
    b.click();
    return 'clicou alternador';
  })()`);
  console.log(`lateral: ${alternador}`);
  await cdp.esperar('caixa do lateral', `!!document.querySelector('#sidechat-prompt')`, 30000);
  const antesQtd = Number(await cdp.avaliar(`document.querySelectorAll('#sidechat-messages .sidechat-msg').length`));
  const envio = await cdp.avaliar(`(() => {
    const caixa = document.querySelector('#sidechat-prompt');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(caixa, 'o que é limite?');
    caixa.dispatchEvent(new Event('input', {bubbles: true}));
    document.querySelector('#sidechat-send')?.click();
    return 'enviou';
  })()`);
  console.log(`envio lateral: ${envio} (mensagens antes=${antesQtd})`);
  const liquidou = await cdp.esperar('turno do lateral liquidado', `(() => {
    const msgs = document.querySelectorAll('#sidechat-messages .sidechat-msg');
    const stop = document.querySelector('#sidechat-stop');
    const ocupado = stop && !stop.hidden && stop.offsetParent !== null;
    return msgs.length >= ${antesQtd + 2} && !ocupado;
  })()`, 45000).then(() => 'sim');
  console.log(`turno do lateral liquidou: ${liquidou}`);
  await new Promise((r) => setTimeout(r, 1500));
  const sondaLado = await cdp.avaliar(SONDA_CABECALHO).catch((e) => `erro: ${e.message}`);
  console.log(`sonda lateral anexado: ${JSON.stringify(sondaLado)}`);

  if (cenario === 'detach') {
    const soltar = await cdp.avaliar(`(() => {
      const b = document.querySelector('#sidechat-detach');
      if (!b) return 'sem botão soltar';
      b.click();
      return 'clicou soltar';
    })()`);
    console.log(`detach: ${soltar}`);
    await new Promise((r) => setTimeout(r, 3000));
    const alvoFilha = await (async () => {
      const limite = Date.now() + 30000;
      for (;;) {
        const lista = await listarAlvos();
        const achado = lista.find((t) => t.type === 'page' && t.id !== alvoPrincipal.id);
        if (achado) return achado;
        if (Date.now() > limite) throw new Error(`CDP: página da janela solta não apareceu; alvos: ${JSON.stringify(lista.map((t) => t.title))}`);
        await new Promise((r) => setTimeout(r, 500));
      }
    })();
    console.log(`alvo solto: ${alvoFilha.title}`);
    const cdpFilha = new ClienteCdp(alvoFilha.webSocketDebuggerUrl);
    await cdpFilha.conectar();
    await cdpFilha.enviar('Page.enable');
    await cdpFilha.esperar('painel na solta', `!!document.querySelector('#sidechat-prompt')`, 30000);
    await new Promise((r) => setTimeout(r, 1200));
    console.log(`sonda solta inicial: ${JSON.stringify(await cdpFilha.avaliar(SONDA_CABECALHO))}`);
    await cdpFilha.avaliar(`document.querySelector('#sidechat-more')?.click()`);
    await new Promise((r) => setTimeout(r, 900));
    await cdpFilha.avaliar(`document.querySelector('#sidechat-always-on-top')?.click()`);
    await new Promise((r) => setTimeout(r, 1500));
    console.log(`sonda solta desligado: ${JSON.stringify(await cdpFilha.avaliar(SONDA_CABECALHO))}`);
    await cdpFilha.avaliar(`document.querySelector('#sidechat-always-on-top')?.click()`);
    await new Promise((r) => setTimeout(r, 1500));
    console.log(`sonda solta religado: ${JSON.stringify(await cdpFilha.avaliar(SONDA_CABECALHO))}`);
    await cdpFilha.avaliar(`(() => {
      const pop = document.querySelector('#sidechat-more-pop');
      if (pop && !pop.hidden) document.querySelector('#sidechat-more')?.click();
      return 'fechou menu';
    })()`);
    await new Promise((r) => setTimeout(r, 800));
    await capturarSolta(filho.pid, path.join(CAPTURAS, `153-b11f8-detach-${tema}.png`));
  } else {
    await capturarJanela(filho.pid, path.join(CAPTURAS, `153-b11f8-lateral-${tema}.png`));
  }
  gravarEstadoPosGestoLado({
    estado: 'mesa-limpa', lado: 'fiel', raiz: RUNTIME, hashSemente: estadoMontado.hash,
    roteiro: `b11f8/${cenario}`, antes: conferenciaAntes, caminhoPar: CAMINHO_ESTADO,
  });
} finally {
  await derrubar();
}
