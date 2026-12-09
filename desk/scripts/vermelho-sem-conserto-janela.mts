/* Testes de janela do check "vermelho sem o conserto" (#544): seleção dos
   corredores, execução e leitura da saída de `run-suite.mjs`.

   A lista de nomes vem de `tests/suite-files.mjs`, a fonte única do que
   `npm run ui` e `npm run hunts` rodam. O check chama os corredores com
   `--files` (nomes exatos), no máximo `MAX_WINDOW_TESTS`, e lê as linhas de
   status (`ok`, `pulado`, `FALHA`) e a seção de texto de cada falha.

   Falha de módulo no topo do teste é SÓ CARGA; timeout e asserção quebrada
   são vermelho, porque é assim que um teste de janela denuncia a falta do
   conserto. O módulo não decide o veredito: expõe o resultado por arquivo para
   `vermelho-sem-conserto.mts` juntar com os testes Node. */

import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {huntFiles, uiFiles} from '../tests/suite-files.mjs';

/* Cada teste de janela abre um Electron e leva de dezenas de segundos a
   minutos; o teto existe para o check não virar a suíte inteira. A duração
   real entra no resumo para a revisão ver o custo. */
export const MAX_WINDOW_TESTS = 6;
export const WINDOW_JOBS = 2;
export const WINDOW_FILE_TIMEOUT_SECONDS = 300;
export const LOAD_ERROR = /ERR_MODULE_NOT_FOUND|Cannot find module|ERR_UNKNOWN_FILE_EXTENSION|does not provide an export/;
const WINDOW_TIMEOUT_MS = 25 * 60 * 1000;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
/* O marcador `(repetido após estouro de Ns)` é o que `formatStatusLine`
   (`tests/run-suite.mjs`) imprime no arquivo repetido depois do estouro do
   corredor (#612); sem aceitá-lo aqui, o arquivo some das listas e o
   veredito vira SÓ CARGA (#677). */
const STATUS_LINE = /^(ok|pulado|FALHA)(?: \(repetido após estouro de \d+s\))?\s+(\S+) \(\d+s\)$/;
const SECTION_LINE = /^===== (\S+) =====$/;

/** Roda um corredor e devolve o código de saída e a saída completa. */
export type Runner = (files: string[]) => {code: number; output: string};

/** O que cada corredor de janela aceita, em nomes de `suite-files.mjs`. */
export type SuiteSelection = {ui: string[]; hunts: string[]};

export type WindowSuite = 'janelas' | 'hunts';

export type WindowRun = {
  suite: WindowSuite;
  files: string[];
  code: number;
  output: string;
  ms: number;
  passed: string[];
  failed: string[];
  skipped: string[];
  loadOnly: boolean;
};

/**
 * Lê a saída de `run-suite.mjs`: uma linha de status por arquivo e uma seção
 * com o texto de cada falha. Marca `loadOnly` quando todas as falhas são de
 * módulo, não de asserção.
 * @param {WindowSuite} suite corredor que produziu a saída
 * @param {string[]} files nomes pedidos ao corredor
 * @param {number} code código de saída do corredor
 * @param {string} output saída completa
 * @returns {WindowRun}
 * @example analyzeWindowOutput('janelas', ['a-ui.mjs'], 0, 'ok    a-ui.mjs (2s)').passed // ['a-ui.mjs']
 */
export function analyzeWindowOutput(suite: WindowSuite, files: string[], code: number, output: string): WindowRun {
  const passed: string[] = [];
  const failed: string[] = [];
  const skipped: string[] = [];
  const sections = new Map<string, string>();
  let current = '';
  for (const line of output.split(/\r?\n/)) {
    const section = SECTION_LINE.exec(line);
    if (section) {
      current = section[1];
      sections.set(current, '');
      continue;
    }
    if (current) sections.set(current, `${sections.get(current) || ''}${line}\n`);
    const status = STATUS_LINE.exec(line);
    if (!status) continue;
    if (status[1] === 'ok') passed.push(status[2]);
    else if (status[1] === 'pulado') skipped.push(status[2]);
    else failed.push(status[2]);
  }
  const loadOnly = failed.length > 0 && failed.every((file) => LOAD_ERROR.test(sections.get(file) || ''));
  return {suite, files, code, output, ms: 0, passed, failed, skipped, loadOnly};
}

/**
 * Chama o corredor de uma suíte, se ele existir e houver arquivos; devolve
 * `null` quando não há o que rodar.
 * @param {WindowSuite} suite corredor de janelas ou de hunts
 * @param {Runner | undefined} runner corredor injetado
 * @param {string[]} files nomes exatos dos testes
 * @returns {WindowRun | null}
 * @example runWindowSuite('janelas', runner, ['a-ui.mjs'])?.passed // ['a-ui.mjs']
 */
export function runWindowSuite(suite: WindowSuite, runner: Runner | undefined, files: string[]): WindowRun | null {
  if (!runner || !files.length) return null;
  const started = Date.now();
  const result = runner(files);
  return {...analyzeWindowOutput(suite, files, result.code, result.output), ms: Date.now() - started};
}

/**
 * Classifica um corredor: vermelho quando uma asserção falhou, verde quando
 * algum arquivo passou, nada quando só carregou/pulou.
 * @param {WindowRun} run resultado do corredor
 * @returns {'red' | 'green' | 'none'}
 * @example windowState(run) // 'red' quando o teste falhou sem o conserto
 */
export function windowState(run: WindowRun): 'red' | 'green' | 'none' {
  if (run.failed.length) return run.loadOnly ? 'none' : 'red';
  return run.passed.length ? 'green' : 'none';
}

/** Seleção real dos corredores; sai de `suite-files.mjs`, a fonte única. */
export function realSelection(): SuiteSelection {
  return {ui: uiFiles(''), hunts: huntFiles('')};
}

/**
 * Roda um corredor de janela com os nomes exatos que a PR tocou.
 * @param {string} repo raiz do repositório
 * @param {WindowSuite} suite corredor de janelas ou de hunts
 * @returns {Runner}
 * @example realWindowRunner('/repo', 'janelas')(['a-ui.mjs']).code // 0
 */
export function realWindowRunner(repo: string, suite: WindowSuite): Runner {
  const script = suite === 'janelas' ? 'tests/run-ui.mjs' : 'tests/run-hunts.mjs';
  return (files: string[]): {code: number; output: string} => {
    const result = spawnSync(process.execPath, [script, '--files', files.join(','), '--jobs', String(WINDOW_JOBS), '--timeout', String(WINDOW_FILE_TIMEOUT_SECONDS)], {
      cwd: path.join(repo, 'desk'),
      env: process.env,
      encoding: 'utf8',
      timeout: WINDOW_TIMEOUT_MS,
      maxBuffer: MAX_OUTPUT_BYTES,
    });
    if (result.error) throw result.error;
    if (result.status === null) throw new Error(`${script} não terminou (${result.signal || 'sem sinal'})`);
    return {code: result.status, output: `${result.stdout || ''}${result.stderr || ''}`};
  };
}
