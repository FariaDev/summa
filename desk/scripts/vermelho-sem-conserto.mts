/* Vermelho sem o conserto (#544): em PR de bug, todo teste de regressão
   precisa falhar sem a correção. A revisão fazia isso à mão (reverter a
   produção e rodar o teste) e achou vários testes que continuavam verdes com o
   app quebrado (#523, #530, #539, #542, #543).

   O script lê o diff da PR, separa arquivos de teste (`desk/tests/**`,
   `core/laws/**`, `core/proofs/**`) dos de produção, restaura a produção da
   base (merge-base da PR) e roda só os testes Node que a PR criou ou alterou.
   O check passa quando algum teste falha (vermelho) e reprova quando todos
   continuam verdes. Teste que nem carrega (import de módulo novo) conta como
   vermelho, com a causa dita no log.

   Nesta primeira versão só `desk/tests/*.test.mjs` roda, via `node --test`,
   sem Electron. PR que só toca teste de janela (`*-ui.mjs`, `npm run ui`) ou
   prova Bend não é verde: a saída é "NÃO APLICÁVEL", explícita.

   Uso no CI (em `desk/`, com a main já buscada pelo checkout):
     node scripts/vermelho-sem-conserto.mts --base origin/main
   Uso local contra outro worktree (a prova da #544):
     node scripts/vermelho-sem-conserto.mts --repo <worktree> --base <pai>

   Git e runner entram por parâmetro (`Git` e `Runner`), e os testes usam os
   fakes `tests/fixtures/fake-regression-check.mjs`. O main só liga os dois ao
   `git` e ao `node --test` de verdade. A saída é 0 para vermelho ou não
   aplicável, 1 quando todos os testes seguem verdes e 2 no uso errado. */

import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseDiff} from './visual-evidence.mts';
import type {DiffEntry} from './visual-evidence.mts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO = path.resolve(HERE, '..', '..');
const TEST_PATH = /^(?:desk\/tests\/|core\/laws\/|core\/proofs\/)/;
const NODE_TEST = /^desk\/tests\/[^/]+\.test\.(?:mjs|mts)$/;
const LOAD_ERROR = /ERR_MODULE_NOT_FOUND|Cannot find module|ERR_UNKNOWN_FILE_EXTENSION/;
const TEST_TIMEOUT_MS = 15 * 60 * 1000;

/** Operações de git que o check precisa; a base já vem resolvida. */
export type Git = {
  changedFiles: () => string;
  existsAtBase: (rel: string) => boolean;
  existsAtHead: (rel: string) => boolean;
  restoreFromBase: (rel: string) => void;
  remove: (rel: string) => void;
};

/** Roda os testes e devolve o código de saída e a saída completa. */
export type Runner = (files: string[]) => {code: number; output: string};

export type Verdict = {
  state: 'red' | 'green' | 'not-applicable';
  ok: boolean;
  testFiles: string[];
  productionFiles: string[];
  nodeTests: string[];
  productionActions: string[];
  reason: string;
  output: string;
};

export type Args = {base: string; head: string; repo: string};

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
 * Filtra os testes que esta versão sabe rodar: `desk/tests/*.test.mjs` ou
 * `.test.mts`, na raiz de `desk/tests`. Janela, hunts e fixtures ficam de fora.
 * @param {string[]} testFiles caminhos classificados como teste
 * @returns {string[]}
 * @example nodeTestsOf(['desk/tests/a.test.mjs', 'desk/tests/a-ui.mjs']) // ['desk/tests/a.test.mjs']
 */
export function nodeTestsOf(testFiles: string[]): string[] {
  return testFiles.filter((file) => NODE_TEST.test(file));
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

function notApplicableReason(allTests: string[], presentTests: string[]): string {
  if (!allTests.length) {
    return 'NÃO APLICÁVEL: a PR não cria nem altera arquivo de teste (desk/tests/**, core/laws/**, core/proofs/**).';
  }
  if (!presentTests.length) {
    return `NÃO APLICÁVEL: a PR só remove teste (${allTests.join(', ')}); não há teste para rodar sem a produção da PR.`;
  }
  return [
    'NÃO APLICÁVEL: esta versão roda só `node --test` em desk/tests/*.test.mjs (ou .test.mts);',
    `os testes tocados não entram nesse formato: ${presentTests.join(', ')}.`,
    'Testes de janela rodam em `npm run ui` e provas Bend em `npm run verify:bend`.',
    'Sem teste Node tocado, o check não vale como verde.',
  ].join(' ');
}

function redReason(nodeTests: string[], actions: string[], code: number, output: string): string {
  const restored = actions.length ? ` Produção revertida: ${actions.join('; ')}.` : '';
  const head = `VERMELHO SEM O CONSERTO: ok. Sem a produção da PR, o(s) teste(s) ${nodeTests.join(', ')} falhou/falharam (exit ${code}).`;
  if (LOAD_ERROR.test(output)) {
    return `${head} O teste nem carrega sem o módulo novo (carga quebrada conta como vermelho).${restored}`;
  }
  return `${head} É o teste de regressão que o check procura.${restored}`;
}

function greenReason(nodeTests: string[], actions: string[]): string {
  const lines = [
    'VERMELHO SEM O CONSERTO: reprovado.',
    `Com a produção restaurada da base, o(s) teste(s) ${nodeTests.join(', ')} continuou/continuaram verde(s).`,
    'O teste não prova o conserto: escreva uma asserção que falhe sem o comportamento novo.',
  ];
  if (actions.length) lines.push(`Produção revertida: ${actions.join('; ')}.`);
  return lines.join(' ');
}

/**
 * Decide o veredito do check: vermelho quando algum teste Node tocado falha sem
 * a produção da PR, reprovado quando todos seguem verdes, não aplicável quando
 * não há teste Node tocado.
 * @param {{git: Git, runner: Runner}} input operações injetadas
 * @returns {Verdict}
 * @example judgeRegression({git, runner}).state // 'red' com o teste falhando na base
 */
export function judgeRegression({git, runner}: {git: Git; runner: Runner}): Verdict {
  const {testFiles, productionFiles} = classifyFiles(parseDiff(git.changedFiles()));
  const presentTests = testFiles.filter((file) => git.existsAtHead(file));
  const nodeTests = nodeTestsOf(presentTests);
  const base = {testFiles: presentTests, productionFiles, nodeTests, productionActions: [] as string[], output: ''};
  if (!nodeTests.length) {
    return {...base, state: 'not-applicable', ok: true, reason: notApplicableReason(testFiles, presentTests)};
  }
  const productionActions = restoreProduction(productionFiles, git);
  const result = runner(nodeTests);
  if (result.code === 0) {
    return {...base, productionActions, state: 'green', ok: false, reason: greenReason(nodeTests, productionActions), output: result.output};
  }
  return {...base, productionActions, state: 'red', ok: true, reason: redReason(nodeTests, productionActions, result.code, result.output), output: result.output};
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
        run(['cat-file', '-e', `${mergeBase}:${rel}`]);
        return true;
      } catch {
        return false;
      }
    },
    existsAtHead: (rel: string) => fs.existsSync(path.join(repo, rel)),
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
    });
    if (result.error) throw result.error;
    if (result.status === null) throw new Error(`node --test não terminou (${result.signal || 'sem sinal'})`);
    return {code: result.status, output: `${result.stdout || ''}${result.stderr || ''}`};
  };
}

function main(argv: string[]): number {
  const args = parseArgs(argv);
  if (!args.base) {
    console.error('uso: node scripts/vermelho-sem-conserto.mts --base <sha da base> [--head HEAD] [--repo <worktree>]');
    return 2;
  }
  try {
    const verdict = judgeRegression({git: realGit(args.repo, args.base, args.head), runner: realRunner(args.repo)});
    if (verdict.output) console.log(verdict.output.trimEnd());
    if (verdict.state === 'not-applicable' && process.env.GITHUB_ACTIONS === 'true') {
      console.log(`::notice title=Vermelho sem o conserto::${verdict.reason}`);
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
  process.exit(main(process.argv.slice(2)));
}
