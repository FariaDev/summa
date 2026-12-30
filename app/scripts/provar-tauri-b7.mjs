// @ts-check
/* Provas da casca Tauri na Etapa B.7 (Livros, Plano/revisão, Caderno com
   tinta): sobe o bundle copiado com envs de prova isoladas, fotografa a
   janela (janela.swift + screencapture) e dirige por gestos reais
   (gestos.swift, frações da janela).
   Uso: node scripts/provar-tauri-b7.mjs <cenario> [args...]
   Cenários: virgem <tema> | preparar | livros <tema> | plano <tema> | tinta <tema>
   | estatisticas <tema> | editorpar <tema> (varredura G2: leitor aberto +
   formulário de anotação, fundo travado)
   Varredura estrutural: SUMMA_NATIVO_LADO_PROVA=estrutura repassada à
   casca (passthrough análogo ao provar-tauri-b6) e locale pt-BR forçado
   por processo nos cenários do par (livros/editorpar). */
import {spawn, execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {executarModoSeco, gravarEstadoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';
import {expandirDespejo} from './estrutural.mjs';

const cenario = process.argv[2] || 'virgem';
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
/* B7_BASE: base fora do cache interno (padrão F2). */
const BASE = process.env.B7_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b7-prova');
const BINARIO = path.join(BASE, 'SummaTauriB7.app/Contents/MacOS/summa-nativo-tauri');
const SAIDA = BASE;
const iso = criarBaseIsolada('provar-tauri-b7');
/* Runtime SOB a iso desta execução (revisão Testes M5): os cenários que
   pressupõem o setup completo semeiam a sua config sintética (antes: a
   pasta fixa acumulava o estado do `preparar` entre corridas).
   B7_SEED_DIR: aponta este runtime para a semente persistente que a fiel
   copia (BASE/virgem) — gera as lojas uma vez para os dois lados (F3). */
const DIR_VIRGEM = process.env.B7_SEED_DIR || path.join(iso.runtimeDir, 'virgem');
/* Mesmo nome e id da semente da fiel ('Estudo (B.1)' / 'curso-b1'): o
   título da janela e o rótulo da matéria nas Estatísticas entram no
   par e têm de ser idênticos dos dois lados. */
const MARCADOR_B7 = 'Estudo (B.1)';
const CURSO_ID_B7 = 'curso-b1';

const FIXTURE_DIR = process.env.B7_FIXTURE_DIR || path.resolve(BASE, 'virgem');
let estadoMontado = null;
let caminhoEstado = '';

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  return {
    instanteMs,
    cursoId: CURSO_ID_B7, nomeCurso: MARCADOR_B7, pastaCurso: 'curso-b1',
    bounds: {x: 40, y: 50, width: 1100, height: 700},
    fixture: {livros: path.join(FIXTURE_DIR, 'livros'), notas: FIXTURE_DIR},
    pdfNotes: '{"curso-b1": []}\n',
  };
}

/** Semeia a config sintética dos cenários pós-setup e confere o marcador. */
function semearConfigB7() {
  const tema = temaDe(process.argv[3]);
  if (!existsSync(path.join(FIXTURE_DIR, 'livros'))) {
    throw new Error(`fixture de livros não achada em ${FIXTURE_DIR}/livros (esperado asset declarado; ver RESULTADO)`);
  }
  caminhoEstado = path.join(BASE, `estado-b7-${tema}.json`);
  estadoMontado = montarEstadoTravado('plano-congelado', {
    ...opcoesEstadoTravado(DIR_VIRGEM, tema), lado: 'porte', raiz: DIR_VIRGEM, tema,
  });
  conferirSementeSintetica(DIR_VIRGEM, MARCADOR_B7);
  console.log(`runtime isolado: ${DIR_VIRGEM} (estado travado B7: hash=${estadoMontado.hash})`);
}
const PASTA_DADOS = path.join(DIR_VIRGEM, 'dados');

mkdirSync(PASTA_DADOS, {recursive: true});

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
  const geo = await geometriaJanela(pid);
  console.log(`janela: ${geo}`);
  const [wid] = geo.split(/\s+/);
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
  const dir = extras.SUMMA_NATIVO_CASCA_DIR || DIR_VIRGEM;
  mkdirSync(dir, {recursive: true});
  /* ARGV_LANGUAGES: locale do SO forçado por processo (-AppleLanguages,
     precedente b6); chave de controle do harness, não vai ao env. */
  const {ARGV_LANGUAGES, ...envExtras} = extras;
  /* Sonda opt-in do chamador (estrutura da varredura), repassada sem
     tocar os cenários existentes (análogo ao provar-tauri-b6). */
  if (process.env.SUMMA_NATIVO_LADO_PROVA) {
    envExtras.SUMMA_NATIVO_LADO_PROVA = process.env.SUMMA_NATIVO_LADO_PROVA;
  }
  /* Com a sonda de estrutura, locale pt-BR por argv e tutor fake
     ligado dos dois lados (varredura G1). */
  if (process.env.SUMMA_NATIVO_LADO_PROVA === 'estrutura') {
    envExtras.SUMMA_NATIVO_TUTOR_FAKE = '1';
    envExtras.LANG = 'pt_BR.UTF-8';
    envExtras.LC_ALL = 'pt_BR.UTF-8';
  }
  const argv = ARGV_LANGUAGES ? ['-AppleLanguages', `(${ARGV_LANGUAGES})`]
    : (process.env.SUMMA_NATIVO_LADO_PROVA === 'estrutura' ? ['-AppleLanguages', '(pt-BR)'] : []);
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

/* Sonda de estrutura (varredura): o despejo sai quando o DOM aquieta
   (mín. 10 s da sonda); esperar o "fim" no desk.log antes do SIGKILL,
   senão a foto/saída cortam a sonda no meio (padrão b6). */
/** @param {string} dir @returns {Promise<void>} */
async function esperarEstrutura(dir) {
  if (process.env.SUMMA_NATIVO_LADO_PROVA !== 'estrutura') return;
  const caminhoLog = path.join(dir, 'desk.log');
  const fimLog = Date.now() + 90000;
  let escreveu = false;
  while (Date.now() < fimLog && !escreveu) {
    try { escreveu = /desk\.estrutura \\"fim\\"/.test(readFileSync(caminhoLog, 'utf8')); } catch { /* log ainda não existe */ }
    if (!escreveu) await esperar(500);
  }
  console.log(`sonda estrutura no desk.log: ${escreveu ? 'fim' : 'NAO concluída em 90 s'}`);
}

/**
 * @param {import('node:child_process').ChildProcess} filho
 * @returns {Promise<void>}
 */
async function derrubar(filho) {
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  await esperar(400);
}

/* Locale travado do par (varredura): pt-BR forçado por processo dos
   dois lados; o despejo estrutural recusa locale ≠ pt-BR. */
const EXTRAS_LOCALE_PT = {ARGV_LANGUAGES: 'pt-BR', LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8'};

/**
 * Conta os fins de sonda estrutura já escritos no desk.log.
 * @param {string} dir @returns {number}
 */
function contarFinsEstrutura(dir) {
  try {
    return (readFileSync(path.join(dir, 'desk.log'), 'utf8').match(/desk\.estrutura \\"fim\\"/g) || []).length;
  } catch { return 0; }
}

/**
 * Espera o fim da sonda estrutura no desk.log (o despejo sai depois da
 * foto, com o DOM quieto; derrubar antes corta a sonda no meio).
 * Boots repetidos no mesmo diretório exigem a ocorrência nova.
 * @param {string} dir @param {number} [minimo] @returns {Promise<boolean>}
 */
async function esperarEstruturaFim(dir, minimo = 1) {
  const fimLog = Date.now() + 120000;
  while (Date.now() < fimLog) {
    if (contarFinsEstrutura(dir) >= minimo) return true;
    await esperar(500);
  }
  return false;
}

/**
 * @param {string | undefined} bruto @returns {'claro' | 'escuro'}
 */
function temaDe(bruto) {
  return bruto === 'escuro' ? 'escuro' : 'claro';
}

if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'provar-tauri-b7', estado: 'plano-congelado', lado: 'porte', tema: temaDe(process.argv[3]), montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}

if (cenario === 'virgem') {
  const tema = temaDe(process.argv[3]);
  const {filho} = await subir({SUMMA_NATIVO_CASCA_VIRGEM: '1', SUMMA_NATIVO_TEMA: tema});
  try {
    await fotografar(filho.pid, path.join(SAIDA, `tauri-b7-virgem-inicio-${tema}.png`));
  } finally { await derrubar(filho); }
} else if (cenario === 'preparar') {
  const {filho} = await subir({
    SUMMA_NATIVO_CASCA_VIRGEM: '1', SUMMA_NATIVO_TEMA: 'claro',
    SUMMA_NATIVO_CASCA_ESCOLHA: PASTA_DADOS,
  });
  try {
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-01-boas-vindas.png'));
    await gestos(filho.pid, 'click', '0.883', '0.870', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-02-como-funciona.png'));
    await gestos(filho.pid, 'click', '0.883', '0.870', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-03-nome.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-04-nome.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-05-passo-nome.png'));
    await gestos(filho.pid, 'click', '0.494', '0.472', 'wait', '900');
    await gestos(filho.pid, 'type', 'Lucas', 'wait', '600');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-06-nome-preenchido.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-07-pdfs.png'));
    await gestos(filho.pid, 'click', '0.667', '0.435', 'wait', '2200');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-08-pdfs-escolhidos.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-09-tutor.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-10-abas.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '1800');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-11-pronto.png'));
    await gestos(filho.pid, 'click', '0.883', '0.872', 'wait', '3000');
    await fotografar(filho.pid, path.join(SAIDA, 'tauri-b7-setup-12-criado.png'));
  } finally { await derrubar(filho); }
} else if (cenario === 'livros' || cenario === 'plano') {
  semearConfigB7();
  const tema = temaDe(process.argv[3]);
  // Frações das abas na janela 1100x700 (medidas na foto F3; as antigas
  // eram para 1232x800 e caíam em GeoGebra/Plan errado).
  const cliqueAba = cenario === 'livros' ? ['0.459', '0.075'] : ['0.560', '0.075'];
  const finsAntes = contarFinsEstrutura(DIR_VIRGEM);
  const {filho, dir} = await subir({SUMMA_NATIVO_TEMA: tema, ...EXTRAS_LOCALE_PT});
  try {
    await fotografar(filho.pid, path.join(SAIDA, `tauri-b7-main-${tema}.png`));
    // O fundo do par do Plano é o Caderno (fluxo da fiel: Livros → Caderno → Plano).
    if (cenario === 'plano') {
      await gestos(filho.pid, 'click', '0.243', '0.075', 'wait', '3000');
    }
    /* Plano inteiro: o clique HID larga o cursor sobre o gatilho e o
       hover pinta o fundo dele (ESTILO no par travado); a fiel clica
       por CDP sem hover. O cursor sai da janela ANTES dos 2,5 s de
       DOM quieto que armam a sonda (mouseExited limpa o :hover do
       WebKit): sem isto o despejo saía com hover e a foto sem. */
    if (cenario === 'plano') {
      await gestos(filho.pid, 'click', cliqueAba[0], cliqueAba[1], 'wait', '800');
      await gestos(filho.pid, 'moveabs', '1145', '400', 'wait', '2500');
    } else {
      await gestos(filho.pid, 'click', cliqueAba[0], cliqueAba[1], 'wait', '3000');
    }
    await fotografar(filho.pid, path.join(SAIDA, `tauri-b7-${cenario}-${tema}.png`));
    if (process.env.SUMMA_NATIVO_LADO_PROVA === 'estrutura') {
      console.log(`sonda estrutura no desk.log: ${await esperarEstruturaFim(dir, finsAntes + 1) ? 'fim' : 'NAO concluída em 120 s'}`);
    }
    gravarEstadoLado({estado: 'plano-congelado', lado: 'porte', raiz: dir, hashDeclarado: estadoMontado.hash, caminhoPar: caminhoEstado});
  } finally { await derrubar(filho); }
} else if (cenario === 'tinta') {
  semearConfigB7();
  const tema = temaDe(process.argv[3]);
  // Boot 1: abre o livro sintético, anota pelo diálogo (⌘⇧N → Nova anotação →
  // digitar → Salvar anotação) e fotografa a lista já com a nota nova.
  const boot1 = await subir({SUMMA_NATIVO_TEMA: tema});
  try {
    await gestos(boot1.filho.pid, 'click', '0.459', '0.075', 'wait', '2500');
    // Botão Começar da estante na janela 1100x700 (medido na foto F3).
    await gestos(boot1.filho.pid, 'click', '0.293', '0.854', 'wait', '4500');
    await fotografar(boot1.filho.pid, path.join(SAIDA, `tauri-b7-leitor-${tema}.png`));
    await gestos(boot1.filho.pid, 'drag', '0.140', '0.304', '0.330', '0.304', 'wait', '900');
    await fotografar(boot1.filho.pid, path.join(SAIDA, `tauri-b7-tinta-selecao-${tema}.png`));
    await gestos(boot1.filho.pid, 'cmdshift', '45', 'wait', '1800');
    await fotografar(boot1.filho.pid, path.join(SAIDA, `tauri-b7-tinta-dialogo-${tema}.png`));
    await gestos(boot1.filho.pid, 'click', '0.641', '0.477', 'wait', '1200');
    await fotografar(boot1.filho.pid, path.join(SAIDA, `tauri-b7-tinta-form-${tema}.png`));
    await gestos(boot1.filho.pid, 'click', '0.498', '0.650', 'wait', '300',
      'typekey', 'Nota da prova B.7: rever a integral definida e o teorema.', 'wait', '700');
    await fotografar(boot1.filho.pid, path.join(SAIDA, `tauri-b7-tinta-digitada-${tema}.png`));
    await gestos(boot1.filho.pid, 'click', '0.637', '0.747', 'wait', '2200');
    await fotografar(boot1.filho.pid, path.join(SAIDA, `tauri-b7-tinta-guardada-${tema}.png`));
    await gestos(boot1.filho.pid, 'key', 'escape', 'wait', '800');
  } finally { await derrubar(boot1.filho); }
  // Boot 2 (mesmo diretório de prova): reabre o livro e o diálogo; a lista tem
  // de mostrar a nota guardada no boot 1 (persistência isolada + reabertura).
  const boot2 = await subir({SUMMA_NATIVO_TEMA: tema});
  try {
    await gestos(boot2.filho.pid, 'click', '0.459', '0.075', 'wait', '2500');
    await gestos(boot2.filho.pid, 'click', '0.293', '0.854', 'wait', '4500');
    await fotografar(boot2.filho.pid, path.join(SAIDA, `tauri-b7-leitor-reaberto-${tema}.png`));
    await gestos(boot2.filho.pid, 'cmdshift', '45', 'wait', '1800');
    await fotografar(boot2.filho.pid, path.join(SAIDA, `tauri-b7-tinta-reaberta-${tema}.png`));
  } finally { await derrubar(boot2.filho); }
} else if (cenario === 'caderno') {
  semearConfigB7();
  const tema = temaDe(process.argv[3]);
  const {filho, dir} = await subir({SUMMA_NATIVO_TEMA: tema});
  try {
    await gestos(filho.pid, 'click', '0.243', '0.075', 'wait', '3000');
    /* Com sonda: esperar a montagem do Caderno aquietar antes da foto,
       para foto e despejo mostrarem a mesma tela (mínimo da sonda: 10 s). */
    if (process.env.SUMMA_NATIVO_LADO_PROVA === 'estrutura') {
      await gestos(filho.pid, 'wait', '8000');
    }
    await fotografar(filho.pid, path.join(SAIDA, `tauri-b7-caderno-${tema}.png`));
    await esperarEstrutura(dir);
  } finally { await derrubar(filho); }
} else if (cenario === 'estatisticas') {
  semearConfigB7();
  const tema = temaDe(process.argv[3]);
  const {filho, dir} = await subir({SUMMA_NATIVO_TEMA: tema});
  try {
    // Paleta ⌘K → 'Estatísticas' (study.stats) → Enter abre o painel flutuante.
    // Mesmo fluxo da fiel até o painel: Caderno → Plano (fundo) → paleta ⌘K.
    /* Espera prévia ao ⌘K: o batimento de estudo (15 s) precisa ter
       ligado o cronômetro antes de o painel abrir e ler o resumo —
       na fiel a sonda de janela dá esse tempo (F3); aqui o wait. Na
       varredura G1 a fiel abriu o painel ainda em "menos de 1 min
       neste bloco" (bloco começa no Plano), então o wait original já
       trava o cronômetro dos dois lados abaixo de 1 min. */
    if (process.env.SUMMA_NATIVO_LADO_PROVA === 'estrutura') {
      /* Com sonda: o wait puro aquieta o DOM e o despejo sai na tela do
         Plano, antes do ⌘K (medido na G1: dump de 268 linhas = plano).
         Alternar Livros↔Caderno a cada 0,9 s remonta a vista (mutação
         observada) e mantém a sonda acordada até a paleta abrir o
         diálogo; no fim volta ao Caderno e abre o Plano como no fluxo
         original. Um gesto só, com activate entre ciclos: cada invocação
         do gestos.swift reativa a janela e quem ativou por último fica
         com os eventos HID. */
      const ops = ['click', '0.243', '0.075', 'wait', '2500'];
      for (let ciclo = 0; ciclo < 8; ciclo += 1) {
        ops.push('activate', 'click', '0.459', '0.075', 'wait', '900', 'click', '0.243', '0.075', 'wait', '900');
      }
      ops.push('activate', 'click', '0.560', '0.075', 'wait', '1500');
      await gestos(filho.pid, ...ops);
    } else {
      await gestos(filho.pid, 'click', '0.243', '0.075', 'wait', '2500', 'click', '0.560', '0.075', 'wait', '21000');
    }
    // 'Estat' sem acento: o typekey perde o 'í' e a paleta não casa
    // 'Estatsticas' (medido na F3); o prefixo acha o comando study.stats.
    await gestos(filho.pid, 'cmd', '40', 'wait', '1500', 'typekey', 'Estat', 'wait', '1200', 'key', 'return', 'wait', '3000', 'moveabs', '800', '500', 'wait', '400');
    await fotografar(filho.pid, path.join(SAIDA, `tauri-b7-estatisticas-${tema}.png`));
    await esperarEstrutura(dir);
  } finally { await derrubar(filho); }
} else if (cenario === 'editorpar') {
  /* Varredura G2 (par editor travado): Livros → Começar (leitor p. 1) →
     seleção → ⌘⇧N → Nova anotação. Para no formulário ABERTO sobre o
     leitor (mesmo fundo da fiel), sem digitar nem salvar — nada muda a
     semente. Os waits curtos mantêm o formulário aberto antes dos 10 s
     mínimos da sonda estrutura, para o despejo sair já neste estado;
     a foto é do mesmo estado. */
  semearConfigB7();
  const tema = temaDe(process.argv[3]);
  /* A corrida sonda×gestos é sensível a foco/tempo (medido na G2:
     despejo 0,13 s antes do ⌘⇧N; clique em Começar 0,2 s depois do
     despejo). Até 3 boots no mesmo diretório, conferindo o despejo
     de cada um; reabrir o livro cai na mesma p. 1. */
  const tentativas = process.env.SUMMA_NATIVO_LADO_PROVA === 'estrutura' ? 4 : 1;
  for (let tentativa = 1; tentativa <= tentativas; tentativa++) {
    const kept = path.join(DIR_VIRGEM, 'ggb-kept', 'sonda-estrutura.kept.json');
    rmSync(kept, {force: true});
    const finsAntes = contarFinsEstrutura(DIR_VIRGEM);
    const {filho, dir} = await subir({SUMMA_NATIVO_TEMA: tema, ...EXTRAS_LOCALE_PT});
    try {
      /* Frações do gestos são da JANELA inteira (com a barra de título):
         1500 ms após a aba não bastava para a estante montar e 0.856
         caía acima do botão (medido na varredura G2: centro do Começar
         na foto 2200×1400 = (0.300, 0.903); despejo [295,585,70,29] em
         viewport 1100×668). Mesma cadência do cenário tinta; waits
         curtos porque a sonda dispara com 2,5 s de DOM quieto após os
         10 s mínimos. Cada gesto muta o DOM (estante → leitor →
         seleção → diálogo → formulário) e a sequência para em
         silêncio sobre o formulário, para o despejo sair nele. */
      /* Cliques via dragativado (ativa e posta em seguida): com outra
         janela disputando o foco, o click comum perdia os eventos HID
         entre processos (diag15 do gestos.swift; repetido na G2). */
      await gestos(filho.pid, 'dragativado', '0.459', '0.075', '0.459', '0.075', 'wait', '2500');
      await gestos(filho.pid, 'click', '0.300', '0.903', 'wait', '1800');
      await gestos(filho.pid, 'drag', '0.140', '0.336', '0.330', '0.336', 'wait', '400');
      await gestos(filho.pid, 'cmdshift', '45', 'wait', '1200');
      await fotografar(filho.pid, path.join(SAIDA, `tauri-b7-editorpar-dialogo-${tema}.png`));
      await gestos(filho.pid, 'click', '0.641', '0.477', 'wait', '1000');
      await fotografar(filho.pid, path.join(SAIDA, `tauri-b7-editorpar-${tema}.png`));
      if (process.env.SUMMA_NATIVO_LADO_PROVA !== 'estrutura') break;
      const fim = await esperarEstruturaFim(dir, finsAntes + 1);
      let dialogoNoDespejo = false;
      try {
        const itens = JSON.parse(readFileSync(kept, 'utf8'));
        const despejo = JSON.parse(Buffer.from(String(itens?.[0]?.b64 || ''), 'base64').toString('utf8'));
        const textos = expandirDespejo(despejo).linhas.map((l) => String(l.texto || '')).join('\n');
        dialogoNoDespejo = textos.includes('Anotações do material') && textos.includes('Nova anotação')
          && textos.includes('Leitura ativa') && textos.includes('p. 1 / 12');
      } catch { /* sem despejo legível: conta como tentativa perdida */ }
      console.log(`editorpar tentativa ${tentativa}/${tentativas}: sonda fim=${fim} dialogoNoDespejo=${dialogoNoDespejo}`);
      if (dialogoNoDespejo) break;
    } finally { await derrubar(filho); }
  }
} else {
  throw new Error(`cenário desconhecido: ${cenario} (implementados: virgem, preparar, livros, plano, tinta, estatisticas, editorpar)`);
}
