// @ts-check
/* B.11 D2/D3 — lado porte (WKWebView real): boot da casca direto na aba
   Livre com sessão semeada; a sonda (SUMMA_NATIVO_LADO_PROVA=d2d3) chama a
   mesma API window.desk do renderer (freeSaveMaterial → PDF pela janela
   escondida; freeAddMaterial → cópia p/ curso-b1; freePromote → matéria
   nova na pasta da costura SUMMA_NATIVO_CASCA_ESCOLHA). O harness confere
   os arquivos isolados: %PDF-, nº de páginas, cópia e promoção.
   Uso: node scripts/provar-tauri-b11d2d3.mjs <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11d2d3-prova';
const BASE = path.join(BASE_PROVA, `tauri-${tema}`);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11d2d3');
const APP_NOVO = path.join(BASE, 'SummaTauriB11D2D3.app');
const BUNDLE = process.env.SUMMA_B11D2D3_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const runtime = path.join(BASE, 'casca');
const iso = criarBaseIsolada('provar-tauri-b11d2d3');
const paiEscolhido = path.join(BASE, 'pai-escolhido');

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {number} pid @returns {Promise<string>} */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const texto = String(saida).trim();
      if (!texto) return reject(new Error(`janela.swift: nenhuma janela do pid ${pid}`));
      resolve(texto);
    });
  });
}

/** @param {number} pid @param {string} destino */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]).catch(() => null);
  await esperar(800);
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

/** @param {number} pid @param {...string} operacoes @returns {Promise<void>} */
function gestos(pid, ...operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...operacoes], (erro, _saida, stderr) => {
      if (erro) reject(new Error(`gestos falhou: ${stderr}`));
      else resolve();
    });
  });
}

/** O desk.log do runtime isolado (linhas SUMMA_CASCA do shim). */
function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/** Conta páginas de um PDF pelo /Count do nó Pages (sonda honesta). */
function paginasPdf(caminho) {
  const bytes = readFileSync(caminho);
  const cabeca = bytes.subarray(0, 8).toString('latin1');
  const texto = bytes.toString('latin1');
  const match = /\/Type\s*\/Pages[\s\S]{0,200}?\/Count\s+(\d+)/.exec(texto)
    || /\/Count\s+(\d+)/.exec(texto);
  const paginas = texto.match(/\/Type\s*\/Page[^s]/g);
  return {
    cabeca, bytes: bytes.length,
    count: match ? Number(match[1]) : -1,
    folhas: paginas ? paginas.length : 0,
  };
}

/** @param {string} dir @returns {string[]} caminhos relativos sob dir */
function listarRel(dir) {
  /** @type {string[]} */
  const achados = [];
  /** @param {string} atual @param {string} prefixo */
  const andar = (atual, prefixo) => {
    for (const nome of readdirSync(atual)) {
      const rel = prefixo ? `${prefixo}/${nome}` : nome;
      const completo = path.join(atual, nome);
      if (statSync(completo).isDirectory()) andar(completo, rel);
      else achados.push(rel);
    }
  };
  if (existsSync(dir)) andar(dir, '');
  return achados.sort();
}

if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build antes)`);
rmSync(APP_NOVO, {recursive: true, force: true});
cpSync(BUNDLE, APP_NOVO, {recursive: true});
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
rmSync(runtime, {recursive: true, force: true});
rmSync(paiEscolhido, {recursive: true, force: true});
mkdirSync(paiEscolhido, {recursive: true});
mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
const PASTA_CURSO = path.join(runtime, 'curso-b1');
mkdirSync(path.join(PASTA_CURSO, 'material'), {recursive: true});
const DIR_MATERIAIS = path.join(runtime, 'free', 's1', 'materials');
mkdirSync(DIR_MATERIAIS, {recursive: true});
const BYTES_AULA_BASE = Buffer.from('%PDF-1.7 aula-base sintética da prova D2D3\n');
writeFileSync(path.join(DIR_MATERIAIS, 'Aula-base.pdf'), BYTES_AULA_BASE);
const shaAulaBase = createHash('sha256').update(BYTES_AULA_BASE).digest('hex');
writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
  vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
  opencodePath: '', courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: PASTA_CURSO, color: '#graphite'}],
  hiddenCourses: [],
})}\n`);
const agora = new Date().toISOString();
writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
  theme: tema === 'escuro' ? 'dark' : 'light', uiLanguage: 'pt-BR',
  chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
  bounds: {x: 69, y: 49, width: 1191, height: 763},
  courseId: 'mesa-free', activeCourseId: 'mesa-free', activeSession: 'tutor/ses_local_s1',
  courseStates: {'mesa-free': {}},
  pdfs: [],
  free: {
    activeId: 's1', sessions: {},
    workspaces: {
      s1: {
        version: 2, id: 's1', title: 'Sessão livre', draft: '',
        nativePath: 'tutor/ses_local_s1',
        materials: [{
          id: 'materials/Aula-base.pdf', name: 'Aula-base.pdf',
          path: path.join(DIR_MATERIAIS, 'Aula-base.pdf'), kind: 'generated',
          bytes: BYTES_AULA_BASE.length, sha256: shaAulaBase, addedAt: agora,
        }],
        promotion: null, rev: 1, createdAt: agora, updatedAt: agora,
      },
    },
  },
})}\n`);

const homeIso = path.join(BASE, 'home');
rmSync(homeIso, {recursive: true, force: true});
mkdirSync(homeIso, {recursive: true});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
conferirSementeSintetica(runtime, 'Cálculo ILucas');
const filho = lancarAppIsolado(iso, BIN, [], {
  env: ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_LIVRE: '1',
    SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    /* Sem-sonda (SUMMA_B11D2D3_SEM_SONDA=1): só a foto da aba Livre com o
       material semeado, para o par com a 1.5.3. */
    ...(process.env.SUMMA_B11D2D3_SEM_SONDA === '1' ? {} : {
      SUMMA_NATIVO_LADO_PROVA: 'd2d3',
      SUMMA_NATIVO_CASCA_ESCOLHA: paiEscolhido,
    }),
  }),
  stdio: ['ignore', 'pipe', 'pipe'],
});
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

  if (process.env.SUMMA_B11D2D3_SEM_SONDA === '1') {
    const limiteBoot = Date.now() + 90000;
    let bootLivre = false;
    while (Date.now() < limiteBoot && !bootLivre) {
      bootLivre = /REAL desk\.livre\.boot/.test(`${lerDeskLog()}\n${log.join('')}`);
      if (!bootLivre) await esperar(400);
    }
    console.log(`boot livre real: ${bootLivre ? 'sim' : 'NÃO (timeout)'}`);
    await esperar(7000);
    if (process.env.SUMMA_B11D2D3_MENU === '1') {
      /* F6: abre o menu ••• da barra da sessão livre (mesma fração da
         foto fiel 153-*-livre.png) e fotografa com ele aberto. */
      await gestos(filho.pid, 'activate', 'wait', '400', 'click', '0.055', '0.185', 'wait', '2500', 'click', '0.638', '0.12', 'wait', '1800');
      await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-livre-menu.png`));
    } else {
      await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-livre.png`));
    }
  } else {
    const limiteSonda = Date.now() + 180000;
    let fimSonda = false;
    while (Date.now() < limiteSonda && !fimSonda) {
      fimSonda = /sondaD2D3/.test(lerDeskLog()) && /sondaD2D3.*fim/.test(lerDeskLog());
      if (!fimSonda) await esperar(500);
    }
    console.log(`sonda d2d3 terminou: ${fimSonda ? 'sim' : 'NÃO (timeout)'}`);
    await esperar(2500);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-livre-pos-sonda.png`));
  }
} finally {
  await derrubar();
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /sondaD2D3|livre\.boot|livre\.salvarMaterial|livre\.promover|livre\.adicionarMaterialCurso|casca-material-pdf/.test(l));
  const destinoLog = path.join(CAPTURAS, `tauri-${tema}-d2d3.log`);
  writeFileSync(destinoLog, `${linhas.join('\n')}\n`);
  console.log(`--- linhas d2d3 (${linhas.length}) em ${destinoLog} ---`);
  for (const linha of linhas) console.log(linha);

  console.log('--- arquivos isolados ---');
  console.log(`free/s1/materials: ${JSON.stringify(listarRel(DIR_MATERIAIS))}`);
  for (const nome of listarRel(DIR_MATERIAIS)) {
    const info = paginasPdf(path.join(DIR_MATERIAIS, ...nome.split('/')));
    console.log(`  ${nome}: ${info.cabeca} bytes=${info.bytes} count=${info.count} folhas=${info.folhas}`);
  }
  console.log(`curso-b1: ${JSON.stringify(listarRel(PASTA_CURSO))}`);
  console.log(`pai-escolhido: ${JSON.stringify(listarRel(paiEscolhido))}`);
  try {
    const config = JSON.parse(readFileSync(path.join(runtime, 'config.json'), 'utf8'));
    console.log(`config.courses: ${JSON.stringify(config.courses)}`);
  } catch (erro) {
    console.log(`config.json ilegível: ${erro}`);
  }
  try {
    const estado = JSON.parse(readFileSync(path.join(runtime, 'estado.json'), 'utf8'));
    const registro = estado.free?.workspaces?.s1;
    console.log(`free.s1.promotion: ${JSON.stringify(registro?.promotion ?? null)}`);
    console.log(`free.s1.materials: ${JSON.stringify((registro?.materials || []).map((m) => m.name))}`);
    console.log(`estado.courseStates keys: ${JSON.stringify(Object.keys(estado.courseStates || {}))}`);
  } catch (erro) {
    console.log(`estado.json ilegível: ${erro}`);
  }
}
