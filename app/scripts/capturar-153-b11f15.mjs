// @ts-check
/* B.11 fatia 15 — lado 1.5.3 ISOLADA (Electron real, cópia em /tmp): os
   mesmos gestos do leitor que provar-tauri-b11f15.mjs faz no porte,
   disparados por CGEvent (teclas ⌘=/⌃=, Ctrl+roda, cliques por
   coordenada no menu Mais opções e no sumário). O CDP serve só para
   semear/verificar (retângulos e estado do DOM); o gesto em si é do
   sistema operacional, igual ao porte. Capturas screencapture -l.
   Uso: node scripts/capturar-153-b11f15.mjs <claro|escuro> */
import {spawn, execFile, execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfComOutline} from './gerar-pdf-outline-b11f15.mjs';
import {presetB11f15Fiel} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11f15-prova';
const BASE = process.env.B11F15_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/b11f15-prova');
const REF_DESK = path.join(BASE, 'ref153');
const APP_ROOT = path.join(BASE_PROVA, `ref153app-${tema}`);
const RUNTIME = path.join(APP_ROOT, 'runtime');
const iso = criarBaseIsolada('capturar-153-b11f15');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f15');
const PORT_DEBUG = 9345;
const TECLA_IGUAL = '24';
const TECLA_MENOS = '27';

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {number} pid @returns {Promise<string>} */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const texto = String(saida).trim();
      if (!texto) return reject(new Error(`janela.swift: nenhuma janela do pid ${pid}`));
      resolve(texto);
    });
  });
}

/** @param {number} pid @param {string} destino */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

/** @param {number} pid @param {...string} operacoes @returns {Promise<void>} */
function gestos(pid, ...operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...operacoes], (erro, _saida, stderr) => {
      if (erro) reject(new Error(`gestos falhou: ${stderr}`));
      else resolve();
    });
  });
}

if (!existsSync(path.join(REF_DESK, 'node_modules')))
  throw new Error(`cópia isolada sem node_modules: ${REF_DESK}`);
rmSync(APP_ROOT, {recursive: true, force: true});
mkdirSync(path.join(APP_ROOT, 'home'), {recursive: true});
mkdirSync(path.join(RUNTIME, 'estudo'), {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});

const pastaCurso = path.join(RUNTIME, 'curso-b1');
mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
const pdfPath = path.join(pastaCurso, 'livro-outline.pdf');
writeFileSync(pdfPath, gerarPdfComOutline());

const electronBin = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
if (!existsSync(electronBin)) throw new Error(`Electron não instalado em ${REF_DESK} (instale antes)`);
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}
writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify({
  vaultPath: '', runtimePath: RUNTIME, piPath: '', claudePath: '', xournalPath: '',
  opencodePath: ambiente_fake_path(),
  courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: pastaCurso, color: '#graphite'}],
  hiddenCourses: [],
})}\n`);
/* Bounds 1100x700, os mesmos do lado porte (precedente da fatia
   janela): 1600 de largura era grampeado pela tela (`placeWindow`
   recorta na borda do display; medido 2460 px em vez de 3200 na
   recaptura F1). A fiel 1.5.3 lê `desk.json` (não `estado.json`) —
   os dois recebem a mesma semente. */
presetB11f15Fiel({runtime: RUNTIME, tema, pdfPath});

const ambiente153 = ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: RUNTIME,
    LEARNING_DESK_DIR: REF_DESK,
    LEARNING_DESK_OPENCODE: ambiente_fake_path(),
    SUMMA_NATIVO_RUNTIME: RUNTIME,
    SUMMA_NATIVO_FAKE_OPENCODE: ambiente_fake_path(),
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    FAKE_OPENCODE_LOG: path.join(RUNTIME, 'fake-serve.jsonl'),
    SUMMA_DESK_SUPPRESS_FIRST_RUN: '1',
});
// O harness exporta ELECTRON_RUN_AS_NODE=1; com ele o binário roda como
// Node puro e main.cjs quebra (medido na fatia 15).
delete ambiente153.ELECTRON_RUN_AS_NODE;
const filho = lancarAppIsolado(iso, electronBin, [
  REF_DESK, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${PORT_DEBUG}`,
  '--noerrdialogs', '--disable-gpu-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
], {
  cwd: REF_DESK,
  env: ambiente153,
  stdio: ['ignore', 'pipe', 'pipe'],
});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** @returns {Promise<void>} */
async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(1200);
  let vivos = [];
  try {
    vivos = execFileSync('pgrep', ['-P', String(filho.pid)], {encoding: 'utf8'}).trim().split('\n').filter(Boolean);
  } catch { /* sem filhos vivos */ }
  for (const pid of vivos) { try { process.kill(Number(pid), 'SIGKILL'); } catch { /* já saiu */ } }
  if (filho.exitCode === null && filho.signalCode === null) { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }
  await esperar(500);
}

let ws = null;
let proximoId = 1;

/** @param {string} method @param {object} [params] @returns {Promise<any>} */
function cdp(method, params = {}) {
  const id = proximoId++;
  return new Promise((resolve, reject) => {
    const aoReceber = (/** @type {{data: unknown}} */ evento) => {
      for (const linha of String(evento.data).split('\n')) {
        if (!linha.trim()) continue;
        try {
          const msg = JSON.parse(linha);
          if (msg.id === id) {
            ws.removeEventListener('message', aoReceber);
            if (msg.error) reject(new Error(`${method}: ${JSON.stringify(msg.error)}`));
            else resolve(msg.result);
          }
        } catch { /* frame parcial */ }
      }
    };
    ws.addEventListener('message', aoReceber);
    ws.send(JSON.stringify({id, method, params}));
    setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 30000);
  });
}

/** @param {string} expression @returns {Promise<any>} */
async function avaliar(expression) {
  const r = await cdp('Runtime.evaluate', {expression, returnByValue: true});
  if (r?.exceptionDetails) throw new Error(`evaluate: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
  return r?.result?.value;
}

/** Espera uma condição booleana no renderer; devolve o texto do log se falhar. */
async function esperarCondicao(expressao, limiteMs = 60000, rotulo = '') {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    try {
      if (await avaliar(expressao)) return true;
    } catch { /* renderer acordando */ }
    await esperar(400);
  }
  console.log(`TIMEOUT condição ${rotulo}: ${expressao}\nlog: ${log.join('').slice(-800)}`);
  return false;
}

/** Estado legível dos gestos do leitor (probe do lado fiel). */
const EXPRESSAO_ESTADO = `(() => {
  const p = document.querySelector('.pdf-panel');
  if (!p) return null;
  const caixa = p.querySelector('.pdf-page');
  const invert = p.querySelector('.pdf-more-pop .invert');
  return {
    zoom: p.querySelector('.zoom-label')?.textContent?.trim() ?? '',
    pagina: p.querySelector('.pager-current')?.textContent?.trim() ?? '',
    invertido: p.querySelector('.pdf-viewport')?.classList.contains('inverted') === true,
    invertAria: invert?.getAttribute('aria-pressed') ?? '',
    rotateTitulo: p.querySelector('.pdf-more-pop .rotate')?.getAttribute('title') ?? '',
    caixa: caixa ? caixa.offsetWidth + 'x' + caixa.offsetHeight : '',
    rects: Object.fromEntries(['.pdf-viewport', '.more', '.pdf-more-pop .invert',
      '.pdf-more-pop .nav', '.pdf-more-pop .rotate'].map((sel) => {
      const el = p.querySelector(sel);
      if (!el) return [sel, null];
      const r = el.getBoundingClientRect();
      return [sel, r.width > 0 ? {x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2)} : null];
    })),
    innerW: window.innerWidth, innerH: window.innerHeight,
  };
})()`;

let janelaGeo = {x: 0, y: 0, w: 0, h: 0};

/** Fração (da janela) de um centro CSS do renderer (CDP). */
function fracaoDe(centroCss, innerW, innerH) {
  if (!centroCss) {
    console.log('AVISO fracaoDe com centro nulo; usando o centro da janela');
    return ['0.5', '0.5'];
  }
  const deslocY = janelaGeo.h - innerH;
  return [
    String(Math.min(0.99, Math.max(0.01, centroCss.x / janelaGeo.w))),
    String(Math.min(0.99, Math.max(0.01, (deslocY + centroCss.y) / janelaGeo.h))),
  ];
}

/** @returns {Promise<any>} estado atual do leitor */
async function estadoLeitor() {
  return avaliar(EXPRESSAO_ESTADO);
}

/** Condição CDP sobre o estado do leitor: zoom igual ao esperado. */
const condicaoZoom = (valor) =>
  `document.querySelector('.pdf-panel .zoom-label')?.textContent?.trim() === '${valor}'`;
const condicaoInvertido = (valor) =>
  `document.querySelector('.pdf-panel .pdf-viewport')?.classList.contains('inverted') === ${valor}`;


/** Clique do CDP (Input.dispatchMouseEvent) no centro CSS — reserva para
    quando o CGEvent não gera o evento `click` no Chromium/Electron. */
async function clicarViaCDP(centroCss) {
  for (const tipo of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await cdp('Input.dispatchMouseEvent', {
      type: tipo, x: centroCss.x, y: centroCss.y,
      ...(tipo === 'mouseMoved' ? {} : {button: 'left', clickCount: 1}),
    });
    await esperar(60);
  }
}

/** Clique por fração (CGEvent) e, se a condição não acontecer, o mesmo
    clique pelo CDP no centro CSS correspondente. */
async function clicarSePrecisar(fracao, centroCss, condicao) {
  await gestos(filho.pid, 'wait', '200');
  if (await avaliar(condicao).catch(() => false)) return;
  await clicarViaCDP(centroCss);
  await esperar(500);
  console.log(`clique via CDP (CGEvent não gerou o efeito; condição=${await avaliar(condicao).catch(() => false)})`);
}

try {
  const lista = await (async () => {
    const fim = Date.now() + 60000;
    for (;;) {
      try {
        const r = await fetch(`http://127.0.0.1:${PORT_DEBUG}/json/list`);
        const j = await r.json();
        const alvo = j.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (alvo) return alvo;
      } catch { /* porta abrindo */ }
      if (Date.now() > fim) throw new Error(`CDP não abriu; log: ${log.join('').slice(-800)}`);
      await esperar(500);
    }
  })();
  ws = new WebSocket(lista.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, {once: true});
    ws.addEventListener('error', reject, {once: true});
  });
  await cdp('Runtime.enable');
  const pronta = await esperarCondicao(
    `!!document.querySelector('.pdf-page canvas') && (document.querySelector('.pdf-panel .zoom-label')?.textContent?.trim() ?? '') !== ''`,
    90000, 'canvas do leitor');
  if (!pronta) throw new Error('canvas do leitor não apareceu na 1.5.3 isolada');
  exigirMateriaSintetica(String(await avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Cálculo ILucas');
  // O modal "What's new" monta tarde e cobria a janela inteira na fatia 15
  // (medido): sem fechá-lo, todo gesto caía nele. Fecha por seletor e pelo
  // botão "Got it" até estabilizar, ANTES de qualquer captura/click.
  for (let vez = 0; vez < 24; vez += 1) {
    const fechados = await avaliar(`(() => {
      let n = 0;
      for (const b of document.querySelectorAll('.modal-close, .release-modal .x, .modal .x')) { b.click(); n += 1; }
      const got = [...document.querySelectorAll('button, a')].find((b) => /got it|entendi/i.test(b.textContent || ''));
      if (got) { got.click(); n += 1; }
      return n;
    })()`).catch(() => 0);
    await esperar(400);
    if (!fechados && vez >= 2) break;
  }
  const modalSome = await esperarCondicao(
    `![...document.querySelectorAll('.modal, [role="dialog"]')].some((el) => el.getBoundingClientRect().width > 400 && el.offsetParent !== null)`,
    15000, 'modal fechado');
  console.log(`modal pós-limpeza visível: ${!modalSome}`);
  const [, limites] = (await geometriaJanela(filho.pid)).split(/\s+/);
  const [gx, gy, gw, gh] = limites.split(',').map(Number);
  janelaGeo = {x: gx, y: gy, w: gw, h: gh};
  console.log(`janela electron: ${gw}x${gh}@${gx},${gy}`);
  await esperar(1500);
  const estado0 = await estadoLeitor();
  console.log(`antes: zoom=${estado0?.zoom} pagina=${estado0?.pagina} invertido=${estado0?.invertido}`);
  await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-antes.png`));

  const fracViewport = fracaoDe(estado0.rects['.pdf-viewport'], estado0.innerW, estado0.innerH);
  const fracMoreInicial = fracaoDe(estado0.rects['.more'], estado0.innerW, estado0.innerH);
  await gestos(filho.pid, 'click', ...fracViewport, 'wait', '500');
  // Gesto 1: zoom por teclado (⌘= fiel; ⌃= se o SO/Electron o engolir).
  await gestos(filho.pid, 'cmd', TECLA_IGUAL);
  let okTecla = await esperarCondicao(condicaoZoom('120%'), 15000, 'zoom-tecla ⌘=');
  let metodoTecla = 'cmd';
  if (!okTecla) {
    console.log('zoom-tecla via ⌘= falhou; tentando Ctrl+=');
    await gestos(filho.pid, 'ctrlkey', TECLA_IGUAL);
    okTecla = await esperarCondicao(condicaoZoom('120%'), 15000, 'zoom-tecla Ctrl=');
    metodoTecla = 'ctrl';
  }
  console.log(`gesto zoom-tecla (${metodoTecla}=): ${okTecla ? 'ok 120%' : 'FALHOU'}`);
  if (okTecla) {
    await esperar(1500);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-zoom-tecla.png`));
    await gestos(filho.pid, metodoTecla === 'cmd' ? 'cmd' : 'ctrlkey', TECLA_MENOS);
    console.log(`gesto zoom-tecla volta: ${await esperarCondicao(condicaoZoom('100%'), 15000, 'zoom-tecla volta')}`);
  }
  // Gesto 2: Ctrl+roda. O sinal do CGEvent pode inverter no caminho;
  // a prova lê o zoom depois da 1ª roda e adapta (registrado no log).
  await gestos(filho.pid, 'ctrlscroll', ...fracViewport, '-120', 'wait', '600');
  let zoomAposRoda = (await estadoLeitor())?.zoom ?? '';
  console.log(`zoom-roda sonda: após ctrlscroll -120 zoom=${zoomAposRoda}`);
  let deltaQueAproxima = '-120';
  let deltaQueAfasta = '120';
  if (zoomAposRoda === '80%') {
    console.log('zoom-roda: sinal invertido (-120 afastou); desfazendo e invertendo');
    await gestos(filho.pid, 'ctrlscroll', ...fracViewport, '120', 'wait', '600');
    deltaQueAproxima = '120';
    deltaQueAfasta = '-120';
    await gestos(filho.pid, 'ctrlscroll', ...fracViewport, deltaQueAproxima, 'wait', '600');
    zoomAposRoda = (await estadoLeitor())?.zoom ?? '';
    console.log(`zoom-roda sonda: após ctrlscroll ${deltaQueAproxima} zoom=${zoomAposRoda}`);
  }
  const okRoda = await esperarCondicao(condicaoZoom('120%'), 12000, 'zoom-roda');
  console.log(`gesto zoom-roda (Ctrl+roda, delta que aproxima=${deltaQueAproxima}): ${okRoda ? 'ok 120%' : 'FALHOU'}`);
  if (okRoda) {
    await esperar(1500);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-zoom-roda.png`));
    await gestos(filho.pid, 'ctrlscroll', ...fracViewport, deltaQueAfasta);
    console.log(`gesto zoom-roda volta: ${await esperarCondicao(condicaoZoom('100%'), 15000, 'zoom-roda volta')}`);
  }
  // Gesto 3: página escura pelo menu (clique CGEvent; se o Electron não
  // gerar o `click` — medido na fatia 15: pointerdown/up sem click — o
  // mesmo clique vai por Input.dispatchMouseEvent do CDP).
  await gestos(filho.pid, 'click', ...fracMoreInicial, 'wait', '700');
  await clicarSePrecisar(fracMoreInicial, estado0.rects['.more'], `!document.querySelector('.pdf-panel .pdf-more-pop')?.hidden`);
  await esperarCondicao(`!document.querySelector('.pdf-panel .pdf-more-pop')?.hidden`, 15000, 'menu aberto 1');
  let estadoMenu = await estadoLeitor();
  console.log(`menu1 rects: ${JSON.stringify(estadoMenu?.rects)}`);
  await gestos(filho.pid, 'click', ...fracaoDe(estadoMenu.rects['.pdf-more-pop .invert'], estadoMenu.innerW, estadoMenu.innerH), 'wait', '400');
  await clicarSePrecisar(null, estadoMenu.rects['.pdf-more-pop .invert'], condicaoInvertido(true));
  const okEscura = await esperarCondicao(condicaoInvertido(true), 15000, 'escura');
  const estadoEscura = await estadoLeitor();
  console.log(`gesto escura (menu): ${okEscura ? 'ok' : 'FALHOU'} invertido=${estadoEscura?.invertido} aria=${estadoEscura?.invertAria}`);
  if (okEscura) {
    await esperar(1200);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-escura.png`));
    await gestos(filho.pid, 'click', ...fracaoDe(estadoMenu.rects['.more'], estadoMenu.innerW, estadoMenu.innerH), 'wait', '700');
    await clicarSePrecisar(null, estadoMenu.rects['.more'], `!document.querySelector('.pdf-panel .pdf-more-pop')?.hidden`);
    await esperarCondicao(`!document.querySelector('.pdf-panel .pdf-more-pop')?.hidden`, 15000, 'menu aberto 2');
    estadoMenu = await estadoLeitor();
    await gestos(filho.pid, 'click', ...fracaoDe(estadoMenu.rects['.pdf-more-pop .invert'], estadoMenu.innerW, estadoMenu.innerH));
    await clicarSePrecisar(null, estadoMenu.rects['.pdf-more-pop .invert'], condicaoInvertido(false));
    console.log(`gesto escura volta: ${await esperarCondicao(condicaoInvertido(false), 15000, 'escura volta')}`);
  }
  // Gesto 4: sumário pelo menu; clique na entrada da página 12.
  await gestos(filho.pid, 'click', ...fracaoDe(estadoMenu.rects['.more'], estadoMenu.innerW, estadoMenu.innerH), 'wait', '700');
  await clicarSePrecisar(null, estadoMenu.rects['.more'], `!document.querySelector('.pdf-panel .pdf-more-pop')?.hidden`);
  await esperarCondicao(`!document.querySelector('.pdf-panel .pdf-more-pop')?.hidden`, 15000, 'menu aberto 3');
  estadoMenu = await estadoLeitor();
  await gestos(filho.pid, 'click', ...fracaoDe(estadoMenu.rects['.pdf-more-pop .nav'], estadoMenu.innerW, estadoMenu.innerH), 'wait', '500');
  await clicarSePrecisar(null, estadoMenu.rects['.pdf-more-pop .nav'], `!document.querySelector('.pdf-panel .pdf-nav-pop')?.hidden && document.querySelectorAll('.pdf-panel .pdf-nav-pop [data-page]').length > 0`);
  const sumarioOk = await esperarCondicao(
    `!document.querySelector('.pdf-panel .pdf-nav-pop')?.hidden && document.querySelectorAll('.pdf-panel .pdf-nav-pop [data-page]').length > 0`,
    20000, 'sumário aberto');
  const entradas = await avaliar(`[...document.querySelectorAll('.pdf-panel .pdf-nav-pop [data-page]')].map((el) => {
    const r = el.getBoundingClientRect();
    return {titulo: el.textContent.trim(), pagina: el.getAttribute('data-page'),
      centro: {x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2)}};
  })`);
  console.log(`sumário aberto=${sumarioOk} entradas=${JSON.stringify(entradas?.map((e) => `${e.titulo}#${e.pagina}`))}`);
  if (sumarioOk) {
    await esperar(800);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-sumario-painel.png`));
    const entrada12 = entradas?.find((e) => e.pagina === '12');
    if (entrada12) {
      const metrics = await avaliar(`({innerW: window.innerWidth, innerH: window.innerHeight})`);
      await gestos(filho.pid, 'click', ...fracaoDe(entrada12.centro, metrics.innerW, metrics.innerH));
      await clicarSePrecisar(null, entrada12.centro, `document.querySelector('.pdf-panel .pager-current')?.textContent?.trim() === '12'`);
      const pulou = await esperarCondicao(
        `document.querySelector('.pdf-panel .pager-current')?.textContent?.trim() === '12'`, 20000, 'sumário pulou p.12');
      console.log(`gesto sumário (clique p.12): ${pulou ? 'ok pagina=12' : 'FALHOU'}`);
      if (pulou) {
        await esperar(1500);
        await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-sumario-depois.png`));
      }
    }
  }
  // Gesto 5: girar pelo menu (90°).
  estadoMenu = await estadoLeitor();
  await gestos(filho.pid, 'click', ...fracaoDe(estadoMenu.rects['.more'], estadoMenu.innerW, estadoMenu.innerH), 'wait', '700');
  await clicarSePrecisar(null, estadoMenu.rects['.more'], `!document.querySelector('.pdf-panel .pdf-more-pop')?.hidden`);
  await esperarCondicao(`!document.querySelector('.pdf-panel .pdf-more-pop')?.hidden`, 15000, 'menu aberto 4');
  estadoMenu = await estadoLeitor();
  await gestos(filho.pid, 'click', ...fracaoDe(estadoMenu.rects['.pdf-more-pop .rotate'], estadoMenu.innerW, estadoMenu.innerH));
  await clicarSePrecisar(null, estadoMenu.rects['.pdf-more-pop .rotate'], `document.querySelector('.pdf-panel .pdf-page')?.offsetWidth > (document.querySelector('.pdf-panel .pdf-page')?.offsetHeight ?? 0)`);
  const girou = await esperarCondicao(`(() => {
    const p = document.querySelector('.pdf-panel');
    const caixa = p?.querySelector('.pdf-page');
    const botao = p?.querySelector('.pdf-more-pop .rotate');
    return !!caixa && caixa.offsetWidth > caixa.offsetHeight;
  })()`, 20000, 'girar 90');
  const estadoFinal = await estadoLeitor();
  console.log(`gesto girar (menu): ${girou ? 'ok' : 'FALHOU'} titulo=${estadoFinal?.rotateTitulo} caixa=${estadoFinal?.caixa}`);
  if (girou) {
    await esperar(1500);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-girar.png`));
  }
} finally {
  await derrubar();
  const linhas = log.join('').split('\n').filter((l) => /pdf|outline|erro|Error/i.test(l));
  console.log(`--- log filtrado (${linhas.length} linhas) ---`);
  for (const linha of linhas.slice(-25)) console.log(linha);
}
