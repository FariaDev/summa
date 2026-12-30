// @ts-check
/* Prova GUI do porte na B.11 fatia 3 (bundle .app, HOME/casca isolados):
   caderno (B7a: fila do dia/badge "vencendo hoje" com a semente idêntica à
   da 1.5.3) e importar (B7#2: estante → Adicionar pelo seam do diálogo →
   montagem por títulos → Confirmar → livro na estante).
   Uso: node scripts/provar-tauri-b11f3.mjs <caderno|importar> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfSintetico} from './gerar-pdf-sintetico.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirAntesDoGesto, executarModoSeco, gravarEstadoLado, gravarEstadoPosGestoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (cenario !== 'caderno' && cenario !== 'importar') {
  throw new Error(`uso: provar-tauri-b11f3.mjs <caderno|importar> <claro|escuro>; recebido ${cenario}`);
}
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
/* B11F3_BASE: base externa (varredura G1 sob um disco externo ). */
const BASE = process.env.B11F3_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f3-prova');
const SAIDA = path.join(BASE, `casca-b11f3-${tema}`);
const APP_NOVO = path.join(BASE, 'SummaTauriB11F3.app');
const BUNDLE = path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const LIVROS_FIXTURE = path.join(BASE, 'casca-claro/livros');
const PAPEL_PAR = cenario === 'caderno' ? 'caderno' : 'importar';
const CAMINHO_ESTADO = path.join(BASE, `estado-b7a-${PAPEL_PAR}-${tema}.json`);
const PDF_IMPORTAR = path.join(BASE, 'importado-teste.pdf');

/* Frações de clique calibradas nas fotos (ajustadas vendo estante-antes). */
const FRAC_ADICIONAR = ['0.618', '0.332'];
const FRAC_CONFIRMAR = ['0.334', '0.412'];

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
async function fotografar(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto: ${destino}`);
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
    cursoId: 'curso-b1', nomeCurso: 'Cálculo ILucas', pastaCurso: 'curso-b11f3',
    extrasEstado: {courseId: 'curso-b1', courseName: 'Cálculo ILucas'},
    fixture: {livros: LIVROS_FIXTURE},
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'provar-tauri-b11f3', estado: 'revisao-b7a', lado: 'porte', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build --bundles app antes)`);
rmSync(APP_NOVO, {recursive: true, force: true});
cpSync(BUNDLE, APP_NOVO, {recursive: true});
writeFileSync(PDF_IMPORTAR, gerarPdfSintetico());

const runtime = path.join(BASE, `casca-${tema}`);
const iso = criarBaseIsolada('provar-tauri-b11f3');
rmSync(runtime, {recursive: true, force: true});
const estadoMontado = montarEstadoTravado('revisao-b7a', {
  ...opcoesEstadoTravado(runtime, tema), lado: 'porte', raiz: runtime, tema,
});
const conferenciaAntes = conferirAntesDoGesto({
  estado: 'revisao-b7a', lado: 'porte', raiz: runtime, hashSemente: estadoMontado.hash,
});
console.log(`estado travado B7a: hash=${estadoMontado.hash}`);

const homeIso = path.join(BASE, `home-${tema}`);
const ESTRUTURA = process.env.SUMMA_NATIVO_LADO_PROVA === 'estrutura';
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  /* PDF de partida só no importar: no caderno ele vazava para o título
     ("— p. 1") e para o rodapé "Vai junto …" do composer (varredura G1). */
  ...(cenario === 'importar' ? {SUMMA_NATIVO_CASCA_PDF: PDF_IMPORTAR} : {}),
  /* Varredura G1: sonda de estrutura + tutor fake + locale pt-BR. */
  ...(ESTRUTURA ? {
    SUMMA_NATIVO_LADO_PROVA: 'estrutura', SUMMA_NATIVO_TUTOR_FAKE: '1',
    LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
  } : {}),
});
mkdirSync(homeIso, {recursive: true});
mkdirSync(ambiente.TMPDIR, {recursive: true});
conferirSementeSintetica(path.join(runtime, 'estudo'), 'O que o teorema garante?');
const filho = lancarAppIsolado(iso, BIN, ESTRUTURA ? ['-AppleLanguages', '(pt-BR)'] : [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** @param {...string} operacoes @returns {Promise<void>} */
async function tocar(...operacoes) {
  await gestos(filho.pid, ...operacoes);
}

async function derrubar() {
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  await esperar(400);
}

/* Sonda de estrutura: esperar o "fim" no desk.log antes do SIGKILL (padrão b6/b7). */
async function esperarEstrutura() {
  if (!ESTRUTURA) return;
  const caminhoLog = path.join(runtime, 'desk.log');
  const fimLog = Date.now() + 90000;
  let escreveu = false;
  while (Date.now() < fimLog && !escreveu) {
    try { escreveu = /desk\.estrutura \\"fim\\"/.test(readFileSync(caminhoLog, 'utf8')); } catch { /* log ainda não existe */ }
    if (!escreveu) await esperar(500);
  }
  console.log(`sonda estrutura no desk.log: ${escreveu ? 'fim' : 'NAO concluída em 90 s'}`);
}

try {
  const limiteJanela = Date.now() + 45000;
  for (;;) {
    try {
      const geo = await geometriaJanela(filho.pid).catch(() => '');
      if (geo) break;
    } catch { /* janela ainda não abriu */ }
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu; log: ${log.join('').slice(-600)}`);
    await esperar(500);
  }
  await esperar(3500);

  if (cenario === 'caderno') {
    await tocar('click', '0.227', '0.070', 'wait', '3000');
    if (ESTRUTURA) await tocar('wait', '8000');
    await fotografar(filho.pid, path.join(SAIDA, `casca-b11f3-caderno-${tema}.png`));
    await esperarEstrutura();
  } else {
    await tocar('click', '0.410', '0.070', 'wait', '2500');
    await fotografar(filho.pid, path.join(SAIDA, `casca-b11f3-estante-antes-${tema}.png`));
    await tocar('click', ...FRAC_ADICIONAR, 'wait', '8000');
    await fotografar(filho.pid, path.join(SAIDA, `casca-b11f3-confirmacao-${tema}.png`));
    await tocar('click', ...FRAC_CONFIRMAR, 'wait', '3000');
    await fotografar(filho.pid, path.join(SAIDA, `casca-b11f3-estante-depois-${tema}.png`));
  }
  if (cenario === 'importar') {
    gravarEstadoPosGestoLado({
      estado: 'revisao-b7a', lado: 'porte', raiz: runtime, hashSemente: estadoMontado.hash,
      roteiro: 'B7#2/importar', antes: conferenciaAntes, caminhoPar: CAMINHO_ESTADO, conferirLivros: true,
    });
  } else {
    gravarEstadoLado({estado: 'revisao-b7a', lado: 'porte', raiz: runtime, hashDeclarado: estadoMontado.hash, caminhoPar: CAMINHO_ESTADO});
  }
} finally {
  await derrubar();
}
console.log(`id do livro importado (sha256 do PDF): conferir em ${runtime}/livros`);
