// @ts-check
/* Capturas da Summa 1.5.3 isolada para a B.11 fatia 5 (pares 1:1 com o
   porte): fonte 1.5.3 copiada por ditto para o cache de prova e rodada pelo
   Electron do próprio pacote (a Summa.app instalada é 1.5.2 e nunca é
   executada), HOME/TMPDIR/`LEARNING_DESK_RUNTIME` próprios e o MESMO fake
   OpenCode determinístico das fatias B.3/B.8 via `LEARNING_DESK_OPENCODE`.
   Ações por CDP sobre os botões reais: alternador do lateral, envio, soltar;
   na passividade, quatro envios curtos na conversa principal.
   Preparar a fonte uma vez (ditto + npm ci + electron install.js), depois:
   Uso: node scripts/capturar-153-b11f5.mjs <lado|detach|passividade> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirAntesDoGesto, executarModoSeco, gravarEstadoPosGestoLado} from './estado-par-captura.mjs';
import {OPCOES_SIDECHAT_LATERAL} from './par-telas/sidechat-apoio.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';
import {extrairFonteDespejo} from './estrutural.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (cenario !== 'lado' && cenario !== 'detach' && cenario !== 'passividade') {
  throw new Error(`uso: capturar-153-b11f5.mjs <lado|detach|passividade> <claro|escuro>; recebido ${cenario}`);
}
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const CASA = process.env.HOME || '';
const BASE = path.join(CASA, 'Library/Caches/summa-nativo/casca-b11f5-prova');
const FONTE = path.join(BASE, 'ref153');
const BINARIO = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-b11f5-${tema}`);
const FAKE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const CURSO_ID = 'curso-b1';
const CURSO_NOME = 'Cálculo ILucas';
const CAMINHO_ESTADO = path.join(BASE, `estado-${cenario}-${tema}.json`);
let estadoMontado = null;
let conferenciaAntes = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  /* Semente alinhada às telas de Sidechat/passividade (`OPCOES_*` de
     sidechat-apoio.mjs): estudoStats iniciado-congelado, semRevisao, estudo/
     sidechat/lateral e bounds 1190×763. */
  return {
    ...OPCOES_SIDECHAT_LATERAL,
    instanteMs,
    cursoId: CURSO_ID, nomeCurso: CURSO_NOME, opencodePath: FAKE,
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'capturar-153-b11f5', estado: 'mesa-limpa', lado: 'fiel', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada('capturar-153-b11f5');

if (!existsSync(BINARIO)) {
  throw new Error(`fonte 1.5.3 isolada ausente em ${FONTE} (ditto de /tmp/summa-nativo-ref/desk + npm ci + electron install.js)`);
}
if (!existsSync(FAKE)) throw new Error(`fake OpenCode ausente: ${FAKE}`);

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
  console.log(`estado travado B11f5: hash=${estadoMontado.hash}`);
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

/** @param {string} destinoPng */
async function capturarTela(destinoPng) {
  await execFileP('screencapture', ['-x', '-o', destinoPng]);
  console.log(`captura salva: ${destinoPng} (tema ${tema}, tela)`);
}

semearRuntime();
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_OPENCODE: FAKE,
  LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
  FAKE_OPENCODE_LOG: path.join(BASE, `fake153-b11f5-${tema}.log`),
  /* Varredura G3 (como no b6): sob LANG=C o navigator da fiel sai
     en-US e o despejo é recusado — locale travado pt-BR no spawn. */
  LANG: 'pt_BR.UTF-8',
  LC_ALL: 'pt_BR.UTF-8',
});
const filho = lancarAppIsolado(iso, BINARIO, [FONTE, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR', '-AppleShowScrollBars', 'WhenScrolling'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
const despejo = (pedaco) => { saidaDevtools += String(pedaco); };
filho.stderr.on('data', despejo);
filho.stdout.on('data', despejo);

async function derrubar() {
  await encerrarArvoreDoFilho(filho);
}

/* Despejo estrutural opt-in da varredura G3 (análogo ao b6): mesma
   fonte do porte, via CDP, depois do turno liquidado e antes da foto;
   locale ≠ pt-BR recusa o despejo com erro (exit ≠ 0). */
/** @param {ClienteCdp} cdp @returns {Promise<void>} */
async function despejarEstruturaSePedido(cdp) {
  const saida = process.env.ESTRUTURA_SAIDA;
  if (!saida) return;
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
      await capturarJanela(filho.pid, path.join(BASE, `153-b11f5-diagnostico-${tema}.png`)).catch(() => null);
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

  if (cenario === 'passividade') {
    /* Oito envios para o limite de 4: no núcleo fiel o aviso sai na
       sequência maior que o limite (medido também no porte), e a sessão
       ativa pode trocar no arranque, repartindo as viradas. Esperar o
       botão de enviar valer antes de cada envio. */
    await new Promise((r) => setTimeout(r, 4000));
    /* A "questão ativa" do tracker fiel é o valor do campo #exercise-title
       (studySnapshot lê o input); sem título preenchido o contexto zera a
       sequência e o aviso nunca sai. */
    const titulo = await cdp.avaliar(`(() => {
      const campo = document.querySelector('#exercise-title');
      if (!campo) return 'sem #exercise-title';
      campo.value = 'Lista de teste — limites';
      campo.dispatchEvent(new Event('input', {bubbles: true}));
      campo.dispatchEvent(new Event('change', {bubbles: true}));
      return 'título preenchido';
    })()`);
    console.log(`título da questão: ${titulo}`);
    for (let vez = 0; vez < 12; vez += 1) {
      await cdp.esperar(`enviar valendo no envio ${vez + 1}`,
        `(() => { const b = document.querySelector('#send'); return b && !b.disabled; })()`, 20000)
        .catch(() => console.log(`enviar ainda ocupado no envio ${vez + 1}; seguindo`));
      /* Contar respostas já pintadas: a sequência fiel só avança com
         turno liquidado, e enviar com turno em voo aborta o anterior. */
      const respostasAntes = await cdp.avaliar(
        `(document.body.textContent.match(/Resposta do OpenCode falso/g) || []).length`,
      ).catch(() => 0);
      const envio = await cdp.avaliar(`(() => {
        const campo = document.querySelector('.composer-field');
        if (!campo) return 'sem composer';
        campo.focus();
        document.execCommand('selectAll', false, null);
        document.execCommand('insertText', false, 'e agora?');
        const btn = document.querySelector('#send');
        if (btn) { btn.click(); return 'clicou #send'; }
        campo.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
        return 'Enter no composer';
      })()`);
      console.log(`envio ${vez + 1}: ${envio}`);
      /* liquidação: uma resposta nova do fake pintou na conversa */
      await cdp.esperar(`liquidação do envio ${vez + 1}`,
        `(document.body.textContent.match(/Resposta do OpenCode falso/g) || []).length > ${respostasAntes}`, 30000)
        .catch(async () => {
          console.log(`sem resposta nova no envio ${vez + 1}; seguindo`);
        });
      await new Promise((r) => setTimeout(r, 600));
    }
    /* O aviso mora no nó do contexto: abrir a linha "Vai junto" (clique
       real) para ele aparecer pintado; se um aviso de prova estiver na
       frente (prioridade maior), dispensá-lo pelo botão real. */
    await cdp.avaliar(`document.querySelector('#context-line')?.click()`);
    await new Promise((r) => setTimeout(r, 700));
    const frasePassividade = `document.body.innerText.includes('As 4 últimas respostas vieram sem tentativa sua.')`;
    for (let vez = 0; vez < 3; vez += 1) {
      const jaApareceu = await cdp.avaliar(frasePassividade).catch(() => false);
      if (jaApareceu) break;
      const dispensou = await cdp.avaliar(`(() => {
        const b = [...document.querySelectorAll('#context-notice button')]
          .find((x) => x.textContent.trim() === 'Dispensar');
        if (!b) return false;
        b.click(); return true;
      })()`);
      if (!dispensou) break;
      await new Promise((r) => setTimeout(r, 700));
    }
    const aviso = await cdp.esperar('aviso de passividade', frasePassividade, 30000)
      .then(() => 'apareceu')
      .catch(() => 'NÃO apareceu em 30 s');
    console.log(`aviso de passividade: ${aviso}`);
    await new Promise((r) => setTimeout(r, 1200));
    await despejarEstruturaSePedido(cdp);
    await capturarJanela(filho.pid, path.join(BASE, `153-b11f5-passividade-${tema}.png`));
  } else {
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
    await despejarEstruturaSePedido(cdp);
    if (cenario === 'detach') {
      const soltar = await cdp.avaliar(`(() => {
        const b = document.querySelector('#sidechat-detach');
        if (!b) return 'sem botão soltar';
        b.click();
        return 'clicou soltar';
      })()`);
      console.log(`detach: ${soltar}`);
      await new Promise((r) => setTimeout(r, 2500));
      await capturarTela(path.join(BASE, `153-b11f5-detach-tela-${tema}.png`));
    }
    await capturarJanela(filho.pid, path.join(BASE, `153-b11f5-lateral-${tema}.png`));
  }
  gravarEstadoPosGestoLado({
    estado: 'mesa-limpa', lado: 'fiel', raiz: RUNTIME, hashSemente: estadoMontado.hash,
    roteiro: `b11f5/${cenario}`, antes: conferenciaAntes, caminhoPar: CAMINHO_ESTADO,
  });
} finally {
  await derrubar();
}
