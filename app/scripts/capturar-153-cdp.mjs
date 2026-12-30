// @ts-check
/* Captura da Summa 1.5.3 isolada por CDP — multiplataforma.
   Semeia um runtime descartável (curso sintético, tema claro/escuro),
   lança o Electron da cópia isolada com HOME/TMPDIR (e, no Windows,
   APPDATA/LOCALAPPDATA/USERPROFILE) próprios, espera o boot da casca,
   fecha o aviso de novidades se aparecer e fotografa o viewport via
   Page.captureScreenshot (captura-cdp.mjs). Sem Swift/screencapture.
   A cópia isolada se prepara uma vez com preparar-fiel-cdp.mjs.
   Uso (macOS/Linux):
     node scripts/capturar-153-cdp.mjs claro --desk DIR --saida PNG
   Uso (Windows, PowerShell): as mesmas linhas; caminhos com barras
   normais funcionam nos dois shells. */

import {existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  ErroNomeadoCaptura, ambienteIsoladoCaptura, analisarArgumentosCaptura,
  caminhoBinarioElectron, capturarViaCdp, dimensoesPng,
} from './captura-cdp.mjs';
import {argumentosElectronIsolados, criarBaseIsolada} from './isolamento-captura.mjs';
import {semearRuntimeCapturar153Cdp} from './semente-estado-travado.mjs';

const RAIZ_PORT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FAKE_OPENCODE = process.env.SUMMA_NATIVO_FAKE_OPENCODE
  || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');

/**
 * Desk de origem quando --desk não vem: $SUMMA_REF_DESK ou a cópia de
 * consulta local do Lucas. Ausente nos dois, erro nomeado com o
 * comando de preparo por sistema.
 * @param {string|null} deskInformado @returns {string}
 */
function resolverDesk(deskInformado) {
  if (deskInformado) return deskInformado;
  if (process.env.SUMMA_REF_DESK) return process.env.SUMMA_REF_DESK;
  const consultaLocal = '/tmp/summa-nativo-ref/desk';
  if (existsSync(consultaLocal)) return consultaLocal;
  throw new ErroNomeadoCaptura('ERRO_DESK_AUSENTE',
    'sem origem da 1.5.3 (--desk, $SUMMA_REF_DESK e /tmp/summa-nativo-ref/desk ausentes); '
    + 'prepare uma vez: node scripts/preparar-fiel-cdp.mjs --origem <desk> --destino <dir>');
}

/** @param {string[]} argv @returns {Promise<number>} */
async function principal(argv) {
  const argumentos = analisarArgumentosCaptura(argv);
  const desk = resolverDesk(argumentos.desk);
  const binario = caminhoBinarioElectron(desk);
  if (!existsSync(binario)) {
    throw new ErroNomeadoCaptura('ERRO_ELECTRON_AUSENTE',
      `${binario}; esperado Electron instalado na cópia isolada (preparar-fiel-cdp.mjs)`);
  }
  const iso = criarBaseIsolada('capturar-153-cdp', argumentos.base || null);
  const base = iso.base;
  const runtime = path.join(base, `runtime-${argumentos.tema}`);
  rmSync(runtime, {recursive: true, force: true});
  for (const sub of ['home', 'tmp', 'roaming', 'local']) {
    mkdirSync(path.join(base, sub), {recursive: true});
  }
  semearRuntimeCapturar153Cdp({raiz: runtime, tema: argumentos.tema, opencodePath: FAKE_OPENCODE});
  const ambiente = ambienteIsoladoCaptura(base);
  Object.assign(ambiente, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_DIR: desk,
    SUMMA_NATIVO_RUNTIME: runtime,
    SUMMA_DESK_SUPPRESS_FIRST_RUN: '1',
  });
  if (existsSync(FAKE_OPENCODE)) {
    ambiente.LEARNING_DESK_OPENCODE = FAKE_OPENCODE;
    ambiente.SUMMA_NATIVO_FAKE_OPENCODE = FAKE_OPENCODE;
    ambiente.SUMMA_NATIVO_TUTOR_FAKE = '1';
    ambiente.FAKE_OPENCODE_LOG = path.join(runtime, 'fake-serve.jsonl');
  }
  const png = await capturarViaCdp({
    binario,
    argsApp: [
      desk, ...argumentosElectronIsolados(iso), '--lang=pt-BR', '--remote-debugging-port=0',
      '--noerrdialogs', '--disable-gpu-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    ],
    cwd: desk,
    ambiente,
    baseIsolada: iso,
    condicaoBoot: `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Caderno'))`,
    expressaoCliqueBoot: `(() => {
      const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === 'Entendi' && x.offsetParent !== null);
      if (!b) return 'sem aviso';
      b.click();
      return 'clicou Entendi';
    })()`,
    viewport: {largura: argumentos.largura, altura: argumentos.altura, dsf: argumentos.dsf},
    marcadorSintetico: 'Cálculo ILucas',
  });
  const dimensoes = dimensoesPng(png);
  if (!dimensoes) {
    throw new ErroNomeadoCaptura('ERRO_PNG_INVALIDO', `${argumentos.saida}; esperado PNG válido vindo do CDP`);
  }
  mkdirSync(path.dirname(path.resolve(argumentos.saida)), {recursive: true});
  writeFileSync(argumentos.saida, png);
  console.log(JSON.stringify({
    ok: true, tema: argumentos.tema, saida: argumentos.saida,
    largura: dimensoes.largura, altura: dimensoes.altura, bytes: png.length,
  }));
  return 0;
}

const caminhoDesteArquivo = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === caminhoDesteArquivo) {
  try {
    process.exitCode = await principal(process.argv.slice(2));
  } catch (erro) {
    if (erro instanceof ErroNomeadoCaptura) console.error(erro.message);
    else console.error(`ERRO_INESPERADO: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
