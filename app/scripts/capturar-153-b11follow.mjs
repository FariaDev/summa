// @ts-check
/* B.11 capturas-followup — lado 1.5.3 isolada: pares visuais pendentes
   de R1 (diálogo "Fim do dia"), R11 (cartão de nota "Guardar") e R8
   (imagem real do histórico). Runtime sintético mínimo (uma conversa
   nativa opencode), bounds 1191×763 (=2382×1526 px @2x). Gestos por
   CDP evaluate (cliques reais nos elementos, padrão das fatias b8/f16/
   r2); foto só da janela (screencapture -l). Cópia própria em
   /tmp/summa-b11follow-prova/ref153 (ditto/cpSync + npm ci uma vez),
   apagada ao fim da fatia.
   Uso: node scripts/capturar-153-b11follow.mjs <fimdia|nota|historico> <claro|escuro> <foto1.png> [foto2.png] */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {deflateSync} from 'node:zlib';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {escreverSementeServidorB11follow, presetB11followFiel} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const [fluxo, temaArg, foto1, foto2] = process.argv.slice(2);
const tema = temaArg === 'escuro' ? 'escuro' : 'claro';
if (!['fimdia', 'nota', 'historico'].includes(fluxo || '') || !foto1) {
  throw new Error(`uso: capturar-153-b11follow.mjs <fimdia|nota|historico> <claro|escuro> <foto1.png> [foto2.png]; recebido fluxo=${fluxo}`);
}
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11follow-prova';
const ORIGEM_DESK = '/tmp/summa-nativo-ref/desk';
const FONTE = path.join(BASE_PROVA, 'ref153');
const BASE = path.join(BASE_PROVA, `153-${fluxo}-${tema}`);
const RUNTIME = path.join(BASE, 'runtime');
const iso = criarBaseIsolada('capturar-153-b11follow');
const PORTA = 9380 + ({fimdia: 1, nota: 3, historico: 5}[fluxo] || 0) + (tema === 'escuro' ? 1 : 0);
const BIN_ELECTRON = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const T1 = 1780000000000;
const SES_ID = 'ses_b11follow01';
const ONDE = 'Parei na página 3 dos limites.';
const PROX = 'Refazer o exercício 2 amanhã.';

/** O caminho do fake do OpenCode do repositório. */
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}

const esperar = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* CRC32 mínimo para montar o PNG sintético sem dependência. */
const TABELA_CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
/** @param {Buffer} buf @returns {number} */
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABELA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** @param {string} tipo @param {Buffer} dados @returns {Buffer} */
function chunkPng(tipo, dados) {
  const tipoBuf = Buffer.from(tipo, 'ascii');
  const cab = Buffer.alloc(4);
  cab.writeUInt32BE(dados.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tipoBuf, dados])), 0);
  return Buffer.concat([cab, tipoBuf, dados, crc]);
}
/** PNG sintético 640×360: gradiente, círculo laranja e barras — distinto e sem texto. */
function gerarPngSintetico() {
  const W = 640, H = 360;
  const linhas = [];
  for (let y = 0; y < H; y += 1) {
    const linha = Buffer.alloc(1 + W * 3);
    linha[0] = 0;
    for (let x = 0; x < W; x += 1) {
      let r = 24 + Math.floor((x / W) * 40);
      let g = 110 + Math.floor((y / H) * 70);
      let b = 150;
      const dx = x - 200, dy = y - 150;
      if (dx * dx + dy * dy < 90 * 90) { r = 232; g = 122; b = 38; }
      if (y >= 292 && y <= 324 && x >= 40 && x < 600 && Math.floor((x - 40) / 56) % 2 === 0) { r = 245; g = 240; b = 220; }
      if (x < 4 || y < 4 || x >= W - 4 || y >= H - 4) { r = 18; g = 30; b = 44; }
      const o = 1 + x * 3;
      linha[o] = r; linha[o + 1] = g; linha[o + 2] = b;
    }
    linhas.push(linha);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunkPng('IHDR', ihdr),
    chunkPng('IDAT', deflateSync(Buffer.concat(linhas))),
    chunkPng('IEND', Buffer.alloc(0)),
  ]);
}
const PNG_B64 = gerarPngSintetico().toString('base64');

/** Prepara a FONTE própria (desk copiado + electron) uma única vez. */
async function prepararFonte() {
  if (existsSync(BIN_ELECTRON)) return;
  mkdirSync(BASE_PROVA, {recursive: true});
  rmSync(FONTE, {recursive: true, force: true});
  cpSync(ORIGEM_DESK, FONTE, {recursive: true, filter: (src) => !src.includes(`${path.sep}node_modules${path.sep}`) && !src.endsWith(`${path.sep}node_modules`)});
  // @ts-ignore igual ao script das fatias anteriores (npm ci cobre a árvore)
  await execFileP('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: FONTE, timeout: 300000});
  await execFileP('node', ['node_modules/electron/install.js'], {cwd: FONTE, timeout: 300000});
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

/** Foto só da janela (maior do pid) via screencapture -l; confere 2382×1526. */
async function fotografarJanela(pid, destino, linhas) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const geo = await geometriaJanela(pid);
  const [wid] = geo.split(/\s+/);
  linhas.push(`janela: ${geo}`);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  const dims = await execFileP('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino]);
  const m = String(dims.stdout).match(/pixelWidth:\s*(\d+)[\s\S]*pixelHeight:\s*(\d+)/);
  const w = Number(m?.[1]), h = Number(m?.[2]);
  linhas.push(`foto ${destino}: ${w}x${h}`);
  console.log(`foto-janela: ${destino} ${w}x${h}`);
  if (w !== 2382 || h !== 1526) throw new Error(`foto fora do tamanho do par (2382x1526): ${w}x${h} em ${destino}`);
}

await prepararFonte();
mkdirSync(BASE, {recursive: true});
const {pastaCurso} = presetB11followFiel({
  runtime: RUNTIME, homeIso: path.join(BASE, 'home'), tema, opencodePath: ambiente_fake_path(),
  fluxo, pngBase64: PNG_B64, instanteMs: T1,
  criarSessao: (opcoes) => createRequire(path.join(FONTE, 'package.json'))('./src/agents/conversations.cjs').createNativeConversation(opcoes),
});
let caminhoSeed = '';
if (fluxo === 'historico') {
  caminhoSeed = path.join(BASE_PROVA, `fake-seed-${tema}.json`);
  escreverSementeServidorB11follow(caminhoSeed, {sessaoId: SES_ID, instanteMs: T1, pngBase64: PNG_B64});
}
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
const filho = lancarAppIsolado(iso, BIN_ELECTRON, [
  FONTE, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${PORTA}`, '--no-sandbox', '--lang=pt-BR',
], {
  env: ambienteIsolado(iso, {
    LEARNING_DESK_DIR: FONTE, LEARNING_DESK_RUNTIME: RUNTIME,
    LEARNING_DESK_OPENCODE: ambiente_fake_path(),
    ...(caminhoSeed ? {FAKE_OPENCODE_SEED: caminhoSeed} : {}),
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
const linhas = [`fluxo=${fluxo} tema=${tema}`];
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
  linhas.push(`mesa pronta=${mesaPronta ? 'sim' : 'NÃO'}`);
  if (!mesaPronta) throw new Error('a mesa da 1.5.3 não ficou pronta');
  await esperar(2500);

  if (fluxo === 'fimdia') {
    const achar = `(() => { const b = [...document.querySelectorAll('#chat-more-pop button')].find((x) => /encerrar por hoje/i.test(x.textContent || '')); return b ? b.textContent.trim().slice(0, 40) : null; })()`;
    let item = null;
    const ateItem = Date.now() + 60000;
    while (Date.now() < ateItem && !item) {
      await avaliar(ws, 801, `(() => { document.querySelector('#chat-more')?.click(); return 'clicado'; })()`);
      const t0 = Date.now();
      while (Date.now() - t0 < 3000 && !item) {
        item = await avaliar(ws, 802, achar);
        if (!item) await esperar(400);
      }
      if (!item) await esperar(1000);
    }
    linhas.push(`item encerrar=${item ? JSON.stringify(item) : 'ausente'}`);
    if (!item) throw new Error('item "Encerrar por hoje" do menu Mais opções ausente');
    const clicou = await avaliar(ws, 803, `(() => { const b = [...document.querySelectorAll('#chat-more-pop button')].find((x) => /encerrar por hoje/i.test(x.textContent || '')); if (!b) return 'ausente'; b.click(); return 'clicado'; })()`);
    const limiteDlg = Date.now() + 15000;
    let aberto = false;
    while (Date.now() < limiteDlg && !aberto) {
      aberto = await avaliar(ws, 804, `document.querySelector('#end-day-dialog')?.open === true`) === true;
      if (!aberto) await esperar(400);
    }
    linhas.push(`item clicado=${clicou} dialogo aberto=${aberto ? 'sim' : 'não'}`);
    if (!aberto) throw new Error('diálogo Fim do dia não abriu');
    await avaliar(ws, 805, `(() => {
      const onde = document.querySelector('#end-where');
      const prox = document.querySelector('#end-next');
      if (onde) { onde.value = ${JSON.stringify(ONDE)}; onde.dispatchEvent(new Event('input', {bubbles: true})); }
      if (prox) { prox.value = ${JSON.stringify(PROX)}; prox.dispatchEvent(new Event('input', {bubbles: true})); }
      onde?.focus();
      return [onde?.value || '', prox?.value || ''].join('|');
    })()`);
    await esperar(800);
    await fotografarJanela(filho.pid, foto1, linhas);
    const salvou = await avaliar(ws, 806, `(() => { document.querySelector('#end-day-save')?.click(); return document.querySelector('#end-day-save') ? 'clicado' : 'ausente'; })()`);
    const limiteFecha = Date.now() + 15000;
    let fechou = false;
    while (Date.now() < limiteFecha && !fechou) {
      fechou = await avaliar(ws, 807, `document.querySelector('#end-day-dialog')?.open === false`) === true;
      if (!fechou) await esperar(400);
    }
    const candidatos = [path.join(RUNTIME, 'resume.json'), path.join(RUNTIME, 'estudo', 'processo.json')];
    const achado = candidatos.find((c) => existsSync(c));
    linhas.push(`salvar=${salvou} dialogo fechou=${fechou ? 'sim' : 'não'} processo.json=${achado || 'AUSENTE'} ${achado ? readFileSync(achado, 'utf8').replace(/\s+/g, ' ').slice(0, 220) : ''}`);
  } else if (fluxo === 'nota') {
    const limiteCartao = Date.now() + 90000;
    let pendente = false;
    while (Date.now() < limiteCartao && !pendente) {
      pendente = await avaliar(ws, 810, `!!document.querySelector('.note-card .note-save')`) === true;
      if (!pendente) await esperar(500);
    }
    const resumo = await avaliar(ws, 811, `(() => { const c = document.querySelector('.note-card'); return c ? {titulo: c.querySelector('.note-title')?.textContent || '', botoes: [...c.querySelectorAll('button')].map((b) => b.textContent.trim())} : null; })()`);
    linhas.push(`cartão pendente=${pendente ? 'sim' : 'não'} ${JSON.stringify(resumo)}`);
    if (!pendente) throw new Error('cartão de nota pendente (Guardar) não pintou na 1.5.3');
    await esperar(800);
    await fotografarJanela(filho.pid, foto1, linhas);
    await avaliar(ws, 812, `document.querySelector('.note-card .note-save')?.click()`);
    const limiteSalvo = Date.now() + 30000;
    let salvoTxt = '';
    while (Date.now() < limiteSalvo && !salvoTxt) {
      salvoTxt = String(await avaliar(ws, 813, `document.querySelector('.note-card')?.textContent || ''`) || '');
      if (!/Guardada em Notas/.test(salvoTxt)) salvoTxt = '';
      if (!salvoTxt) await esperar(500);
    }
    linhas.push(`salvo=${salvoTxt ? 'sim' : 'não'} texto=${JSON.stringify(salvoTxt.replace(/\s+/g, ' ').trim().slice(0, 180))}`);
    if (foto2) await fotografarJanela(filho.pid, foto2, linhas);
    const dirNotas = path.join(pastaCurso, 'Notas');
    const arquivos = existsSync(dirNotas) ? readdirSync(dirNotas) : [];
    linhas.push(`Notas/: ${JSON.stringify(arquivos)}`);
  } else {
    const limiteImg = Date.now() + 120000;
    let imgOk = null;
    while (Date.now() < limiteImg && !imgOk) {
      imgOk = await avaliar(ws, 820, `(() => {
        const span = document.querySelector('.history-media[data-history-media-id]');
        span?.scrollIntoView({block: 'center'});
        const img = [...document.querySelectorAll('img.shot')]
          .find((i) => i.complete && i.naturalWidth > 0 && String(i.getAttribute('src') || '').startsWith('data:'));
        if (!img) return null;
        img.scrollIntoView({block: 'center'});
        return {natural: img.naturalWidth + 'x' + img.naturalHeight, alt: img.alt || '', spanPendente: span ? span.dataset.historyMediaState || '' : 'nenhum'};
      })()`);
      if (!imgOk) await esperar(600);
    }
    linhas.push(`imagem do histórico: ${JSON.stringify(imgOk)} shots=${await avaliar(ws, 821, `document.querySelectorAll('img.shot').length`)} spans=${await avaliar(ws, 822, `document.querySelectorAll('.history-media[data-history-media-id]').length`)}`);
    if (!imgOk) throw new Error('imagem real do histórico não pintou/carregou na 1.5.3');
    await esperar(1200);
    await fotografarJanela(filho.pid, foto1, linhas);
  }
} finally {
  const destinoLog = `${foto1}.log`;
  writeFileSync(destinoLog, `${linhas.join('\n')}\n`);
  console.log(`--- estado (${linhas.length} linhas) em ${destinoLog} ---`);
  for (const l of linhas) console.log(l);
  await derrubar();
  try { ws?.close(); } catch { /* já fechado */ }
}
