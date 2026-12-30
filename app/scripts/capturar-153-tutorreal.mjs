// @ts-check
/* Fiel 1.5.3 isolada para a tela inteira do tutor (tutor-real-tela-inteira):
   mesmos boot, semente e fake determinístico do par G3
   (`capturar-153-b11f5.mjs`), com três cenários — `lado` (turno do lateral),
   `mesa` (um turno da conversa principal) e `desligado` (sem binário:
   LEARNING_DESK_OPENCODE vazio, HOME isolado e PATH sem opencode, para o
   estado "não está instalado" nascer nos dois motores). O despejo
   estrutural sai por CDP na MESMA execução do turno (ESTRUTURA_SAIDA),
   com blur antes — o clique programático não move o foco, e o porte
   desfoca igual na sonda combinada. A matéria sintética é
   "Estudo (B.1)", a mesma do virgem do porte.
   Uso: node scripts/capturar-153-tutorreal.mjs <lado|mesa|desligado> <claro|escuro> */
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';
import {extrairFonteDespejo} from './estrutural.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (cenario !== 'lado' && cenario !== 'mesa' && cenario !== 'desligado') {
  throw new Error(`uso: capturar-153-tutorreal.mjs <lado|mesa|desligado> <claro|escuro>; recebido ${cenario}`);
}
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const CASA = process.env.HOME || '';
const BASE = path.join(CASA, 'Library/Caches/summa-nativo/casca-tutorreal-prova');
const FONTE = path.join(CASA, 'Library/Caches/summa-nativo/casca-b11f5-prova/ref153');
const BINARIO = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-tutorreal-${cenario}-${tema}`);
const iso = criarBaseIsolada('capturar-153-tutorreal');
const FAKE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const CURSO_ID = 'curso-b1';
const CURSO_NOME = 'Estudo (B.1)';
const PERGUNTA = 'o que é limite?';
const MARCA_RESPOSTA = 'Limite de uma função';
const PATH_SEM_OPENCODE = '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin';
/* `started` travado dos dois lados (15/12/2026 12:00 BRT): o rótulo
   "Sessão de 15/12, <HORA>" sai igual nos dois motores; o comparador
   normaliza a hora, a data precisa coincidir. */
const STARTED_FIXO = 1797346800000;

if (!existsSync(BINARIO)) {
  throw new Error(`fonte 1.5.3 isolada ausente em ${FONTE} (symlink para f1-ref153-base/ref153)`);
}
if (cenario !== 'desligado' && !existsSync(FAKE)) throw new Error(`fake OpenCode ausente: ${FAKE}`);

/** @returns {void} */
function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  const pastaCurso = path.join(RUNTIME, 'curso-b1');
  mkdirSync(path.join(RUNTIME, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  mkdirSync(path.join(RUNTIME, 'home'), {recursive: true});
  mkdirSync(path.join(RUNTIME, 'tmp'), {recursive: true});
  const config = {
    vaultPath: RUNTIME,
    courses: [{
      id: CURSO_ID, name: CURSO_NOME, path: pastaCurso, folder: pastaCurso, workspaceId: CURSO_ID, kind: 'course',
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]},
    }],
    desk: {panels: {[CURSO_ID]: [{label: 'Enunciado', toggle: 'Formulário'}]}},
  };
  writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  const conversations = createRequire(path.join(FONTE, 'package.json'))('./src/agents/conversations.cjs');
  const sessao = conversations.createNativeConversation({runtime: RUNTIME, courseId: CURSO_ID, engine: 'opencode'});
  const desk = {
    courseId: CURSO_ID, session: sessao,
    courseStates: {[CURSO_ID]: {
      session: sessao, sessions: [{path: sessao}],
      study: {title: 'Lista de teste — limites', xopp: ''},
    }},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR',
    passivityNotice: true,
    chatWidth: 390,
    pdfSplit: 0.5,
    releaseNotesSeen: '1.5.3',
    bounds: {x: 40, y: 50, width: 1190, height: 763},
    pdfs: [],
  };
  writeFileSync(path.join(RUNTIME, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
  for (const arquivo of readdirSync(path.join(RUNTIME, 'conversations'))) {
    if (!arquivo.endsWith('.json')) continue;
    const caminhoArq = path.join(RUNTIME, 'conversations', arquivo);
    const registro = JSON.parse(readFileSync(caminhoArq, 'utf8'));
    registro.started = STARTED_FIXO;
    writeFileSync(caminhoArq, `${JSON.stringify(registro)}\n`);
  }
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

semearRuntime();
const desligado = cenario === 'desligado';
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_OPENCODE: desligado ? '' : FAKE,
  LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
  FAKE_OPENCODE_LOG: path.join(BASE, `fake153-tutorreal-${cenario}-${tema}.log`),
  LANG: 'pt_BR.UTF-8',
  LC_ALL: 'pt_BR.UTF-8',
  ...(desligado ? {PATH: PATH_SEM_OPENCODE} : {}),
});
const filho = lancarAppIsolado(iso, BINARIO, [FONTE, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
const despejoStdio = (pedaco) => { saidaDevtools += String(pedaco); };
filho.stderr.on('data', despejoStdio);
filho.stdout.on('data', despejoStdio);

async function derrubar() {
  await encerrarArvoreDoFilho(filho);
}

/** @param {ClienteCdp} cdp @returns {Promise<void>} */
async function despejarEstruturaSePedido(cdp) {
  const saida = process.env.ESTRUTURA_SAIDA;
  if (!saida) return;
  await cdp.avaliar(`document.activeElement?.blur?.()`).catch(() => null);
  /* Mesmo travamento da sonda do porte: conversas roladas ao fundo
     (o pouso automático difere por motor em fração de px). */
  await cdp.avaliar(`(() => {
    for (const seletor of ['#sidechat-messages', '#messages']) {
      const el = document.querySelector(seletor);
      if (el) el.scrollTop = el.scrollHeight;
    }
  })()`).catch(() => null);
  const fonteShim = readFileSync(path.join(RAIZ_PORT, 'casca-real', 'shim-boot.mjs'), 'utf8');
  const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
  if (!String(despejo?.locale || '').startsWith('pt')) {
    throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
  }
  writeFileSync(saida, `${JSON.stringify(despejo, null, 2)}\n`);
  console.log(`estrutura salva: ${saida} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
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
  await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes(${JSON.stringify(CURSO_NOME)})`, 45000).catch(() => null);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), CURSO_NOME);
  await cdp.esperar('boot da casca', `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Caderno'))`, 45000)
    .catch(async () => {
      const diag = await cdp.avaliar(`({
        href: location.href, titulo: document.title,
        texto: (document.body?.innerText || '').slice(0, 600),
      })`).catch((erro) => `avaliar falhou: ${erro.message}`);
      console.log(`diagnóstico sem boot: ${JSON.stringify(diag)}`);
      throw new Error('boot da 1.5.3 isolada não chegou à casca');
    });
  const novidades = await cdp.avaliar(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === 'Entendi' && x.offsetParent !== null);
    if (!b) return 'sem aviso';
    b.click();
    return 'clicou Entendi';
  })()`).catch((e) => `erro cdp: ${e.message}`);
  console.log(`aviso novidades: ${novidades}`);
  await new Promise((r) => setTimeout(r, 1200));

  if (cenario === 'lado') {
    const alternador = await cdp.avaliar(`(() => {
      const b = document.querySelector('#sidechat-toggle');
      if (!b) return 'sem alternador';
      b.click();
      return 'clicou alternador';
    })()`);
    console.log(`lateral: ${alternador}`);
    await cdp.esperar('caixa do lateral', `!!document.querySelector('#sidechat-prompt')`, 30000);
    const envio = await cdp.avaliar(`(() => {
      const caixa = document.querySelector('#sidechat-prompt');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(caixa, ${JSON.stringify(PERGUNTA)});
      caixa.dispatchEvent(new Event('input', {bubbles: true}));
      document.querySelector('#sidechat-send')?.click();
      return 'enviou';
    })()`);
    console.log(`envio lateral: ${envio}`);
    const liquidou = await cdp.esperar('turno do lateral liquidado', `(() => {
      const msgs = document.querySelectorAll('#sidechat-messages .sidechat-msg');
      const stop = document.querySelector('#sidechat-stop');
      const ocupado = stop && !stop.hidden && stop.offsetParent !== null;
      return msgs.length >= 2 && !ocupado;
    })()`, 45000).then(() => 'sim').catch(() => 'não em 45 s');
    console.log(`turno do lateral liquidou: ${liquidou}`);
    await new Promise((r) => setTimeout(r, 1500));
  } else if (cenario === 'mesa') {
    /* Como na passividade do b11f5: o clique antes de o tutor ligar é
       ignorado em silêncio e o texto fica na caixa (medido); esperar o
       botão valer, enviar e repetir enquanto a caixa não esvaziar. */
    await new Promise((r) => setTimeout(r, 4000));
    await cdp.avaliar(`(() => {
      const campoTitulo = document.querySelector('#exercise-title');
      if (!campoTitulo) return 'sem #exercise-title';
      campoTitulo.value = 'Lista de teste — limites';
      campoTitulo.dispatchEvent(new Event('input', {bubbles: true}));
      campoTitulo.dispatchEvent(new Event('change', {bubbles: true}));
      return 'título preenchido';
    })()`).catch(() => null);
    const marca = `document.body.innerText.includes(${JSON.stringify(MARCA_RESPOSTA)}) || document.body.innerText.includes('Resposta do OpenCode falso')`;
    let liquidou = 'não';
    for (let tentativa = 0; tentativa < 4 && liquidou === 'não'; tentativa += 1) {
      await cdp.esperar(`enviar valendo (tentativa ${tentativa + 1})`,
        `(() => { const b = document.querySelector('#send'); return b && !b.disabled; })()`, 20000)
        .catch(() => console.log(`enviar ainda ocupado (tentativa ${tentativa + 1}); seguindo`));
      const envio = await cdp.avaliar(`(() => {
        const campo = document.querySelector('.composer-field') || document.querySelector('#composer-field');
        if (!campo) return 'sem composer';
        campo.focus();
        document.execCommand('selectAll', false, null);
        document.execCommand('insertText', false, ${JSON.stringify(PERGUNTA)});
        const btn = document.querySelector('#send');
        if (btn) { btn.click(); return 'clicou #send'; }
        campo.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
        return 'Enter no composer';
      })()`);
      console.log(`envio mesa (tentativa ${tentativa + 1}): ${envio}`);
      liquidou = await cdp.esperar(`resposta da mesa (tentativa ${tentativa + 1})`, marca, 25000)
        .then(() => 'sim').catch(() => 'não');
    }
    console.log(`resposta da mesa liquidou: ${liquidou}`);
    await new Promise((r) => setTimeout(r, 1500));
  } else {
    const estado = await cdp.esperar('estado desligado visível',
      `document.body.innerText.includes('O tutor está desligado')`, 30000)
      .then(() => 'sim').catch(() => 'não em 30 s');
    console.log(`convite de desligado visível: ${estado}`);
    await new Promise((r) => setTimeout(r, 2500));
  }
  await despejarEstruturaSePedido(cdp);
  const destinoPng = process.env.TUTORREAL_PNG || path.join(BASE, `153-tutorreal-${cenario}-${tema}.png`);
  await capturarJanela(filho.pid, destinoPng);
  console.log(`runtime fiel: ${RUNTIME}`);
} finally {
  await derrubar();
}
