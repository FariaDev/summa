/* Mutantes do diff (#546): a cobertura de linha não diz se o teste perceberia
   um bug. A pergunta certa é: se eu mudar um `<` para `<=` ou apagar um `if`,
   algum teste falha? Este script roda Stryker só nos arquivos de produção que a
   PR alterou, nas linhas alteradas, com os testes que importam cada arquivo.

   - O diff vem do merge-base da PR, não do SHA do evento (que pode estar velho).
   - O Stryker fica atrás de `scripts/stryker-casca.mts`; este módulo é puro e os
     testes usam o fake `tests/fixtures/fake-mutantes-stryker.mjs`.
   - O teto é de 10 min e 120 linhas alteradas por rodada. Acima disso, as linhas
     (e portanto os mutantes) entram por amostra determinística, e o placar diz.
   - Job informativo: o placar sai no stdout e no comentário da PR, sem reprovar.
     A decisão de virar obrigatório é da #546, depois de 2 semanas.

   Uso no CI (em `desk/`):
     node scripts/mutantes-do-diff.mts --base origin/main --output mutantes.md
   Uso local da parte pura:
     node --test --test-concurrency=2 tests/mutantes-do-diff.test.mjs */

import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {changedPaths, codeImportSpecifiers, parseDiff} from './visual-evidence.mts';
import {formatScoreboard} from './mutantes-placar.mts';

export {formatScoreboard};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO = path.resolve(HERE, '..', '..');
const MUTABLE = /^desk\/(?!tests\/|scripts\/|node_modules\/|\.runtime\/|out\/|dist\/|study-data\/|extensions\/|src\/generated\/)(?:[^/]+\/)*[^/]+\.(?:cjs|mjs|js|mts|ts|cts)$/;
const TEST_FILE = /^desk\/tests\/[^/]+\.test\.mjs$/;
const CODE_FILE = /\.(?:cjs|mjs|js|mts|ts|cts)$/;
const RESOLVE_SUFFIXES = ['', '.cjs', '.mjs', '.js', '.mts', '.ts', '.cts', '/index.cjs', '/index.mjs', '/index.js', '/index.mts', '/index.ts'];
const DEFAULT_BUDGET_LINES = 120;
const DEFAULT_BUDGET_MINUTES = 10;
const MIN_RUN_MS = 5_000;
/* #750: arquivo com teste lento mapeado (config-truncado-recuperacao ~19s por
   rodada de mutante) estourava o teto de 5 min e o relatório se perdia; o teto
   por arquivo passa a ser o orçamento inteiro — o que não couber o placar diz
   "não medido (tempo)". */
const MAX_RUN_MS = 10 * 60_000;
const MAX_TESTS_PER_FILE = 8;

export type LineRange = {start: number; end: number};
export type Mutant = {
  file: string;
  line: number;
  column: number;
  mutator: string;
  status: string;
  replacement?: string;
};
export type PlannedRun = {
  file: string;
  ranges: LineRange[];
  tests: string[];
  testsTotal: number;
  changedLines: number;
  sampled: boolean;
};
export type MutationPlan = {
  runs: PlannedRun[];
  noTest: string[];
  noLines: string[];
  skipped: string[];
  totalLines: number;
  selectedLines: number;
  sampled: boolean;
};
export type MutationRun = PlannedRun & {mutants: Mutant[]; durationMs: number};
export type MutationError = {file: string; message: string};
export type MutationReport = {
  plan: MutationPlan;
  runs: MutationRun[];
  errors: MutationError[];
  skippedByTime: string[];
  elapsedMs: number;
  budgetMs: number;
};
export type Git = {
  changedFiles: () => string;
  diffForFile: (rel: string) => string;
  existsAtHead: (rel: string) => boolean;
};
export type Project = {
  testFiles: string[];
  read: (rel: string) => string;
  exists: (rel: string) => boolean;
};
export type RunnerInput = {file: string; ranges: LineRange[]; tests: string[]; timeoutMs: number};
export type RunnerResult = {mutants: Mutant[]; durationMs: number};
export type Runner = (input: RunnerInput) => RunnerResult;
export type Args = {
  base: string;
  head: string;
  repo: string;
  output: string;
  budgetLines: number;
  budgetMinutes: number;
};

/**
 * Filtra os arquivos de produção que o Stryker muta: JS/TS do `desk/`, fora de
 * testes, scripts, runtime, build, estudo e gerados.
 * @param {string[]} files caminhos relativos à raiz, com `/`
 * @returns {string[]}
 * @example mutableProductionFiles(['desk/src/a.cjs', 'desk/tests/a.test.mjs']) // ['desk/src/a.cjs']
 */
export function mutableProductionFiles(files: string[]): string[] {
  return [...new Set(files)].filter((file) => MUTABLE.test(file)).sort();
}

/**
 * Extrai as faixas de linhas novas de um diff `git diff -U0`; faixas vizinhas
 * viram uma só para o Stryker receber menos `mutate`.
 * @param {string} diffText saída de `git diff --unified=0`
 * @returns {LineRange[]}
 * @example changedRanges('@@ -1,0 +5,2 @@') // [{start: 5, end: 6}]
 */
export function changedRanges(diffText: string): LineRange[] {
  const ranges: LineRange[] = [];
  for (const line of String(diffText || '').split(/\r?\n/)) {
    const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!match) continue;
    const start = Number(match[1]);
    const count = match[2] === undefined ? 1 : Number(match[2]);
    if (count > 0) ranges.push({start, end: start + count - 1});
  }
  return mergeRanges(ranges);
}

function mergeRanges(ranges: LineRange[]): LineRange[] {
  const merged: LineRange[] = [];
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
    else merged.push({...range});
  }
  return merged;
}

function countLines(ranges: LineRange[]): number {
  return ranges.reduce((sum, range) => sum + range.end - range.start + 1, 0);
}

/* #770: referência de tipo não carrega o módulo em runtime, mas o leitor
   seguia `import(…)` de JSDoc e de `type X = import(...)` como
   aresta: qualquer teste que importava um host com o tipo do `live` virava
   teste do `main.cjs` inteiro (e dos boot hosts), sem nunca carregá-los —
   foi o 0 mortos / 147 sobreviventes da #763 em `boot-host.mts`. Saem do
   texto as linhas `import type`/`export type` e `type X = ...`, e o
   `import('...')` em linha de comentário JSDoc (prefixo com `*` ou tag
   `@param`/`@returns`/`@typedef`/`@type`); o `import()` dinâmico de código
   (`await import(...)`, `= import(...)`) fica. */
function semImportDeTipo(text: string): string {
  const semLinhasDeTipo = text
    .replace(/^[^\S\n]*(?:import\s+type|export\s+type)\b[^\n]*/gm, '')
    .replace(/^[^\S\n]*(?:export\s+)?type\s+[\w$]+\s*=.*$/gm, '');
  return semLinhasDeTipo.replace(/\bimport\(\s*(?:'[^']+'|"[^"]+"|`[^`$]+`)\s*\)/g, (match: string, ...rest: unknown[]) => {
    const whole = String(rest[rest.length - 1]);
    const offset = Number(rest[rest.length - 2]);
    const prefix = whole.slice(whole.lastIndexOf('\n', offset - 1) + 1, offset);
    const deTipo = /^\s*\*/.test(prefix) || /@(param|returns?|typedef|type)\b/.test(prefix);
    return deTipo ? '' : match;
  });
}

/* #770: `const require2 = createRequire(import.meta.url)` seguido de
   `require2(…)` com literal — o apelido do `core.test.mjs` que carrega o
   main de verdade — escapava do leitor (o `require(` com literal não casa
   o nome com dígito e o `createRequire(...)()` inline não é o apelido). Só apelido nascido de
   `import.meta.url` vale: aí o literal resolve contra este arquivo. */
function aliasRequireSpecifiers(text: string): string[] {
  const found = new Set<string>();
  /* Comentário que cita a forma não carrega módulo: fora do texto antes de
     procurar declaração e chamada, senão o próprio comentário vira aresta. */
  const source = text.replace(/\/\*[\s\S]*?\*\//g, ' ');
  const declara = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*createRequire\s*\(\s*import\.meta\.url\s*\)/g;
  for (const decl of source.matchAll(declara)) {
    const name = decl[1].replace(/\$/g, '\\$');
    const chamadas = new RegExp(`\\b${name}\\s*\\(\\s*(?:'([^']+)'|"([^"]+)"|` + '`([^`$]+)`' + `)\\s*\\)`, 'g');
    for (const call of source.matchAll(chamadas)) {
      const specifier = call.slice(1).find((value) => value !== undefined);
      if (specifier) found.add(specifier);
    }
  }
  return [...found];
}

/**
 * Lê os specifiers relativos de código de um arquivo (teste ou fixture) com o
 * mesmo leitor da evidência visual (#712): `import`/`from`, `import()`,
 * `require` e `createRequire(...)()` com literal (#750), mais o apelido de
 * `createRequire(import.meta.url)` chamado com literal (#770). Referência de
 * tipo — JSDoc `import('...')`, `import type`, `type X = import(...)` — não
 * cria aresta (#770), nem string com código de fixture (#750): só código que carrega o módulo em runtime.
 * @param {string} text conteúdo do arquivo
 * @returns {string[]}
 * @example parseImports("createRequire(import.meta.url)('../src/a.cjs')") // ['../src/a.cjs']
 */
/* String com código de fixture não carrega módulo: sem tirar o literal, o teste do mapeador virava teste de todo arquivo citado (#750). */
function semStringDeCodigo(text: string): string {
  return text.replace(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, (literal: string): string => /\b(?:import|require|createRequire)\s*\(|\bfrom\s+['"`]|\bimport\s+['"`{]/.test(literal) ? '' : literal);
}

export function parseImports(text: string): string[] {
  const source = semStringDeCodigo(String(text || ''));
  const found = new Set(codeImportSpecifiers(semImportDeTipo(source)).filter((specifier) => specifier.startsWith('.')));
  for (const specifier of aliasRequireSpecifiers(source)) {
    if (specifier.startsWith('.')) found.add(specifier);
  }
  return [...found].sort();
}

/**
 * Resolve um import relativo contra o disco lógico do projeto, tentando as
 * extensões que o Node aceita.
 * @param {string} fromFile arquivo que importa
 * @param {string} specifier texto do import
 * @param {(rel: string) => boolean} exists teste de existência injetado
 * @returns {string | null}
 * @example resolveRelative('desk/tests/a.test.mjs', '../src/a.cjs', exists) // 'desk/src/a.cjs'
 */
export function resolveRelative(fromFile: string, specifier: string, exists: (rel: string) => boolean): string | null {
  const clean = String(specifier || '').split(/[?#]/)[0];
  if (!clean.startsWith('.')) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), clean));
  for (const suffix of RESOLVE_SUFFIXES) {
    const candidate = `${base}${suffix}`;
    if (!candidate.startsWith('desk/')) continue;
    if (exists(candidate)) return candidate;
  }
  return null;
}

/**
 * Mapeia cada arquivo de produção para os `desk/tests/*.test.mjs` que o
 * alcançam seguindo `import`, `import()`, `require` e `createRequire(...)()`
 * com literal a partir do teste, inclusive através de arquivos intermediários
 * (teste → `desk-boot-config.mts`/`config.cjs` → `config-salvage.mts`, #750):
 * o teste exercita o arquivo na cadeia, então ele é o teste do mutante. O
 * corte por arquivo segue em `pickTests`; sem a cadeia, arquivo só exercitado
 * via intermediário aparecia como "sem teste mapeado" sem ter sido medido.
 * Cada lista vem ordenada pela distância da cadeia (direto primeiro, depois
 * alfabético): com dezenas de testes alcançando um arquivo comum, o corte de
 * `pickTests` precisa ficar com os que o exercitam de perto (#750).
 * @param {{testFiles: string[], targets: Set<string>, read: (rel: string) => string, exists: (rel: string) => boolean}} input
 * @returns {Map<string, string[]>}
 * @example indexTests({...}).get('desk/src/a.cjs') // ['desk/tests/a.test.mjs']
 */
export function indexTests({testFiles, targets, read, exists}: {
  testFiles: string[];
  targets: Set<string>;
  read: (rel: string) => string;
  exists: (rel: string) => boolean;
}): Map<string, string[]> {
  const found = new Map<string, Map<string, number>>();
  for (const testFile of testFiles) {
    const visited = new Set([testFile]);
    const queue: Array<{file: string; depth: number}> = [{file: testFile, depth: 0}];
    while (queue.length) {
      const {file: current, depth} = queue.shift() as {file: string; depth: number};
      let text = '';
      try { text = read(current); } catch { continue; }
      for (const specifier of parseImports(text)) {
        const resolved = resolveRelative(current, specifier, exists);
        if (!resolved) continue;
        if (targets.has(resolved)) {
          const byTest = found.get(resolved) || new Map<string, number>();
          const known = byTest.get(testFile);
          if (known === undefined || depth + 1 < known) byTest.set(testFile, depth + 1);
          found.set(resolved, byTest);
        }
        if (!visited.has(resolved) && CODE_FILE.test(resolved) && !resolved.includes('/node_modules/')) {
          visited.add(resolved);
          queue.push({file: resolved, depth: depth + 1});
        }
      }
    }
  }
  const index = new Map<string, string[]>();
  for (const [target, byTest] of found) {
    index.set(target, [...byTest.entries()]
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .map(([test]) => test));
  }
  return index;
}

/**
 * Escolhe os testes do arquivo com o homônimo primeiro e o resto na ordem do
 * mapa de `indexTests` (distância da cadeia, #750), cortando no limite para
 * um módulo compartilhado não arrastar a suíte inteira para cada mutante.
 * @param {string} file arquivo de produção
 * @param {string[]} tests testes que alcançam o arquivo, na ordem do mapa
 * @returns {string[]}
 * @example pickTests('desk/src/a.cjs', []) // []
 */
export function pickTests(file: string, tests: string[]): string[] {
  if (tests.length <= MAX_TESTS_PER_FILE) return [...tests];
  const base = path.posix.basename(file).replace(/\.[^.]+$/, '');
  const preferred = tests.filter((test) => path.posix.basename(test).replace(/\.test\.mjs$/, '') === base);
  const rest = tests.filter((test) => !preferred.includes(test));
  return [...preferred, ...rest].slice(0, MAX_TESTS_PER_FILE);
}

/**
 * Amostra linhas distribuídas pelas faixas (e portanto mutantes distribuídos
 * pelo diff) quando o orçamento não cobre tudo.
 * @param {LineRange[]} ranges faixas alteradas
 * @param {number} limit máximo de linhas
 * @returns {LineRange[]}
 * @example sampleRanges([{start: 1, end: 10}], 2) // [{start: 3, end: 3}, {start: 8, end: 8}]
 */
export function sampleRanges(ranges: LineRange[], limit: number): LineRange[] {
  if (limit <= 0) return [];
  const lines = ranges.flatMap((range) => Array.from({length: range.end - range.start + 1}, (_, index) => range.start + index));
  if (lines.length <= limit) return mergeRanges(ranges);
  const picked: number[] = [];
  for (let index = 0; index < limit; index += 1) {
    const at = Math.min(lines.length - 1, Math.floor(((index + 0.5) * lines.length) / limit));
    picked.push(lines[at]);
  }
  const unique = [...new Set(picked)].sort((a, b) => a - b);
  return mergeRanges(unique.map((line) => ({start: line, end: line})));
}

/**
 * Monta a rodada: arquivos com mais linhas alteradas primeiro, testes por
 * arquivo, amostra quando o total passa do orçamento de linhas.
 * @param {{files: string[], rangesByFile: Map<string, LineRange[]>, testMap: Map<string, string[]>, budgetLines: number}} input
 * @returns {MutationPlan}
 * @example planMutation({...}).sampled // true quando a amostra corta linhas
 */
export function planMutation({files, rangesByFile, testMap, budgetLines}: {
  files: string[];
  rangesByFile: Map<string, LineRange[]>;
  testMap: Map<string, string[]>;
  budgetLines: number;
}): MutationPlan {
  const entries = files.map((file) => {
    const ranges = rangesByFile.get(file) || [];
    const allTests = testMap.get(file) || [];
    return {file, ranges, tests: pickTests(file, allTests), testsTotal: allTests.length, changedLines: countLines(ranges)};
  });
  const withLines = entries.filter((entry) => entry.ranges.length);
  const noLines = entries.filter((entry) => !entry.ranges.length).map((entry) => entry.file);
  const noTest = withLines.filter((entry) => !entry.tests.length).map((entry) => entry.file);
  const runnable = withLines
    .filter((entry) => entry.tests.length)
    .sort((a, b) => b.changedLines - a.changedLines || a.file.localeCompare(b.file));
  const totalLines = runnable.reduce((sum, entry) => sum + entry.changedLines, 0);
  const runs: PlannedRun[] = [];
  const skipped: string[] = [];
  let remaining = Math.max(0, budgetLines);
  let selectedLines = 0;
  let sampled = false;
  for (const entry of runnable) {
    if (remaining <= 0) {
      skipped.push(entry.file);
      sampled = true;
      continue;
    }
    const ranges = entry.changedLines <= remaining ? entry.ranges : sampleRanges(entry.ranges, remaining);
    const used = countLines(ranges);
    runs.push({...entry, ranges, sampled: used < entry.changedLines});
    selectedLines += used;
    remaining -= used;
    if (used < entry.changedLines) sampled = true;
  }
  return {runs, noTest, noLines, skipped, totalLines, selectedLines, sampled};
}

function rangesFor(file: string, git: Git, project: Project): LineRange[] {
  const ranges = changedRanges(git.diffForFile(file));
  if (ranges.length) return ranges;
  /* Renomeio sem edição não traz hunk; mutar o arquivo inteiro é melhor que
     perder o arquivo do placar. */
  try {
    const text = project.read(file);
    const count = text ? text.replace(/\n$/, '').split('\n').length : 0;
    return count ? [{start: 1, end: count}] : [];
  } catch {
    return [];
  }
}

/**
 * Orquestra o check: lê o diff, monta o mapa arquivo→testes, roda o Stryker por
 * arquivo e devolve o relatório do placar. `git`, `project` e `runner` entram
 * por parâmetro para os testes não tocarem no repositório nem no Stryker.
 * @param {{git: Git, project: Project, runner: Runner, budgetLines?: number, budgetMs?: number, now?: () => number}} input
 * @returns {MutationReport}
 * @example judgeMutation({git, project, runner}).runs // uma rodada por arquivo com teste
 */
export function judgeMutation({git, project, runner, budgetLines = DEFAULT_BUDGET_LINES, budgetMs = DEFAULT_BUDGET_MINUTES * 60_000, now = Date.now}: {
  git: Git;
  project: Project;
  runner: Runner;
  budgetLines?: number;
  budgetMs?: number;
  now?: () => number;
}): MutationReport {
  const production = mutableProductionFiles(changedPaths(parseDiff(git.changedFiles())))
    .filter((file) => git.existsAtHead(file));
  const rangesByFile = new Map(production.map((file) => [file, rangesFor(file, git, project)]));
  const testMap = indexTests({testFiles: project.testFiles, targets: new Set(production), read: project.read, exists: project.exists});
  const plan = planMutation({files: production, rangesByFile, testMap, budgetLines});
  const started = now();
  const runs: MutationRun[] = [];
  const errors: MutationError[] = [];
  const skippedByTime: string[] = [];
  for (const planned of plan.runs) {
    const remaining = budgetMs - (now() - started);
    if (remaining <= MIN_RUN_MS) {
      skippedByTime.push(planned.file);
      continue;
    }
    try {
      const result = runner({file: planned.file, ranges: planned.ranges, tests: planned.tests, timeoutMs: Math.min(remaining, MAX_RUN_MS)});
      runs.push({...planned, ...result});
    } catch (error) {
      errors.push({file: planned.file, message: error instanceof Error ? error.message : String(error)});
    }
  }
  return {plan, runs, errors, skippedByTime, elapsedMs: now() - started, budgetMs};
}

/**
 * Lê os argumentos do CLI. `--base` é obrigatório; `--head` assume HEAD,
 * `--repo` a raiz do repositório e os orçamentos os padrões da #546.
 * @param {string[]} argv argumentos depois do nome do script
 * @returns {Args}
 * @example parseArgs(['--base', 'origin/main']).head // 'HEAD'
 */
export function parseArgs(argv: string[]): Args {
  const value = (name: string): string => {
    const index = argv.indexOf(name);
    return index >= 0 ? String(argv[index + 1] || '') : '';
  };
  const lines = Number(value('--budget-lines') || DEFAULT_BUDGET_LINES);
  const minutes = Number(value('--budget-minutes') || DEFAULT_BUDGET_MINUTES);
  return {
    base: value('--base'),
    head: value('--head') || 'HEAD',
    repo: path.resolve(value('--repo') || DEFAULT_REPO),
    output: value('--output'),
    budgetLines: Number.isFinite(lines) && lines > 0 ? Math.floor(lines) : DEFAULT_BUDGET_LINES,
    budgetMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_BUDGET_MINUTES,
  };
}

function realGit(repo: string, base: string, head: string): Git {
  const run = (args: string[]): string => String(execFileSync('git', ['-c', 'core.quotePath=false', ...args], {cwd: repo, encoding: 'utf8'}));
  const mergeBase = run(['merge-base', base, head]).trim();
  return {
    changedFiles: () => run(['diff', '--name-status', '-M', `${mergeBase}...${head}`]),
    diffForFile: (rel: string) => run(['diff', '--unified=0', '--no-color', '-M', `${mergeBase}...${head}`, '--', rel]),
    existsAtHead: (rel: string) => fs.existsSync(path.join(repo, rel)),
  };
}

function realProject(repo: string): Project {
  const desk = path.join(repo, 'desk');
  const tests = path.join(desk, 'tests');
  return {
    testFiles: fs.readdirSync(tests).filter((name) => TEST_FILE.test(`desk/tests/${name}`)).map((name) => `desk/tests/${name}`).sort(),
    read: (rel: string) => fs.readFileSync(path.join(repo, rel), 'utf8'),
    exists: (rel: string) => fs.existsSync(path.join(repo, rel)),
  };
}

async function main(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  if (!args.base) {
    console.error('uso: node scripts/mutantes-do-diff.mts --base <sha/base> [--head HEAD] [--repo <worktree>] [--output <arq>] [--budget-lines N] [--budget-minutes N]');
    return 2;
  }
  try {
    const {runStryker} = await import('./stryker-casca.mts');
    const report = judgeMutation({
      git: realGit(args.repo, args.base, args.head),
      project: realProject(args.repo),
      runner: (input) => runStryker({repo: args.repo, ...input}),
      budgetLines: args.budgetLines,
      budgetMs: args.budgetMinutes * 60_000,
    });
    const markdown = formatScoreboard(report);
    if (args.output) fs.writeFileSync(args.output, `${markdown}\n`);
    console.log(markdown);
    return 0;
  } catch (error) {
    console.error(`mutantes do diff: erro: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
