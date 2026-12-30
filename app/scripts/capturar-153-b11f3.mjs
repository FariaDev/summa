// @ts-check
/* Capturas da Summa 1.5.3 isolada para a B.11 fatia 3 (pares 1:1 com o
   porte): fonte 1.5.3 copiada para o cache de prova e rodada pelo Electron
   do próprio pacote (a Summa.app instalada é 1.5.2 e nunca é executada),
   HOME/TMPDIR/`LEARNING_DESK_RUNTIME` próprios, MESMA semente da fila do dia
   (scripts/semente-estado-travado.mjs) e a pasta livros/ que o porte montou na
   importação real (mesmos bytes, mesmo índice, mesma capa).
   Uso: node scripts/capturar-153-b11f3.mjs <caderno|estante> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirAntesDoGesto, executarModoSeco, gravarEstadoLado, gravarEstadoPosGestoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';
import {extrairFonteDespejo} from './estrutural.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (cenario !== 'caderno' && cenario !== 'estante') {
  throw new Error(`uso: capturar-153-b11f3.mjs <caderno|estante> <claro|escuro>; recebido ${cenario}`);
}
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
/* B11F3_BASE/SUMMA153_REF_DESK: bases externas (varredura G1 roda sob
   um disco externo  e lê a fiel de f1-ref153-base). */
const BASE = process.env.B11F3_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f3-prova');
const FONTE = process.env.SUMMA153_REF_DESK || path.join(BASE, 'ref153');
const FAKE_OPENCODE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_SCRIPTS, '..', 'testes-fakes', 'fake-opencode.mjs');
const BINARIO = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-b11f3-${tema}`);
const LIVROS_PORTE = path.join(BASE, 'casca-claro/livros');
const CURSO_ID = 'curso-b1';
const CURSO_NOME = 'Cálculo ILucas';
const PAPEL_PAR = cenario === 'estante' ? 'importar' : 'caderno';
const CAMINHO_ESTADO = path.join(BASE, `estado-b7a-${PAPEL_PAR}-${tema}.json`);
let estadoMontado = null;
let conferenciaAntes = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  return {
    instanteMs,
    nomeCurso: CURSO_NOME, pastaCurso: 'curso-b11f3', vaultPath: raiz,
    fixture: {livros: LIVROS_PORTE},
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'capturar-153-b11f3', estado: 'revisao-b7a', lado: 'fiel', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada('capturar-153-b11f3');

if (!existsSync(BINARIO)) {
  throw new Error(`fonte 1.5.3 isolada ausente em ${FONTE} (cp -R de /tmp/summa-nativo-ref/desk + npm ci + electron install.js)`);
}
if (!existsSync(path.join(LIVROS_PORTE, 'a506f3df923b353771836190c32450cdde3b63f2e034c3038c5a1a920bd80fd2/indice.json'))) {
  throw new Error(`livros do porte ausentes em ${LIVROS_PORTE}; rode provar-tauri-b11f3.mjs importar claro antes`);
}

function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  mkdirSync(path.join(RUNTIME, 'home'), {recursive: true});
  mkdirSync(path.join(RUNTIME, 'tmp'), {recursive: true});
  estadoMontado = montarEstadoTravado('revisao-b7a', {
    ...opcoesEstadoTravado(RUNTIME, tema), lado: 'fiel', raiz: RUNTIME, tema,
  });
  conferenciaAntes = conferirAntesDoGesto({
    estado: 'revisao-b7a', lado: 'fiel', raiz: RUNTIME, hashSemente: estadoMontado.hash,
  });
  console.log(`estado travado B7a: hash=${estadoMontado.hash}`);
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

async function capturarJanela(pid, destinoPng) {
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)]);
  const wid = String(saida.stdout).trim().split(/\s+/)[0];
  if (!wid) throw new Error(`janela.swift não achou janela do pid ${pid}`);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destinoPng]);
  console.log(`captura salva: ${destinoPng} (tema ${tema})`);
}

semearRuntime();
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  /* Varredura G1: locale pt-BR forçado e tutor fake dos dois lados. */
  LANG: 'pt_BR.UTF-8',
  LC_ALL: 'pt_BR.UTF-8',
  LEARNING_DESK_OPENCODE: FAKE_OPENCODE,
  LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
});
const filho = lancarAppIsolado(iso, BINARIO, [FONTE, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
const despejo = (pedaco) => { saidaDevtools += String(pedaco); };
filho.stderr.on('data', despejo);
filho.stdout.on('data', despejo);

async function derrubar() {
  await encerrarArvoreDoFilho(filho);
}

/* Despejo estrutural opt-in (varredura G1, análogo ao b6). */
async function despejarSePedido(cdpAlvo) {
  if (!process.env.ESTRUTURA_SAIDA) return;
  const fonteShim = readFileSync(path.join(RAIZ_SCRIPTS, '..', 'casca-real', 'shim-boot.mjs'), 'utf8');
  const despejo = await cdpAlvo.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
  if (!String(despejo?.locale || '').startsWith('pt')) {
    throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
  }
  mkdirSync(path.dirname(process.env.ESTRUTURA_SAIDA), {recursive: true});
  writeFileSync(process.env.ESTRUTURA_SAIDA, `${JSON.stringify(despejo, null, 2)}\n`);
  console.log(`estrutura salva: ${process.env.ESTRUTURA_SAIDA} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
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
  const listarAlvos = async () => {
    const resposta = await fetch(`${baseHttp}/json/list`);
    return resposta.json();
  };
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
  await cdp.enviar('Page.enable');
  await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes(${JSON.stringify(CURSO_NOME)})`, 45000).catch(() => null);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), CURSO_NOME);

  try {
    await cdp.esperar('aba Caderno', `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Caderno'))`, 30000);
  } catch (e) {
    const diag = await cdp.avaliar(`({
      href: location.href,
      titulo: document.title,
      texto: (document.body?.innerText || '').slice(0, 600),
      chavesDesk: window.desk ? Object.keys(window.desk).slice(0, 20) : null,
    })`).catch((erro) => `avaliar falhou: ${erro.message}`);
    console.log(`diagnóstico sem aba: ${JSON.stringify(diag)}`);
    await capturarJanela(filho.pid, path.join(BASE, `153-b11f3-diagnostico-${tema}.png`)).catch(() => null);
    throw e;
  }
  // Fecha o aviso "Novidades" (OpenCode) se ele aparecer na primeira abertura.
  const novidades = await cdp.avaliar(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === 'Entendi' && x.offsetParent !== null);
    if (!b) return 'sem aviso';
    b.click();
    return 'clicou Entendi';
  })()`).catch((e) => `erro cdp: ${e.message}`);
  console.log(`aviso novidades: ${novidades}`);
  await new Promise((r) => setTimeout(r, 900));

  const tocarAba = async (view, texto) => {
    const idEsperado = view === 'livros' ? '/livros' : view;
    const diagnostico = await cdp.avaliar(`(() => [...document.querySelectorAll('#course-tabs button')]
      .map((el) => ({id: el.dataset?.id || null, texto: (el.textContent || '').trim().slice(0, 24), visivel: el.offsetParent !== null})))()`)
      .catch(() => null);
    console.log(`aba ${view}: botoes=${JSON.stringify(diagnostico)}`);
    const ponto = await cdp.avaliar(`(() => {
      const alvo = document.querySelector('#course-tabs button[data-id="${idEsperado}"]')
        || [...document.querySelectorAll('button, .aba, [role="tab"], [data-tab], [data-view]')]
          .filter((el) => el.offsetParent !== null && (el.textContent || '').includes(${JSON.stringify(texto)}))[0]
        || null;
      if (!alvo) return null;
      const r = alvo.getBoundingClientRect();
      return {x: r.left + r.width / 2, y: r.top + r.height / 2, rotulo: (alvo.textContent || '').trim().slice(0, 30), id: alvo.dataset?.id || null};
    })()`);
    console.log(`aba ${view}: alvo=${JSON.stringify(ponto)}`);
    if (!ponto) return false;
    await cdp.enviar('Input.dispatchMouseEvent', {type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'left', clickCount: 1});
    await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'left', clickCount: 1});
    await new Promise((r) => setTimeout(r, 600));
    const clicouDom = await cdp.avaliar(`(() => {
      const alvo = document.querySelector('#course-tabs button[data-id="${idEsperado}"]');
      if (!alvo) return 'sem botao';
      alvo.click();
      return 'click DOM';
    })()`).catch((e) => `erro cdp: ${e.message}`);
    console.log(`aba ${view}: ${clicouDom}`);
    return true;
  };

  if (cenario === 'caderno') {
    const hoje = await cdp.avaliar(`window.desk?.studyReviewToday?.().then((r) => ({
      due: r?.summary?.due, total: r?.all?.length || 0,
      itens: (r?.all || []).map((i) => i.question + '|' + i.due + '|' + i.dueNow),
    })).catch((e) => 'erro: ' + e)`).catch((e) => `erro cdp: ${e.message}`);
    console.log(`studyReviewToday 1.5.3: ${JSON.stringify(hoje)}`);
    await tocarAba('review', 'Caderno');
    await cdp.esperar('caderno aberto', `document.body.innerText.includes('Para hoje')`, 30000)
      .catch(async () => {
        const corpo = await cdp.avaliar(`document.body.innerText.slice(0, 500)`).catch(() => '');
        console.log(`text na tela: ${String(corpo).replace(/\n/g, ' | ')}`);
      });
    await new Promise((r) => setTimeout(r, 1800));
    await despejarSePedido(cdp);
    await capturarJanela(filho.pid, path.join(BASE, `153-b11f3-caderno-${tema}.png`));
  } else {
    const lista = await cdp.avaliar(`window.desk?.livrosListar?.().then((r) => ({
      titulos: (r?.livros || []).map((l) => l.titulo + '|' + l.paginas),
      pendente: r?.pendente || null,
    })).catch((e) => 'erro: ' + e)`).catch((e) => `erro cdp: ${e.message}`);
    console.log(`livrosListar 1.5.3: ${JSON.stringify(lista)}`);
    await tocarAba('livros', 'Livros');
    await cdp.esperar('estante aberta', `document.body.innerText.includes('Adicionar livro')`, 30000)
      .catch(async () => {
        const corpo = await cdp.avaliar(`document.body.innerText.slice(0, 500)`).catch(() => '');
        console.log(`texto na tela: ${String(corpo).replace(/\n/g, ' | ')}`);
      });
    await new Promise((r) => setTimeout(r, 2000));
    await capturarJanela(filho.pid, path.join(BASE, `153-b11f3-estante-${tema}.png`));
  }
  if (cenario === 'estante') {
    gravarEstadoPosGestoLado({
      estado: 'revisao-b7a', lado: 'fiel', raiz: RUNTIME, hashSemente: estadoMontado.hash,
      roteiro: 'B7#2/importar', antes: conferenciaAntes, caminhoPar: CAMINHO_ESTADO, conferirLivros: true,
    });
  } else {
    gravarEstadoLado({estado: 'revisao-b7a', lado: 'fiel', raiz: RUNTIME, hashDeclarado: estadoMontado.hash, caminhoPar: CAMINHO_ESTADO});
  }
} finally {
  await derrubar();
}
