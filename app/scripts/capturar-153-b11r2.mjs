// @ts-check
/* B.11 R2 — lado 1.5.3 isolada: runtime sintético com DUAS conversas da
   matéria (descritores nativos com preview/started fixos) e um rótulo em
   `chat-library.json` (favorito+assunto na segunda), bounds lógicos
   1191×763 (=2382×1526 px @2x, o padrão do porte). Abre o diálogo
   "Organizar sessões" pelo clique em `#conv-library` via CDP (o mesmo
   gesto por evaluate das fatias b8/f16) e fotografa a janela nos dois
   temas. Cópia própria em /tmp/summa-b11r2-prova/ref153, apagada ao fim
   da fatia. Uso: node scripts/capturar-153-b11r2.mjs <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {presetB11r2Fiel} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11r2-prova';
const ORIGEM_DESK = '/tmp/summa-nativo-ref/desk';
const FONTE = path.join(BASE_PROVA, 'ref153');
const BASE = path.join(BASE_PROVA, `153-${tema}`);
const RUNTIME = path.join(BASE, 'runtime');
const iso = criarBaseIsolada('capturar-153-b11r2');
const HOME_ISO = path.join(BASE, 'home');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11r2');
const PORTA = 9370 + (tema === 'escuro' ? 4 : 0);
const BIN_ELECTRON = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
/* Os mesmos carimbos dos dois lados da prova (fixos: a data impressa na
   fileira é idêntica nas duas capturas). */
const T1 = 1780000000000;
const T2 = 1780086400000;

/** O caminho do fake do OpenCode do repositório. */
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}

const esperar = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Prepara a FONTE própria (desk copiado + electron) uma única vez. */
async function prepararFonte() {
  if (existsSync(BIN_ELECTRON)) return;
  mkdirSync(BASE_PROVA, {recursive: true});
  rmSync(FONTE, {recursive: true, force: true});
  cpSync(ORIGEM_DESK, FONTE, {recursive: true});
  // @ts-ignore igual ao script das fatias anteriores (npm ci cobre a árvore)
  await execFileP('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: FONTE, timeout: 240000});
  await execFileP('node', ['node_modules/electron/install.js'], {cwd: FONTE, timeout: 240000});
  console.log('fonte própria preparada em', FONTE);
}

/** Envia um comando CDP e devolve o resultado. */
function cdp(ws, id, metodo, params = {}) {
  return new Promise((resolve, reject) => {
    /** @param {MessageEvent} evento */
    const aoReceber = (evento) => {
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

/** Avalia uma expressão no alvo CDP (erros viram null). */
async function avaliar(ws, idInicial, expressao) {
  const res = await cdp(ws, idInicial, 'Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
  if (res?.exceptionDetails) return null;
  return res?.result?.value ?? null;
}

/** Abre o alvo CDP da página principal pelo trecho da URL. */
async function abrirAlvo(trecho, limiteMs = 90000) {
  const limite = Date.now() + limiteMs;
  for (;;) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${PORTA}/json/list`)).json();
      const alvo = lista.find((/** @type {any} */ a) => String(a.url || '').includes(trecho));
      if (alvo?.webSocketDebuggerUrl) {
        const ws = new WebSocket(alvo.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.addEventListener('open', () => resolve(undefined), {once: true});
          ws.addEventListener('error', reject, {once: true});
        });
        return ws;
      }
    } catch { /* CDP ainda subindo */ }
    if (Date.now() > limite) throw new Error(`alvo "${trecho}" não apareceu no CDP`);
    await esperar(400);
  }
}

/** Geometria da janela do pid via janela.swift. */
async function geometriaJanela(pid) {
  const res = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], {timeout: 60000});
  return String(res.stdout).trim();
}

/** Foto só da janela (maior do pid) via screencapture -l. */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

await prepararFonte();
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
presetB11r2Fiel({
  runtime: RUNTIME, homeIso: HOME_ISO, tema, opencodePath: ambiente_fake_path(),
  instanteMs: T1, instante2Ms: T2,
  criarSessao: (opcoes) => createRequire(path.join(FONTE, 'package.json'))('./src/agents/conversations.cjs').createNativeConversation(opcoes),
});
const ambiente153 = ambienteIsolado(iso, {});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
const filho = lancarAppIsolado(iso, BIN_ELECTRON, [
  FONTE, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${PORTA}`, '--no-sandbox', '--lang=pt-BR',
], {
  env: ambienteIsolado(iso, {
    LEARNING_DESK_DIR: FONTE, LEARNING_DESK_RUNTIME: RUNTIME,
    LEARNING_DESK_OPENCODE: ambiente_fake_path(),
  }),
  stdio: ['ignore', 'pipe', 'pipe'],
});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** Encerra o processo da prova (SIGTERM, depois SIGKILL). */
async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
}

let ws = null;
const linhasR2 = [];
try {
  ws = await abrirAlvo('index.html');
  const limiteMesa = Date.now() + 90000;
  let mesaPronta = false;
  while (Date.now() < limiteMesa && !mesaPronta) {
    mesaPronta = await avaliar(ws, 800, `(() => {
      const abas = document.querySelectorAll('#course-tabs button').length;
      return !!document.querySelector('#palette-field') && abas > 0;
    })()`) === true;
    if (!mesaPronta) await esperar(500);
  }
  exigirMateriaSintetica(String(await avaliar(ws, 890, `document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Estudo (B.1)');
  console.log(`mesa pronta: ${mesaPronta ? 'sim' : 'NÃO (timeout)'}`);
  if (!mesaPronta) throw new Error('a mesa da 1.5.3 não ficou pronta');
  await esperar(2500);

  /* Abre o diálogo "Organizar sessões" pelo botão do cabeçalho do tutor
     (o popover de sessões contém #conv-library; o clique por CDP é o
     gesto das fatias b8/f16) e espera as fileiras assentarem. */
  const clicada = await avaliar(ws, 801, `(() => {
    const btn = document.querySelector('#conv-library');
    if (!btn) return '(#conv-library ausente)';
    btn.click();
    return 'clicada';
  })()`);
  console.log(`conv-library: ${clicada}`);
  if (clicada !== 'clicada') throw new Error(`#conv-library não clicável: ${clicada}`);
  const limiteDialogo = Date.now() + 30000;
  let linhas = 0;
  while (Date.now() < limiteDialogo) {
    linhas = await avaliar(ws, 802, `(() => {
      const dialogo = document.querySelector('#chat-library-dialog');
      if (!dialogo || !dialogo.open) return -1;
      return dialogo.querySelectorAll('.chat-library-row').length;
    })()`) ?? -1;
    if (linhas >= 1) break;
    await esperar(500);
  }
  console.log(`fileiras no diálogo: ${linhas}`);
  if (!(linhas >= 1)) throw new Error('o diálogo abriu sem fileiras na 1.5.3');
  await esperar(1200);
  const estado = await avaliar(ws, 803, `(() => ({\n    titulo: document.title || '-',\n    status: document.querySelector('#chat-library-status')?.textContent || '-',\n    fileiras: [...document.querySelectorAll('.chat-library-row')].map((r) => r.textContent.replace(/\\s+/g, ' ').trim()),\n  }))()`);
  linhasR2.push(`titulo=${estado?.titulo ?? '-'} status=${estado?.status ?? '-'}`);
  for (const f of estado?.fileiras || []) linhasR2.push(`fileira: ${f}`);
  console.log(linhasR2.join('\n'));
  const geo = await geometriaJanela(filho.pid);
  console.log(`janela: ${geo}`);
  await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-biblioteca.png`));
} finally {
  const destinoLog = path.join(CAPTURAS, `153-${tema}-biblioteca.log`);
  writeFileSync(destinoLog, `${linhasR2.join('\n')}\n`);
  console.log(`--- estado (${linhasR2.length} linhas) em ${destinoLog}; log bruto ${log.join('').split('\n').length} linhas ---`);
  await derrubar();
  try { ws?.close(); } catch { /* já fechado */ }
}
