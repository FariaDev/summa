/* Vermelho sem o conserto (#544): em PR de bug, todo teste de regressão
   precisa falhar sem a correção. A revisão fazia isso à mão (reverter a
   produção e rodar o teste) e achou vários testes que continuavam verdes com o
   app quebrado (#523, #530, #539, #542, #543).

   O script lê o diff da PR, separa arquivos de teste (`desk/tests/**`,
   `core/laws/**`, `core/proofs/**`, `core/PROOF.bend`, `core/LAWS.bend`) dos
   de produção, restaura a produção da base (merge-base da PR) e roda os
   testes que a PR criou ou alterou:

   - Node: `desk/tests/*.test.mjs`, como o `npm test` executa.
   - Janela: o que `tests/suite-files.mjs` entrega a `npm run ui` e a
     `npm run hunts`, chamados com `--files` (nomes exatos) e no máximo
     `MAX_WINDOW_TESTS` arquivos. Os hunts rodam no runner de hunts; os
     `*-ui.mjs` no de janelas. No CI Linux os dois abrem Electron sob xvfb.
   - Provas do núcleo: o `test:proof` inteiro, quando a PR toca leis/provas
     (`vermelho-sem-conserto-provas.mts`); sem bend, ele ignora as provas e o
     check sai como SÓ CARGA, nunca verde calado.

   O veredito é dos dois lados (#678): vermelho só conta quando o teste
   falha com a produção da base E passa com a produção da PR — a rodada de
   confirmação roda só o que falhou na base, depois de devolver a produção
   da PR. Teste que já falhava dos dois lados não prova conserto nenhum.

   Teste alterado só conta como prova se ganhou linha de asserção nova
   (`assert.*(`, `assert(...)`, `expect(`, `throw new Error`, `fail(`): mudança
   só de setup passa com e sem o conserto, então o check a trata como SÓ CARGA
   em vez de reprovar. Arquivo novo conta sempre. Lei e prova do núcleo
   contam sempre: são declarativas, a asserção é a própria lei.

   As saídas do check são:
   - "VERMELHO SEM O CONSERTO: ok" (exit 0): algum teste falhou sem a produção
     da PR e passou com ela; é o teste de regressão que o check procura.
   - "VERMELHO SEM O CONSERTO: reprovado" (exit 1): todos continuaram verdes
     sem o conserto, ou falharam também com a produção da PR, ou a PR de bug
     não tocou arquivo de teste nenhum (#682; a saída é a label
     `sem-teste-vermelho` com o motivo no corpo da PR, conferida pelo
     workflow — `--check-emergency-reason`).
   - "SÓ CARGA" (exit 0): nenhum teste rodou; nenhuma asserção nova, teste que
     nem carrega sem a produção da PR (import de módulo novo), bend ausente,
     teste pulado ou só remoção de teste. Confira à mão, não é vermelho.

   Uso no CI (em `desk/`, com a main já buscada pelo checkout):
     bash scripts/xvfb-pronto.sh node scripts/vermelho-sem-conserto.mts --base origin/main
   Uso local contra outro worktree (a prova da #544):
     node scripts/vermelho-sem-conserto.mts --repo <worktree> --base <pai>

   Git e runners entram por parâmetro (`Git`, `Runner`), e os testes usam os
   fakes `tests/fixtures/fake-regression-check.mjs`. O main só liga os dois ao
   `git`, ao `node --test` e aos corredores de janela de verdade. A saída é 0
   para vermelho confirmado ou só carga, 1 quando não há prova (verde sem o
   conserto, falha dos dois lados, bug sem teste) e 2 no uso errado ou quando
   nem o restore consegue devolver a produção da PR à árvore. */

import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MAX_WINDOW_TESTS, realSelection, realWindowRunner, runWindowSuite, windowState} from './vermelho-sem-conserto-janela.mts';
import type {Runner, SuiteSelection, WindowRun} from './vermelho-sem-conserto-janela.mts';
import {runNode} from './vermelho-sem-conserto-node.mts';
import type {NodeRun} from './vermelho-sem-conserto-node.mts';
import {coreProofsOf, runProofSuite} from './vermelho-sem-conserto-provas.mts';
import type {ProofRun} from './vermelho-sem-conserto-provas.mts';
import {failsOnHeadReason, greenReason, hasEmergencyReason, loadOnlyReason, notApplicableReason, redReason} from './vermelho-sem-conserto-veredito.mts';
import type {Facts, Verdict} from './vermelho-sem-conserto-veredito.mts';
import {parseDiff} from './visual-evidence.mts';
import type {DiffEntry} from './visual-evidence.mts';
import {realGit} from './vermelho-sem-conserto-git.mts';
import type {Git} from './vermelho-sem-conserto-git.mts';

export {hasEmergencyReason} from './vermelho-sem-conserto-veredito.mts';
export type {Verdict} from './vermelho-sem-conserto-veredito.mts';
export type {Git} from './vermelho-sem-conserto-git.mts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO = path.resolve(HERE, '..', '..');
/* `core/PROOF.bend` e `core/LAWS.bend` são a fiação das leis/provas, não
   produção: restaurá-los apagaria a prova nova da rodada (#682). */
const TEST_PATH = /^(?:desk\/tests\/|core\/laws\/|core\/proofs\/|core\/(?:PROOF|LAWS)\.bend$)/;
const NODE_TEST = /^desk\/tests\/[^/]+\.test\.mjs$/;
const DIRECT_TEST = /^desk\/tests\/[^/]+\.mjs$/;
/* Mudança só de setup num teste que já existia passa com e sem o conserto;
   só uma asserção nova prova o comportamento novo (#544, revisão da #570). */
const ASSERTION = /(?:\bassert[\w.]*\s*\(|\bexpect\s*\(|throw\s+new\s+Error|\bfail\s*\()/;
const TEST_TIMEOUT_MS = 15 * 60 * 1000;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

export type Args = {base: string; head: string; repo: string};

/** Entradas injetadas do veredito; os testes trocam git e runners por fakes. */
export type JudgeInput = {
  git: Git;
  runner: Runner;
  windowRunner?: Runner;
  huntRunner?: Runner;
  proofRunner?: Runner;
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

/** Leva a produção para um lado (`base` ou `head`): restaura quem existe lá e remove quem só existe do outro lado. */
function restoreTo(productionFiles: string[], git: Git, side: 'base' | 'head'): string[] {
  const actions: string[] = [];
  for (const file of productionFiles) {
    const exists = side === 'base' ? git.existsAtBase(file) : git.existsAtHead(file);
    if (!exists) {
      git.remove(file);
      actions.push(`removeu ${file}`);
    } else if (side === 'base') {
      git.restoreFromBase(file);
      actions.push(`restaurou ${file}`);
    } else {
      git.restoreFromHead(file);
      actions.push(`restaurou do head ${file}`);
    }
  }
  return actions;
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
  return restoreTo(productionFiles, git, 'base');
}

/**
 * Devolve a produção ao head da PR depois da rodada da base: restaura quem
 * existe no head e remove quem só existe na base. É o outro lado da
 * confirmação (#678) — e deixa a árvore como a PR a deixou.
 * @param {string[]} productionFiles caminhos de produção do diff
 * @param {Git} git operações injetadas
 * @returns {string[]}
 * @example restoreHeadProduction(['desk/src/a.mjs'], git) // ['restaurou do head desk/src/a.mjs']
 */
export function restoreHeadProduction(productionFiles: string[], git: Git): string[] {
  return restoreTo(productionFiles, git, 'head');
}

/**
 * Decide o veredito do check, dos dois lados (#678): vermelho quando um
 * teste Node, de janela ou uma prova do núcleo falha com a produção da base
 * E passa com a da PR; reprovado quando todos seguem verdes, quando falham
 * também com a produção da PR, ou quando a PR de bug não toca teste nenhum
 * (#682); só carga quando nada rodou.
 * @param {JudgeInput} input operações injetadas
 * @returns {Verdict}
 * @example judgeRegression({git, runner}).state // 'red' com o teste falhando na base e passando na PR
 */
export function judgeRegression(input: JudgeInput): Verdict {
  const entries = parseDiff(input.git.changedFiles());
  const {testFiles, productionFiles} = classifyFiles(entries);
  const presentTests = testFiles.filter((file) => input.git.existsAtHead(file));
  const status = statusByPath(entries);
  const previous = previousPathOf(entries);
  const proofTests = presentTests.filter((file) => countsAsProof(status.get(file) ?? 'M', status.get(file) === 'A' ? '' : input.git.addedLines(file, previous.get(file))));
  const nodeTests = nodeTestsOf(proofTests);
  /* Lei e prova do núcleo contam sempre: a asserção é a própria lei, sem
     linha de `assert` para procurar — a regra do JS não se aplica a .bend. */
  const proofFiles = coreProofsOf(presentTests);
  const selection = input.selection ?? {ui: [], hunts: []};
  const windowBySuite = windowTestsOf(proofTests, selection);
  const windowAll = [...windowBySuite.ui, ...windowBySuite.hunts];
  const maxWindowTests = Math.max(1, input.maxWindowTests ?? MAX_WINDOW_TESTS);
  const windowTests = windowAll.slice(0, maxWindowTests);
  const windowDropped = windowAll.slice(maxWindowTests);
  const runnable = new Set([
    ...nodeTests,
    ...windowTests.map((name) => `desk/tests/${name}`),
    ...(input.proofRunner ? proofFiles : []),
  ]);
  const unrunnable = presentTests.filter((file) => !runnable.has(file));
  const base: Verdict = {
    state: 'load-only',
    ok: true,
    reason: '',
    output: '',
    testFiles: presentTests,
    productionFiles,
    nodeTests,
    windowTests,
    windowDropped,
    windowRuns: [],
    proofFiles,
    proofRun: null,
    productionActions: [],
  };
  const factsOf = (node: NodeRun | null, windowRuns: WindowRun[], proofRun: ProofRun | null, productionActions: string[]): Facts => ({
    nodeTests, node, proofFiles, proofRun, windowRuns, windowDropped, unrunnable, productionActions, maxWindowTests,
  });
  if (!testFiles.length) {
    /* PR de bug sem teste tocado reprova (#682): sem a label de emergência a
       saída era verde sem prova nenhuma. Quem trata a label é o workflow. */
    return {...base, state: 'not-applicable', ok: false, reason: notApplicableReason()};
  }
  if (!presentTests.length) {
    const detail = `A PR só remove teste (${testFiles.join(', ')}); não há teste para rodar sem a produção da PR.`;
    return {...base, state: 'load-only', ok: true, reason: loadOnlyReason(factsOf(null, [], null, []), detail)};
  }
  if (!nodeTests.length && !windowTests.length && !proofFiles.length) {
    const detail = `Os testes tocados não rodam nesta versão ou não ganharam asserção nova: ${presentTests.join(', ')}.`;
    return {...base, state: 'load-only', ok: true, reason: loadOnlyReason(factsOf(null, [], null, []), detail)};
  }
  const suiteSpecs = [
    {suite: 'janelas' as const, runner: input.windowRunner, files: windowTests.filter((name) => selection.ui.includes(name))},
    {suite: 'hunts' as const, runner: input.huntRunner, files: windowTests.filter((name) => selection.hunts.includes(name))},
  ];
  let productionActions: string[] = [];
  try {
    productionActions = restoreProduction(productionFiles, input.git);
    const node = nodeTests.length ? runNode(input.runner, nodeTests) : null;
    const proofRun = runProofSuite(input.proofRunner, proofFiles);
    const windowRuns = suiteSpecs
      .map((spec) => runWindowSuite(spec.suite, spec.runner, spec.files))
      .filter((run): run is WindowRun => run !== null);
    const facts = factsOf(node, windowRuns, proofRun, productionActions);
    const baseOutput = [node?.output, proofRun?.output, ...windowRuns.map((run) => run.output)].filter(Boolean).join('\n');
    const windowRedFiles = windowRuns.filter((run) => windowState(run) === 'red').flatMap((run) => run.failed);
    const baseRedFiles = [...(node?.red ? nodeTests : []), ...(proofRun?.red ? proofFiles : []), ...windowRedFiles];
    const green = node?.green || proofRun?.green || windowRuns.some((run) => windowState(run) === 'green');
    if (!baseRedFiles.length) {
      const done = {...base, productionActions, windowRuns, proofRun};
      if (green) return {...done, state: 'green', ok: false, reason: greenReason(facts), output: baseOutput};
      const detail = facts.unrunnable.length ? `Ficaram sem prova: ${facts.unrunnable.join(', ')}.` : '';
      return {...done, state: 'load-only', ok: true, reason: loadOnlyReason(facts, detail), output: baseOutput};
    }
    /* Confirmação dos dois lados (#678): devolve a produção da PR e roda só o
       que falhou na base. O lote Node verde na PR prova que alguma asserção
       dele depende do conserto; se o lote continua vermelho no head, volta
       à base e confirma arquivo a arquivo (F3) — um arquivo que já falhava
       dos dois lados não pode derrubar a prova dos outros. Janela e provas
       dizem, arquivo a arquivo ou pelo portão inteiro, quem passou. */
    restoreHeadProduction(productionFiles, input.git);
    const headOutputs: string[] = [];
    let nodeRedFiles = node?.red ? nodeTests : [];
    let confirmedNodeFiles: string[] = [];
    if (node?.red) {
      const headBatch = runNode(input.runner, nodeTests);
      headOutputs.push(headBatch.output);
      if (headBatch.green) {
        confirmedNodeFiles = nodeTests;
      } else {
        restoreProduction(productionFiles, input.git);
        const perFileBase = nodeTests.map((file) => ({file, run: runNode(input.runner, [file])}));
        for (const item of perFileBase) headOutputs.push(item.run.output);
        nodeRedFiles = perFileBase.filter((item) => item.run.red).map((item) => item.file);
        restoreHeadProduction(productionFiles, input.git);
        for (const file of nodeRedFiles) {
          const run = runNode(input.runner, [file]);
          headOutputs.push(run.output);
          if (run.green) confirmedNodeFiles.push(file);
        }
      }
    }
    const headProof = proofRun?.red ? runProofSuite(input.proofRunner, proofFiles) : null;
    if (headProof) headOutputs.push(headProof.output);
    const headWindowRuns = suiteSpecs.flatMap((spec) => {
      const baseRun = windowRuns.find((run) => run.suite === spec.suite && windowState(run) === 'red');
      if (!baseRun) return [];
      const headRun = runWindowSuite(spec.suite, spec.runner, baseRun.failed);
      return headRun ? [headRun] : [];
    });
    for (const run of headWindowRuns) headOutputs.push(run.output);
    const confirmedFiles = [
      ...confirmedNodeFiles,
      ...(headProof?.green ? proofFiles : []),
      ...headWindowRuns.flatMap((run) => {
        const baseFailed = windowRuns.find((item) => item.suite === run.suite)?.failed ?? [];
        return run.passed.filter((name) => baseFailed.includes(name));
      }),
    ];
    const headOutput = headOutputs.filter(Boolean).join('\n');
    const output = [baseOutput, headOutput ? `[confirmação com a produção da PR]\n${headOutput}` : ''].filter(Boolean).join('\n');
    const done = {...base, productionActions, windowRuns, proofRun};
    if (confirmedFiles.length) {
      return {...done, state: 'red', ok: true, reason: redReason(facts, confirmedFiles), output};
    }
    const unconfirmedRedFiles = [...nodeRedFiles, ...(proofRun?.red ? proofFiles : []), ...windowRedFiles];
    return {...done, state: 'fails-on-head', ok: false, reason: failsOnHeadReason(facts, unconfirmedRedFiles), output};
  } finally {
    /* A árvore volta ao head em todo caminho — verde, só carga, vermelho e
       exceção (F1). Se nem o restore consegue, a falha sobe como erro
       claro: o main sai com exit 2 em vez de deixar a base na árvore. */
    try {
      restoreHeadProduction(productionFiles, input.git);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`não consegui devolver a produção da PR à árvore (restore do head): ${detail}`);
    }
  }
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

/**
 * Roda o portão de provas do núcleo (`core/proof.mjs`, o `test:proof`) na
 * árvore atual. Sem bend no PATH ele sai 0 com "provas ignoradas" — quem lê
 * a saída (`classifyProofRun`) trata isso como SÓ CARGA, nunca como verde.
 * @param {string} repo raiz do repositório
 * @returns {Runner}
 * @example realProofRunner('/repo')(['core/proofs/livros.bend']).code // 0 com as provas fechando
 */
export function realProofRunner(repo: string): Runner {
  return (): {code: number; output: string} => {
    const result = spawnSync(process.execPath, ['../core/proof.mjs'], {
      cwd: path.join(repo, 'desk'),
      env: {...process.env, BEND_NO_TELEMETRY: '1'},
      encoding: 'utf8',
      timeout: TEST_TIMEOUT_MS,
      maxBuffer: MAX_OUTPUT_BYTES,
    });
    if (result.error) throw result.error;
    if (result.status === null) throw new Error(`test:proof não terminou (${result.signal || 'sem sinal'})`);
    return {code: result.status, output: `${result.stdout || ''}${result.stderr || ''}`};
  };
}

function main(argv: string[]): number {
  /* Saída de emergência (#682): o workflow confere o motivo no corpo da PR
     (`PR_BODY`) antes de pular o check; sem a linha de motivo, reprova. */
  if (argv.includes('--check-emergency-reason')) {
    if (hasEmergencyReason(process.env.PR_BODY || '')) {
      console.log('::warning::Label sem-teste-vermelho com motivo no corpo da PR: o check foi pulado.');
      console.log('NÃO APLICÁVEL: saída de emergência (label sem-teste-vermelho).');
      return 0;
    }
    console.error('vermelho sem o conserto: label sem-teste-vermelho sem motivo no corpo da PR — escreva a linha "Motivo sem-teste-vermelho: <motivo>" no corpo.');
    return 1;
  }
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
      proofRunner: realProofRunner(args.repo),
      selection: realSelection(),
    });
    if (verdict.output) console.log(verdict.output.trimEnd());
    if (verdict.state === 'load-only' && process.env.GITHUB_ACTIONS === 'true') {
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
