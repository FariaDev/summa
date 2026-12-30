// @ts-check
/* Prova no app real da correção do progresso de leitura (fix-livros-progresso):
   sobe o bundle copiado com SUMMA_NATIVO_CASCA_DIR temporário (base comum de
   isolamento), abre o livro sintético, revela passos (avança), navega às
   páginas 2 e 3, volta à página 2, muda o zoom e relê o `leitura.json` do
   runtime isolado: o ponto máximo tem de continuar {pagina: 3, passo: 2} com a
   página atual 2 e o zoom novo — voltar e dar zoom não apagam o que foi lido.
   Reabre o livro no mesmo runtime e confere que o ponto segue intacto.
   Uso: SUMMA_FIX_LIVROS_BINARIO=<Mach-O do .app copiado> node scripts/provar-fix-livros-progresso.mjs */
import assert from 'node:assert/strict';
import {spawn, execFile} from 'node:child_process';
import {mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const BINARIO = process.env.SUMMA_FIX_LIVROS_BINARIO || '';
if (!BINARIO) {
  throw new Error('SUMMA_FIX_LIVROS_BINARIO ausente; esperado o caminho do executável do .app copiado');
}
const iso = criarBaseIsolada('provar-fix-livros-progresso');
const RUNTIME = iso.runtimeDir;
const FOTOS = path.join(iso.base, 'fotos');
mkdirSync(FOTOS, {recursive: true});
const MARCADOR = 'Estudo (B.1)';

/* Frações da janela 1100x700, medidas nas fotos desta prova (gestos.swift). */
const ABA_LIVROS = ['0.435', '0.075'];
const COMECAR = ['0.300', '0.903'];
/* Cab do leitor e barra inferior, medidos nas fotos boot1-leitor/boot2. */
const BOTAO_ANTERIOR = ['0.291', '0.140'];
const BOTAO_SEGUINTE = ['0.364', '0.140'];
const BOTAO_ZOOM_MAIS = ['0.477', '0.140'];
const BOTAO_REVELAR = ['0.057', '0.954'];

function semearConfigSintetica() {
  mkdirSync(path.join(RUNTIME, 'curso-b1'), {recursive: true});
  writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: RUNTIME, piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
    courses: [{id: 'curso-b1', name: MARCADOR, path: path.join(RUNTIME, 'curso-b1'), color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  writeFileSync(path.join(RUNTIME, 'estado.json'), `${JSON.stringify({
    theme: 'light', chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3', uiLanguage: 'pt-BR',
  })}\n`);
  writeFileSync(path.join(RUNTIME, 'janela-limites.json'),
    `${JSON.stringify({x: 40, y: 50, width: 1100, height: 700})}\n`);
  conferirSementeSintetica(RUNTIME, MARCADOR);
}

/** @param {number} ms @returns {Promise<void>} */
function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** @param {number} pid @returns {Promise<string>} "id x,y,w,h" */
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

/** @param {number} pid @param {string} destino @returns {Promise<void>} */
async function fotografar(pid, destino) {
  const geo = await geometriaJanela(pid);
  const [wid] = geo.split(/\s+/);
  await new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destino], (erro) => (erro ? reject(erro) : resolve()));
  });
  console.log(`foto: ${destino} (janela ${geo})`);
}

/** @param {number} pid @param {string[]} operacoes @returns {Promise<void>} */
function gestos(pid, operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...operacoes],
      (erro, _saida, stderr) => (erro ? reject(new Error(`gestos falhou: ${stderr}`)) : resolve()));
  });
}

/** @returns {Promise<{filho: import('node:child_process').ChildProcess}>} */
async function subir() {
  const filho = spawn(BINARIO, [], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: RUNTIME, SUMMA_NATIVO_TEMA: 'claro',
      /* Dependia do livro sintético semeado no boot; após sem-semente-porte
         precisa de semente própria do harness na recaptura da parte 1. */
      SUMMA_NATIVO_TUTOR_FAKE: '1',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stderr.on('data', (pedaco) => process.stderr.write(`[casca] ${pedaco}`));
  if (!filho.pid) throw new Error('binário da casca sem pid');
  const limite = Date.now() + 45000;
  for (;;) {
    const geo = await geometriaJanela(filho.pid).catch(() => '');
    if (geo) break;
    if (Date.now() > limite) throw new Error('janela da casca não apareceu em 45 s');
    await esperar(500);
  }
  await esperar(3500);
  return {filho};
}

/** @param {import('node:child_process').ChildProcess} filho @returns {Promise<void>} */
async function derrubar(filho) {
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  await esperar(400);
}

/** @returns {{id: string, caminho: string, leitura: any}} */
function lerLeituraDoRuntime() {
  const pastaLivros = path.join(RUNTIME, 'livros');
  const ids = readdirSync(pastaLivros).filter((nome) => /^[a-f0-9]{64}$/.test(nome));
  assert.equal(ids.length, 1, `esperado 1 livro sintético no runtime, achado: ${ids.join(', ')}`);
  const caminho = path.join(pastaLivros, ids[0], 'leitura.json');
  return {id: ids[0], caminho, leitura: JSON.parse(readFileSync(caminho, 'utf8'))};
}

/** @param {number} pid @param {string} nome @returns {Promise<void>} */
async function abrirLivroSintetico(pid, nome) {
  await gestos(pid, ['dragativado', ...ABA_LIVROS, ...ABA_LIVROS, 'wait', '2500']);
  await fotografar(pid, path.join(FOTOS, `${nome}-estante.png`));
  await gestos(pid, ['click', ...COMECAR, 'wait', '3500']);
  await fotografar(pid, path.join(FOTOS, `${nome}-leitor.png`));
}

semearConfigSintetica();
console.log(`runtime isolado: ${RUNTIME}`);
console.log(`binário: ${BINARIO}`);

const boot1 = await subir();
try {
  const pid = boot1.filho.pid;
  if (!pid) throw new Error('pid ausente no boot 1');
  await abrirLivroSintetico(pid, 'boot1');
  /* A página 1 abre revelada (capa). Avança: página 2 com 2 revelações e
     página 3 com 2 — o ponto máximo fica 3/2. */
  await gestos(pid, ['click', ...BOTAO_SEGUINTE, 'wait', '2500']);
  await gestos(pid, ['click', ...BOTAO_REVELAR, 'wait', '800',
    'click', ...BOTAO_REVELAR, 'wait', '800']);
  await gestos(pid, ['click', ...BOTAO_SEGUINTE, 'wait', '2500']);
  await gestos(pid, ['click', ...BOTAO_REVELAR, 'wait', '800',
    'click', ...BOTAO_REVELAR, 'wait', '800']);
  await fotografar(pid, path.join(FOTOS, 'boot1-pagina3-lida.png'));
  /* Volta à página 2 e muda o zoom: nenhum dos dois pode apagar o ponto 3/2. */
  await gestos(pid, ['click', ...BOTAO_ANTERIOR, 'wait', '2500']);
  await gestos(pid, ['click', ...BOTAO_ZOOM_MAIS, 'wait', '1500']);
  await fotografar(pid, path.join(FOTOS, 'boot1-zoom-pagina2.png'));
} finally {
  await derrubar(boot1.filho);
}

const depoisDoZoom = lerLeituraDoRuntime();
console.log(`leitura.json após voltar e dar zoom: ${depoisDoZoom.caminho}`);
console.log(JSON.stringify(depoisDoZoom.leitura));
assert.equal(depoisDoZoom.leitura.pagina, 2, 'página atual gravada deve ser a 2 (a volta)');
assert.deepEqual(depoisDoZoom.leitura.leuAte, {pagina: 3, passo: 2},
  'leuAte deve continuar 3/2 depois de voltar à página 2 e mudar o zoom');
assert.equal(depoisDoZoom.leitura.zoom, 1.25, 'zoom novo deve estar gravado');

const boot2 = await subir();
try {
  const pid = boot2.filho.pid;
  if (!pid) throw new Error('pid ausente no boot 2');
  await abrirLivroSintetico(pid, 'boot2');
} finally {
  await derrubar(boot2.filho);
}

const depoisDeReabrir = lerLeituraDoRuntime();
console.log(`leitura.json após reabrir: ${JSON.stringify(depoisDeReabrir.leitura)}`);
assert.deepEqual(depoisDeReabrir.leitura.leuAte, {pagina: 3, passo: 2},
  'leuAte deve continuar 3/2 depois de fechar e reabrir o livro');
assert.equal(depoisDeReabrir.leitura.zoom, 1.25, 'zoom deve continuar gravado após reabrir');
console.log(`PROVA OK — runtime: ${RUNTIME}`);
console.log(`fotos: ${FOTOS}`);
