// @ts-check
/* Capturas da Summa 1.5.3 isolada para a Etapa B.7 (pares 1:1 com a casca
   Tauri): fiel rodada do fonte ref153 (Electron próprio, como nas fatias
   15/F1/F2), HOME/`TMPDIR`/
   `LEARNING_DESK_RUNTIME` próprios, runtime semeado com os MESMOS dados
   sintéticos da prova Tauri (livros/<id>/, review.json, review-schedule.json,
   pdf-notes.json, Notas do curso) e o tema pela semente `theme` do desk.json.
   CDP clica nas abas reais (Livros → leitor → Caderno → Plano) e fotografa.
   Uso: node scripts/capturar-153-b7.mjs <claro|escuro> */
import {spawn, execFile, execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync, existsSync, rmSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {executarModoSeco, gravarEstadoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {expandirDespejo, extrairFonteDespejo} from './estrutural.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
/* B7_BASE: base (runtime + lojas) fora do cache interno (padrão F2). */
const BASE = process.env.B7_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b7-prova');
/* Fiel 1.5.3 do fonte (ref153): a cópia empacotada em /tmp não existe mais
   e o app de /Applications é a 1.5.2 — nunca fotografar como se fosse a
   1.5.3. */
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-b7-${tema}`);
const PROVA_TAURI = path.join(BASE, 'virgem');
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const FAKE_OPENCODE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_SCRIPTS, '..', 'testes-fakes', 'fake-opencode.mjs');
const CURSO_ID = 'curso-b1';
const FIXTURE_DIR = process.env.B7_FIXTURE_DIR || PROVA_TAURI;
const CAMINHO_ESTADO = path.join(BASE, `estado-b7-${tema}.json`);
let estadoMontado = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  return {
    instanteMs,
    cursoId: CURSO_ID, nomeCurso: 'Estudo (B.1)', pastaCurso: 'Estudo (B.1)', vaultPath: raiz,
    bounds: {x: 40, y: 50, width: 1100, height: 700},
    fixture: {livros: path.join(FIXTURE_DIR, 'livros'), notas: FIXTURE_DIR},
    pdfNotes: '{"curso-b1": []}\n',
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'capturar-153-b7', estado: 'plano-congelado', lado: 'fiel', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada('capturar-153-b7');

if (!existsSync(BINARIO)) throw new Error(`Electron da fiel 1.5.3 não achado em ${BINARIO} (ref153 sem node_modules? instale antes)`);
if (!existsSync(path.join(FIXTURE_DIR, 'livros'))) throw new Error(`fixture de livros não achada em ${FIXTURE_DIR}/livros (esperado asset declarado; ver RESULTADO)`);

function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  estadoMontado = montarEstadoTravado('plano-congelado', {
    ...opcoesEstadoTravado(RUNTIME, tema), lado: 'fiel', raiz: RUNTIME, tema,
  });
  console.log(`estado travado B7: hash=${estadoMontado.hash}`);
}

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
    const limite = Date.now() + 30000;
    const tentar = () => {
      execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
        const wid = !erro ? String(saida).trim().split(/\s+/)[0] : '';
        if (wid) return resolve(wid);
        if (Date.now() > limite) return reject(new Error(`janela.swift não achou janela do pid ${pid} em 30s`));
        setTimeout(tentar, 500);
      });
    };
    tentar();
  });
}

/**
 * @param {number} pid @param {string} destinoPng @returns {Promise<void>}
 */
function capturarJanela(pid, destinoPng) {
  return idDaJanela(pid).then((wid) => new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destinoPng], (erro) => (erro ? reject(erro) : resolve()));
  }));
}

semearRuntime();
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_DIR: REF_DESK,
  SUMMA_DESK_SUPPRESS_FIRST_RUN: '1',
  /* Varredura G1: locale pt-BR forçado e tutor fake determinístico dos
     dois lados (mesmo padrão da b11f5 fiel) — sem isto a fiel sai com
     navigator en-US e o tutor no modo que o binário real ditar. */
  LANG: 'pt_BR.UTF-8',
  LC_ALL: 'pt_BR.UTF-8',
  LEARNING_DESK_OPENCODE: FAKE_OPENCODE,
  LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
});
// O harness pode exportar ELECTRON_RUN_AS_NODE=1; com ele o Electron roda
// como Node puro e o main quebra (medido na fatia 15).
delete ambiente.ELECTRON_RUN_AS_NODE;
const filho = lancarAppIsolado(iso, BINARIO, [REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'], {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
filho.stderr.on('data', (pedaco) => { saidaDevtools += String(pedaco); });

async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await new Promise((r) => setTimeout(r, 1200));
  let vivos = [];
  try {
    vivos = execFileSync('pgrep', ['-P', String(filho.pid)], {encoding: 'utf8'}).trim().split('\n').filter(Boolean);
  } catch { /* sem filhos vivos */ }
  for (const pid of vivos) { try { process.kill(Number(pid), 'SIGKILL'); } catch { /* já saiu */ } }
  if (filho.exitCode === null && filho.signalCode === null) { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }
  await new Promise((r) => setTimeout(r, 500));
}

/* Despejo estrutural opt-in (varredura G1, análogo ao b6): mesma fonte
   do porte entre marcadores, via CDP; ESTRUTURA_TELA escolhe a tela do
   fluxo (caderno|estatisticas) e locale ≠ pt reprova o par com erro. */
async function despejarSePedido(cdp, tela) {
  if (!process.env.ESTRUTURA_SAIDA) return;
  if (process.env.ESTRUTURA_TELA && process.env.ESTRUTURA_TELA !== tela) return;
  /* %TELA% no destino despeja cada tela do fluxo no seu arquivo (uma
     corrida só para os pares mesa+estatísticas da varredura). */
  const destino = process.env.ESTRUTURA_SAIDA.replaceAll('%TELA%', tela);
  const fonteShim = readFileSync(path.join(RAIZ_SCRIPTS, '..', 'casca-real', 'shim-boot.mjs'), 'utf8');
  const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
  if (!String(despejo?.locale || '').startsWith('pt')) {
    throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
  }
  mkdirSync(path.dirname(destino), {recursive: true});
  writeFileSync(destino, `${JSON.stringify(despejo, null, 2)}\n`);
  console.log(`estrutura salva: ${destino} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
}

/** Espera 1.2 s e fotografa a tela pedida. */
async function fotografa(cdp, pid, tela) {
  await new Promise((r) => setTimeout(r, 1600));
  await despejarSePedido(cdp, tela);
  const destino = path.join(BASE, `153-b7-${tela}-${tema}.png`);
  if (!pid) throw new Error('processo do Electron sem pid');
  await capturarJanela(pid, destino);
  console.log(`captura salva: ${destino} (tema ${tema})`);
  const corpo = await cdp.avaliar(`document.body.innerText.slice(0, 400)`).catch(() => '');
  console.log(`  texto: ${String(corpo).replace(/\n/g, ' | ')}`);
}

/* Despejo estrutural opt-in da varredura (análogo ao b6): mesma fonte
   do porte entre marcadores, via CDP, no instante da foto. Recusa
   locale ≠ pt-BR e estado que não é o do par (exit ≠ 0 do script). */
async function despejarEstruturaSePedido(cdp, variavel, trechoEsperado) {
  const destino = process.env[variavel];
  if (!destino) return;
  const fonteShim = readFileSync(path.join(RAIZ_SCRIPTS, '..', 'casca-real', 'shim-boot.mjs'), 'utf8');
  const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
  if (!String(despejo?.locale || '').startsWith('pt')) {
    throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
  }
  const textos = expandirDespejo(despejo).linhas.map((l) => String(l.texto || '')).join('\n');
  if (!textos.includes(trechoEsperado)) {
    throw new Error(`estado do par não atingido na fiel (esperado: texto ${JSON.stringify(trechoEsperado)} no despejo; recebido: sem o trecho)`);
  }
  writeFileSync(destino, `${JSON.stringify(despejo, null, 2)}\n`);
  console.log(`estrutura salva: ${destino} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
}

/** Espera a condição; se estourar, despeja o texto da tela e segue (diagnóstico). */
async function esperarTela(cdp, nome, expressao, timeoutMs = 30000) {
  try {
    await cdp.esperar(nome, expressao, timeoutMs);
    return true;
  } catch {
    const corpo = await cdp.avaliar(`document.body.innerText.slice(0, 600)`).catch(() => '(sem corpo)');
    console.log(`  [espera falhou: ${nome}] texto na tela: ${String(corpo).replace(/\n/g, ' | ')}`);
    console.log(`  stderr (últimos 600): ${saidaDevtools.slice(-600).replace(/\n/g, ' | ')}`);
    return false;
  }
}

/** Clica no primeiro botão/aba cujo texto contém `texto`. */
async function clicarTexto(cdp, texto) {
  const clicou = await cdp.avaliar(`(() => {
    const alvos = [...document.querySelectorAll('button, [role="tab"], a')]
      .filter((el) => (el.textContent || '').trim().includes(${JSON.stringify(texto)}));
    // Há duplicatas invisíveis na casca (menus fechados): casa exata visível primeiro.
    const visivel = (el) => !!(el.offsetWidth || el.offsetHeight);
    const alvo = alvos.find((el) => visivel(el) && (el.textContent || '').trim() === ${JSON.stringify(texto)})
      || alvos.find(visivel)
      || alvos[0];
    if (!alvo) return false;
    alvo.click();
    return true;
  })()`);
  console.log(`clique "${texto}": ${clicou}`);
  return clicou;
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

  /** @returns {Promise<any[]>} */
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

  await cdp.esperar('casca pronta', `(() => document.body && document.body.innerText.length > 40)()`, 45000);
  console.log(`título: ${await cdp.avaliar(`document.title`)}`);

  // Fecha o modal de Novidades (release-notes) pelo × real dele, se aparecer.
  await cdp.esperar('botão de fechar das Novidades', `(() => !!document.querySelector('#release-close'))()`, 15000).catch(() => null);
  const fechouNovidades = await cdp.avaliar(`(() => {
    const fechar = document.querySelector('#release-close');
    if (fechar) { fechar.click(); return true; }
    const botoes = [...document.querySelectorAll('button')];
    const entendi = botoes.find((el) => (el.textContent || '').trim() === 'Entendi');
    if (entendi) entendi.click();
    return !!entendi;
  })()`).catch(() => false);
  console.log(`modal de novidades fechado pelo botão real: ${fechouNovidades}`);
  await new Promise((r) => setTimeout(r, 1500));

  // 1) Livros: estante com o livro sintético semeado.
  await clicarTexto(cdp, 'Livros');
  await esperarTela(cdp, 'estante de livros', `document.body.innerText.includes('Adicionar livro')`, 20000);
  await fotografa(cdp, filho.pid, 'livros');
  await despejarEstruturaSePedido(cdp, 'ESTRUTURA_SAIDA_LIVROS', 'Paper do arXiv');

  // 2) Leitor do livro sintético + diálogo de anotações (⌘⇧N do renderer).
  /* Varredura: o fundo do par editor é a página PINTADA — ativar a
     janela ANTES de abrir o livro (HID de verdade + Page.bringToFront
     + emulação de foco) e esperar pixels escuros no canvas visível
     logo após abrir. Espera longa cruzava o batimento de estudo
     (~15 s) e o app trocava a tela no meio (medido na G2). */
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(filho.pid), 'activate', 'wait', '800'], () => resolve());
  });
  await cdp.enviar('Page.bringToFront').catch(() => null);
  await cdp.enviar('Emulation.setFocusEmulationEnabled', {enabled: true}).catch(() => null);
  const abriu = await clicarTexto(cdp, 'Começar').catch(() => false)
    || await clicarTexto(cdp, 'Continuar').catch(() => false);
  if (!abriu) throw new Error('CDP: botão do livro (Começar/Continuar) não achado na estante');
  await esperarTela(cdp, 'leitor aberto', `document.body.innerText.includes('Leitura ativa')`, 30000);
  console.log(`  diag canvases: ${await cdp.avaliar(`JSON.stringify([...document.querySelectorAll('canvas')].map((c) => ({w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, vis: document.visibilityState, foco: document.hasFocus()})))`).catch(() => '(sem diag)')}`);
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(filho.pid), 'click', '0.35', '0.45', 'wait', '600'], () => resolve());
  });
  await esperarTela(cdp, 'página do PDF pintada', `(() => {
    const c = [...document.querySelectorAll('canvas')].find((el) => el.clientWidth > 100);
    if (!c) return false;
    try {
      const ctx = c.getContext('2d');
      const dados = ctx.getImageData(0, 0, c.width, c.height).data;
      let escuros = 0;
      for (let i = 0; i < dados.length; i += 4000) { if (dados[i] < 80) escuros += 1; }
      return escuros > 20;
    } catch { return false; }
  })()`, 10000);
  await cdp.avaliar(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 'N', code: 'KeyN', metaKey: true, shiftKey: true, bubbles: true, cancelable: true}))`);
  await esperarTela(cdp, 'diálogo de anotações aberto',
    `(() => { const d = document.querySelector('dialog.study-notes-dialog'); return d && d.open; })()`, 20000);
  await fotografa(cdp, filho.pid, 'tinta');
  await despejarEstruturaSePedido(cdp, 'ESTRUTURA_SAIDA_TINTA', 'Anotações do material');
  await cdp.avaliar(`document.querySelector('#study-notes-close')?.click()`).catch(() => {});
  await new Promise((r) => setTimeout(r, 900));

  // 3) Caderno de revisão (fila semeada real do host).
  await clicarTexto(cdp, 'Caderno');
  await esperarTela(cdp, 'caderno de revisão', `document.body.innerText.includes('Caderno de revisão')`, 30000);
  await fotografa(cdp, filho.pid, 'caderno');

  // 4) Plano de estudo (popover do botão Plano, plano semeado no estado do curso).
  await clicarTexto(cdp, 'Plano');
  await esperarTela(cdp, 'plano de estudo aberto', `document.body.innerText.includes('Plano de estudo')`, 20000);
  await fotografa(cdp, filho.pid, 'plano');
  /* Plano-inteiro: despejo do popover aberto sobre o Caderno (par da tela
     inteira; o harness antigo só fotografava o Plano). */
  await despejarEstruturaSePedido(cdp, 'ESTRUTURA_SAIDA_PLANO', 'Plano de estudo');

  // 5) Estatísticas de estudo (painel flutuante via paleta ⌘K) — a tela que
  // a B.7 não fotografou; a F3 fecha o par nos dois temas.
  await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyDown', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: 4}).catch(() => null);
  await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyUp', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: 4}).catch(() => null);
  await new Promise((r) => setTimeout(r, 1200));
  await cdp.enviar('Input.insertText', {text: 'Estatísticas'}).catch(() => null);
  await new Promise((r) => setTimeout(r, 1200));
  await clicarTexto(cdp, 'Estatísticas');
  await esperarTela(cdp, 'painel de estatísticas aberto', `document.body.innerText.includes('Estatísticas')`, 20000);
  await fotografa(cdp, filho.pid, 'estatisticas');
  gravarEstadoLado({estado: 'plano-congelado', lado: 'fiel', raiz: RUNTIME, hashDeclarado: estadoMontado.hash, caminhoPar: CAMINHO_ESTADO});
} finally {
  await derrubar();
}
