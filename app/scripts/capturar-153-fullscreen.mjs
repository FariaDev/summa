// @ts-check
/* Captura da Summa 1.5.3 isolada em TELA CHEIA para o sub-item B9#8 (F5):
   mesma semente/tema do par do porte (provar-tauri-b11f4 fullscreen, que
   entra pelo item de menu "Tela cheia"); aqui o mesmo clique por
   coordenada sobre a estante de Livros. HOME/,
   TMPDIR e LEARNING_DESK_RUNTIME próprios; guarda de isolamento em todo
   lançamento. Uso: node scripts/capturar-153-fullscreen.mjs <claro|escuro> <destino.png> */
import {spawn, execFile, execFileSync} from 'node:child_process';
import {existsSync, rmSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {executarModoSeco, gravarEstadoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const DESTINO = process.argv[3];
if (!DESTINO) throw new Error('uso: capturar-153-fullscreen.mjs <claro|escuro> <destino.png>; destino ausente');
/* B7_BASE: base (runtime + lojas) fora do cache interno (padrão F2). */
const BASE = process.env.B7_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b7-prova');
/* Fiel 1.5.3 do fonte (ref153): a cópia empacotada em /tmp não existe mais
   e o app de /Applications é a 1.5.2 — nunca fotografar como se fosse a
   1.5.3. */
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-fs-${tema}`);
const PROVA_TAURI = path.join(BASE, 'virgem');
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const CURSO_ID = 'curso-b1';
const FIXTURE_DIR = process.env.B7_FIXTURE_DIR || PROVA_TAURI;
const CAMINHO_ESTADO = path.join(RAIZ_SCRIPTS, '..', 'capturas', `estado-fullscreen-${tema}.json`);
let estadoMontado = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  return {
    instanteMs,
    cursoId: CURSO_ID, nomeCurso: 'Estudo (B.1)', pastaCurso: 'Estudo (B.1)', vaultPath: raiz,
    bounds: {x: 40, y: 50, width: 1100, height: 700},
    fixture: {livros: path.join(FIXTURE_DIR, 'livros'), notas: FIXTURE_DIR},
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'capturar-153-fullscreen', estado: 'mesa-limpa', lado: 'fiel', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada('capturar-153-b7');

if (!existsSync(BINARIO)) throw new Error(`Electron da fiel 1.5.3 não achado em ${BINARIO} (ref153 sem node_modules? instale antes)`);
if (!existsSync(path.join(PROVA_TAURI, 'livros'))) throw new Error(`semente da prova Tauri não achada em ${PROVA_TAURI} (rode antes: provar-tauri-b7.mjs tinta/livros com B7_SEED_DIR=${PROVA_TAURI})`);

function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  estadoMontado = montarEstadoTravado('mesa-limpa', {
    ...opcoesEstadoTravado(RUNTIME, tema), lado: 'fiel', raiz: RUNTIME, tema,
  });
  console.log(`estado travado fullscreen: hash=${estadoMontado.hash}`);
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

/** Gestos HID reais via gestos.swift (mesmo mecanismo das sondas do porte). */
function gestos(pid, ...operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...operacoes], (erro, _saida, stderr) => {
      if (erro) reject(new Error(`gestos falhou: ${stderr}`));
      else resolve();
    });
  });
}

/** Geometria completa da janela do pid (id + x,y,w,h lógicos). */
function geometria(pid) {
  return new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => resolve(erro ? '' : String(saida).trim()));
  });
}

semearRuntime();
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_DIR: REF_DESK,
  SUMMA_DESK_SUPPRESS_FIRST_RUN: '1',
});
// O harness pode exportar ELECTRON_RUN_AS_NODE=1; com ele o Electron roda
// como Node puro e o main quebra (medido na fatia 15).
delete ambiente.ELECTRON_RUN_AS_NODE;
const filho = lancarAppIsolado(iso, BINARIO, [REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0'], {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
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

/** Espera 1.2 s e fotografa a tela pedida. */
async function fotografa(cdp, pid, tela) {
  await new Promise((r) => setTimeout(r, 1600));
  const destino = path.join(BASE, `153-b7-${tela}-${tema}.png`);
  if (!pid) throw new Error('processo do Electron sem pid');
  await capturarJanela(pid, destino);
  console.log(`captura salva: ${destino} (tema ${tema})`);
  const corpo = await cdp.avaliar(`document.body.innerText.slice(0, 400)`).catch(() => '');
  console.log(`  texto: ${String(corpo).replace(/\n/g, ' | ')}`);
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

  // Estado do par: aba padrão do boot com a semente (sem clicar aba —
  // o porte boota na mesma aba padrão; clicar aba por gestos no porte
  // não sintetizou o clique três vezes na F5, hover sem troca).
  await esperarTela(cdp, 'matéria da semente visível', `document.body.innerText.includes('Estudo (B.1)')`, 20000);

  // Tela cheia pelo menu nativo Visualizar → "Tela cheia" clicado por
  // coordenada (o mesmo caminho do B9#8 no porte; ⌃⌘F por CDP/HID não
  // engatou no Electron — medido na F5). Calibração em dois passos,
  // como no harness do porte: FS_SO_MENUBAR=1 só fotografa a tela para
  // achar o "Visualizar"; com COORD_VISUALIZAR/COORD_ITEM roda o par.
  await gestos(filho.pid, 'activate', 'wait', '600');
  console.log(`tela logica (screen): ${await cdp.avaliar(`screen.width + 'x' + screen.height`)}`);
  console.log(`viewport: ${await cdp.avaliar(`innerWidth + 'x' + innerHeight + ' outer=' + outerWidth + 'x' + outerHeight + ' dpr=' + devicePixelRatio`)}`);
  if (process.env.FS_SO_MENUBAR) {
    execFileSync('screencapture', ['-x', '-o', DESTINO]);
    console.log(`foto da tela (calibracao): ${DESTINO}`);
  } else {
    const par = (/** @type {string} */ valor) => valor.split(',').map(Number);
    const [vx, vy] = par(process.env.COORD_VISUALIZAR || '');
    const [ix, iy] = par(process.env.COORD_ITEM || '');
    if (!Number.isFinite(vx) || !Number.isFinite(ix)) {
      throw new Error('fullscreen exige COORD_VISUALIZAR=x,y e COORD_ITEM=x,y (pontos lógicos); calibre com FS_SO_MENUBAR=1');
    }
    await gestos(filho.pid, 'clickabs', String(vx), String(vy), 'wait', '800');
    execFileSync('screencapture', ['-x', '-o', `${DESTINO}.menu.png`]);
    await gestos(filho.pid, 'clickabs', String(ix), String(iy), 'wait', '2500');
    const geo = await geometria(filho.pid);
    console.log(`geometria fullscreen: ${geo}`);
    if (/,1100,700$/.test(geo)) throw new Error(`fullscreen não engatou (geometria seguiu 1100x700): ${geo}`);
  }
  if (!process.env.FS_SO_MENUBAR) {
    await capturarJanela(filho.pid, DESTINO);
    console.log(`captura salva: ${DESTINO} (tema ${tema})`);
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'fiel', raiz: RUNTIME, hashDeclarado: estadoMontado.hash, caminhoPar: CAMINHO_ESTADO});
  }
} finally {
  await derrubar();
}
