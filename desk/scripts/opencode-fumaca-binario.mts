/* Binário do OpenCode de verdade para a fumaça do CI (#529). A versão é a de
   `src/tested-versions.json`, a mesma que a Mesa instala; o download usa o
   instalador da Mesa (registro npm + SRI + `tar` + `--version`), então o que o
   teste exercita é o pacote publicado que a pessoa recebe, não um binário
   colado no runner.

   O cache fica em `desk/.runtime/opencode-fumaca` (ignorado pelo git) e o
   workflow o guarda em `actions/cache`. Quando o download falha, o erro sai
   com plataforma, arquitetura e versão — o job reprova, nunca pula calado. */

import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const {installOpenCode, PINNED_VERSION} = require('../src/agents/opencode-install.cjs');
const {openCodeRuntimeBinary} = require('../src/agents/opencode-binary.cjs');

const DESK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Onde o binário baixado para a fumaça é guardado. */
export const FUMACA_CACHE = path.join(DESK, '.runtime', 'opencode-fumaca');

/** Um passo de progresso do instalador (`download`/`extract`/…). */
export interface ProgressoDaFumaca {
  phase: string;
  percent?: number;
}

/** Opções da resolução do binário; os testes trocam os efeitos por fakes. */
export interface OpcoesDaFumaca {
  cacheRoot?: string;
  version?: string;
  platform?: NodeJS.Platform;
  arch?: string;
  exists?: (file: string) => boolean;
  readVersion?: (file: string) => string;
  install?: (input: {
    runtime: string; version: string; platform: NodeJS.Platform; arch: string;
    onProgress: (progresso: ProgressoDaFumaca) => void;
  }) => Promise<{binary: string}>;
  log?: (line: string) => void;
}

/** A versão que o binário responde, ou `''` quando não roda. */
function versaoDoBinario(file: string): string {
  try {
    const result = spawnSync(file, ['--version'], {encoding: 'utf8', timeout: 15000});
    return result.status === 0 ? String(result.stdout || '').trim() : '';
  } catch {
    return '';
  }
}

/** A versão de `--version` (`opencode v2.4.6` → `2.4.6`), sem depender de regex frouxa. */
export function versaoDoOpenCode(texto: string): string {
  const match = /^opencode v?(\d+\.\d+\.\d+)/.exec(texto.trim());
  return match ? match[1] : '';
}

/**
 * Garante o binário fixado no cache da fumaça, baixando se faltar ou se a
 * versão em cache não for a testada.
 * @param {OpcoesDaFumaca} [options]
 * @returns {Promise<string>} caminho absoluto do `opencode`
 * @example const bin = await ensureFumacaBinario(); // '/…/desk/.runtime/opencode-fumaca/opencode/2.4.6/bin/opencode'
 */
export async function ensureFumacaBinario(options: OpcoesDaFumaca = {}): Promise<string> {
  const cacheRoot = options.cacheRoot || FUMACA_CACHE;
  const version = options.version || String(PINNED_VERSION);
  const platform = options.platform || process.platform;
  const arch = options.arch || process.arch;
  const exists = options.exists || ((file: string) => { try { return fs.statSync(file).isFile(); } catch { return false; } });
  const readVersion = options.readVersion || versaoDoBinario;
  const install = options.install || ((input) => installOpenCode(input));
  const log = options.log || (() => {});
  const binary = openCodeRuntimeBinary({runtime: cacheRoot, version, platform});
  if (exists(binary) && versaoDoOpenCode(readVersion(binary)) === version) return binary;
  let ultimoPercentual = -1;
  log(`fumaça: baixando @opencode/cli ${version} para ${platform}-${arch}`);
  try {
    await install({
      runtime: cacheRoot, version, platform, arch,
      onProgress: (progresso) => {
        const percentual = Math.floor(Number(progresso.percent) || 0);
        if (progresso.phase === 'download' && percentual !== ultimoPercentual) {
          ultimoPercentual = percentual;
          log(`fumaça: download ${percentual}%`);
        } else if (progresso.phase !== 'download') log(`fumaça: ${progresso.phase}`);
      },
    });
  } catch (error) {
    const detail = error && typeof error === 'object' ? error as {code?: string, message?: string} : {};
    throw Error(`fumaça do OpenCode: não baixou o @opencode/cli ${version} para ${platform}-${arch}: ${detail.message || String(error)} (código ${detail.code || 'desconhecido'})`);
  }
  if (!exists(binary)) throw Error(`fumaça do OpenCode: o instalador terminou sem o binário em ${binary}`);
  /* Reconferência pós-install (#683): existir não basta — o binário precisa
     responder a versão fixada, como o cache é conferido antes do download. */
  const instalada = versaoDoOpenCode(readVersion(binary));
  if (instalada !== version) throw Error(`fumaça do OpenCode: o binário instalado responde ${instalada || '(sem versão)'} para --version, esperado ${version} (${binary})`);
  return binary;
}

async function main(): Promise<void> {
  const binary = await ensureFumacaBinario({log: (line) => console.error(line)});
  console.log(binary);
}

/* Rodado direto (`node scripts/opencode-fumaca-binario.mts`), imprime o
   caminho na última linha do stdout; importado, só exporta. */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
