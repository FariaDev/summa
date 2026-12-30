// @ts-check
/* B.11 fatia 14 — lado 1.5.3 isolada: o atalho ⌘⇧G e o item de menu
   "Conferir GeoGebra" no modo OFFLINE (mesa-ggb://), com a figura
   construída A/B/reta. Lê os marcos e salva as capturas e os PNGs do
   ggbShot em capturas-prova-b11f14/. CópiaFONTE própria em
   /tmp/summa-b11f14-prova/ref153 (desk copiado + npm ci), runtime e
   HOME isolados; o pack offline 5.4.938.0 vai no runtime semeado e o
   pin da CÓPIA é ajustado (o 5.4.932.1 fiel está 404 — a mesma DECISÃO
   B.4 nº 1; a cópia é apagada ao fim da fatia). Uso:
   node scripts/capturar-153-b11f14.mjs <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {semearRuntimeFatiaJanela153} from './semente-estado-travado.mjs';

/** O caminho do fake do OpenCode do repositório (nada de cache alheio). */
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = process.env.SUMMA_FATIA_JANELA_PROVA || '/tmp/summa-fatia-janela-prova';
const ORIGEM_DESK = '/tmp/summa-nativo-ref/desk';
const FONTE = path.join(BASE_PROVA, 'ref153');
const PACK938 = path.join(BASE_PROVA, 'pack938');
const BASE = path.join(BASE_PROVA, `153-${tema}`);
const RUNTIME = path.join(BASE, 'runtime');
const iso = criarBaseIsolada('capturar-153-fatia-janela');
const HOME_ISO = path.join(BASE, 'home');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-janela');
const PORTA = 9333 + (tema === 'escuro' ? 7 : 3);
const SHA_PACK = 'b4bd731751d1e60f939481063f791ec5587eca254749d49da0659192660a6979';

const esperar = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Prepara a FONTE própria (desk copiado + electron) uma única vez. */
async function prepararFonte() {
  if (existsSync(path.join(FONTE, 'node_modules/.bin/electron'))) return;
  mkdirSync(BASE_PROVA, {recursive: true});
  rmSync(FONTE, {recursive: true, force: true});
  cpSync(ORIGEM_DESK, FONTE, {recursive: true});
  // @ts-ignore igual ao script da fatia 8 (npm ci cobre a árvore inteira)
  await execFileP('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: FONTE, timeout: 240000});
  await execFileP('node', ['node_modules/electron/install.js'], {cwd: FONTE, timeout: 240000});
  console.log('fonte própria preparada em', FONTE);
}

/** Ajusta o pin do pack NA CÓPIA (o pin fiel 5.4.932.1 responde 404). */
function ajustarPinDaCopia() {
  if (!existsSync(path.join(PACK938, 'pack.json'))) {
    throw new Error(`pack938 ausente em ${PACK938} (b4bd7317… é o sha conferido no download)`);
  }
  const arquivo = path.join(FONTE, 'geogebra-pack.cjs');
  const texto = readFileSync(arquivo, 'utf8');
  if (texto.includes("version:'5.4.938.0'")) return;
  const ajustado = texto
    .replace(/version:'5\.4\.932\.1'/, "version:'5.4.938.0'")
    .replace(/sha256:'[0-9a-f]{64}'/, `sha256:'${SHA_PACK}'`)
    .replace(/bytes:\d+/, 'bytes:33443047');
  if (!ajustado.includes("version:'5.4.938.0'")) throw new Error('pin da cópia não ajustou');
  writeFileSync(arquivo, ajustado);
  console.log('pin do pack ajustado NA CÓPIA para 5.4.938.0 (sha conferido)');
}

/** Envia um comando CDP e devolve o resultado. */
function cdp(ws, id, metodo, params = {}) {
  return new Promise((resolve, reject) => {
    const aoReceber = (/** @type {any} */ evento) => {
      const msg = JSON.parse(String(evento.data));
      if (msg.id !== id) return;
      ws.removeEventListener('message', aoReceber);
      if (msg.error) reject(new Error(`${metodo}: ${JSON.stringify(msg.error)}`));
      else resolve(msg.result);
    };
    ws.addEventListener('message', aoReceber);
    ws.send(JSON.stringify({id, method: metodo, params}));
  });
}

/** Avalia uma expressão no alvo CDP e devolve o valor (erros viram null). */
async function avaliar(ws, idInicial, expressao) {
  const res = await cdp(ws, idInicial, 'Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
  if (res?.exceptionDetails) return null;
  return res?.result?.value ?? null;
}

/** Abre um alvo CDP (página principal ou do applet) pelo trecho da URL.
    Teto de 480 s (era 60 s): na fatia pixels o boot frio no HD externo
    passou de 180 s medido — `sample` do Electron mostrou a thread
    principal em `uv_fs_read`/`read()` síncrono carregando módulos do
    disco externo disputado, minutos de leitura fria. */
async function abrirAlvo(trecho, limiteMs = 480000) {
  const limite = Date.now() + limiteMs;
  for (;;) {
    try {
      // Timeout por tentativa: sem ele um fetch pendurado no CDP que
      // aceita e não responde nunca volta — o teto acima não valia.
      const resp = await fetch(`http://127.0.0.1:${PORTA}/json/list`, {signal: AbortSignal.timeout(5000)});
      const lista = await resp.json();
      const alvo = lista.find((/** @type {any} */ a) => String(a.url || '').includes(trecho));
      if (alvo?.webSocketDebuggerUrl) {
        const ws = new WebSocket(alvo.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.addEventListener('open', () => resolve(undefined), {once: true});
          ws.addEventListener('error', reject, {once: true});
        });
        return {ws, url: alvo.url};
      }
    } catch { /* CDP ainda subindo */ }
    if (Date.now() > limite) throw new Error(`alvo "${trecho}" não apareceu no CDP`);
    await esperar(400);
  }
}

/** Clique de mouse real (CDP Input) no centro do elemento avaliado. */
async function clicarElemento(ws, seletor) {
  let ret = null;
  // 180 s (era 30 s): mesmo boot frio lento da fatia pixels.
  const limite = Date.now() + 180000;
  while (Date.now() < limite && !ret) {
    ret = await avaliar(ws, 640, `(() => { const el = document.querySelector(${JSON.stringify(seletor)}); if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 ? {x: r.x + r.width / 2, y: r.y + r.height / 2} : null; })()`);
    if (!ret) await esperar(400);
  }
  if (!ret) throw new Error(`elemento ${seletor} não achado para clicar`);
  await cdp(ws, 641, 'Input.dispatchMouseEvent', {type: 'mousePressed', x: ret.x, y: ret.y, button: 'left', clickCount: 1});
  await cdp(ws, 642, 'Input.dispatchMouseEvent', {type: 'mouseReleased', x: ret.x, y: ret.y, button: 'left', clickCount: 1});
}

await prepararFonte();
ajustarPinDaCopia();
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
semearRuntimeFatiaJanela153({
  raiz: RUNTIME, tema, opencodePath: ambiente_fake_path(), pack938: PACK938, homeIso: HOME_ISO,
  criarSessao: (opcoes) => createRequire(path.join(FONTE, 'package.json'))('./src/agents/conversations.cjs').createNativeConversation(opcoes),
});
/* Guarda da matéria sintética ANTES do lançamento (fatia pixels,
   transplante reprep2): sem o marcador "Cálculo ILucas" na semente,
   aborta sem fotografar nada. A guarda de DOM pós-boot segue abaixo. */
conferirSementeSintetica(RUNTIME, 'Cálculo ILucas');
const fakeLog = path.join(BASE, `fake153-ggb14-${tema}.log`);
/* ELECTRON_RUN_AS_NODE=1 vem do ambiente do harness e faria o
   Electron rodar como node puro (o `protocol` fiel some): fora do filho. */
const ambiente153 = ambienteIsolado(iso, {});
const filho = lancarAppIsolado(iso, process.execPath, [
  path.join(FONTE, 'node_modules/electron/cli.js'), FONTE, ...argumentosElectronIsolados(iso),
  `--remote-debugging-port=${PORTA}`, '--no-sandbox', '--lang=pt-BR',
], {
  env: ambienteIsolado(iso, {
    LEARNING_DESK_DIR: FONTE, LEARNING_DESK_RUNTIME: RUNTIME,
    LEARNING_DESK_OPENCODE: ambiente_fake_path(),
    SUMMA_CASCA_LOG: path.join(RUNTIME, 'desk.log'),
    FAKE_OPENCODE_LOG: fakeLog,
  }),
  stdio: ['ignore', 'pipe', 'pipe'],
});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** Encerra o processo da prova (SIGTERM, depois SIGKILL). O filho
    é o cli.js do Electron, que sobe o binário Electron como filho:
    matar só o cli.js orfana o Electron (medido na fatia pixels),
    então os filhos diretos vão junto antes. */
async function derrubar() {
  try {
    const {stdout} = await execFileP('pgrep', ['-P', String(filho.pid)]);
    for (const pid of String(stdout).split('\n').map(Number).filter((n) => n > 0)) {
      try { process.kill(pid, 'SIGTERM'); } catch { /* já saiu */ }
    }
  } catch { /* sem filhos */ }
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
}

/** As imagens data: das bolhas do usuário na página principal. */
function expressaoBolhas() {
  return `[...document.querySelectorAll('#messages .message.user img')].filter((img) => String(img.src || '').startsWith('data:image/')).length`;
}

/** Audita a imagem da bolha indicada: tamanho natural e pixels não-brancos. */
async function auditarBolha(/** @type {any} */ ws, /** @type {number} */ indice) {
  return avaliar(ws, 700 + indice, `(() => {
    const imgs = [...document.querySelectorAll('#messages .message.user img')].filter((img) => String(img.src || '').startsWith('data:image/'));
    const img = imgs[${indice}];
    if (!img) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return {naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, naoBrancos: -1};
    ctx.drawImage(img, 0, 0, 64, 64);
    const d = ctx.getImageData(0, 0, 64, 64).data;
    let naoBrancos = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) naoBrancos += 1; }
    return {naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, srcLength: img.src.length, naoBrancos};
  })()`);
}

/** Salva o PNG da bolha indicada (o dataUrl do ggbShot) e o devolve. */
async function salvarPngDaBolha(/** @type {any} */ ws, /** @type {number} */ indice, /** @type {string} */ rotulo) {
  const src = await avaliar(ws, 720 + indice, `(() => {
    const imgs = [...document.querySelectorAll('#messages .message.user img')].filter((img) => String(img.src || '').startsWith('data:image/'));
    return imgs[${indice}]?.src || null;
  })()`);
  if (typeof src !== 'string' || !src.startsWith('data:image/png;base64,')) {
    throw new Error(`${rotulo}: sem PNG dataUrl na bolha ${indice} (veio ${String(src).slice(0, 40)})`);
  }
  const destino = path.join(CAPTURAS, `153-${tema}-${rotulo}.png`);
  writeFileSync(destino, Buffer.from(src.slice('data:image/png;base64,'.length), 'base64'));
  return destino;
}

/** Espera o turno liquidar (composer habilitado, sem pulse) como o usuário vê. */
async function esperarLiquidar(/** @type {any} */ ws) {
  const limite = Date.now() + 60000;
  while (Date.now() < limite) {
    const livre = await avaliar(ws, 750, `(() => { const c = document.querySelector('#composer-field'); return !!c && !c.disabled && !document.querySelector('.live-pulse'); })()`);
    if (livre === true) return true;
    await esperar(400);
  }
  return false;
}

/** Espera o applet assentar: a assinatura de geometria (raiz, canvas,
    painel Álgebra e objetos) igual em 3 leituras seguidas, sondando a
    cada 700 ms com teto de 45 s. Sem assentamento no teto, loga e
    segue — o ggbShot sai com o que houver, como o gesto da pessoa. */
async function esperarAssentamentoApplet(/** @type {any} */ ws, /** @type {string} */ rotulo) {
  const EXPRESSAO = `(() => {
    const lonas = [...document.querySelectorAll('canvas')].map((c) => [c.width, c.height]);
    const alg = [...document.querySelectorAll('[class*="algebra" i]')].slice(0, 6).map((el) => [String(el.className).slice(0, 48), el.clientHeight, el.scrollHeight, el.childElementCount]);
    const cont = [...document.querySelectorAll('[class*="algebra" i]')].find((el) => el.childElementCount >= 3);
    const fileiras = cont ? [...cont.children].slice(0, 8).map((el) => [el.offsetTop, el.offsetHeight]) : null;
    const objetos = window.ggbApplet ? window.ggbApplet.getAllObjectNames() : '';
    return JSON.stringify({raiz: [document.documentElement.clientWidth, document.documentElement.clientHeight], lonas, alg, fileiras, objetos});
  })()`;
  const limite = Date.now() + 45000;
  let anterior = null;
  let seguidas = 0;
  let leituras = 0;
  while (Date.now() < limite) {
    const sig = await avaliar(ws, 830, EXPRESSAO);
    leituras++;
    console.log(`assentamento-fiel ${rotulo}: leitura ${leituras} ${String(sig).slice(0, 260)}`);
    if (sig && sig === anterior) seguidas++;
    else { anterior = sig; seguidas = sig ? 1 : 0; }
    if (seguidas >= 3) {
      console.log(`assentamento-fiel ${rotulo}: ESTÁVEL após ${leituras} leituras`);
      return true;
    }
    await esperar(700);
  }
  console.log(`assentamento-fiel ${rotulo}: NÃO assentou no teto de 45 s (${leituras} leituras)`);
  return false;
}

/* Coordenadas do menu nativo da 1.5.3 medidas nesta máquina (barra
   do SO com o app Electron à frente; foto na sondagem da fatia): o
   título Estudar/Study e o item Conferir GeoGebra (2º do submenu),
   clicados por CGEvent — o osascript não tem autorização de
   acessibilidade para o node aqui (medido no lado porte). */
const MENU_ESTUDAR_153 = {x: 212, y: 12};
const MENU_ITEM_GGB_153 = {x: 270, y: 74};

/** O pid do processo Electron (filho do cli.js), para gestos e foto. */
async function pidDoElectron(/** @type {number} */ pidPai) {
  const {stdout} = await execFileP('pgrep', ['-P', String(pidPai)]);
  const pid = Number(String(stdout).trim().split('\n')[0]);
  if (!Number.isInteger(pid) || pid <= 0) throw new Error(`pid do Electron não resolvido (pgrep -P ${pidPai})`);
  return pid;
}

/** Foto da maior janela do pid do Electron no destino dado (fatia 14B:
    uma foto por gesto, logo após o gesto liquidar). */
async function fotografarJanelaPorGesto(/** @type {number} */ pidElectron, /** @type {string} */ destinoFoto) {
  const janelas = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janelas.swift'), String(pidElectron)]);
  const maior = String(janelas.stdout).trim().split('\n').filter(Boolean)
    .map((linha) => { const p = linha.trim().split(/\s+/); const g = (p[1] || '').split(','); return {wid: p[0], area: Number(g[2]) * Number(g[3])}; })
    .sort((a, b) => b.area - a.area)[0];
  if (!maior) throw new Error('nenhuma janela do pid na lista');
  await execFileP('screencapture', ['-x', '-o', '-l', maior.wid, destinoFoto]);
  console.log(`foto-janela: ${destinoFoto}`);
}

/** Clica Estudar > Conferir GeoGebra na barra de menus do SO (coords reais). */
async function clicarItemDeMenu(/** @type {number} */ pidPai) {
  const pid = await pidDoElectron(pidPai);
  const gestos = path.join(RAIZ_SCRIPTS, 'gestos.swift');
  await execFileP('swift', [gestos, String(pid), 'clickabs', String(MENU_ESTUDAR_153.x), String(MENU_ESTUDAR_153.y)], {timeout: 30000});
  await esperar(1000);
  const fotoMenu = path.join(CAPTURAS, `153-${tema}-menu-so.png`);
  try {
    await execFileP('screencapture', ['-x', '-o', `-R${MENU_ESTUDAR_153.x - 10},28,420,240`, fotoMenu]);
  } catch { /* evidência opcional */ }
  await execFileP('swift', [gestos, String(pid), 'clickabs', String(MENU_ITEM_GGB_153.x), String(MENU_ITEM_GGB_153.y)], {timeout: 30000});
  await esperar(1200);
  const fotoDepois = path.join(CAPTURAS, `153-${tema}-menu-so-depois.png`);
  try {
    await execFileP('screencapture', ['-x', '-o', `-R${MENU_ESTUDAR_153.x - 10},28,420,240`, fotoDepois]);
  } catch { /* evidência opcional */ }
  return `cliques em Estudar (${MENU_ESTUDAR_153.x},${MENU_ESTUDAR_153.y}) e no item (${MENU_ITEM_GGB_153.x},${MENU_ITEM_GGB_153.y}); foto ${fotoMenu}; foto-depois ${fotoDepois}`;
}

try {
  const principal = await abrirAlvo('index.html');
  console.log(`alvo principal: ${principal.url}`);
  await cdp(principal.ws, 800, 'Runtime.enable');
  for (let volta = 0; volta < 120; volta++) {
    const achou = await avaliar(principal.ws, 890, `document.body && document.body.textContent.includes('Cálculo ILucas')`).catch(() => false);
    if (achou) break;
    await esperar(500);
  }
  exigirMateriaSintetica(String(await avaliar(principal.ws, 891, `document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Cálculo ILucas');
  // Aba GeoGebra por clique real; o applet offline carrega de mesa-ggb://.
  // O clique por coordenadas pode cair sob o banner de update que a
  // 1.5.3 isolada mostra no boot (medido): se a view não abrir em 8s,
  // o fallback é o clique DOM do botão (o gesto provado é o ⌘⇧G/menu).
  await clicarElemento(principal.ws, '.ggb-tab');
  let appletOk = true;
  try {
    await abrirAlvo('mesa-ggb://', 8000);
  } catch {
    appletOk = false;
  }
  if (!appletOk) {
    const clicado = await avaliar(principal.ws, 645, `(() => { const b = document.querySelector('.ggb-tab'); if (!b) return 'sem-botao'; b.click(); return 'clicado'; })()`);
    console.log(`fallback clique DOM na aba: ${clicado}`);
  }
  const applet = await abrirAlvo('mesa-ggb://');
  console.log(`alvo applet (offline): ${applet.url}`);
  await cdp(applet.ws, 801, 'Runtime.enable');
  const prontoLimite = Date.now() + 60000;
  let pronto = false;
  while (Date.now() < prontoLimite) {
    pronto = await avaliar(applet.ws, 802, `window.__ggbReady === true`) === true;
    if (pronto) break;
    await esperar(500);
  }
  console.log(`applet pronto (offline): ${pronto ? 'sim' : 'NÃO'}`);
  for (const comando of ['A=(1, 2)', 'B=(4, 1)', 'Line(A, B)']) {
    const ok = await avaliar(applet.ws, 803, `window.ggbApplet ? window.ggbApplet.evalCommand(${JSON.stringify(comando)}) : null`);
    console.log(`comando ${comando}: ${ok}`);
  }
  await esperar(1200);
  await esperarAssentamentoApplet(applet.ws, 'atalho');
  const nomes = await avaliar(applet.ws, 804, `window.ggbApplet ? window.ggbApplet.getAllObjectNames() : ''`);
  console.log(`objetos: ${nomes}`);

  /* Limpeza de cenário (registrada): a 1.5.3 isolada abre o modal de
     Novidades no boot e ele cobre a janela — o keydown cai no modal e
     o capturePage da view falha. Fechar os diálogos por DOM antes dos
     gestos; o gesto provado continua sendo tecla/menu reais. */
  for (let volta = 0; volta < 4; volta++) {
    const fechados = await avaliar(principal.ws, 820, `(() => {
      const botoes = [...document.querySelectorAll('button')].filter((b) => {
        const t = (b.textContent || '') + ' ' + (b.getAttribute('aria-label') || '');
        return /Entendi|Fechar|fechar|×/.test(t) && b.offsetParent !== null;
      });
      botoes.forEach((b) => b.click());
      return botoes.length;
    })()` );
    console.log(`limpeza de modais (volta ${volta}): ${fechados} botões`);
    if (!fechados) break;
    await esperar(700);
  }

  // Gesto 1: a tecla ⌘⇧G com o foco na página principal (CDP Input).
  // A janela precisa estar à frente: o capturePage da view falha com
  // UnknownVizError quando a janela está oculta (medido na 1ª corrida).
  const pidElectron = await pidDoElectron(filho.pid);
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pidElectron), 'wait', '600'], {timeout: 30000});
  await clicarElemento(principal.ws, '#composer-field');
  await esperar(300);
  await cdp(principal.ws, 810, 'Input.dispatchKeyEvent', {type: 'keyDown', key: 'G', code: 'KeyG', modifiers: 12, windowsVirtualKeyCode: 71, nativeVirtualKeyCode: 32});
  await cdp(principal.ws, 811, 'Input.dispatchKeyEvent', {type: 'keyUp', key: 'G', code: 'KeyG', modifiers: 12, windowsVirtualKeyCode: 71, nativeVirtualKeyCode: 32});
  const bolha1Limite = Date.now() + 60000;
  let bolhas = 0;
  while (Date.now() < bolha1Limite) {
    bolhas = await avaliar(principal.ws, 812, expressaoBolhas()) || 0;
    if (bolhas >= 1) break;
    await esperar(500);
  }
  console.log(`atalho ⌘⇧G: bolhas com captura=${bolhas}`);
  if (bolhas >= 1) {
    const destino = await salvarPngDaBolha(principal.ws, 0, 'atalho');
    const auditoria = await auditarBolha(principal.ws, 0);
    console.log(`atalho-ok png=${destino} auditoria=${JSON.stringify(auditoria)}`);
  }

  const liquidou1 = await esperarLiquidar(principal.ws);
  console.log(`turno do atalho liquidou: ${liquidou1 ? 'sim' : 'NÃO'}`);
  // Fatia 14B: foto própria do gesto do atalho (1 bolha), logo após liquidar.
  if (bolhas >= 1) {
    await esperar(800);
    await fotografarJanelaPorGesto(pidElectron, path.join(CAPTURAS, `153-${tema}-janela-atalho.png`));
  }

  // Gesto 2: o clique real no item de menu Estudar > Conferir GeoGebra.
  // Assentamento refeito antes do gesto; até 2 tentativas de clique
  // (a falha intermitente medida nas fatias anteriores entra no log
  // por tentativa, com as fotos menu-so/menu-so-depois de cada uma).
  await esperarAssentamentoApplet(applet.ws, 'menu');
  for (let tentativa = 1; tentativa <= 2 && bolhas < 2; tentativa++) {
    let cliqueMenu = '';
    try {
      cliqueMenu = await clicarItemDeMenu(filho.pid);
    } catch (erro) {
      cliqueMenu = `erro: ${erro instanceof Error ? erro.message : String(erro)}`;
    }
    console.log(`clique no item de menu (tentativa ${tentativa}): ${cliqueMenu || '<sem saída>'}`);
    const bolha2Limite = Date.now() + 45000;
    while (Date.now() < bolha2Limite) {
      bolhas = await avaliar(principal.ws, 813, expressaoBolhas()) || 0;
      if (bolhas >= 2) break;
      await esperar(500);
    }
    console.log(`item de menu (tentativa ${tentativa}): bolhas com captura=${bolhas}`);
  }
  if (bolhas >= 2) {
    const destino = await salvarPngDaBolha(principal.ws, 1, 'menu');
    const auditoria = await auditarBolha(principal.ws, 1);
    console.log(`menu-ok png=${destino} auditoria=${JSON.stringify(auditoria)}`);
  }
  await esperarLiquidar(principal.ws);
  await esperar(1200);

  // Fatia 14B: foto própria do gesto do menu (estado pós-clique, com as
  // bolhas acumuladas da sessão). A -janela.png da fatia 14 fica intacta
  // no repositório; esta é o arquivo por gesto pedido na revisão.
  await fotografarJanelaPorGesto(pidElectron, path.join(CAPTURAS, `153-${tema}-janela-menu.png`));

  // Persistência da geometria: os bounds que o host fiel gravou no
  // desk.json isolado (o `deskPayload` do último persist).
  try {
    const deskFinal = JSON.parse(readFileSync(path.join(RUNTIME, 'desk.json'), 'utf8'));
    console.log(`bounds-finais desk.json: ${JSON.stringify(deskFinal.bounds)}`);
  } catch (erro) {
    console.log(`bounds-finais desk.json: leitura falhou (${erro instanceof Error ? erro.message : String(erro)})`);
  }
} finally {
  await derrubar();
  const linhas = log.join('').split('\n').filter((l) => /ggb|Geogebra|45:/i.test(l));
  console.log(`--- log filtrado (${linhas.length} linhas) ---`);
  for (const linha of linhas.slice(-30)) console.log(linha);
}
