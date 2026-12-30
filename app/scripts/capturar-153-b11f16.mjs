// @ts-check
/* B.11 fatia 16 — lado 1.5.3 isolada: auditoria de acessibilidade com
   o MESMO inventário e a MESMA vigia da sonda acess16 do porte
   (scripts/provar-tauri-b11f16.mjs), dirigidos por CDP: inventário
   dos tabbables, Tab real por CGEvent (3 + 27) com foto do anel,
   árvore AX da janela principal, abertura real das Configurações e
   20 Tab com o diálogo modal aberto. CópiaFONTE própria em
   /tmp/summa-b11f16-prova/ref153 (desk copiado + npm ci), runtime e
   HOME isolados; a cópia é apagada ao fim da fatia. Uso:
   node scripts/capturar-153-b11f16.mjs <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {presetB11f16Fiel} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

/** O caminho do fake do OpenCode do repositório (nada de cache alheio). */
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11f16-prova';
const ORIGEM_DESK = '/tmp/summa-nativo-ref/desk';
const FONTE = path.join(BASE_PROVA, 'ref153');
const BASE = path.join(BASE_PROVA, `153-${tema}`);
const RUNTIME = path.join(BASE, 'runtime');
const iso = criarBaseIsolada('capturar-153-b11f16');
const HOME_ISO = path.join(BASE, 'home');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f16');
const PORTA = 9346 + (tema === 'escuro' ? 4 : 0);
const BIN_ELECTRON = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');

/** @type {string[]} */
const linhas16 = [];
/** @param {string} linha */
function registrar16(linha) {
  linhas16.push(linha);
  console.log(linha);
}

const esperar = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Prepara a FONTE própria (desk copiado + electron) uma única vez. */
async function prepararFonte() {
  if (existsSync(BIN_ELECTRON)) return;
  mkdirSync(BASE_PROVA, {recursive: true});
  rmSync(FONTE, {recursive: true, force: true});
  cpSync(ORIGEM_DESK, FONTE, {recursive: true});
  // @ts-ignore igual ao script da fatia 14 (npm ci cobre a árvore inteira)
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

/** A sonda na página: inventário + vigia de foco (espelho da acess16). */
const EXPRESSAO_SONDA16 = `(() => {
  const nome = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 48)).trim();
  const descrever = (el) => {
    if (!(el instanceof Element)) return '(nenhum)';
    const sombra = el.shadowRoot?.activeElement;
    const dentro = sombra ? '>' + sombra.tagName.toLowerCase() + '#' + (sombra.id || '-') : '';
    return el.tagName.toLowerCase() + '#' + (el.id || '-') + dentro + ' nome="' + nome(el) + '"';
  };
  const tabbables = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')]
    .filter((el) => el instanceof HTMLElement && el.tabIndex >= 0 && !el.hasAttribute('disabled')
      && !!el.getClientRects().length && !el.closest('[hidden]'))
    .map((el) => el.tagName.toLowerCase() + '#' + (el.id || '-') + '[' + (el.getAttribute('role') || '-') + '] "' + nome(el) + '"');
  const dialogos = [...document.querySelectorAll('dialog')]
    .map((d) => d.id + ':' + (d.getAttribute('aria-labelledby') || d.getAttribute('aria-label') || '-'));
  window.__focos16 = [];
  /* Síncrono: rAF não roda com a janela oculta e a parada se perderia. */
  document.addEventListener('focusin', () => {
    const el = document.activeElement;
    const cs = el instanceof Element ? getComputedStyle(el) : null;
    window.__focos16.push('foco=' + descrever(el) + ' anel=' + (cs ? cs.outlineStyle + '/' + cs.outlineWidth + '/' + cs.outlineColor : '-'));
  }, true);
  return {tabbables, dialogos, ativo: descrever(document.activeElement)};
})()`;

/** Geometria "<numero> <x>,<y>,<largura>,<altura>" da janela do pid. */
async function geometriaJanela(pid) {
  const res = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], {timeout: 60000});
  return String(res.stdout).trim();
}

/** Uma leva de Tab reais (CGEvent) numa chamada só do gestos.swift:
    abre com clique na barra de título (ativa a janela sem tocar o
    DOM — a GUI é compartilhada e outra app pode roubar o foco). */
async function dirigirTabs(pid, quantos, pausaMs) {
  const args = [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), 'click', '0.5', '0.02', 'wait', '400'];
  for (let i = 0; i < quantos; i += 1) args.push('key', 'tab', 'wait', String(pausaMs));
  args.push('wait', '700');
  await execFileP('swift', args, {timeout: 120000});
  console.log(`tabs x${quantos} dirigidos`);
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
presetB11f16Fiel({
  runtime: RUNTIME, homeIso: HOME_ISO, tema, opencodePath: ambiente_fake_path(),
  criarSessao: (opcoes) => createRequire(path.join(FONTE, 'package.json'))('./src/agents/conversations.cjs').createNativeConversation(opcoes),
});
const fakeLog = path.join(BASE, `fake153-a11y16-${tema}.log`);
/* ELECTRON_RUN_AS_NODE=1 vem do ambiente do harness e faria o
   Electron rodar como node puro: fora do filho (fatia 14). */
const ambiente153 = ambienteIsolado(iso, {});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
const filho = lancarAppIsolado(iso, BIN_ELECTRON, [
  FONTE, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${PORTA}`, '--no-sandbox', '--lang=pt-BR',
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

  const sonda = await avaliar(ws, 801, EXPRESSAO_SONDA16);
  const tabbables = Array.isArray(sonda?.tabbables) ? sonda.tabbables : [];
  for (let i = 0; i < tabbables.length; i += 8) {
    registrar16(`inventario ${i}-${Math.min(i + 8, tabbables.length)}/${tabbables.length} ${tabbables.slice(i, i + 8).join(' ; ')}`);
  }
  registrar16(`dialogos ${Array.isArray(sonda?.dialogos) ? sonda.dialogos.join(' ') : '-'}`);
  registrar16(`inicio ativo=${sonda?.ativo ?? '-'}`);
  registrar16('vigia-ligada');

  const geo = await geometriaJanela(filho.pid);
  console.log(`janela: ${geo}`);
  await dirigirTabs(filho.pid, 3, 500);
  const ativoApos3 = await avaliar(ws, 806, `document.activeElement ? document.activeElement.tagName.toLowerCase() + '#' + (document.activeElement.id || '-') : '(nenhum)'`);
  const focosApos3 = await avaliar(ws, 807, `window.__focos16 ? window.__focos16.length : -1`);
  registrar16(`apos-tab3 ativo=${ativoApos3 ?? '-'} focos=${focosApos3 ?? '-'}`);
  await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-anel-tab3.png`));
  await dirigirTabs(filho.pid, 27, 350);

  const destinoAx = path.join(CAPTURAS, `153-${tema}-ax.txt`);
  try {
    const ax = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ax-arvore.swift'), String(filho.pid), '500'], {timeout: 90000});
    writeFileSync(destinoAx, `${ax.stdout}\n${ax.stderr}`);
    console.log(`ax: ${destinoAx} linhas=${String(ax.stdout).split('\n').length}`);
  } catch (erro) {
    const detalhe = erro && typeof erro === 'object' && 'stderr' in erro ? String(erro.stderr).trim() : String(erro);
    writeFileSync(destinoAx, `AX FALHOU: ${detalhe}\n`);
    console.log(`ax FALHOU: ${detalhe.split('\n')[0]}`);
  }

  /* Configurações pela engrenagem e pelo item do menu (cliques reais
     por CDP Input, como a sonda clique do porte). */
  await avaliar(ws, 802, `document.querySelector('#settings-trigger')?.click()`);
  await esperar(700);
  const item = await avaliar(ws, 803, `(() => {
    const achado = [...document.querySelectorAll('#settings-pop button, #settings-pop [role="menuitem"]')]
      .find((b) => /configura/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '')));
    if (achado) { achado.click(); return achado.id || achado.textContent || 'sem-id'; }
    return '(ausente)';
  })()`);
  registrar16(`item-config=${item ?? '-'}`);
  const limiteDialogo = Date.now() + 30000;
  let abriu = false;
  while (Date.now() < limiteDialogo && !abriu) {
    abriu = await avaliar(ws, 804, `document.querySelector('#settings-dialog')?.open === true`) === true;
    if (!abriu) await esperar(500);
  }
  const modal = await avaliar(ws, 805, `document.querySelector('#settings-dialog')?.matches(':modal')`);
  registrar16(`config-dialogo aberto=${abriu} modal=${modal}`);
  await esperar(1000);
  await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-dialogo.png`));
  if (abriu) {
    await dirigirTabs(filho.pid, 20, 300);
    await esperar(700);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-dialogo-tab20.png`));
  }
} finally {
  let focos = [];
  if (ws) {
    focos = await avaliar(ws, 810, `window.__focos16 || []`).catch(() => []);
    if (!Array.isArray(focos)) focos = [];
  }
  for (const foco of focos) registrar16(String(foco));
  const destinoLog = path.join(CAPTURAS, `153-${tema}-sonda16.log`);
  writeFileSync(destinoLog, `${linhas16.join('\n')}\n`);
  console.log(`--- focos16 (${focos.length}) em ${destinoLog}; log bruto ${log.join('').split('\n').length} linhas ---`);
  await derrubar();
  try { ws?.close(); } catch { /* já fechado */ }
}
