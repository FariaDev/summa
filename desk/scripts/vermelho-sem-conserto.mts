/* Vermelho sem o conserto (#544): em PR de bug, todo teste de regressão
   precisa falhar sem a correção. A revisão fazia isso à mão (reverter a
   produção e rodar o teste) e achou vários testes que continuavam verdes com o
   app quebrado (#523, #530, #539, #542, #543).

   O script lê o diff da PR, separa arquivos de teste (`desk/tests/**`,
   `core/laws/**`, `core/proofs/**`) dos de produção, restaura a produção da
   base (merge-base da PR) e roda os testes Node e de janela que a PR criou ou
   alterou:

   - Node: `desk/tests/*.test.mjs`, como o `npm test` executa.
   - Janela: o que `tests/suite-files.mjs` entrega a `npm run ui` e a
     `npm run hunts`, chamados com `--files` (nomes exatos) e no máximo
     `MAX_WINDOW_TESTS` arquivos. Os hunts rodam no runner de hunts; os
     `*-ui.mjs` no de janelas. No CI Linux os dois abrem Electron sob xvfb.

   Teste alterado só conta como prova se ganhou linha de asserção nova
   (`assert.*(`, `assert(...)`, `expect(`, `throw new Error`, `fail(`): mudança
   só de setup passa com e sem o conserto, então o check a trata como SÓ CARGA
   em vez de reprovar. Arquivo novo conta sempre.

   As saídas do check são:
   - "VERMELHO SEM O CONSERTO: ok" (exit 0): algum teste falhou sem a produção
     da PR; é o teste de regressão que o check procura.
   - "VERMELHO SEM O CONSERTO: reprovado" (exit 1): todos continuaram verdes.
   - "SÓ CARGA" (exit 0): nenhum teste rodou; nenhuma asserção nova, teste que
     nem carrega sem a produção da PR (import de módulo novo), teste pulado ou
     só remoção de teste. Confira à mão, não é vermelho.
   - "NÃO APLICÁVEL" (exit 0): a PR não toca arquivo de teste nenhum.

   Uso no CI (em `desk/`, com a main já buscada pelo checkout):
     xvfb-run -a node scripts/vermelho-sem-conserto.mts --base origin/main
   Uso local contra outro worktree (a prova da #544):
     node scripts/vermelho-sem-conserto.mts --repo <worktree> --base <pai>

   Git e runners entram por parâmetro (`Git`, `Runner`), e os testes usam os
   fakes `tests/fixtures/fake-regression-check.mjs`. O main só liga os dois ao
   `git`, ao `node --test` e aos corredores de janela de verdade. A saída é 0
   para vermelho, só carga ou não aplicável, 1 quando todos os testes seguem
   verdes e 2 no uso errado. */

import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {huntFiles, uiFiles} from '../tests/suite-files.mjs';
import {parseDiff} from './visual-evidence.mts';
import type {DiffEntry} from './visual-evidence.mts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO = path.resolve(HERE, '..', '..');
const TEST_PATH = /^(?:desk\/tests\/|core\/laws\/|core\/proofs\/)/;
const NODE_TEST = /^desk\/tests\/[^/]+\.test\.mjs$/;
const DIRECT_TEST = /^desk\/tests\/[^/]+\.mjs$/;
/* Mudança só de setup num teste que já existia passa com e sem o conserto;
   só uma asserção nova prova o comportamento novo (#544, revisão da #570). */
const ASSERTION = /(?:\bassert[\w.]*\s*\(|\bexpect\s*\(|throw\s+new\s+Error|\bfail\s*\()/;
const LOAD_ERROR = /ERR_MODULE_NOT_FOUND|Cannot find module|ERR_UNKNOWN_FILE_EXTENSION|does not provide an export/;
const STATUS_LINE = /^(ok|pulado|FALHA)\s+(\S+) \(\d+s\)$/;
const SECTION_LINE = /^===== (\S+) =====$/;
/* Cada teste de janela abre um Electron e leva de dezenas de segundos a
   minutos; o teto existe para o check não virar a suíte inteira. A duração
   real entra no resumo para a revisão ver o custo. */
const MAX_WINDOW_TESTS = 6;
const WINDOW_JOBS = 2;
const WINDOW_FILE_TIMEOUT_SECONDS = 300;
const TEST_TIMEOUT_MS = 15 * 60 * 1000;
const WINDOW_TIMEOUT_MS = 25 * 60 * 1000;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

/** Operações de git que o check precisa; a base já vem resolvida. */
export type Git = {
  changedFiles: () => string;
  existsAtBase: (rel: string) => boolean;
  existsAtHead: (rel: string) => boolean;
  addedLines: (rel: string, previous?: string) => string;
  restoreFromBase: (rel: string) => void;
  remove: (rel: string) => void;
};

/** Roda os testes e devolve o código de saída e a saída completa. */
export type Runner = (files: string[]) => {code: number; output: string};

/** O que cada corredor de janela aceita: nomes vindos de `suite-files.mjs`. */
export type SuiteSelection = {ui: string[]; hunts: string[]};

export type WindowRun = {
  suite: 'janelas' | 'hunts';
  files: string[];
  code: number;
  output: string;
  ms: number;
  passed: string[];
  failed: string[];
  skipped: string[];
  loadOnly: boolean;
};

export type Verdict = {
  state: 'red' | 'green' | 'load-only' | 'not-applicable';
  ok: boolean;
  testFiles: string[];
  productionFiles: string[];
  nodeTests: string[];
  windowTests: string[];
  windowDropped: string[];
  windowRuns: WindowRun[];
  productionActions: string[];
  reason: string;
  output: string;
};

export type Args = {base: string; head: string; repo: string};

/** Entradas injetadas do veredito; os testes trocam git e runners por fakes. */
export type JudgeInput = {
  git: Git;
  runner: Runner;
  windowRunner?: Runner;
  huntRunner?: Runner;
  selection?: SuiteSelection;
  maxWindowTests?: number;
};

/**
 * Diz se o caminho é arquivo de teste para a separação da #544.
 * @param {string} rel caminho relativo à raiz, com `/`
 * @returns {boolean}
 * @example isTestPath('core/laws/livros.bend') // true
 */
export function isTestPath(rel: string): boolean {
  return TEST_PATH.test(rel);
}

/**
 * Separa os caminhos do diff em teste e produção, sem repetição e em ordem.
 * @param {DiffEntry[]} entries saída de `parseDiff`
 * @returns {{testFiles: string[], productionFiles: string[]}}
 * @example classifyFiles(parseDiff('M\tdesk/src/a.mjs')) // {testFiles: [], productionFiles: ['desk/src/a.mjs']}
 */
export function classifyFiles(entries: DiffEntry[]): {testFiles: string[]; productionFiles: string[]} {
  const testFiles = new Set<string>();
  const productionFiles = new Set<string>();
  for (const entry of entries) {
    for (const file of entry.paths) {
      if (isTestPath(file)) testFiles.add(file);
      else productionFiles.add(file);
    }
  }
  return {testFiles: [...testFiles].sort(), productionFiles: [...productionFiles].sort()};
}

/**
 * Filtra os testes que o `npm test` executa: `desk/tests/*.test.mjs` na raiz
 * de `desk/tests`. `.test.mts`, janela, hunts e fixtures ficam de fora.
 * @param {string[]} testFiles caminhos classificados como teste
 * @returns {string[]}
 * @example nodeTestsOf(['desk/tests/a.test.mjs', 'desk/tests/a.test.mts']) // ['desk/tests/a.test.mjs']
 */
export function nodeTestsOf(testFiles: string[]): string[] {
  return testFiles.filter((file) => NODE_TEST.test(file));
}

/** Status do diff por caminho; no rename vale o caminho novo e o antigo. */
function statusByPath(entries: DiffEntry[]): Map<string, string> {
  const status = new Map<string, string>();
  for (const entry of entries) for (const file of entry.paths) status.set(file, entry.status);
  return status;
}

/** Caminho antigo de cada rename/cópia, para o diff mostrar só o que mudou. */
function previousPathOf(entries: DiffEntry[]): Map<string, string> {
  const previous = new Map<string, string>();
  for (const entry of entries) {
    if ((entry.status === 'R' || entry.status === 'C') && entry.paths.length === 2) previous.set(entry.paths[1], entry.paths[0]);
  }
  return previous;
}

/**
 * Diz se um teste tocado conta como prova do conserto: arquivo novo sempre
 * conta; teste que já existia só conta se ganhou linha de asserção nova. Sem
 * isso, mudança só de setup passaria com e sem a correção (#544 e revisão da
 * #570).
 * @param {string} status status do diff (`A`, `M`, `R`, ...)
 * @param {string} addedLines linhas adicionadas do arquivo, sem o `+`
 * @returns {boolean}
 * @example countsAsProof('M', 'assert.equal(soma(2, 2), 4);') // true
 */
export function countsAsProof(status: string, addedLines: string): boolean {
  if (status === 'A') return true;
  return addedLines.split(/\r?\n/).some((line) => ASSERTION.test(line));
}

/**
 * Cruza os testes tocados com a seleção real dos corredores de janela
 * (`suite-files.mjs`), que é quem sabe o que `npm run ui` e `npm run hunts`
 * rodam. Fixtures e arquivos de apoio ficam de fora.
 * @param {string[]} testFiles caminhos classificados como teste
 * @param {SuiteSelection} selection nomes que cada corredor aceita
 * @returns {{ui: string[], hunts: string[]}}
 * @example windowTestsOf(['desk/tests/calc-ui.mjs'], {ui: ['calc-ui.mjs'], hunts: []}) // {ui: ['calc-ui.mjs'], hunts: []}
 */
export function windowTestsOf(testFiles: string[], selection: SuiteSelection): {ui: string[]; hunts: string[]} {
  const touched = new Set(testFiles.filter((file) => DIRECT_TEST.test(file) && !NODE_TEST.test(file)).map((file) => path.posix.basename(file)));
  return {
    ui: selection.ui.filter((name) => touched.has(name)),
    hunts: selection.hunts.filter((name) => touched.has(name)),
  };
}

/**
 * Restaura da base cada arquivo de produção que existe nela e remove o que só
 * existe na PR. Devolve as ações para o log, em ordem.
 * @param {string[]} productionFiles caminhos de produção do diff
 * @param {Git} git operações injetadas
 * @returns {string[]}
 * @example restoreProduction(['desk/src/a.mjs'], git) // ['restaurou desk/src/a.mjs']
 */
export function restoreProduction(productionFiles: string[], git: Git): string[] {
  const actions: string[] = [];
  for (const file of productionFiles) {
    if (git.existsAtBase(file)) {
      git.restoreFromBase(file);
      actions.push(`restaurou ${file}`);
    } else {
      git.remove(file);
      actions.push(`removeu ${file}`);
    }
  }
  return actions;
}

function notApplicableReason(): string {
  return 'NÃO APLICÁVEL: a PR não cria nem altera arquivo de teste (desk/tests/**, core/laws/**, core/proofs/**).';
}

/** Nomes nas linhas de falha do reporter TAP (`not ok`) e do spec (`✖`). */
function failedTestNames(output: string): string[] {
  const names: string[] = [];
  const linePattern = /^(?:not ok \d+ - |✖ )(.+?)(?:\s+\(\d+(?:\.\d+)?ms\))?$/u;
  for (const line of output.split(/\r?\n/)) {
    const match = linePattern.exec(line.trim());
    if (!match) continue;
    const name = match[1].trim();
    if (name && name !== 'failing tests:') names.push(name);
  }
  return names;
}

/** Diz se a linha de falha é do arquivo de teste inteiro, não de um teste que rodou. */
function isTestFileFailure(name: string, nodeTests: string[]): boolean {
  /* O TAP do Windows escapa a barra invertida (`tests\\calc.test.mjs`); some
     com a duplicata antes de comparar. */
  const normalized = name.replace(/\\/g, '/').replace(/\/+/g, '/');
  return nodeTests.some((file) => {
    const relative = file.replace(/^desk\//, '');
    return normalized === file || normalized === relative || normalized === path.posix.basename(file);
  });
}

/** Só conta como vermelho quando uma asserção de um teste que rodou falhou. */
function hasFailedTest(output: string, nodeTests: string[]): boolean {
  return failedTestNames(output).some((name) => !isTestFileFailure(name, nodeTests));
}

type NodeRun = {code: number; output: string; ms: number; red: boolean; green: boolean; loadOnly: boolean};

function runNode(runner: Runner, nodeTests: string[]): NodeRun {
  const started = Date.now();
  const result = runner(nodeTests);
  const ms = Date.now() - started;
  if (result.code === 0) return {...result, ms, red: false, green: true, loadOnly: false};
  if (LOAD_ERROR.test(result.output) && !hasFailedTest(result.output, nodeTests)) {
    return {...result, ms, red: false, green: false, loadOnly: true};
  }
  return {...result, ms, red: true, green: false, loadOnly: false};
}

/**
 * Lê a saída de `run-suite.mjs`: uma linha de status por arquivo e uma seção
 * com o texto de cada falha. O módulo errado no topo do teste vira SÓ CARGA;
 * timeout e asserção quebrada são vermelho (é assim que teste de janela
 * costuma denunciar a falta do conserto).
 */
function analyzeWindowOutput(suite: WindowRun['suite'], files: string[], code: number, output: string): WindowRun {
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

function runWindowSuite(suite: WindowRun['suite'], runner: Runner | undefined, files: string[]): WindowRun | null {
  if (!runner || !files.length) return null;
  const started = Date.now();
  const result = runner(files);
  return {...analyzeWindowOutput(suite, files, result.code, result.output), ms: Date.now() - started};
}

function windowState(run: WindowRun): 'red' | 'green' | 'none' {
  if (run.failed.length) return run.loadOnly ? 'none' : 'red';
  return run.passed.length ? 'green' : 'none';
}

function secondsOf(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

function timingLines(node: NodeRun | null, nodeCount: number, runs: WindowRun[], dropped: string[], max: number): string[] {
  const lines: string[] = [];
  if (node) lines.push(`Testes Node: ${nodeCount} arquivo(s) em ${secondsOf(node.ms)}.`);
  if (runs.length) {
    const files = runs.reduce((total, run) => total + run.passed.length + run.failed.length + run.skipped.length, 0);
    const ms = runs.reduce((total, run) => total + run.ms, 0);
    lines.push(`Testes de janela: ${files} arquivo(s) em ${secondsOf(ms)}.`);
  }
  if (dropped.length) lines.push(`Limite de ${max} testes de janela: ficaram de fora ${dropped.join(', ')}.`);
  return lines;
}

type Facts = {
  nodeTests: string[];
  node: NodeRun | null;
  windowRuns: WindowRun[];
  windowDropped: string[];
  unrunnable: string[];
  productionActions: string[];
  maxWindowTests: number;
};

function redReason(facts: Facts): string {
  const parts = ['VERMELHO SEM O CONSERTO: ok.'];
  if (facts.node?.red) {
    parts.push(`Sem a produção da PR, o(s) teste(s) ${facts.nodeTests.join(', ')} falhou/falharam (exit ${facts.node.code}).`);
  }
  for (const run of facts.windowRuns) {
    if (!run.failed.length || run.loadOnly) continue;
    parts.push(`Sem a produção da PR, o(s) teste(s) de janela ${run.failed.join(', ')} falhou/falharam.`);
  }
  parts.push('É o teste de regressão que o check procura.');
  if (facts.productionActions.length) parts.push(`Produção revertida: ${facts.productionActions.join('; ')}.`);
  parts.push(...timingLines(facts.node, facts.nodeTests.length, facts.windowRuns, facts.windowDropped, facts.maxWindowTests));
  return parts.join(' ');
}

function greenReason(facts: Facts): string {
  const green = [
    ...(facts.node?.green ? facts.nodeTests : []),
    ...facts.windowRuns.filter((run) => windowState(run) === 'green').flatMap((run) => run.passed),
  ];
  const parts = [
    'VERMELHO SEM O CONSERTO: reprovado.',
    `Com a produção restaurada da base, o(s) teste(s) ${green.join(', ') || 'tocados'} continuou/continuaram verde(s).`,
    'O teste não prova o conserto: escreva uma asserção que falhe sem o comportamento novo.',
  ];
  if (facts.productionActions.length) parts.push(`Produção revertida: ${facts.productionActions.join('; ')}.`);
  parts.push(...timingLines(facts.node, facts.nodeTests.length, facts.windowRuns, facts.windowDropped, facts.maxWindowTests));
  return parts.join(' ');
}

function loadOnlyReason(facts: Facts, detail: string): string {
  const code = facts.node?.loadOnly ? ` (exit ${facts.node.code})` : '';
  const parts = [`SÓ CARGA: nenhum teste rodou sem o conserto${code}; confira à mão.`];
  if (detail) parts.push(detail);
  if (facts.node?.loadOnly) {
    parts.push(`O(s) teste(s) ${facts.nodeTests.join(', ')} nem carregam sem a produção da PR (import de módulo novo).`);
  }
  for (const run of facts.windowRuns) {
    const total = run.passed.length + run.failed.length + run.skipped.length;
    if (!total) parts.push(`O corredor de ${run.suite} não rodou arquivo nenhum (exit ${run.code}); confira a saída.`);
    if (run.loadOnly) parts.push(`O(s) teste(s) de janela ${run.failed.join(', ')} nem carregam sem a produção da PR.`);
    if (run.skipped.length) parts.push(`Pulado(s): ${run.skipped.join(', ')}.`);
  }
  if (facts.productionActions.length) parts.push(`Produção revertida: ${facts.productionActions.join('; ')}.`);
  parts.push(...timingLines(facts.node, facts.nodeTests.length, facts.windowRuns, facts.windowDropped, facts.maxWindowTests));
  return parts.join(' ');
}

/**
 * Decide o veredito do check: vermelho quando um teste Node ou de janela
 * falha sem a produção da PR, só carga quando nada rodou, reprovado quando
 * todos seguem verdes, não aplicável quando a PR não toca teste nenhum.
 * @param {JudgeInput} input operações injetadas
 * @returns {Verdict}
 * @example judgeRegression({git, runner}).state // 'red' com o teste falhando na base
 */
export function judgeRegression(input: JudgeInput): Verdict {
  const entries = parseDiff(input.git.changedFiles());
  const {testFiles, productionFiles} = classifyFiles(entries);
  const presentTests = testFiles.filter((file) => input.git.existsAtHead(file));
  const status = statusByPath(entries);
  const previous = previousPathOf(entries);
  const proof = presentTests.filter((file) => countsAsProof(status.get(file) ?? 'M', status.get(file) === 'A' ? '' : input.git.addedLines(file, previous.get(file))));
  const nodeTests = nodeTestsOf(proof);
  const selection = input.selection ?? {ui: [], hunts: []};
  const windowBySuite = windowTestsOf(proof, selection);
  const windowAll = [...windowBySuite.ui, ...windowBySuite.hunts];
  const maxWindowTests = Math.max(1, input.maxWindowTests ?? MAX_WINDOW_TESTS);
  const windowTests = windowAll.slice(0, maxWindowTests);
  const windowDropped = windowAll.slice(maxWindowTests);
  const runnable = new Set([...nodeTests, ...windowTests.map((name) => `desk/tests/${name}`)]);
  const unrunnable = presentTests.filter((file) => !runnable.has(file));
  const base = {
    testFiles: presentTests,
    productionFiles,
    nodeTests,
    windowTests,
    windowDropped,
    windowRuns: [] as WindowRun[],
    productionActions: [] as string[],
    output: '',
  };
  if (!testFiles.length) {
    return {...base, state: 'not-applicable', ok: true, reason: notApplicableReason()};
  }
  if (!presentTests.length) {
    const detail = `A PR só remove teste (${testFiles.join(', ')}); não há teste para rodar sem a produção da PR.`;
    return {...base, state: 'load-only', ok: true, reason: loadOnlyReason({...base, node: null, unrunnable, maxWindowTests}, detail)};
  }
  if (!nodeTests.length && !windowTests.length) {
    const detail = `Os testes tocados não rodam nesta versão ou não ganharam asserção nova: ${presentTests.join(', ')}.`;
    return {...base, state: 'load-only', ok: true, reason: loadOnlyReason({...base, node: null, unrunnable, maxWindowTests}, detail)};
  }
  const productionActions = restoreProduction(productionFiles, input.git);
  const node = nodeTests.length ? runNode(input.runner, nodeTests) : null;
  const windowRuns = [
    runWindowSuite('janelas', input.windowRunner, windowTests.filter((name) => selection.ui.includes(name))),
    runWindowSuite('hunts', input.huntRunner, windowTests.filter((name) => selection.hunts.includes(name))),
  ].filter((run): run is WindowRun => run !== null);
  const facts: Facts = {...base, node, windowRuns, unrunnable, productionActions, maxWindowTests};
  const output = [node?.output, ...windowRuns.map((run) => run.output)].filter(Boolean).join('\n');
  const red = node?.red || windowRuns.some((run) => windowState(run) === 'red');
  const green = node?.green || windowRuns.some((run) => windowState(run) === 'green');
  if (red) return {...base, productionActions, windowRuns, state: 'red', ok: true, reason: redReason(facts), output};
  if (green) return {...base, productionActions, windowRuns, state: 'green', ok: false, reason: greenReason(facts), output};
  const detail = facts.unrunnable.length ? `Ficaram sem prova: ${facts.unrunnable.join(', ')}.` : '';
  return {...base, productionActions, windowRuns, state: 'load-only', ok: true, reason: loadOnlyReason(facts, detail), output};
}

/**
 * Lê os argumentos do CLI. `--base` é obrigatório; `--head` assume HEAD e
 * `--repo` assume a raiz do repositório do script.
 * @param {string[]} argv argumentos depois do nome do script
 * @returns {Args}
 * @example parseArgs(['--base', 'abc']).head // 'HEAD'
 */
export function parseArgs(argv: string[]): Args {
  const value = (name: string): string => {
    const index = argv.indexOf(name);
    return index >= 0 ? String(argv[index + 1] || '') : '';
  };
  const repo = value('--repo');
  return {base: value('--base'), head: value('--head') || 'HEAD', repo: path.resolve(repo || DEFAULT_REPO)};
}

function realGit(repo: string, base: string, head: string): Git {
  const run = (args: string[]): string => String(execFileSync('git', ['-c', 'core.quotePath=false', ...args], {cwd: repo, encoding: 'utf8'}));
  const mergeBase = run(['merge-base', base, head]).trim();
  return {
    changedFiles: () => run(['diff', '--name-status', '-M', `${mergeBase}...${head}`]),
    existsAtBase: (rel: string) => {
      try {
        execFileSync('git', ['-c', 'core.quotePath=false', 'cat-file', '-e', `${mergeBase}:${rel}`], {
          cwd: repo,
          stdio: 'ignore',
        });
        return true;
      } catch {
        return false;
      }
    },
    existsAtHead: (rel: string) => fs.existsSync(path.join(repo, rel)),
    addedLines: (rel: string, previous?: string) => {
      const paths = previous ? [previous, rel] : [rel];
      const diff = run(['diff', '--no-color', '--no-ext-diff', '-M', '-U0', `${mergeBase}...${head}`, '--', ...paths]);
      return diff
        .split(/\r?\n/)
        .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
        .map((line) => line.slice(1))
        .join('\n');
    },
    restoreFromBase: (rel: string) => {
      run(['checkout', mergeBase, '--', rel]);
    },
    remove: (rel: string) => fs.rmSync(path.join(repo, rel), {force: true}),
  };
}

function realRunner(repo: string): Runner {
  return (files: string[]): {code: number; output: string} => {
    const cwd = path.join(repo, 'desk');
    const relative = files.map((file) => path.relative(cwd, path.join(repo, file)));
    /* Rodar o script de dentro de um `node --test` (os testes dele fazem isso)
       não pode fazer o runner filho achar que é recursão e pular os arquivos. */
    const env = {...process.env};
    delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(process.execPath, ['--test', '--test-timeout=180000', '--test-concurrency=2', ...relative], {
      cwd,
      env,
      encoding: 'utf8',
      timeout: TEST_TIMEOUT_MS,
      maxBuffer: MAX_OUTPUT_BYTES,
    });
    if (result.error) throw result.error;
    if (result.status === null) throw new Error(`node --test não terminou (${result.signal || 'sem sinal'})`);
    return {code: result.status, output: `${result.stdout || ''}${result.stderr || ''}`};
  };
}

/** Roda um corredor de janela com os nomes exatos que a PR tocou. */
function realWindowRunner(repo: string, suite: WindowRun['suite']): Runner {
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

/** Seleção real dos corredores; sai de `suite-files.mjs`, a fonte única. */
function realSelection(): SuiteSelection {
  return {ui: uiFiles(''), hunts: huntFiles('')};
}

function main(argv: string[]): number {
  const args = parseArgs(argv);
  if (!args.base) {
    console.error('uso: node scripts/vermelho-sem-conserto.mts --base <sha da base> [--head HEAD] [--repo <worktree>]');
    return 2;
  }
  try {
    const verdict = judgeRegression({
      git: realGit(args.repo, args.base, args.head),
      runner: realRunner(args.repo),
      windowRunner: realWindowRunner(args.repo, 'janelas'),
      huntRunner: realWindowRunner(args.repo, 'hunts'),
      selection: realSelection(),
    });
    if (verdict.output) console.log(verdict.output.trimEnd());
    if (verdict.state === 'not-applicable' && process.env.GITHUB_ACTIONS === 'true') {
      console.log(`::notice title=Vermelho sem o conserto::${verdict.reason}`);
    } else if (verdict.state === 'load-only' && process.env.GITHUB_ACTIONS === 'true') {
      console.log(`::warning title=Vermelho sem o conserto::${verdict.reason}`);
    } else {
      console.log(verdict.reason);
    }
    return verdict.ok ? 0 : 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`vermelho sem o conserto: erro: ${message}`);
    return 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  /* `process.exit()` corta o stdout de pipe no buffer (~64 KiB) e some com o
     veredito depois de uma saída grande; `exitCode` deixa o flush terminar. */
  process.exitCode = main(process.argv.slice(2));
}
