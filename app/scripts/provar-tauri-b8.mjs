// @ts-check
/* Provas da casca Tauri na Etapa B.8 (chat/hosts de agente): sobe o bundle
   copiado com o tutor fake determinístico, fotografa a janela
   (janela.swift + screencapture) e dirige por gestos reais (gestos.swift,
   frações da janela). A semente é cópia da prova B.7 (mesmos dados
   sintéticos dos dois lados).
   Uso: node scripts/provar-tauri-b8.mjs <cenario> [args...]
   Cenários: explorar <tema> | virgem <tema> | turno <tema> |
             permissao <tema> | biblioteca <tema> | retry <tema> */
import {spawn, execFile} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepararRuntimeB7Porte} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const cenario = process.argv[2] || 'explorar';
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b8-prova');
const BINARIO = path.join(BASE, 'SummaTauriB8.app/Contents/MacOS/summa-nativo-tauri');
const SAIDA = BASE;
const iso = criarBaseIsolada('provar-tauri-b8');
const SEED_ORIGEM = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b7-prova/virgem');
const DIR_SEED = path.join(BASE, 'semente');
const DIR_VIRGEM = path.join(BASE, 'virgem-b8');

const inicial = prepararRuntimeB7Porte({
  origem: SEED_ORIGEM, destino: DIR_SEED, forcar: cenario === 'turno' || cenario === 'permissao',
});
if (inicial.copiou) console.log(`semente copiada de ${SEED_ORIGEM} para ${DIR_SEED}`);
mkdirSync(DIR_VIRGEM, {recursive: true});

/**
 * @param {number} pid @returns {Promise<string>} "id x,y,w,h"
 */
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

/**
 * @param {number} pid @param {string} destino @returns {Promise<void>}
 */
async function fotografar(pid, destino) {
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destino], (erro) => (erro ? reject(erro) : resolve()));
  });
  console.log(`foto: ${destino}`);
}

/**
 * @param {number} pid @param {...string} operacoes @returns {Promise<void>}
 */
function gestos(pid, ...operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'gestos.swift'), String(pid), ...operacoes], (erro, _saida, stderr) => {
      if (erro) reject(new Error(`gestos falhou: ${stderr}`));
      else resolve();
    });
  });
}

/** @param {number} ms @returns {Promise<void>} */
function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Sobe a casca com as envs do cenário e espera a janela aparecer.
 * @param {Record<string, string>} extras
 * @returns {Promise<{filho: import('node:child_process').ChildProcess, dir: string}>}
 */
async function subir(extras) {
  const dir = extras.SUMMA_NATIVO_CASCA_DIR || DIR_SEED;
  if (!extras.SUMMA_NATIVO_CASCA_VIRGEM) conferirSementeSintetica(dir, 'Estudo (B.1)');
const filho = lancarAppIsolado(iso, BINARIO, [], {
    env: ambienteIsolado(iso, {SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: dir, ...extras}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saida = '';
  filho.stdout.on('data', (pedaco) => { saida += String(pedaco); });
  filho.stderr.on('data', (pedaco) => { saida += String(pedaco); });
  const limite = Date.now() + 45000;
  for (;;) {
    try {
      await geometriaJanela(filho.pid);
      break;
    } catch { /* janela ainda não abriu */ }
    if (Date.now() > limite) throw new Error(`janela da casca não apareceu em 45 s. Saída:\n${saida.slice(-1500)}`);
    await esperar(500);
  }
  return {filho, dir};
}

/** @param {import('node:child_process').ChildProcess} filho */
async function derrubar(filho) {
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  await esperar(800);
}

const ENV_TUTOR_FAKE = {SUMMA_NATIVO_TUTOR_FAKE: '1', SUMMA_NATIVO_TEMA: tema,
  FAKE_OPENCODE_LOG: path.join(DIR_SEED, 'fake-serve.jsonl')}

/* Frações medidas da janela 1280x800 (preencher após o cenário explorar). */
const FRACOES = {
  composer: [0.84, 0.78],
  sessionTitle: [0.72, 0.125],
  retry: [0.981, 0.34],
};

if (cenario === 'virgem') {
  const {filho} = await subir({SUMMA_NATIVO_CASCA_VIRGEM: '1', SUMMA_NATIVO_TEMA: tema, SUMMA_NATIVO_CASCA_DIR: DIR_VIRGEM});
  await esperar(6000);
  await fotografar(filho.pid, path.join(SAIDA, `setup-tauri-virgem-${tema}.png`));
  await derrubar(filho);
} else if (cenario === 'explorar') {
  const {filho} = await subir({...ENV_TUTOR_FAKE});
  await esperar(10000);
  await fotografar(filho.pid, path.join(SAIDA, `explorar-${tema}.png`));
  await derrubar(filho);
} else if (cenario === 'so-click') {
  const {filho} = await subir({...ENV_TUTOR_FAKE});
  await esperar(10000);
  await gestos(filho.pid, 'click', String(FRACOES.composer[0]), String(FRACOES.composer[1]), 'wait', '800');
  await fotografar(filho.pid, path.join(SAIDA, `b8-soclick-${tema}.png`));
  await derrubar(filho);
} else if (cenario === 'turno' || cenario === 'permissao') {
  const extras = cenario === 'permissao' ? {...ENV_TUTOR_FAKE, FAKE_OPENCODE_ASK: '1'} : {...ENV_TUTOR_FAKE};
  const {filho} = await subir(extras);
  await esperar(10000);
  console.log('geometria:', await geometriaJanela(filho.pid));
  await fotografar(filho.pid, path.join(SAIDA, `b8-pre-${cenario}-${tema}.png`));
  const pergunta = cenario === 'permissao' ? 'o que e uma derivada' : 'pensar profundo';
  await gestos(filho.pid, 'click', String(FRACOES.composer[0]), String(FRACOES.composer[1]), 'wait', '600',
    'typekey', pergunta, 'wait', '400', 'key', 'return');
  console.log('[provar-tauri-b8] pergunta enviada');
  await esperar(cenario === 'permissao' ? 6500 : 14000);
  await fotografar(filho.pid, path.join(SAIDA, `casca-b8-${cenario === 'turno' ? 'turno' : 'permissao'}-${tema}.png`));
  await derrubar(filho);
} else if (cenario === 'biblioteca') {
  const {filho} = await subir({...ENV_TUTOR_FAKE});
  await esperar(10000);
  await gestos(filho.pid, 'click', String(FRACOES.sessionTitle[0]), String(FRACOES.sessionTitle[1]), 'wait', '1200');
  await fotografar(filho.pid, path.join(SAIDA, `casca-b8-biblioteca-${tema}.png`));
  await derrubar(filho);
} else if (cenario === 'retry') {
  prepararRuntimeB7Porte({origem: SEED_ORIGEM, destino: DIR_SEED, forcar: true});
  const {filho} = await subir({...ENV_TUTOR_FAKE});
  await esperar(10000);
  await gestos(filho.pid, 'click', String(FRACOES.composer[0]), String(FRACOES.composer[1]), 'wait', '600',
    'typekey', 'pensar profundo', 'wait', '400', 'key', 'return');
  await esperar(14000);
  await gestos(filho.pid, 'click', String(FRACOES.retry[0]), String(FRACOES.retry[1]), 'wait', '1500');
  await esperar(8000);
  await fotografar(filho.pid, path.join(SAIDA, `casca-b8-retry-${tema}.png`));
  await derrubar(filho);
} else {
  throw new Error(`cenário desconhecido: ${cenario} (explorar|virgem|turno|permissao|biblioteca|retry)`);
}
console.log('[provar-tauri-b8] fim sem erro');
