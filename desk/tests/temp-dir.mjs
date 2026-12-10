import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/* Pasta temporária de teste com remoção GARANTIDA: o `mkdtemp` solto enchia o
   /tmp (2026-11-05: só `mesa-updateflow-test-*` eram 9 mil pastas) porque nada
   apagava no fim — e o corredor (run-suite.mjs) mata o processo por sinal no
   prazo, morte que não dispara o `exit`. Aqui tudo que `tempDir` cria (ou que
   `trackTempDir` registra) é varrido no `exit` E no SIGINT/SIGTERM.
   `MESA_KEEP_RUNTIME=1` mantém as pastas para investigação, como no
   `newRuntime` do helpers.mjs. */

const tracked = new Set();
let hooked = false;

/* Apaga uma árvore com teto de tentativas (#821): o `fs.rmSync` recursivo do
   Windows repete em EBUSY/EPERM sem limite quando um neto do Chromium ainda
   segura arquivo do runtime — o teste já verde ficava preso no encerramento,
   sozinho no retrato do corredor (sem Electron, sem driver, sem porta), até o
   prazo de 300 s. Aqui cada tentativa também passa `maxRetries` ao Node e as
   repetições são nossas, contadas: estourou, lança quem chamou decide.
   `sleep`/`rm` entram por parâmetro para o teste da regressão não precisar
   travar arquivo de verdade. */
const esperavel = new Int32Array(new SharedArrayBuffer(4));
function dormeSync(ms) {
  Atomics.wait(esperavel, 0, 0, ms);
}
const RETENTAVEIS = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY', 'EMFILE', 'ENFILE']);

/**
 * Remove a pasta com repetições limitadas em arquivo ocupado — por contagem e
 * por tempo: no Windows cada tentativa pode custar segundos (árvore grande
 * sob varredura do antivírus), e 12 tentativas lentas passaram dos 300 s no
 * `first-run-ui` mesmo com o teto por contagem (#821). O prazo é de parede,
 * conferido entre tentativas; a última dormida não passa dele.
 * @param {string} dir caminho da pasta
 * @param {{tries?: number, deadlineMs?: number, delayMs?: number, rm?: typeof fs.rmSync, sleep?: (ms: number) => void}} [options]
 * @returns {void}
 * @example removeDirBounded(runtime) // lança o último erro se continuar ocupado
 */
export function removeDirBounded(dir, {tries = 12, deadlineMs = 10000, delayMs = 100, rm = fs.rmSync, sleep = dormeSync} = {}) {
  let lastError;
  const end = Date.now() + deadlineMs;
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      rm(dir, {recursive: true, force: true, maxRetries: 2, retryDelay: 50});
      return;
    } catch (error) {
      lastError = error;
      if (!RETENTAVEIS.has(error?.code)) throw error;
      const room = end - Date.now();
      if (attempt + 1 >= tries || room <= 0) break;
      sleep(Math.min(delayMs, room));
    }
  }
  throw lastError;
}

function sweep() {
  if (process.env.MESA_KEEP_RUNTIME === '1') return;
  for (const dir of tracked) {
    /* Faxina de saída com prazo curto por pasta: o exit não espera apagar o
       mundo (#821) — o que sobrar ocupado o próximo teste não sente (runtime
       é pasta nova sempre) e o sistema limpa o temporário. */
    try { removeDirBounded(dir, {deadlineMs: 2000}); } catch { /* melhor esforço */ }
  }
  tracked.clear();
}

function hookSweep() {
  if (hooked) return;
  hooked = true;
  process.once('exit', sweep);
  /* Morte por sinal não dispara `exit`: limpa e re-levanta o sinal, para o
     processo morrer com o mesmo código/default de antes. */
  for (const signal of ['SIGINT', 'SIGTERM']) {
    const handler = () => {
      sweep();
      process.removeListener(signal, handler);
      process.kill(process.pid, signal);
    };
    process.on(signal, handler);
  }
}

/**
 * Registra uma pasta (qualquer origem) para remoção garantida no fim do processo.
 * @param {string} dir caminho absoluto da pasta
 * @returns {string} o mesmo `dir`, para encadear
 * @example const runtime = trackTempDir(fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-x-')));
 */
export function trackTempDir(dir) {
  hookSweep();
  tracked.add(path.resolve(dir));
  return dir;
}

/**
 * Pasta temporária nova sob `os.tmpdir()` (respeita o `TMPDIR` do teste) com
 * remoção garantida no fim do processo, mesmo em falha ou morte por sinal.
 * @param {string} [prefix] prefixo do nome; sai `PREFIX-XXXXXX`
 * @returns {string} caminho REAL da pasta criada (symlinks do tmpdir resolvidos)
 * @example const root = tempDir('mesa-updateflow-test'); // some no exit
 */
export function tempDir(prefix = 'mesa-test') {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`)));
  return trackTempDir(dir);
}
