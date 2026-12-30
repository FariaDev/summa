// @ts-check
/* Runner da fatia pdf-escala: launches the porte binary isolated
   (HOME, TMPDIR, XDG and runtime in a temp dir, synthetic seed of
   the d2d3 proof) with SUMMA_NATIVO_LADO_PROVA=pdfescala, waits for
   the probe to finish, copies the generated PDF out and measures
   it with medir-pdf-material.mjs. Nothing touches real data.
   Uso: node scripts/provar-pdf-escala.mjs --binario <binário>
          [--saida <dir>] [--ref <referencia.json>] [--png] */
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado} from './isolamento-captura.mjs';
import {analisarMedicao, conferirContraReferencia, paginasDoPdf} from './medir-pdf-material.mjs';
import {INSTANTE_CONGELADO_MS, semearRuntimePdfEscala} from './semente-estado-travado.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);

/** @param {string[]} argv @returns {{binario: string, saida: string, ref: string | null, png: boolean}} */
function lerArgumentos(argv) {
  const pegar = (nome, padrao) => {
    const indice = argv.indexOf(nome);
    return indice >= 0 && argv[indice + 1] ? argv[indice + 1] : padrao;
  };
  const binario = pegar('--binario', process.env.SUMMA_PDF_ESCALA_BIN || '');
  if (!binario) {
    throw new Error('provar-pdf-escala: recebido nenhum --binario; esperado o binário do porte compilado (tauri build --no-bundle) ou SUMMA_PDF_ESCALA_BIN.');
  }
  return {
    binario,
    saida: pegar('--saida', path.join(tmpdir(), 'summa-pdf-escala-saida')),
    ref: pegar('--ref', ''),
    png: argv.includes('--png'),
  };
}

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const opcoes = lerArgumentos(process.argv.slice(2));
  if (!existsSync(opcoes.binario)) {
    throw new Error(`provar-pdf-escala: binário ${opcoes.binario} não existe; esperado o porte compilado antes.`);
  }
  const iso = criarBaseIsolada('provar-pdf-escala');
  const runtime = iso.runtimeDir;
  mkdirSync(opcoes.saida, {recursive: true});
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  const dirMateriais = semearRuntimePdfEscala(runtime, instanteMs);
  conferirSementeSintetica(runtime, 'Cálculo ILucas');
  console.log(`[pdf-escala] binario=${opcoes.binario} base=${iso.base}`);
  const filho = lancarAppIsolado(iso, opcoes.binario, [], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_LIVRE: '1', SUMMA_NATIVO_CASCA_DIR: runtime,
      SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_LADO_PROVA: 'pdfescala',
      XDG_RUNTIME_DIR: iso.tmpDir,
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const linhasLog = [];
  filho.stdout.on('data', (pedaco) => linhasLog.push(String(pedaco)));
  filho.stderr.on('data', (pedaco) => linhasLog.push(String(pedaco)));
  const lerDeskLog = () => {
    try { return readFileSync(path.join(runtime, 'desk.log'), 'utf8'); } catch { return ''; }
  };
  let codigoSaida = 1;
  try {
    const limite = Date.now() + 240000;
    let fim = false;
    while (Date.now() < limite) {
      const texto = `${lerDeskLog()}\n${linhasLog.join('')}`;
      if (/sondaPdfEscala/.test(texto) && /sondaPdfEscala.*fim/.test(texto)) { fim = true; break; }
      if (filho.exitCode !== null) break;
      await esperar(500);
    }
    console.log(`[pdf-escala] sonda terminou: ${fim ? 'sim' : 'NÃO (timeout/saída)'}`);
    await esperar(1500);
    const pdfGerado = path.join(dirMateriais, 'Aula de óptica.pdf');
    if (!fim || !existsSync(pdfGerado)) {
      console.log(`--- cauda do log (${linhasLog.join('').slice(-1500)}) ---`);
      throw new Error(`provar-pdf-escala: PDF não gerado (fim=${fim}, pdf=${existsSync(pdfGerado)}); base isolada ${iso.base}`);
    }
    const destino = path.join(opcoes.saida, 'porte-pdf-escala.pdf');
    copyFileSync(pdfGerado, destino);
    const esperados = Array.from({length: 60}, (_, i) => i + 1).concat(Array.from({length: 12}, (_, i) => 101 + i));
    const medicao = analisarMedicao(paginasDoPdf(destino), esperados);
    writeFileSync(path.join(opcoes.saida, 'medicao-porte.json'), `${JSON.stringify(medicao, null, 2)}\n`);
    console.log(JSON.stringify(medicao, null, 2));
    if (opcoes.png) {
      try {
        execFileSync('pdftoppm', ['-png', '-r', '72', destino, path.join(opcoes.saida, 'folha')], {stdio: 'inherit'});
      } catch (erro) {
        /* PNG é evidência extra: no Windows o pacote de poppler não traz
           pdftoppm; a medição JSON acima já foi escrita e conferida. */
        console.error(`[pdf-escala] AVISO sem PNGs: pdftoppm indisponível (${erro instanceof Error ? erro.message : String(erro)})`);
      }
    }
    codigoSaida = 0;
    if (opcoes.ref) {
      const completa = JSON.parse(readFileSync(opcoes.ref, 'utf8'));
      const so = process.platform === 'darwin' ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux';
      const referencia = completa.porSO?.[so] ?? completa;
      const violacoes = conferirContraReferencia(medicao, referencia);
      for (const violacao of violacoes) console.error(`VIOLACAO ${violacao}`);
      if (violacoes.length) codigoSaida = 1;
      else console.log('[pdf-escala] dentro da referência');
    }
  } finally {
    try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
    await esperar(600);
    if (filho.exitCode === null) { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }
    /* A limpeza da base é a comum (gancho de isolamento-captura). */
  }
  process.exit(codigoSaida);
}

main().catch((erro) => {
  console.error(`provar-pdf-escala ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(2);
});
