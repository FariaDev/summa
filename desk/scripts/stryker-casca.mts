/* Casca do Stryker para o Summa (#546): o único lugar que conhece o pacote
   `@stryker-mutator/core`. O resto do check fala com `runStryker` e os testes
   usam o fake `tests/fixtures/fake-mutantes-stryker.mjs`; assim a parte pura
   roda sem Stryker instalado e sem abrir processo.

   Roda o CLI num processo filho com `cwd` em `desk/`, porque as opções `mutate`
   e o comando de teste do Stryker são relativos ao cwd. O relatório JSON é
   lido de volta e o `file:line` de cada mutante vem do `location.start` do
   schema do Stryker. */

import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {LineRange, Mutant, RunnerInput, RunnerResult} from './mutantes-do-diff.mts';

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

type StrykerConfig = {
  $schema: string;
  testRunner: string;
  commandRunner: {command: string};
  mutate: string[];
  coverageAnalysis: string;
  reporters: string[];
  clearTextReporter: Record<string, boolean>;
  jsonReporter: {fileName: string};
  concurrency: number;
  timeoutMS: number;
  timeoutFactor: number;
  dryRunTimeoutMinutes: number;
  cleanTempDir: string;
  ignorePatterns: string[];
  thresholds: {high: number; low: number; break: null};
  tsconfigFile: string;
};

type ReportFile = {mutants?: Array<Record<string, unknown>>};
type Report = {files?: Record<string, ReportFile>};

function quote(value: string): string {
  return /^[\w./@:-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;
}

function deskRelative(rel: string): string {
  return path.posix.relative('desk', rel);
}

function testCommand(tests: string[]): string {
  /* SUMMA_MUTANTES reduz só aqui o teste de estresse do #664 (#750): ele roda
     a cada mutante e custava ~15 s por rodada na suíte inteira. */
  const args = [process.execPath, '--test', '--test-concurrency=2', '--test-timeout=180000', ...tests.map(deskRelative)];
  return `SUMMA_MUTANTES=1 ${args.map(quote).join(' ')}`;
}

/**
 * Monta o config do Stryker para um arquivo: roda com cwd em `desk/`, muta só
 * as faixas do diff e ignora na raiz as pastas que não vão para o sandbox.
 * @param {{desk: string, file: string, ranges: LineRange[], tests: string[], report: string}} input
 * @returns {StrykerConfig}
 * @example configFor({desk, file, ranges, tests, report}).ignorePatterns // ['/.runtime', ...]
 */
export function configFor({desk, file, ranges, tests, report}: {
  desk: string;
  file: string;
  ranges: LineRange[];
  tests: string[];
  report: string;
}): StrykerConfig {
  return {
    $schema: path.join(desk, 'node_modules/@stryker-mutator/core/schema/stryker-schema.json'),
    testRunner: 'command',
    commandRunner: {command: testCommand(tests)},
    mutate: ranges.map((range) => `${deskRelative(file)}:${range.start}-${range.end}`),
    coverageAnalysis: 'off',
    reporters: ['clear-text', 'json'],
    clearTextReporter: {allowColor: false, allowEmojis: false, logTests: false, reportTests: false, reportMutants: true, skipFull: true},
    jsonReporter: {fileName: report},
    concurrency: 2,
    timeoutMS: 15_000,
    timeoutFactor: 2,
    dryRunTimeoutMinutes: 2,
    cleanTempDir: 'always',
    /* Sem `/` inicial o padrão casa em qualquer profundidade (estilo
       gitignore): 'study-data' excluía `src/study-data/` do sandbox e o dry
       run morria com ERR_MODULE_NOT_FOUND (#546, job da PR #655). Com `/` o
       padrão ancora na raiz deste cwd (`desk/`), onde estão `.runtime`,
       `out`, `dist`, a pasta de estudo do aluno, `reports` e `coverage`. */
    ignorePatterns: ['/.runtime', '/out', '/dist', '/study-data', '/reports', '/coverage', '/*.log'],
    thresholds: {high: 100, low: 0, break: null},
    /* O TypeScript 7 do repo não tem `parseConfigFileTextToJson`, que o
       pré-processador de tsconfig do Stryker chama. Apontar para um arquivo que
       não existe no sandbox desliga só essa reescrita (o `node --test` não usa
       tsconfig); sem isso o Stryker morre antes do dry run (#546). */
    tsconfigFile: 'tsconfig.stryker-ausente.json',
  };
}

function strykerBinary(desk: string): string {
  const bin = path.join(desk, 'node_modules', '@stryker-mutator', 'core', 'bin', 'stryker.js');
  if (!fs.existsSync(bin)) throw new Error('Stryker não instalado; rode `npm ci` em desk/ (#546)');
  return bin;
}

function cleanEnv(): NodeJS.ProcessEnv {
  const env = {...process.env};
  /* Um `node --test` pai exporta NODE_TEST_CONTEXT e o comando filho pode se
     achar recursão e pular os arquivos; o mesmo cuidado do check da #544. */
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function tail(stdout: string, stderr: string): string {
  const text = `${stdout || ''}${stderr || ''}`.trim();
  return text.length > 2000 ? `...${text.slice(-2000)}` : text;
}

function readReport(reportFile: string, target: string): Mutant[] {
  if (!fs.existsSync(reportFile)) throw new Error('Stryker não escreveu o relatório JSON');
  const data = JSON.parse(fs.readFileSync(reportFile, 'utf8')) as Report;
  const mutants: Mutant[] = [];
  for (const entry of Object.values(data.files || {})) {
    for (const raw of entry.mutants || []) {
      const mutant = raw as {mutatorName?: string; status?: string; replacement?: string; location?: {start?: {line?: number; column?: number}}};
      mutants.push({
        file: target,
        line: Number(mutant.location?.start?.line || 0),
        column: Number(mutant.location?.start?.column || 0),
        mutator: String(mutant.mutatorName || ''),
        status: String(mutant.status || ''),
        replacement: mutant.replacement === undefined ? undefined : String(mutant.replacement),
      });
    }
  }
  return mutants;
}

/**
 * Roda o Stryker para um arquivo e as faixas escolhidas, com os testes que
 * importam o arquivo. O tempo máximo do processo é o que sobra do teto de 10
 * min; o relatório JSON é a fonte do placar.
 * @param {{repo: string} & RunnerInput} input raiz do repositório e a rodada
 * @returns {RunnerResult}
 * @example runStryker({repo, file, ranges, tests, timeoutMs}) // {mutants, durationMs}
 */
export function runStryker({repo, file, ranges, tests, timeoutMs}: {repo: string} & RunnerInput): RunnerResult {
  const desk = path.join(repo, 'desk');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-mutantes-'));
  try {
    const report = path.join(tmp, 'mutation.json');
    const config = path.join(tmp, 'stryker.config.json');
    fs.writeFileSync(config, JSON.stringify(configFor({desk, file, ranges, tests, report}), null, 2));
    const started = Date.now();
    const result = spawnSync(process.execPath, [strykerBinary(desk), 'run', config], {
      cwd: desk,
      env: cleanEnv(),
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: MAX_OUTPUT_BYTES,
    });
    if (result.error) throw new Error(`Stryker não terminou: ${result.error.message}`);
    if (result.status !== 0) throw new Error(`Stryker saiu com ${result.status}: ${tail(result.stdout, result.stderr)}`);
    return {mutants: readReport(report, file), durationMs: Date.now() - started};
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }
}
