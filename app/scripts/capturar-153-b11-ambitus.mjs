// @ts-check
/* B.11 Ambitus GUI (lado fiel 1.5.3): a MESMA composição do porte, no
   Electron isolado — host fiel escreve `ambitus-bridge.json` no runtime
   semeado, o cliente sintético nomeado fala o protocolo, a leitura de
   tinta volta pelo `readInk` do host (tutor fake) e o clique real em
   Conferir fecha o poll → `/pagina-atual`. Lançamento só pela guarda
   `isolamento-captura.mjs` (user-data-dir/HOME temporários; matéria
   sintética exigida no DOM antes da foto). Uso:
   node scripts/capturar-153-b11-ambitus.mjs <claro|escuro> [--desk <dir>] */
import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {lancarAppIsolado, 
  argumentosElectronIsolados, ambienteIsolado, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {
  ClienteCdp, ErroNomeadoCaptura, caminhoBinarioElectron, derrubarArvore,
} from './captura-cdp.mjs';

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const argDesk = process.argv.indexOf('--desk');
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11-ambitus-gui');
const MARCADOR = 'Curso Sintetico Ambitus B11';
const TEXTO_TINTA_FAKE = 'texto da tinta sintética B11';
const desk = argDesk >= 0
  ? path.resolve(process.argv[argDesk + 1] || '')
  : (process.env.SUMMA_REF_DESK
    || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/b11-ambitus-fiel-desk'));

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** @param {string} caminho @returns {string} */
function lerSeExiste(caminho) {
  try { return readFileSync(caminho, 'utf8'); } catch { return ''; }
}

/** @param {() => boolean} condicao @param {number} limiteMs @returns {Promise<boolean>} */
async function esperarAte(condicao, limiteMs) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    if (condicao()) return true;
    await esperar(400);
  }
  return condicao();
}

if (!existsSync(path.join(desk, 'main.cjs'))) {
  throw new ErroNomeadoCaptura('ERRO_DESK_INVALIDO',
    `desk=${desk}; esperado cópia desk da 1.5.3 preparada (preparar-fiel-cdp.mjs)`);
}
const binario = caminhoBinarioElectron(desk);
if (!existsSync(binario)) {
  throw new ErroNomeadoCaptura('ERRO_ELECTRON_AUSENTE',
    `binario=${binario}; esperado Electron instalado na cópia (preparar-fiel-cdp.mjs)`);
}

const iso = criarBaseIsolada(`capturar-ambitus-153-${tema}`);
const runtime = iso.runtimeDir;
/* Semente sintética mínima (mesma forma do capturar-153-cdp), com a tinta
   ligada para o `readInk` fiel ler de verdade. */
{
  const pastaCurso = path.join(runtime, 'curso-b1');
  mkdirSync(pastaCurso, {recursive: true});
  const fake = process.env.SUMMA_NATIVO_FAKE_OPENCODE
    || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
    vaultPath: runtime, runtimePath: runtime,
    piPath: '', claudePath: '', xournalPath: '',
    opencodePath: fake,
    courses: [{id: 'curso-b1', name: MARCADOR, path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  }, null, 2)}\n`);
  const estado = {
    theme: tema === 'escuro' ? 'dark' : 'light',
    chatWidth: 390, pdfSplit: 0.5, passivityNotice: true,
    releaseNotesSeen: '1.5.3', courseId: 'curso-b1', activeCourseId: 'curso-b1',
    inkReading: true,
    modelDefault: {provider: 'opencode', id: 'gpt-5.5'},
  };
  writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify(estado, null, 2)}\n`);
  writeFileSync(path.join(runtime, 'desk.json'), `${JSON.stringify(estado, null, 2)}\n`);
}
conferirSementeSintetica(runtime, MARCADOR);
console.log(`guarda: semente sintética conferida em ${runtime}`);
const xoppSintetico = path.join(runtime, 'caderno-sintetico-ambitus.xopp');
writeFileSync(xoppSintetico, 'xopp sintético da prova B.11 Ambitus GUI — só a existência importa\n');

const fakeOpencode = process.env.SUMMA_NATIVO_FAKE_OPENCODE
  || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: runtime,
  LEARNING_DESK_DIR: desk,
  SUMMA_NATIVO_RUNTIME: runtime,
  SUMMA_DESK_SUPPRESS_FIRST_RUN: '1',
  LEARNING_DESK_OPENCODE: fakeOpencode,
  SUMMA_NATIVO_FAKE_OPENCODE: fakeOpencode,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
  FAKE_OPENCODE_REPLY: TEXTO_TINTA_FAKE,
  SUMMA_NATIVO_TEMA: tema,
});
const filho = lancarAppIsolado(iso, binario, [
  ...argumentosElectronIsolados(iso),
  '--lang=pt-BR', '--remote-debugging-port=0',
  '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--no-sandbox',
  desk,
], {cwd: desk, env: ambiente, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe']});

let despejo = '';
filho.stdout.on('data', (pedaco) => { despejo += String(pedaco); });
filho.stderr.on('data', (pedaco) => { despejo += String(pedaco); });
/** @type {import('node:child_process').ChildProcess | null} */
let cliente = null;

async function derrubarCliente() {
  if (!cliente) return;
  try { cliente.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(600);
  if (cliente.exitCode === null) { try { cliente.kill('SIGKILL'); } catch { /* já saiu */ } }
}

const caminhoPonte = path.join(runtime, 'ambitus-bridge.json');
const caminhoCliente = path.join(iso.base, 'cliente-fake.jsonl');
mkdirSync(CAPTURAS, {recursive: true});

try {
  const urlWsDevtools = await new Promise((resolve, reject) => {
    const limite = Date.now() + 90000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(despejo);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (filho.exitCode !== null) {
        clearInterval(sondar);
        reject(new ErroNomeadoCaptura('ERRO_CDP_SEM_PORTA',
          `Electron saiu com código ${filho.exitCode}; saída: ${despejo.slice(-600)}`));
        return;
      }
      if (Date.now() > limite) {
        clearInterval(sondar);
        reject(new ErroNomeadoCaptura('ERRO_CDP_SEM_PORTA',
          `DevTools não anunciado em 90 s; saída: ${despejo.slice(-600)}`));
      }
    }, 250);
  });
  const baseHttp = urlWsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  /** @type {any} */
  let alvo = null;
  {
    const limite = Date.now() + 90000;
    for (;;) {
      const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
      alvo = lista.find((/** @type {any} */ t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (alvo) break;
      if (Date.now() > limite) throw new ErroNomeadoCaptura('ERRO_CDP_TIMEOUT', '/json/list sem página em 90 s');
      await esperar(400);
    }
  }
  const cdp = new ClienteCdp(alvo.webSocketDebuggerUrl);
  await cdp.conectar();
  await cdp.enviar('Page.enable');
  await cdp.esperar('boot do renderer',
    `(() => { const el = document.getElementById('composer-field'); return !!el; })()`, 90000);
  const cliqueBoot = await cdp.avaliar(`(() => {
    const botoes = [...document.querySelectorAll('button')];
    const entendi = botoes.find((b) => /Entendi|Got it/i.test(b.textContent || ''));
    if (entendi) { entendi.click(); return 'clicado'; }
    return 'sem aviso de primeira abertura';
  })()`).catch((erro) => `erro: ${erro.message}`);
  console.log(`clique de boot: ${cliqueBoot}`);
  await esperar(800);

  /* O poll do cliente fake liga o Conferir fiel; a leitura e o envio
     provam o host + readInk do lado 1.5.3. */
  const ponteNoAr = await esperarAte(() => existsSync(caminhoPonte), 60000);
  if (!ponteNoAr) throw new Error(`ambitus-bridge.json da fiel não apareceu em ${caminhoPonte}. Saída:\n${despejo.slice(-1200)}`);
  console.log(`ponte fiel: ${caminhoPonte}`);
  cliente = spawn(process.execPath, [
    path.join(RAIZ_PORT, 'testes-fakes', 'fake-ambitus-cliente.mjs'),
    '--ponte', caminhoPonte, '--xopp', xoppSintetico, '--saida', caminhoCliente,
  ], {stdio: ['ignore', 'pipe', 'pipe']});
  const marcoCliente = (/** @type {string} */ evento) => lerSeExiste(caminhoCliente).includes(`"evento":"${evento}"`);
  const leituraOk = await esperarAte(() => marcoCliente('ler-tinta'), 90000);
  const envioOk = await esperarAte(() => marcoCliente('mandar-pagina'), 30000);
  console.log(`marcos: ler-tinta=${leituraOk} mandar-pagina=${envioOk}`);

  /* Matéria sintética no DOM antes de qualquer foto (guarda dura). */
  const textoDom = await cdp.avaliar(`document.body ? document.body.innerText : ''`);
  exigirMateriaSintetica(String(textoDom || ''), MARCADOR);
  console.log('guarda: marcador sintético presente no DOM da fiel');

  const clicou = await cdp.avaliar(`(() => {
    const botoes = [...document.querySelectorAll('button')];
    const alvoB = botoes.find((b) => /Conferir|Check/i.test(b.textContent || ''));
    if (!alvoB) return 'botao-ausente';
    alvoB.click();
    return 'clicado: ' + (alvoB.textContent || '').trim();
  })()`);
  console.log(`clique Conferir: ${clicou}`);
  const pedidoOk = await esperarAte(() => marcoCliente('passo-pedido-recebido'), 25000);
  const paginaOk = await esperarAte(() => marcoCliente('pagina-atual-enviada'), 25000);
  console.log(`marcos: pedido=${pedidoOk} pagina-atual=${paginaOk}`);
  await esperar(700);

  const png = await cdp.capturarViewport({largura: 1191, altura: 763, dsf: 2});
  const destino = path.join(CAPTURAS, `153-ambitus-${tema}.png`);
  writeFileSync(destino, png);
  console.log(`foto: ${destino} (${png.length} bytes)`);
  const resumo = {
    tema, leituraOk, envioOk, pedidoOk, paginaOk, cliqueConferir: clicou,
    marcosCliente: lerSeExiste(caminhoCliente).trim().split('\n').filter(Boolean),
  };
  writeFileSync(path.join(CAPTURAS, `resumo-153-ambitus-${tema}.json`), `${JSON.stringify(resumo, null, 1)}\n`);
  if (existsSync(caminhoCliente)) {
    cpSyncSeguro(caminhoCliente, path.join(CAPTURAS, `cliente-fake-153-${tema}.jsonl`));
  }
  if (!leituraOk || !envioOk || !pedidoOk || !paginaOk) process.exitCode = 2;
} finally {
  await derrubarCliente();
  await derrubarArvore(filho).catch(() => null);
  writeFileSync(path.join(iso.base, 'saida-electron.log'), despejo);
}

/** @param {string} origem @param {string} destinoCopia */
function cpSyncSeguro(origem, destinoCopia) {
  writeFileSync(destinoCopia, readFileSync(origem));
}
