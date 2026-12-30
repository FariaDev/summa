// @ts-check
/* B.11 D2/D3 — lado 1.5.3 isolada: abre a Mesa, clica na aba Livre
   (#course-tabs button[data-id="mesa-free"]) por CDP e captura nos
   dois temas. CópiaFONTE própria em /tmp/summa-b11f19-prova/ref153
   (desk copiado + npm ci), runtime e HOME isolados; a cópia é
   apagada ao fim da fatia. com a sessão livre semeada com um material (free/<id>/workspace.json).
   Uso: node scripts/capturar-153-b11d2d3.mjs <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {presetB11d2d3Fiel} from './semente-estado-travado.mjs';

/** O caminho do fake do OpenCode do repositório (nada de cache alheio). */
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11d2d3-prova';
const ORIGEM_DESK = '/tmp/summa-nativo-ref/desk';
const FONTE = path.join(BASE_PROVA, 'ref153');
const BASE = path.join(BASE_PROVA, `153-${tema}`);
const RUNTIME = path.join(BASE, 'runtime');
const iso = criarBaseIsolada('capturar-153-b11d2d3');
const HOME_ISO = path.join(BASE, 'home');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11d2d3');
const PORTA = 9350 + (tema === 'escuro' ? 4 : 0);
const BIN_ELECTRON = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');

const esperar = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Prepara a FONTE própria (desk copiado + electron) uma única vez. */
async function prepararFonte() {
  if (existsSync(BIN_ELECTRON)) return;
  mkdirSync(BASE_PROVA, {recursive: true});
  rmSync(FONTE, {recursive: true, force: true});
  cpSync(ORIGEM_DESK, FONTE, {recursive: true});
  // @ts-ignore igual ao script da fatia 16 (npm ci cobre a árvore inteira)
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

/** Avalia uma expressão no alvo CDP e devolve o valor (erros viram null). */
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

/** Geometria "<numero> <x>,<y>,<largura>,<altura>" da janela do pid. */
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
const conversations = createRequire(path.join(FONTE, 'package.json'))('./src/agents/conversations.cjs');
const agoraIso = new Date().toISOString();
presetB11d2d3Fiel({
  runtime: RUNTIME, homeIso: HOME_ISO, opencodePath: ambiente_fake_path(), tema, agoraIso,
  criarSessao: (/** @type {{runtime: string, courseId: string, engine: string}} */ opcoes) => conversations.createNativeConversation(opcoes),
});
const ambiente153 = ambienteIsolado(iso, {});
/* ELECTRON_RUN_AS_NODE=1 vem do ambiente do harness e faria o
   Electron rodar como node puro: fora do filho (fatia 16). */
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
const linhas19 = [];
try {
  ws = await abrirAlvo('index.html');
  /* Mesa pronta: abas de matéria montadas e campo de busca presente. */
  const limiteMesa = Date.now() + 90000;
  let mesaPronta = false;
  while (Date.now() < limiteMesa && !mesaPronta) {
    mesaPronta = await avaliar(ws, 800, `(() => {
      const abas = document.querySelectorAll('#course-tabs button').length;
      return !!document.querySelector('#palette-field') && abas > 0;
    })()`) === true;
    if (!mesaPronta) await esperar(500);
  }
  exigirMateriaSintetica(String(await avaliar(ws, 890, `document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Cálculo ILucas');
  console.log(`mesa pronta: ${mesaPronta ? 'sim' : 'NÃO (timeout)'}`);
  if (!mesaPronta) throw new Error('a mesa da 1.5.3 não ficou pronta');

  /* As abas nascem travadas (busy/connecting) e o clique em botão
     disabled é ignorado: espera habilitar, clica e, se a troca não
     assentar em 15 s, clica de novo (teto de 3 cliques). */
  let clicada = '(nunca)';
  let livreAtiva = false;
  for (let tentativa = 1; tentativa <= 3 && !livreAtiva; tentativa += 1) {
    const limiteHabilita = Date.now() + 90000;
    let habilitada = false;
    while (Date.now() < limiteHabilita && !habilitada) {
      habilitada = await avaliar(ws, 801, `(() => {
        const btn = document.querySelector('#course-tabs button[data-id="mesa-free"]');
        return !!btn && !btn.disabled;
      })()`) === true;
      if (!habilitada) await esperar(500);
    }
    console.log(`aba Livre habilitada (tentativa ${tentativa}): ${habilitada ? 'sim' : 'NÃO (timeout)'}`);
    if (!habilitada) throw new Error('a aba mesa-free nunca habilitou');
    clicada = await avaliar(ws, 802, `(() => {
      const btn = document.querySelector('#course-tabs button[data-id="mesa-free"]');
      if (!btn) return '(aba mesa-free ausente)';
      btn.click();
      return 'clicada';
    })()`) ?? '(null)';
    console.log(`aba Livre: ${clicada} (tentativa ${tentativa})`);
    if (clicada !== 'clicada') throw new Error(`aba Livre não clicável: ${clicada}`);
    const limiteTentativa = Date.now() + 15000;
    while (Date.now() < limiteTentativa && !livreAtiva) {
      livreAtiva = await avaliar(ws, 803, `document.querySelector('#course-tabs button.active')?.dataset?.id === 'mesa-free'`) === true;
      if (!livreAtiva) await esperar(500);
    }
    console.log(`aba Livre ativa após clique ${tentativa}: ${livreAtiva ? 'sim' : 'não'}`);
  }
  console.log(`aba Livre ativa: ${livreAtiva ? 'sim' : 'NÃO (timeout)'}`);
  if (!livreAtiva) throw new Error('a aba Livre nunca virou a ativa');
  await esperar(2500);

  const estado = await avaliar(ws, 804, `(() => ({
    ativa: document.querySelector('#course-tabs button.active')?.dataset?.id || '-',
    titulo: document.title || '-',
  }))()`);
  linhas19.push(`ativa=${estado?.ativa ?? '-'} titulo=${estado?.titulo ?? '-'}`);
  const geo = await geometriaJanela(filho.pid);
  console.log(`janela: ${geo}`);
  if (process.env.SUMMA_B11D2D3_MENU === '1') {
    /* F6: abre o menu ••• da barra da sessão livre (Montar PDF /
       Adicionar à matéria / Criar matéria) e fotografa com ele aberto. */
    const candidatos = await avaliar(ws, 805, `(() => [...document.querySelectorAll('button')]
      .map((b) => { const r = b.getBoundingClientRect();
        return {rotulo: ((b.getAttribute('aria-label') || '') + '|' + (b.title || '') + '|' + (b.textContent || '')).trim().slice(0, 40),
          x: Math.round(r.x), y: Math.round(r.y)}; })
      .filter((c) => /•••|…|mais|opç/i.test(c.rotulo) && c.y < 200 && c.x < 1620))()`) ?? [];
    console.log(`candidatos ••• da sessão: ${JSON.stringify(candidatos)}`);
    await avaliar(ws, 806, `(() => { const b = document.querySelector('button[aria-label="Mais opções da sessão"]');
      if (!b) return '(Mais opções da sessão não achado)';
      b.click(); return 'clicado'; })()`);
    await esperar(1500);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-livre-menu.png`));
  } else {
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-livre.png`));
  }
} finally {
  const destinoLog = path.join(CAPTURAS, `153-${tema}-livre.log`);
  writeFileSync(destinoLog, `${linhas19.join('\n')}\n`);
  console.log(`--- estado (${linhas19.length} linhas) em ${destinoLog}; log bruto ${log.join('').split('\n').length} linhas ---`);
  await derrubar();
  try { ws?.close(); } catch { /* já fechado */ }
}
