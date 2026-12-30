// @ts-check
/* Prova GUI da B.11 fatia 8 (bundle .app, HOME/casca isolados, tutor fake):
   - lado <tema>: sonda SUMMA_NATIVO_LADO_PROVA=lado clica o alternador,
     envia "o que é limite?" e loga a sonda do chip (texto/hidden/display/
     largura do cabeçalho); foto da janela principal com o chip visível.
   - detach <tema>: o mesmo com =detach; na janela solta mesa-sidechat o
     shim sonda o pino e clica o item "sempre por cima" do menu ···
     (desliga/religa pelo botão real); foto SÓ da janela solta.
   Semente alinhada com a fiel por `OPCOES_SIDECHAT_CHIP` (sidechat-apoio.mjs):
   estudoStats iniciado-congelado, semRevisao, estudo/sidechat/lateral com
   chatWidth 390, pdfSplit 0.5 (o chip some por container ≤300px quando a
   coluna nasce estreita), sempre-no-topo ligado e bounds 1190×763.
   Uso: node scripts/provar-tauri-b11f8.mjs <lado|detach> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfSintetico} from './gerar-pdf-sintetico.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirAntesDoGesto, executarModoSeco, gravarEstadoPosGestoLado} from './estado-par-captura.mjs';
import {OPCOES_SIDECHAT_CHIP} from './par-telas/sidechat-apoio.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (cenario !== 'lado' && cenario !== 'detach') {
  throw new Error(`uso: provar-tauri-b11f8.mjs <lado|detach> <claro|escuro>; recebido ${cenario}`);
}
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ);
const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f8-prova');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas');
const APP_NOVO = path.join(BASE, 'SummaTauriB11F8.app');
const BUNDLE = path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(process.env.SUMMA_B11F8_APP || APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const PDF_SINTETICO = path.join(BASE, 'leitura-teste.pdf');

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {number} pid @returns {Promise<string>} */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const texto = String(saida).trim();
      if (!texto) return reject(new Error(`janela.swift: nenhuma janela do pid ${pid}`));
      resolve(texto);
    });
  });
}

/** @param {number} pid @returns {Promise<Array<{wid: string, w: number, h: number}>>} */
async function listarJanelas(pid) {
  const saida = await execFileP('swift', [path.join(RAIZ, 'janelas.swift'), String(pid)]);
  return String(saida.stdout).trim().split('\n').filter(Boolean).map((linha) => {
    const partes = linha.trim().split(/\s+/);
    const geom = (partes[1] || '').split(',');
    return {wid: partes[0], w: Number(geom[2]), h: Number(geom[3])};
  });
}

/** @param {number} pid @param {string} destino @returns {Promise<void>} */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

/** Foto só da janela solta: a menor janela do pid fora a principal. */
async function fotografarSolta(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const janelas = await listarJanelas(pid);
  console.log(`janelas do pid: ${JSON.stringify(janelas)}`);
  const candidatas = janelas.slice(1).filter((j) => j.w >= 320 && j.h >= 400)
    .sort((a, b) => a.w * a.h - b.w * b.h);
  const solta = candidatas[0] || janelas[1];
  if (!solta) throw new Error(`janela solta não apareceu na lista do pid ${pid}`);
  await execFileP('screencapture', ['-x', '-o', '-l', solta.wid, destino]);
  console.log(`foto-solta: ${destino} (wid ${solta.wid}, ${solta.w}x${solta.h})`);
}

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  return {
    ...OPCOES_SIDECHAT_CHIP,
    instanteMs,
    cursoId: 'curso-b1', nomeCurso: 'Cálculo ILucas',
    opencodePath: ambiente_fake_path(),
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'provar-tauri-b11f8', estado: 'mesa-limpa', lado: 'porte', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build --bundles app antes)`);
const APP_PRONTA = process.env.SUMMA_B11F8_APP || '';
if (APP_PRONTA) {
  if (!existsSync(path.join(APP_PRONTA, 'Contents/MacOS/summa-nativo-tauri'))) {
    throw new Error(`SUMMA_B11F8_APP sem o binário esperado: ${APP_PRONTA}`);
  }
} else {
  rmSync(APP_NOVO, {recursive: true, force: true});
  cpSync(BUNDLE, APP_NOVO, {recursive: true});
}
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
writeFileSync(PDF_SINTETICO, gerarPdfSintetico());

const runtime = path.join(BASE, `casca-${cenario}-${tema}`);
const CAMINHO_ESTADO = path.join(CAPTURAS, `estado-b11f8-${cenario}-${tema}.json`);
const iso = criarBaseIsolada('provar-tauri-b11f8');
let estadoMontado = null;
let conferenciaAntes = null;
rmSync(runtime, {recursive: true, force: true});
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}
estadoMontado = montarEstadoTravado('mesa-limpa', {
  ...opcoesEstadoTravado(runtime, tema), lado: 'porte', raiz: runtime, tema,
});
conferenciaAntes = conferirAntesDoGesto({
  estado: 'mesa-limpa', lado: 'porte', raiz: runtime, hashSemente: estadoMontado.hash,
});
console.log(`estado travado B11f8: hash=${estadoMontado.hash}`);

const homeIso = path.join(BASE, `home-${cenario}-${tema}`);
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_CASCA_PDF: PDF_SINTETICO,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_LADO_PROVA: cenario,
  SUMMA_NATIVO_FAKE_OPENCODE: ambiente_fake_path(),
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
});
mkdirSync(homeIso, {recursive: true});
mkdirSync(ambiente.TMPDIR, {recursive: true});
conferirSementeSintetica(runtime, 'Cálculo ILucas');
function mensagensLaterais() {
  try {
    const pasta = path.join(runtime, 'sidechats');
    return readdirSync(pasta)
      .filter((nome) => /^sc-[0-9a-f-]{36}\.json$/.test(nome))
      .reduce((maior, nome) => {
        const descritor = JSON.parse(readFileSync(path.join(pasta, nome), 'utf8'));
        return Math.max(maior, Array.isArray(descritor.messages) ? descritor.messages.length : 0);
      }, 0);
  } catch {
    return 0;
  }
}
const antesQtd = mensagensLaterais();
console.log(`lateral semeado: mensagens=${antesQtd}`);
const filho = lancarAppIsolado(iso, BIN, ['-AppleShowScrollBars', 'WhenScrolling'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** @returns {Promise<void>} */
async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
}

/** O desk.log do runtime isolado (linhas SUMMA_CASCA do shim). */
function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/** Espera a sonda liquidar e, no detach, os cliques do item sempre-no-topo
 *  dentro da janela solta terminarem (log do shim da filha). */
async function esperarLiquidaçao() {
  const limite = Date.now() + 150000;
  while (Date.now() < limite) {
    const logSonda = `${lerDeskLog()}\n${log.join('')}`;
    const pronto = mensagensLaterais() > antesQtd;
    const liquidado = /turno do lateral liquidado/.test(logSonda);
    const soltado = cenario !== 'detach' || /clique sempre-no-topo \(religar\) feito/.test(logSonda);
    if (pronto && liquidado && soltado) return true;
    await esperar(500);
  }
  throw new Error(`sonda b11f8: turno do lateral não liquidou em 150 s (mensagens=${mensagensLaterais()}, antes=${antesQtd})`);
}

try {
  const limiteJanela = Date.now() + 45000;
  let geo = '';
  for (;;) {
    geo = await geometriaJanela(filho.pid).catch(() => '');
    if (geo) break;
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu; log: ${log.join('').slice(-600)}`);
    await esperar(500);
  }
  console.log(`janela: ${geo}`);
  await esperar(3000);
  await esperarLiquidaçao();
  console.log('sonda liquidou: sim');
  await esperar(1500);
  if (cenario === 'detach') {
    await execFileP('osascript', ['-e',
      `tell application "System Events" to set frontmost of first process whose unix id is ${filho.pid} to true`,
    ]).catch(() => {});
    await esperar(800);
    await fotografarSolta(filho.pid, path.join(CAPTURAS, `casca-b11f8-detach-${tema}.png`));
  } else {
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `casca-b11f8-lado-${tema}.png`));
  }
  gravarEstadoPosGestoLado({
    estado: 'mesa-limpa', lado: 'porte', raiz: runtime, hashSemente: estadoMontado.hash,
    roteiro: `b11f8/${cenario}`, antes: conferenciaAntes, caminhoPar: CAMINHO_ESTADO,
  });
} finally {
  await derrubar();
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /sondaLado|sidechat|chip/i.test(l));
  console.log(`--- log filtrado (${linhas.length} linhas) ---`);
  for (const linha of linhas.slice(-40)) console.log(linha);
}
