// @ts-check
/* Prova GUI da B.11 fatia 4 (bundle .app, HOME/casca isolados):
   - banner <claro|escuro>: entrega real com a sonda
     SUMMA_NATIVO_NOTIFICAR_PROVA (+ FORCAR) e sondagem de tela cheia
     a cada 1 s — caminho curto novo, no lugar da espera de 16 s da B.10.
   - fsmenubar <tema>: só a foto da tela para calibrar o menu nativo.
   - fullscreen <tema>: clica "Visualizar" → "Tela cheia" por
     coordenada (COORD_VISUALIZAR=x,y COORD_ITEM=x,y, pontos lógicos),
     fotografa a janela e devolve a geometria.
   Uso: node scripts/provar-tauri-b11f4.mjs <banner|fsmenubar|fullscreen> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfSintetico} from './gerar-pdf-sintetico.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {executarModoSeco, gravarEstadoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (cenario !== 'banner' && cenario !== 'fsmenubar' && cenario !== 'fullscreen') {
  throw new Error(`uso: provar-tauri-b11f4.mjs <banner|fsmenubar|fullscreen> <claro|escuro>; recebido ${cenario}`);
}
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
/* SUMMA_B11F4_BASE/BUNDLE/VIRGEM: base fora do cache interno (padrão
   B6_BASE/B7_BASE das fatias F3/F4) — disco interno no piso. */
const BASE = process.env.SUMMA_B11F4_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f4-prova');
const SAIDA = path.join(BASE, `${cenario}-${tema}`);
const APP_NOVO = path.join(BASE, 'SummaTauriB11F4.app');
const BUNDLE = process.env.SUMMA_B11F4_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(process.env.SUMMA_B11F4_APP || APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const VIRGEM = process.env.SUMMA_B11F4_VIRGEM || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b7-prova/virgem');
const FIXTURE_DIR = process.env.B7_FIXTURE_DIR || VIRGEM;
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

/** @param {number} pid @param {string} destino @returns {Promise<void>} */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

/** @param {string} destino @returns {Promise<void>} */
async function fotografarTela(destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  await execFileP('screencapture', ['-x', '-o', destino]);
  console.log(`foto-tela: ${destino}`);
}

/** @param {number} pid @param {...string} operacoes @returns {Promise<void>} */
function gestos(pid, ...operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'gestos.swift'), String(pid), ...operacoes], (erro, _saida, stderr) => {
      if (erro) reject(new Error(`gestos falhou: ${stderr}`));
      else resolve();
    });
  });
}

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  return {
    instanteMs,
    cursoId: 'curso-b1', nomeCurso: 'Estudo (B.1)', pastaCurso: 'Estudo (B.1)',
    bounds: {x: 40, y: 50, width: 1100, height: 700},
    fixture: {livros: path.join(FIXTURE_DIR, 'livros'), notas: FIXTURE_DIR},
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'provar-tauri-b11f4', estado: 'mesa-limpa', lado: 'porte', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build --bundles app antes)`);
// SUMMA_B11F4_APP: cópia já preparada (ex.: a do banner, com identidade
// TCC nova) em vez da cópia fresca do bundle.
const APP_PRONTA = process.env.SUMMA_B11F4_APP || '';
if (APP_PRONTA) {
  if (!existsSync(path.join(APP_PRONTA, 'Contents/MacOS/summa-nativo-tauri'))) {
    throw new Error(`SUMMA_B11F4_APP sem o binário esperado: ${APP_PRONTA}`);
  }
} else {
  rmSync(APP_NOVO, {recursive: true, force: true});
  cpSync(BUNDLE, APP_NOVO, {recursive: true});
}
mkdirSync(BASE, {recursive: true});
writeFileSync(PDF_SINTETICO, gerarPdfSintetico());

const runtime = path.join(BASE, `casca-${tema}`);
const CAMINHO_ESTADO = path.join(RAIZ, 'capturas', `estado-fullscreen-${tema}.json`);
const iso = criarBaseIsolada('provar-tauri-b11f4');
let estadoMontado = null;
rmSync(runtime, {recursive: true, force: true});
estadoMontado = montarEstadoTravado('mesa-limpa', {
  ...opcoesEstadoTravado(runtime, tema), lado: 'porte', raiz: runtime, tema,
});
console.log(`estado travado fullscreen: hash=${estadoMontado.hash}`);

const homeIso = path.join(BASE, `home-${tema}`);
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  // SUMMA_B11F4_SEM_PDF=1: sem o PDF sintético o boot vai para a aba
  // padrão da semente (par F5 com a fiel na estante de Livros).
  ...(process.env.SUMMA_B11F4_SEM_PDF ? {} : {SUMMA_NATIVO_CASCA_PDF: PDF_SINTETICO}),
});
if (cenario === 'banner') {
  ambiente.SUMMA_NATIVO_NOTIFICAR_PROVA = 'Resumo da matéria pronto para revisar.';
  ambiente.SUMMA_NATIVO_NOTIFICAR_FORCAR = '1';
}
mkdirSync(homeIso, {recursive: true});
mkdirSync(ambiente.TMPDIR, {recursive: true});
conferirSementeSintetica(runtime, 'Estudo (B.1)');
const filho = lancarAppIsolado(iso, BIN, [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** @returns {Promise<void>} */
async function derrubar() {
  // SIGTERM primeiro: o SIGKILL deixava o diálogo "quit unexpectedly"
  // do macOS sobre as fotos seguintes.
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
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
  // No banner a sondagem começa já (a entrega é aos 2,5 s do boot).
  if (cenario !== 'banner') await esperar(3000);

  if (cenario === 'banner') {
    // Sondagem curta desde o lançamento: a entrega dispara aos ~2,5 s
    // do boot e o banner vive poucos segundos — foto seriada desde
    // já, não uma só foto mais tarde (a espera de 16 s da B.10).
    const pollDir = path.join(SAIDA, 'sondagem-curta');
    for (let i = 0; i < 16; i++) {
      await fotografarTela(path.join(pollDir, `poll-${String(i).padStart(2, '0')}.png`));
      await esperar(800);
    }
    await fotografarJanela(filho.pid, path.join(SAIDA, `casca-b11f4-janela-banner-${tema}.png`));
  } else if (cenario === 'fsmenubar') {
    // O gestos ativa o app no início: a barra de menus passa a ser a dele.
    await gestos(filho.pid, 'wait', '500');
    await fotografarTela(path.join(SAIDA, `casca-b11f4-menubar-${tema}.png`));
  } else {
    const par = (/** @type {string} */ valor) => valor.split(',').map(Number);
    const [vx, vy] = par(process.env.COORD_VISUALIZAR || '');
    const [ix, iy] = par(process.env.COORD_ITEM || '');
    if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(ix) || !Number.isFinite(iy)) {
      throw new Error('fullscreen exige COORD_VISUALIZAR=x,y e COORD_ITEM=x,y (pontos lógicos)');
    }
    // COORD_LIVROS=x,y (pontos lógicos absolutos na janela em
    // 40,50,1100,700): abre a estante antes do menu (par F5 com a
    // fiel, que clica a aba por CDP). Reativa antes de cada clique
    // pelo foco HID.
    // A sequência aba→menu→item repete até 3× conferindo a geometria
    // (clique de menu perdido sem isso vira salto silencioso — medido
    // na F5: tentativas isoladas falharam sem engatar).
    let geoFs = '';
    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      await gestos(filho.pid, 'activate', 'wait', '400');
      if (process.env.COORD_LIVROS) {
        // dragativado no mesmo ponto: sintetiza o clique completo no
        // WKWebView (o `click`/`clickabs` deixam a aba só com hover —
        // medido na F5, mesmo achado da fatia 15).
        const [lx, ly] = process.env.COORD_LIVROS.split(',');
        await gestos(filho.pid, 'dragativado', lx, ly, lx, ly, 'wait', '3000');
      }
      await gestos(filho.pid, 'activate', 'wait', '300', 'clickabs', String(vx), String(vy), 'wait', '900');
      await fotografarTela(path.join(SAIDA, `casca-b11f4-menu-aberto-${tema}.png`));
      await gestos(filho.pid, 'clickabs', String(ix), String(iy), 'wait', '2000');
      geoFs = await geometriaJanela(filho.pid).catch(() => '(sem janela)');
      console.log(`geometria fullscreen (tentativa ${tentativa}): ${geoFs}`);
      if (!/,1100,700$/.test(geoFs)) break;
    }
    if (/,1100,700$/.test(geoFs)) throw new Error(`fullscreen não engatou em 3 tentativas (geometria seguiu 1100x700): ${geoFs}`);
    await fotografarTela(path.join(SAIDA, `casca-b11f4-tela-fullscreen-${tema}.png`));
    await fotografarJanela(filho.pid, path.join(SAIDA, `casca-b11f4-fullscreen-${tema}.png`));
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'porte', raiz: runtime, hashDeclarado: estadoMontado.hash, caminhoPar: CAMINHO_ESTADO});
  }
} finally {
  await derrubar();
  const linhas = log.join('').split('\n').filter((l) => /casca-(notify|barra|janela)|plugin/i.test(l));
  console.log(`--- log filtrado (${linhas.length} linhas) ---`);
  for (const linha of linhas.slice(-30)) console.log(linha);
}
