// @ts-check
/* Captura da tela de Configurações da Summa 1.5.3 isolada (Etapa B.6):
   cópia do `Summa.app` 1.5.3 em cache isolado, HOME/`TMPDIR`/
   `LEARNING_DESK_RUNTIME` próprios, runtime semeado (config + desk com
   tema/idioma pela semente), CDP para fechar o modal de novidades,
   disparar ⌘, (o atalho real do renderer) e fotografar a janela.
   Uso: node scripts/capturar-153-b6.mjs <claro|escuro> <pt|en> <destino.png> [textoDaSecao] */
import {spawn, execFile, execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {montarRuntimeEstudoB1} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';
import {expandirDespejo, extrairFonteDespejo} from './estrutural.mjs';

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const idioma = process.argv[3] === 'en' ? 'en' : 'pt';
const destino = process.argv[4];
const secaoTexto = process.argv[5] || '';
if (!destino) throw new Error('uso: capturar-153-b6.mjs <claro|escuro> <pt|en> <destino.png> [textoDaSecao]');

const BASE = process.env.B6_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b6-prova');
/* Varredura: fiel rodada do fonte ref153 (Electron próprio, como
   capturar-153-b7), não da cópia Summa153.app que não existe mais. */
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-b6-${tema}-${idioma}`);
const iso = criarBaseIsolada('capturar-153-b6');
const PDF_ORIGEM = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b2-prova/sintetico-1000.pdf');
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));

if (!existsSync(BINARIO)) throw new Error(`Electron da fiel 1.5.3 não achado em ${BINARIO} (ref153 sem node_modules? instale antes)`);

const criarSessao = (opcoes) => createRequire(path.join(REF_DESK, 'package.json'))('./src/agents/conversations.cjs')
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

  /** @param {string} expressao @returns {Promise<any>} */
  async avaliar(expressao) {
    const resultado = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
    if (resultado?.exceptionDetails) {
      throw new Error(`CDP avaliar falhou: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    }
    return resultado?.result?.value;
  }

  /**
   * @param {string} nome @param {string} expressao @param {number} timeoutMs
   * @returns {Promise<any>}
   */
  async esperar(nome, expressao, timeoutMs = 45000) {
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

/** @param {number} pid @returns {Promise<string>} */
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

/**
 * @param {number} pid @param {string} destinoPng @returns {Promise<void>}
 */
function capturarJanela(pid, destinoPng) {
  return idDaJanela(pid).then(async (wid) => {
    /* Foco no ato da foto (G4 cromo): ativar DEPOIS de resolver a
       janela, para a compilação do swift não abrir brecha de foco.
       G4_FOCO=inativo ativa o Finder em vez do alvo (medição de
       cromo: a mesma janela sem foco, na mesma sessão). */
    let pidFoco = pid;
    if (process.env.G4_FOCO === 'inativo') {
      try {
        pidFoco = Number(String(execFileSync('pgrep', ['-x', 'Finder'], {encoding: 'utf8'})).trim().split(/\s+/)[0]) || pid;
      } catch { /* Finder não achado: fica o alvo */ }
    }
    await new Promise((resolve) => {
      execFile('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pidFoco)], () => resolve(undefined));
    });
    return new Promise((resolve, reject) => {
      execFile('screencapture', ['-x', '-o', '-l', wid, destinoPng], (erro) => (erro ? reject(erro) : resolve(undefined)));
    });
  });
}

montarRuntimeEstudoB1({raiz: RUNTIME, tema, idioma, pdfOrigem: PDF_ORIGEM, criarSessao});
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  /* Estado travado da varredura: com LANG do shell (C.UTF-8) o
     navigator da fiel sai en-US; o par só vale com locale pt-BR. */
  ...(idioma === 'pt' ? {LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8'} : {}),
});
const filho = lancarAppIsolado(iso, BINARIO, [REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0',
  ...(idioma === 'pt' ? ['--lang=pt-BR'] : [])], {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
filho.stderr.on('data', (pedaco) => { saidaDevtools += String(pedaco); });

async function derrubar() {
  await encerrarArvoreDoFilho(filho);
}

try {
  const wsDevtools = await new Promise((resolve, reject) => {
    /* 180 s (comparador-erro-raio, 14/12): com a máquina disputada o boot
       da fiel do volume externo passou de 100 s até anunciar a porta
       (medido em sonda manual isolada); 45 s recusava par válido. */
    const limite = Date.now() + 180000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(saidaDevtools);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (Date.now() > limite) { clearInterval(sondar); reject(new Error(`CDP: DevTools não anunciou a porta; stderr: ${saidaDevtools.slice(-400)}`)); }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');

  /** @returns {Promise<any[]>} */
  async function listarAlvos() {
    const resposta = await fetch(`${baseHttp}/json/list`);
    return resposta.json();
  }

  const alvoPrincipal = await (async () => {
    /* 180 s: mesma contenção de disco do poll da porta (comparador-erro-raio). */
    const limite = Date.now() + 180000;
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
  await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes('Estudo (B.1)')`, 180000).catch(() => null);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Estudo (B.1)');

  await cdp.esperar('casca pronta com o diálogo de configurações',
    `(() => !!document.querySelector('#settings-dialog'))()`, 180000);
  console.log(`título: ${await cdp.avaliar(`document.title`)}`);
  console.log(`texto da casca: ${(await cdp.avaliar(`document.body.innerText.slice(0, 160)`).catch(() => '')).replace(/\n/g, ' | ')}`);

  await cdp.avaliar(`(() => {
    const botoes = [...document.querySelectorAll('button')];
    const entendi = botoes.find((el) => (el.textContent || '').trim() === 'Entendi');
    if (entendi) entendi.click();
    return !!entendi;
  })()`).catch(() => false);
  await new Promise((r) => setTimeout(r, 1200));

  if (!filho.pid) throw new Error('processo do Electron sem pid');
  // ⌘, real (HID) — o acelerador de menu do Electron não responde ao
  // Input.dispatchKeyEvent do CDP; gestos.swift posta o gesto de verdade.
  await new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(filho.pid), 'cmd', '43', 'wait', '1500'], (erro, saida, stderr) => {
      if (erro) reject(new Error(`gestos cmd falhou: ${stderr}`));
      else resolve(saida);
    });
  });
  const abertoPorTecla = await cdp.avaliar(`document.querySelector('#settings-dialog')?.open === true`).catch(() => false);
  console.log(`settings-dialog aberto após ⌘, real: ${abertoPorTecla}`);
  if (!abertoPorTecla) {
    await cdp.avaliar(`document.dispatchEvent(new KeyboardEvent('keydown', {key: ',', metaKey: true, bubbles: true, cancelable: true}))`).catch(() => {});
    await new Promise((r) => setTimeout(r, 1500));
  }
  await cdp.esperar('diálogo de configurações aberto',
    `(() => document.querySelector('#settings-dialog')?.open === true)()`, 15000);
  console.log('settings-dialog aberto com ⌘,');
  await new Promise((r) => setTimeout(r, 1800));

  if (secaoTexto) {
    const clicou = await cdp.avaliar(`(() => {
      const alvos = [...document.querySelectorAll('#settings-dialog button, #settings-dialog [role="tab"]')];
      const alvo = alvos.find((el) => (el.textContent || '').trim().includes(${JSON.stringify(secaoTexto)}));
      if (!alvo) return false;
      alvo.click();
      return true;
    })()`);
    console.log(`seção "${secaoTexto}" clicada: ${clicou}`);
    await new Promise((r) => setTimeout(r, 1200));
    /* Foco travado (G4): o clique via CDP deixa o botão da seção com
       :focus-visible no Chromium (anel visível que o WebKit não pinta
       para clique de mouse); devolver o foco à busca, como no porte
       clicado por gestos, para a foto não ganhar um anel de harness. */
    await cdp.avaliar(`document.querySelector('#settings-dialog .settings-search input')?.focus()`).catch(() => false);
  }

  /* Despejo estrutural opt-in (varredura): mesma fonte do porte, via
     CDP; com idioma pt a asserção de locale falha o par se não for pt. */
  if (process.env.ESTRUTURA_SAIDA) {
    const fonteShim = readFileSync(path.join(RAIZ_SCRIPTS, '..', 'casca-real', 'shim-boot.mjs'), 'utf8');
    const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
    /* Trava de estado: locale ≠ pt-BR reprova o par (exit ≠ 0), mesmo
       com a UI em português pela semente — sem locale travado não há
       veredito (revisão das 02:05). */
    if (idioma === 'pt' && !String(despejo?.locale || '').startsWith('pt')) {
      throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
    }
    const textos = expandirDespejo(despejo).linhas.map((l) => String(l.texto || '')).join('\n');
    if (idioma === 'pt' && !textos.includes('Configurações')) {
      throw new Error(`UI da fiel não está em pt-BR (locale do motor: ${JSON.stringify(despejo?.locale)}; esperado: texto "Configurações" no despejo)`);
    }
    writeFileSync(process.env.ESTRUTURA_SAIDA, `${JSON.stringify(despejo, null, 2)}\n`);
    console.log(`estrutura salva: ${process.env.ESTRUTURA_SAIDA} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
  }

  if (!filho.pid) throw new Error('processo do Electron sem pid');
  await capturarJanela(filho.pid, destino);
  console.log(`captura salva: ${destino} (tema ${tema}, idioma ${idioma})`);
} finally {
  await derrubar();
}
