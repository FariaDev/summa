// @ts-check
/* Fiel 1.5.3 isolada para a mesa do tutor (fatia tutor-mesa-correcao):
   um turno da conversa principal com o fake determinístico e a
   resposta travada de `capturas-tutor-mesa-correcao/resposta-markdown.md`,
   despejo estrutural por CDP na mesma execução e sonda de fatos do
   rodapé (hora/copiar/latest no DOM vivo — o despejo filtra
   opacity:0). Travamento por env TUTORMESA_TRAVADO: `0` = gesto da
   fatia anterior (blur + rolagem ao fundo); `1` = + bolha do usuário
   na vista (render real como não-última), volta ao fundo e mouse
   estacionado sobre a resposta (hover revela hora/copiar após os
   120 ms de transition — o foco programático não revela no WKWebView). Depois do despejo, clique real de mouse no copiar e
   leitura do clipboard com pbpaste (sentinela prévia prova a troca).
   Uso: TUTORMESA_TRAVADO=0|1 ESTRUTURA_SAIDA=... PROBE_SAIDA=...
   TUTORMESA_PNG=... MEDICAO_SAIDA=... node scripts/capturar-153-tutormesa.mjs <claro|escuro> */
import {execFile, spawn} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';
import {extrairFonteDespejo, extrairFonteMedicaoPreMono} from './estrutural.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const travado = process.env.TUTORMESA_TRAVADO !== '0';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const CASA = process.env.HOME || '';
const BASE = path.join(CASA, 'Library/Caches/summa-nativo/casca-tutormesa-prova');
const FONTE = process.env.SUMMA_TUTORMESA_FONTE || path.join(CASA, 'Library/Caches/summa-nativo/casca-b11f5-prova/ref153');
const BINARIO = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-mesa-${tema}-${travado ? 'travado' : 'antes'}`);
const iso = criarBaseIsolada('capturar-153-tutormesa');
const FAKE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const RESPOSTA = readFileSync(path.join(RAIZ_PORT, 'capturas-tutor-mesa-correcao', 'resposta-markdown.md'), 'utf8');
const CURSO_ID = 'curso-b1';
const CURSO_NOME = 'Estudo (B.1)';
const PERGUNTA = 'o que é limite?';
const MARCA_RESPOSTA = 'Limite de uma função';
const STARTED_FIXO = 1797346800000;
const SENTINELA = 'sentinela-tutormesa-correcao';

if (!existsSync(BINARIO)) {
  throw new Error(`fonte 1.5.3 isolada ausente em ${FONTE} (symlink para f1-ref153-base/ref153)`);
}
if (!existsSync(FAKE)) throw new Error(`fake OpenCode ausente: ${FAKE}`);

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
      id: CURSO_ID, name: CURSO_NOME, path: pastaCurso, folder: pastaCurso,
      workspaceId: CURSO_ID, kind: 'course',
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

/** Expressão dos fatos do rodapé (espelho da sonda do porte). */
const EXPRESSAO_FATOS = `(() => {
  const respostas = [...document.querySelectorAll('#messages .message:not(.user)')];
  const ultima = respostas.at(-1) || null;
  const hora = ultima?.querySelector('.message-time') || null;
  const copiar = ultima?.querySelector('.msg-copy') || null;
  const bolha = document.querySelector('#messages .message.user');
  const caixa = document.querySelector('#messages');
  const rBolha = bolha?.getBoundingClientRect();
  const rCopiar = copiar?.getBoundingClientRect();
  return {
    horaExiste: !!hora, horaTexto: hora?.textContent || '',
    copiarExiste: !!copiar, copiarAria: copiar?.getAttribute('aria-label') || '',
    guardarExiste: !!ultima?.querySelector('.msg-review'),
    latest: !!ultima?.hasAttribute('data-latest-answer'),
    tempo: Number(ultima?._time) || 0,
    horaOpacidade: hora ? getComputedStyle(hora).opacity : null,
    copiarOpacidade: copiar ? getComputedStyle(copiar).opacity : null,
    bolhaH: rBolha ? Math.round(rBolha.height) : -1,
    bolhaOffsetH: bolha?.offsetHeight ?? -1,
    scrollTop: caixa ? Math.round(caixa.scrollTop) : -1,
    scrollHeight: caixa?.scrollHeight ?? -1,
    clientH: caixa?.clientHeight ?? -1,
    copiarCentro: rCopiar ? [Math.round(rCopiar.x + rCopiar.width / 2), Math.round(rCopiar.y + rCopiar.height / 2)] : null,
    copiarClasse: copiar?.className || '', copiarTexto: (copiar?.textContent || '').trim(),
  };
})()`;

semearRuntime();
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_OPENCODE: FAKE,
  LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
  FAKE_OPENCODE_LOG: path.join(BASE, `fake153-tutormesa-${tema}.log`),
  FAKE_OPENCODE_REPLY: RESPOSTA,
  LANG: 'pt_BR.UTF-8',
  LC_ALL: 'pt_BR.UTF-8',
});
const filho = lancarAppIsolado(iso, BINARIO, [FONTE, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
const despejoStdio = (pedaco) => { saidaDevtools += String(pedaco); };
filho.stderr.on('data', despejoStdio);
filho.stdout.on('data', despejoStdio);

/** @type {Array<Record<string, unknown>>} */
const fatos = [];

async function derrubar() {
  await encerrarArvoreDoFilho(filho);
}

/** @param {ClienteCdp} cdp @param {string} rotulo */
async function registrarFatos(cdp, rotulo) {
  const limpos = await cdp.avaliar(EXPRESSAO_FATOS);
  fatos.push({rotulo, ...(limpos || {})});
  console.log(`fatos ${rotulo}: ${JSON.stringify(limpos)}`);
}

/** @param {ClienteCdp} cdp despeja a estrutura (com o travamento do env) */
async function despejarEstruturaSePedido(cdp) {
  const saida = process.env.ESTRUTURA_SAIDA;
  if (!saida) return;
  if (!travado) {
    await cdp.avaliar(`document.activeElement?.blur?.()`).catch(() => null);
    await cdp.avaliar(`document.querySelector('#messages')?.scrollTo(0, 1e9)`).catch(() => null);
  }
  const fonteShim = readFileSync(path.join(RAIZ_PORT, 'casca-real', 'shim-boot.mjs'), 'utf8');
  const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
  if (!String(despejo?.locale || '').startsWith('pt')) {
    throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
  }
  mkdirSync(path.dirname(saida), {recursive: true});
  writeFileSync(saida, `${JSON.stringify(despejo, null, 2)}\n`);
  console.log(`estrutura salva: ${saida} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
}

/** @param {ClienteCdp} cdp medição do bloco pre/código/KaTeX no mesmo estado do despejo */
async function medirPreMonoSePedido(cdp) {
  const saida = process.env.MEDICAO_SAIDA;
  if (!saida) return;
  const fonteShim = readFileSync(path.join(RAIZ_PORT, 'casca-real', 'shim-boot.mjs'), 'utf8');
  const fonteMedicao = extrairFonteMedicaoPreMono(fonteShim);
  const metricas = await cdp.avaliar(`(${fonteMedicao})()`);
  mkdirSync(path.dirname(saida), {recursive: true});
  writeFileSync(saida, `${JSON.stringify(metricas, null, 2)}\n`);
  console.log(`medicao pré-mono salva: ${saida}`);
}

/** @param {ClienteCdp} cdp gestos do travamento completo (TUTORMESA_TRAVADO=1) */
async function travarMesa(cdp) {
  await cdp.avaliar(`document.querySelector('#messages .message.user')?.scrollIntoView({block: 'start'})`);
  await new Promise((r) => setTimeout(r, 800));
  await registrarFatos(cdp, 'bolhaNaVista');
  await cdp.avaliar(`document.querySelector('#messages')?.scrollTo(0, 1e9)`);
  await new Promise((r) => setTimeout(r, 500));
  /* Hover real via CDP (mesmo gesto do porte: mouse estacionado
     sobre a resposta revela hora/copiar por :hover nos dois motores;
     o foco programático não revela no WKWebView — medido). */
  const centro = await cdp.avaliar(`(() => {
    const respostas = [...document.querySelectorAll('#messages .message:not(.user)')];
    const r = respostas.at(-1)?.getBoundingClientRect();
    return r ? [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] : null;
  })()`);
  if (centro) {
    await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: centro[0], y: centro[1]});
  }
  await new Promise((r) => setTimeout(r, 500));
  await registrarFatos(cdp, 'travado');
}

/** @param {ClienteCdp} cdp clique real no copiar + leitura do clipboard */
async function sondarCopia(cdp) {
  const antes = await cdp.avaliar(EXPRESSAO_FATOS);
  const centro = antes?.copiarCentro;
  if (!centro) {
    fatos.push({rotulo: 'copia', copiarClicado: false, motivo: 'sem-centro'});
    return;
  }
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: centro[0], y: centro[1]});
  /* Sem hover o botão tem pointer-events:none; o mouseMoved liga o
     hover e a transition de 120 ms precisa assentar antes do press. */
  await new Promise((r) => setTimeout(r, 300));
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mousePressed', x: centro[0], y: centro[1], button: 'left', clickCount: 1});
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseReleased', x: centro[0], y: centro[1], button: 'left', clickCount: 1});
  await new Promise((r) => setTimeout(r, 700));
  const depois = await cdp.avaliar(EXPRESSAO_FATOS);
  let pbpaste = '';
  try {
    pbpaste = String((await execFileP('pbpaste', [])).stdout);
  } catch { /* pbpaste indisponível */ }
  fatos.push({
    rotulo: 'copia', copiarClicado: true,
    botaoClasse: depois?.copiarClasse || '', botaoTexto: depois?.copiarTexto || '',
    pbpasteEhSentinela: pbpaste === SENTINELA,
    pbpastePrefixo: pbpaste.slice(0, 40), pbpasteLen: pbpaste.length,
  });
  console.log(`copia: classe=${depois?.copiarClasse} texto=${JSON.stringify(depois?.copiarTexto)} pbpasteLen=${pbpaste.length} sentinela=${pbpaste === SENTINELA}`);
}

/** Sentinela no clipboard via spawn+stdin (execFile com `input` trava
 *  no pbcopy — medido: o filho nunca sai sem timeout). */
async function escreverSentinela() {
  await new Promise((resolve) => {
    const filho = spawn('pbcopy', [], {stdio: ['pipe', 'ignore', 'ignore']});
    const limite = setTimeout(() => { filho.kill('SIGKILL'); resolve(); }, 5000);
    filho.on('close', () => { clearTimeout(limite); resolve(); });
    filho.on('error', () => { clearTimeout(limite); resolve(); });
    filho.stdin.end(SENTINELA);
  }).catch(() => null);
}

try {
  await escreverSentinela();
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

  await new Promise((r) => setTimeout(r, 4000));
  await cdp.avaliar(`(() => {
    const campoTitulo = document.querySelector('#exercise-title');
    if (!campoTitulo) return 'sem #exercise-title';
    campoTitulo.value = 'Lista de teste — limites';
    campoTitulo.dispatchEvent(new Event('input', {bubbles: true}));
    campoTitulo.dispatchEvent(new Event('change', {bubbles: true}));
    return 'título preenchido';
  })()`).catch(() => null);
  const marca = `document.body.innerText.includes(${JSON.stringify(MARCA_RESPOSTA)})`;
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
  await registrarFatos(cdp, 'aposTurno');
  if (travado) await travarMesa(cdp);
  await despejarEstruturaSePedido(cdp);
  await medirPreMonoSePedido(cdp);
  await sondarCopia(cdp);
  const destinoPng = process.env.TUTORMESA_PNG || path.join(BASE, `153-tutormesa-${tema}.png`);
  mkdirSync(path.dirname(destinoPng), {recursive: true});
  await capturarJanela(filho.pid, destinoPng);
  const probeSaida = process.env.PROBE_SAIDA;
  if (probeSaida) {
    mkdirSync(path.dirname(probeSaida), {recursive: true});
    writeFileSync(probeSaida, `${JSON.stringify({lado: 'fiel', tema, travado, fatos}, null, 2)}\n`);
    console.log(`probe salva: ${probeSaida}`);
  }
  console.log(`runtime fiel: ${RUNTIME}`);
} finally {
  await derrubar();
}
