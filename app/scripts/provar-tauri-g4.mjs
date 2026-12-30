// @ts-check
/* Varredura G4 (sistema/diálogos/cromo) — lado porte Tauri: seções de
   Configurações além de Matérias, paleta ⌘K, painel de backup, notas
   de versão e Sobre, com a sonda `estrutura` (SUMMA_NATIVO_LADO_PROVA)
   despejando no desk.log/kept do runtime isolado e foco travado no ato
   da foto. Semente: B6_SEED_ORIGEM = runtime semeado pela fiel b6
   (mesma semente dos dois lados, espelho desk.json → estado.json).
   Uso: node scripts/provar-tauri-g4.mjs <config|paleta|backup|novidades|sobre> <claro|escuro> [secao|fracaoBackup]
   Seções (config): materias|leitores|abas|recursos|aparencia|pastas.
   Backup: env G4_BACKUP_FRACAO="rx,ry" clica o item no popover de
   Estudar; sem ela, só fotografa o popover (exploração de frações). */
import {spawn, execFile, execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {montarEspelhoPorteG4} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';
import {fotografarAposAtivar} from './foto-apos-ativar.mjs';

const cenario = process.argv[2] || 'config';
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
const extra = process.argv[4] || '';
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.B6_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b6-prova');
const BINARIO = path.join(BASE, 'SummaTauriB6.app/Contents/MacOS/summa-nativo-tauri');
const SAIDA = BASE;
const iso = criarBaseIsolada('provar-tauri-g4');
const DIR = path.join(iso.runtimeDir, 'virgem');
const MARCADOR_B6 = 'Estudo (B.1)';
if (!existsSync(BINARIO)) throw new Error(`binário do porte ausente: ${BINARIO} (copie o SummaTauriB6.app provado para a base)`);
if (!process.env.B6_SEED_ORIGEM) throw new Error('B6_SEED_ORIGEM não informado (esperado: runtime semeado pela fiel b6, para a semente ser a mesma dos dois lados)');

/* Frações (janela inteira com barra de título) dos botões da navegação
   de Configurações, medidas dos rects do despejo estrutural do porte
   (viewport 1190x731 + título 32 px): Leitores y=216/763, Abas
   258/763, Recursos 300/763, Aparência 342/763, Pastas 384/763;
   x=143/1190. */
const FRACAO_SECAO = {
  leitores: ['0.120', '0.283'],
  abas: ['0.120', '0.338'],
  recursos: ['0.120', '0.393'],
  aparencia: ['0.120', '0.448'],
  pastas: ['0.120', '0.503'],
};
/* Botão Estudar da mesa (foto tauri-main): texto centrado em ~0,779
   da largura e ~0,080 da altura da janela (medido na foto exibida em
   2048x1312: ~1595px, ~105px). */
const FRACAO_ESTUDAR = ['0.779', '0.080'];

/**
 * @param {number} pid @returns {Promise<string>}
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
     janela, para a compilação do swift não abrir brecha de foco.
     G4_FOCO=inativo ativa o Finder em vez do alvo (mesma janela sem
     foco, na mesma sessão de captura — medição de cromo). */
  let pidFoco = pid;
  if (process.env.G4_FOCO === 'inativo') {
    try {
      pidFoco = Number(String(execFileSync('pgrep', ['-x', 'Finder'], {encoding: 'utf8'})).trim().split(/\s+/)[0]) || pid;
    } catch { /* Finder não achado: fica o alvo */ }
  }
  await fotografarAposAtivar({
    ativar: () => new Promise((resolve) => {
      execFile('swift', [path.join(RAIZ, 'ativar-app.swift'), String(pidFoco)], () => resolve());
    }),
    esperar,
    capturar: () => new Promise((resolve, reject) => {
      execFile('screencapture', ['-x', '-o', '-l', wid, destino], (erro) => (erro ? reject(erro) : resolve()));
    }),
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

/* Semeia o runtime do porte a partir da semente da fiel (mesma dos dois
   lados) com o espelho desk.json → estado.json; novidades regride o
   releaseNotesSeen para o modal aparecer, os demais marcam '1.5.3'. */

/**
 * @param {Record<string, string>} extras
 * @returns {Promise<{filho: import('node:child_process').ChildProcess, dir: string}>}
 */
async function subir(extras) {
  mkdirSync(DIR, {recursive: true});
  const {ARGV_LANGUAGES, ...envExtras} = extras;
  if (process.env.SUMMA_NATIVO_LADO_PROVA) {
    envExtras.SUMMA_NATIVO_LADO_PROVA = process.env.SUMMA_NATIVO_LADO_PROVA;
  }
  const argv = ARGV_LANGUAGES ? ['-AppleLanguages', `(${ARGV_LANGUAGES})`] : [];
  const filho = lancarAppIsolado(iso, BINARIO, argv, {
    /* A fiel anuncia captura indisponível nesta semente (sem helper
       visual-check na árvore dela; boot-host.mts:239); o porte semeia
       o mesmo estado pela costura SUMMA_NATIVO_CAPTURA_FIXTURE. */
    env: ambienteIsolado(iso, {SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: DIR, ...envExtras, SUMMA_NATIVO_CAPTURA_FIXTURE: '0'}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stderr.on('data', (pedaco) => process.stderr.write(`[casca] ${pedaco}`));
  if (!filho.pid) throw new Error('binário da casca sem pid');
  const limite = Date.now() + 45000;
  for (;;) {
    try {
      const geo = await geometriaJanela(filho.pid).catch(() => '');
      if (geo) { console.log(`janela: ${geo}`); break; }
    } catch { /* janela ainda não abriu */ }
    if (Date.now() > limite) throw new Error('janela da casca não apareceu em 45 s');
    await esperar(500);
  }
  await esperar(3500);
  return {filho, dir: DIR};
}

/** Espera o fim da sonda estrutura no desk.log (análogo ao config do b6). */
async function esperarSondaEstrutura() {
  if (process.env.SUMMA_NATIVO_LADO_PROVA !== 'estrutura') return;
  const caminhoLog = path.join(DIR, 'desk.log');
  const fimLog = Date.now() + 75000;
  let wrote = false;
  while (Date.now() < fimLog && !wrote) {
    try { wrote = /desk\.estrutura \\"fim\\"/.test(readFileSync(caminhoLog, 'utf8')); } catch { /* log ainda não existe */ }
    if (!wrote) await esperar(500);
  }
  console.log(`sonda estrutura no desk.log: ${wrote ? 'fim' : 'NAO concluída em 75 s'}`);
  if (!wrote) throw new Error('sonda estrutura do porte não concluiu (despejo recusado)');
}

montarEspelhoPorteG4({origem: process.env.B6_SEED_ORIGEM, destino: DIR, tema, cenario});
conferirSementeSintetica(DIR, MARCADOR_B6);
console.log(`runtime isolado: ${DIR}`);
const {filho} = await subir({
  SUMMA_NATIVO_TEMA: tema, ARGV_LANGUAGES: 'pt-BR', LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
});
try {
  if (cenario === 'config') {
    const secao = extra || 'materias';
    await gestos(filho.pid, 'cmd', '43', 'wait', '1800');
    if (secao !== 'materias') {
      const fracao = FRACAO_SECAO[secao];
      if (!fracao) throw new Error(`seção G4 desconhecida: ${secao} (esperado materias|leitores|abas|recursos|aparencia|pastas)`);
      await gestos(filho.pid, 'click', fracao[0], fracao[1], 'wait', '1200');
      /* Foco travado (G4): devolve o foco à busca (centro do input
         143,86 CSS em 1192x763 = 0.120,0.155), como na fiel via CDP. */
      await gestos(filho.pid, 'click', '0.120', '0.155', 'wait', '600');
    }
    await fotografar(filho.pid, path.join(SAIDA, `g4-config-${extra || 'materias'}-${tema}.png`));
    await esperarSondaEstrutura();
  } else if (cenario === 'paleta') {
    /* Espera a casca montar (o ⌘K aos 3,5 s do subir se perdia antes
       do init da paleta nesta semente — medido na varredura G4).
       G4_PALETA_CLIQUE=1: fallback pelo botão Buscar… da barra
       (0.890,0.069 medido na foto da mesa) quando o ⌘K não pega. */
    if (process.env.G4_PALETA_CLIQUE === '1') {
      await gestos(filho.pid, 'wait', '2500', 'activate', 'click', '0.890', '0.069', 'wait', '2000');
    } else {
      await gestos(filho.pid, 'wait', '2500', 'activate', 'cmd', '40', 'wait', '2000');
    }
    await fotografar(filho.pid, path.join(SAIDA, `g4-paleta-${tema}.png`));
    await esperarSondaEstrutura();
  } else if (cenario === 'backup') {
    /* Item Backup do popover de Estudar: centro medido na foto do
       popover (1325/2048, 353/1312 = 0.647,0.269). Sem a foto
       intermediária do popover quando abre o painel: a sonda
       despeja ~10 s após o boot e o clique tem de precedê-la. */
    if (process.env.G4_SO_POPOVER === '1') {
      await gestos(filho.pid, 'wait', '3500', 'activate', 'click', FRACAO_ESTUDAR[0], FRACAO_ESTUDAR[1], 'wait', '1200');
      await fotografar(filho.pid, path.join(SAIDA, `g4-backup-popover-${tema}.png`));
      console.log('backup: só o popover (G4_SO_POPOVER=1)');
    } else {
      /* Um só processo de gestos para os dois cliques: entre chamadas
         separadas o popover se fecha se outra janela rouba o foco. */
      const fracaoBackup = process.env.G4_BACKUP_FRACAO || extra || '0.647,0.269';
      const [bx, by] = fracaoBackup.split(',');
      await gestos(filho.pid, 'wait', '3500', 'activate',
        'click', FRACAO_ESTUDAR[0], FRACAO_ESTUDAR[1], 'wait', '1200',
        'activate', 'click', bx, by, 'wait', '2200');
      await fotografar(filho.pid, path.join(SAIDA, `g4-backup-${tema}.png`));
      await esperarSondaEstrutura();
    }
  } else if (cenario === 'novidades') {
    await esperar(2500);
    await fotografar(filho.pid, path.join(SAIDA, `g4-novidades-${tema}.png`));
    await esperarSondaEstrutura();
  } else if (cenario === 'sobre') {
    await new Promise((resolve, reject) => {
      execFile('swift', [path.join(RAIZ, 'clicar-menu-ax.swift'), String(filho.pid), 'Ajuda|Help', 'Sobre a Summa'], (erro, saida, stderr) => {
        if (erro) reject(new Error(`clicar-menu-ax Sobre falhou: ${stderr} ${saida}`));
        else resolve(undefined);
      });
    });
    await esperar(2000);
    await fotografar(filho.pid, path.join(SAIDA, `g4-sobre-${tema}.png`));
    await esperarSondaEstrutura();
  } else {
    throw new Error(`cenário G4 desconhecido: ${cenario} (esperado config|paleta|backup|novidades|sobre)`);
  }
  console.log(`DIR_PORTE=${DIR}`);
} finally { await encerrarArvoreDoFilho(filho); }

