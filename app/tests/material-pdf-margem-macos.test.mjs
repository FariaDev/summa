// @ts-check
/* Regressão macOS: a barra de rolagem clássica do WKWebView
   (-AppleShowScrollBars Always) não pode encolher a viewport CSS de
   material-print.html nem deslocar a margem esquerda do PDF impresso.
   Compara Always vs WhenScrolling contra a margem da 1.5.3 (45,00 pt)
   e exige paginação intacta (5 folhas, mesmo ultimoPorFolha). */
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

import {ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado} from '../scripts/isolamento-captura.mjs';
import {analisarMedicao, paginasDoPdf} from '../scripts/medir-pdf-material.mjs';
import {INSTANTE_CONGELADO_MS, semearRuntimePdfEscala} from '../scripts/semente-estado-travado.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_TAURI = path.join(AQUI, '..');
const ESPERADOS = Array.from({length: 60}, (_, i) => i + 1).concat(Array.from({length: 12}, (_, i) => 101 + i));
/** @type {Array<'claro' | 'escuro'>} */
const TEMAS_PDF_MARGEM = ['claro', 'escuro'];

/** @returns {string | null} */
function acharBinarioBundleMac() {
  if (process.env.SUMMA_PDF_ESCALA_BIN) return process.env.SUMMA_PDF_ESCALA_BIN;
  const candidatos = [
    path.join(RAIZ_TAURI, 'src-tauri/target/release/bundle/macos/Summa.app/Contents/MacOS/summa-nativo-tauri'),
    path.join(RAIZ_TAURI, 'src-tauri/target/debug/bundle/macos/Summa.app/Contents/MacOS/summa-nativo-tauri'),
  ];
  return candidatos.find((c) => existsSync(c)) ?? null;
}

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Executa a sonda pdfescala no binário real do macOS com o modo de barra
 * de rolagem informado (-AppleShowScrollBars) e devolve a medição do PDF.
 * @param {string} binario
 * @param {'Always' | 'WhenScrolling'} modoBarra
 * @param {'claro' | 'escuro'} [tema]
 */
async function medirPdfComBarra(binario, modoBarra, tema = 'claro') {
  const iso = criarBaseIsolada(`pdf-margem-${tema}-${modoBarra.toLowerCase()}`);
  const dirMateriais = semearRuntimePdfEscala(iso.runtimeDir, INSTANTE_CONGELADO_MS);
  conferirSementeSintetica(iso.runtimeDir, 'Cálculo ILucas');
  const filho = lancarAppIsolado(iso, binario, ['-AppleShowScrollBars', modoBarra], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_LIVRE: '1',
      SUMMA_NATIVO_CASCA_DIR: iso.runtimeDir,
      SUMMA_NATIVO_TEMA: tema,
      SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_LADO_PROVA: 'pdfescala',
      XDG_RUNTIME_DIR: iso.tmpDir,
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  filho.stdout.on('data', (d) => { logs += String(d); });
  filho.stderr.on('data', (d) => { logs += String(d); });
  const lerDeskLog = () => {
    try { return readFileSync(path.join(iso.runtimeDir, 'desk.log'), 'utf8'); } catch { return ''; }
  };
  try {
    const limite = Date.now() + 120000;
    let fim = false;
    while (Date.now() < limite) {
      const texto = `${lerDeskLog()}\n${logs}`;
      if (/sondaPdfEscala/.test(texto) && /sondaPdfEscala.*fim/.test(texto)) { fim = true; break; }
      if (filho.exitCode !== null) break;
      await esperar(400);
    }
    await esperar(1000);
    const pdf = path.join(dirMateriais, 'Aula de óptica.pdf');
    assert.ok(fim && existsSync(pdf), `sonda pdfescala não gerou PDF em modo ${modoBarra} com tema ${tema} (fim=${fim})`);
    return analisarMedicao(paginasDoPdf(pdf), ESPERADOS);
  } finally {
    try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
    await esperar(500);
    if (filho.exitCode === null) { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }
  }
}

/**
 * Confere paginação e margem esquerda medidas nos dois modos de barra.
 * @param {ReturnType<typeof analisarMedicao>} always
 * @param {ReturnType<typeof analisarMedicao>} whenScrolling
 * @param {{inicioXMedianoPt: number, toleranciaInicioXPt: number}} ref
 */
function conferirMargemPdf(always, whenScrolling, ref) {
  assert.equal(always.folhas, 5, `Always deve manter 5 folhas (recebido ${always.folhas})`);
  assert.equal(whenScrolling.folhas, 5, `WhenScrolling deve manter 5 folhas (recebido ${whenScrolling.folhas})`);
  assert.deepEqual(always.ultimoPorFolha, whenScrolling.ultimoPorFolha, 'paginação deve ser idêntica nos dois modos de barra');

  const delta = Math.abs(always.inicioXMedianoPt - whenScrolling.inicioXMedianoPt);
  assert.ok(
    delta < 0.5,
    `barra de rolagem deslocou a margem esquerda: Always=${always.inicioXMedianoPt} pt vs WhenScrolling=${whenScrolling.inicioXMedianoPt} pt (delta=${delta.toFixed(2)} pt)`,
  );
  assert.ok(
    Math.abs(always.inicioXMedianoPt - ref.inicioXMedianoPt) <= ref.toleranciaInicioXPt,
    `Always inicioXMedianoPt=${always.inicioXMedianoPt} pt fora da margem da 1.5.3 (${ref.inicioXMedianoPt} ± ${ref.toleranciaInicioXPt} pt)`,
  );
  assert.ok(
    Math.abs(whenScrolling.inicioXMedianoPt - ref.inicioXMedianoPt) <= ref.toleranciaInicioXPt,
    `WhenScrolling inicioXMedianoPt=${whenScrolling.inicioXMedianoPt} pt fora da margem da 1.5.3 (${ref.inicioXMedianoPt} ± ${ref.toleranciaInicioXPt} pt)`,
  );
  assert.deepEqual(
    [always.inicioXMedianoPt, whenScrolling.inicioXMedianoPt],
    [ref.inicioXMedianoPt, ref.inicioXMedianoPt],
    'margem esquerda em pt (Always, WhenScrolling) deve casar com a 1.5.3 à centésima',
  );
}

for (const tema of TEMAS_PDF_MARGEM) {
  test(`macOS WKWebView: margem esquerda do PDF não muda com -AppleShowScrollBars Always vs WhenScrolling (${tema})`, async (t) => {
    if (process.platform !== 'darwin') {
      t.skip('teste exclusivo do WKWebView no macOS');
      return;
    }
    const binario = acharBinarioBundleMac();
    if (!binario || !existsSync(binario)) {
      if (process.env.E2E_PDF_MARGEM_EXIGIR === '1') {
        assert.fail('E2E_PDF_MARGEM_EXIGIR=1 exige Summa.app compilado ou SUMMA_PDF_ESCALA_BIN');
      }
      t.skip('bundle Summa.app ausente (defina SUMMA_PDF_ESCALA_BIN ou compile com tauri build --bundles app)');
      return;
    }
    const ref = JSON.parse(readFileSync(path.join(RAIZ_TAURI, 'scripts/pdf-escala-referencia.json'), 'utf8'));
    const always = await medirPdfComBarra(binario, 'Always', tema);
    const whenScrolling = await medirPdfComBarra(binario, 'WhenScrolling', tema);
    conferirMargemPdf(always, whenScrolling, ref);
  });
}
