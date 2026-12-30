// @ts-check
/* Provas da casca Tauri na Etapa B.6: sobe o bundle copiado com envs de
   prova isoladas, fotografa a janela (janela.swift + screencapture) e
   dirige por gestos reais (gestos.swift, frações da janela).
   Uso: node scripts/provar-tauri-b6.mjs <cenario> [args...]
   Cenários: virgem | virgem-completa | config | dialogo | cofre   */
import {spawn, execFile} from 'node:child_process';
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {montarRuntimeConfigPorteB6, montarRuntimeVirgemPorteB6, prepararPdfPorteB6} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const cenario = process.argv[2] || 'virgem';
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
/* B6_BASE: base fora do cache interno (padrão F2). */
const BASE = process.env.B6_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b6-prova');
const BINARIO = path.join(BASE, 'SummaTauriB6.app/Contents/MacOS/summa-nativo-tauri');
const SAIDA = BASE;
const iso = criarBaseIsolada('provar-tauri-b6');
/* Runtime SOB a iso desta execução (revisão Testes M5): nada de pasta
   fixa compartilhada acumulando estado entre corridas. */
const DIR_VIRGEM = path.join(iso.runtimeDir, 'virgem');
/* Varredura: mesmo nome da semente da fiel B6 ('Estudo (B.1)') para o
   par de configurações comparar a mesma matéria dos dois lados. */
const MARCADOR_B6 = 'Estudo (B.1)';
const PASTA_DADOS = path.join(DIR_VIRGEM, 'dados');
const PDF_SINTETICO = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b2-prova/sintetico-1000.pdf');

/** @param {string | undefined} bruto @returns {'claro' | 'escuro'} */
function temaDe(bruto) {
  return bruto === 'escuro' ? 'escuro' : 'claro';
}

prepararPdfPorteB6({raiz: DIR_VIRGEM, pdfOrigem: PDF_SINTETICO});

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
  /* Foco no ato da foto (G4 cromo): ativar DEPOIS de resolver a
     janela, para a compilação do swift não abrir brecha de foco. */
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ, 'ativar-app.swift'), String(pid)], () => resolve(undefined));
  });
  await new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destino], (erro) => (erro ? reject(erro) : resolve()));
  });
  console.log(`foto: ${destino}`);
}

/**
 * @param {number} pid @param {string[]} gestos @returns {Promise<void>}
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
  const dir = extras.SUMMA_NATIVO_CASCA_DIR || DIR_VIRGEM;
  mkdirSync(dir, {recursive: true});
  // ARGV_LANGUAGES: locale do SO forçado por processo (-AppleLanguages,
  // precedente R5MENU) — chave de controle do harness, não vai ao env.
  const {ARGV_LANGUAGES, ...envExtras} = extras;
  /* Sonda de prova opt-in do harness (ex.: estrutura da varredura):
     repassa a env do chamador sem tocar os cenários existentes. */
  if (process.env.SUMMA_NATIVO_LADO_PROVA) {
    envExtras.SUMMA_NATIVO_LADO_PROVA = process.env.SUMMA_NATIVO_LADO_PROVA;
  }
  const argv = ARGV_LANGUAGES ? ['-AppleLanguages', `(${ARGV_LANGUAGES})`] : [];
  const filho = lancarAppIsolado(iso, BINARIO, argv, {
    env: ambienteIsolado(iso, {SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: dir, ...envExtras}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stderr.on('data', (pedaco) => process.stderr.write(`[casca] ${pedaco}`));
  if (!filho.pid) throw new Error('binário da casca sem pid');
  const limite = Date.now() + 45000;
  for (;;) {
    try {
      const geo = await geometriaJanela(filho.pid).catch(() => '');
      if (geo) break;
    } catch { /* janela ainda não abriu */ }
    if (Date.now() > limite) throw new Error('janela da casca não apareceu em 45 s');
    await esperar(500);
  }
  await esperar(3500);
  return {filho, dir};
}

/**
 * @param {import('node:child_process').ChildProcess} filho
 * @returns {Promise<void>}
 */
async function derrubar(filho) {
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  await esperar(400);
}

if (cenario === 'virgem') {
  const tema = temaDe(process.argv[3]);
  // Bounds do par (espelho janela-limites.json, mecanismo F1): a janela
  // do porte nasce no mesmo tamanho lógico da fiel. Padrão 1200x700
  // (SUMMA_B6_LARGURA muda para o par a 1100x700 da fatia de viewport).
  const larguraPar = Number(process.env.SUMMA_B6_LARGURA || 1200);
  // Idioma do par via semente de estado: a resolução da shim lê
  // `uiLanguage` do estado antes do navigator.language (o -AppleLanguages
  // do WKWebView não moveu a língua no virgem — medido na F4).
  montarRuntimeVirgemPorteB6({raiz: DIR_VIRGEM, largura: larguraPar});
  const {filho} = await subir({SUMMA_NATIVO_CASCA_VIRGEM: '1', SUMMA_NATIVO_TEMA: tema, ARGV_LANGUAGES: 'pt-BR', LANG: 'pt_BR.UTF-8'});
  try {
    // Espera maior: o assistente (hero + card) monta lazy após a casca.
    // 1,5 s (G4): com 5 s a sonda `estrutura` despejava antes do clique
    // do tema (despejo em "Sistema", foto já clicada) — medido na
    // varredura; o assistente já montou quando o subir retorna.
    await gestos(filho.pid, 'wait', '1500', 'activate');
    // Tema do par por clique no seletor do assistente (frações medidas na
    // foto 1200x700 da F4; a 1100x700 o seletor sobe para ~0,49 e os
    // cartões ficam em ~0,30/0,36 — par 1100 da fatia de viewport): o
    // virgem nasce em "Sistema" e o par exige claro/escuro explícitos
    // dos dois lados.
    const fracaoTema = larguraPar === 1100
      ? (tema === 'escuro' ? ['0.36', '0.49'] : ['0.30', '0.49'])
      : (tema === 'escuro' ? ['0.525', '0.513'] : ['0.476', '0.513']);
    await gestos(filho.pid, 'click', fracaoTema[0], fracaoTema[1], 'wait', '1500');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-virgem-inicio.png'));
    /* Sonda estrutura (varredura G4, análogo ao cenário config): a foto
       sai antes do despejo; esperar o fim no desk.log antes de derrubar. */
    if (process.env.SUMMA_NATIVO_LADO_PROVA === 'estrutura') {
      const caminhoLog = path.join(DIR_VIRGEM, 'desk.log');
      const fimLog = Date.now() + 60000;
      let wrote = false;
      while (Date.now() < fimLog && !wrote) {
        try { wrote = /desk\.estrutura \\"fim\\"/.test(readFileSync(caminhoLog, 'utf8')); } catch { /* log ainda não existe */ }
        if (!wrote) await esperar(500);
      }
      console.log(`sonda estrutura no desk.log: ${wrote ? 'fim' : 'NAO concluída em 60 s'}`);
      if (!wrote) throw new Error('sonda estrutura do virgem não concluiu (despejo recusado)');
    }
  } finally { await derrubar(filho); }
} else if (cenario === 'virgem-completa') {
  const {filho} = await subir({
    SUMMA_NATIVO_CASCA_VIRGEM: '1', SUMMA_NATIVO_TEMA: 'claro',
    SUMMA_NATIVO_CASCA_ESCOLHA: PASTA_DADOS,
  });
  try {
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-01-boas-vindas.png'));
    await gestos(filho.pid, 'click', '0.883', '0.870', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-02-como-funciona.png'));
    await gestos(filho.pid, 'click', '0.883', '0.870', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-03-nome.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-04-nome.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-05-passo-nome.png'));
    await gestos(filho.pid, 'click', '0.494', '0.472', 'wait', '900');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-06-nome-preenchido.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-07-pdfs.png'));
    await gestos(filho.pid, 'click', '0.667', '0.435', 'wait', '2200');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-08-pdfs-escolhidos.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-09-tutor.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-10-abas.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-11-pronto.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '3000');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-setup-12-criado.png'));
  } finally { await derrubar(filho); }
} else if (cenario === 'config') {
  const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
  // O cenário pressupõe o setup completo: semeia a config sintética na
  // iso (antes: reaproveitava a pasta fixa completada pelo virgem-completa).
  // Varredura estrutural: B6_SEED_ORIGEM copia o runtime semeado da fiel
  // (mesma semente dos dois lados) em vez da semente mínima do cenário.
  /* A fiel guarda tema/idioma no desk.json; a casca lê o estado.json.
     Sem o espelho, o porte nasce sem idioma salvo e sai em inglês
     mesmo com a semente da fiel (medido na varredura, 14/12). Sem
     B6_SEED_ORIGEM, grava o config/estado mínimo com locale travado. */
  montarRuntimeConfigPorteB6({
    raiz: DIR_VIRGEM, tema, origem: process.env.B6_SEED_ORIGEM || '', marcador: MARCADOR_B6,
  });
  conferirSementeSintetica(DIR_VIRGEM, MARCADOR_B6);
  console.log(`runtime isolado: ${DIR_VIRGEM}`);
  const {filho} = await subir({
    SUMMA_NATIVO_TEMA: tema, ARGV_LANGUAGES: 'pt-BR', LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
  });
  try {
    await fotografar(filho.pid, path.join(SAIDA, `tauri-main-${tema}.png`));
    await gestos(filho.pid, 'cmd', '43', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, `tauri-config-${tema}.png`));
    /* Sonda estrutura: o despejo sai depois da foto (quieto de DOM);
       esperar o fim no desk.log antes de derrubar, senão o SIGKILL
       corta a sonda no meio. */
    if (process.env.SUMMA_NATIVO_LADO_PROVA === 'estrutura') {
      const caminhoLog = path.join(DIR_VIRGEM, 'desk.log');
      const fimLog = Date.now() + 45000;
      let wrote = false;
      while (Date.now() < fimLog && !wrote) {
        try { wrote = /desk\.estrutura \\"fim\\"/.test(readFileSync(caminhoLog, 'utf8')); } catch { /* log ainda não existe */ }
        if (!wrote) await esperar(500);
      }
      console.log(`sonda estrutura no desk.log: ${wrote ? 'fim' : 'NAO concluída em 45 s'}`);
    }
  } finally { await derrubar(filho); }
} else {
  throw new Error(`cenário desconhecido: ${cenario}`);
}
