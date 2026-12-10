import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  changedRanges,
  formatScoreboard,
  indexTests,
  judgeMutation,
  mutableProductionFiles,
  parseArgs,
  parseImports,
  pickTests,
  planMutation,
  sampleRanges,
} from '../scripts/mutantes-do-diff.mts';
import * as strykerCasca from '../scripts/stryker-casca.mts';
import {fakeMutantesGit, fakeMutantesProject} from './fixtures/fake-mutantes-diff.mjs';
import {fakeMutantesStryker} from './fixtures/fake-mutantes-stryker.mjs';

const A = 'desk/src/a.cjs';
const B = 'desk/src/b.cjs';
const C = 'desk/src/c.cjs';
const TEST_A = 'desk/tests/a.test.mjs';
const TEST_B = 'desk/tests/b.test.mjs';

test('só arquivos de produção JS/TS do desk entram no Stryker', () => {
  assert.deepEqual(mutableProductionFiles([
    A,
    'desk/main.cjs',
    'desk/src/agents/opencode-serve-owner.cjs',
    'desk/src/agents/opencode-ids.mts',
    'desk/tests/a.test.mjs',
    'desk/tests/fixtures/fake.mjs',
    'desk/scripts/mutantes-do-diff.mts',
    'desk/src/generated/lei.core.js',
    'desk/study-data/a.mjs',
    'desk/extensions/summa-mcp/a.mjs',
    'desk/.runtime/a.mjs',
    'desk/out/a.mjs',
    'docs/site.mjs',
  ]), [
    'desk/main.cjs',
    A,
    'desk/src/agents/opencode-ids.mts',
    'desk/src/agents/opencode-serve-owner.cjs',
  ]);
});

test('linhas novas do diff viram faixas; deleção pura e faixa vizinha são tratadas', () => {
  const diff = [
    'diff --git a/desk/src/a.cjs b/desk/src/a.cjs',
    '--- a/desk/src/a.cjs',
    '+++ b/desk/src/a.cjs',
    '@@ -1,2 +1,3 @@',
    '@@ -10,0 +12,2 @@',
    '@@ -20,2 +22,0 @@',
    '@@ -30 +31 @@',
  ].join('\n');
  assert.deepEqual(changedRanges(diff), [
    {start: 1, end: 3},
    {start: 12, end: 13},
    {start: 31, end: 31},
  ]);
  assert.deepEqual(changedRanges('@@ -1,0 +1,2 @@\n@@ -5,0 +3,2 @@'), [{start: 1, end: 4}]);
  assert.deepEqual(changedRanges('sem diff'), []);
});

test('mapa arquivo→testes segue import e require diretos, inclusive sem extensão', () => {
  const project = fakeMutantesProject({files: {
    [TEST_A]: "const {x} = require('../src/a.cjs');\n",
    [TEST_B]: "import {y} from '../src/b.cjs';\n",
    'desk/tests/c.test.mjs': "import '../src/sem-extensao';\n",
    [A]: 'module.exports = {};\n',
    [B]: 'export const y = 1;\n',
    'desk/src/sem-extensao.mts': 'export const z = 1;\n',
  }});
  const targets = new Set([A, B, 'desk/src/sem-extensao.mts']);
  const map = indexTests({testFiles: project.testFiles, targets, read: project.read, exists: project.exists});
  assert.deepEqual(map.get(A), [TEST_A]);
  assert.deepEqual(map.get(B), [TEST_B]);
  assert.deepEqual(map.get('desk/src/sem-extensao.mts'), ['desk/tests/c.test.mjs']);
});

test('createRequire inline, import() com literal e cadeia por intermediário mapeiam (#750)', () => {
  /* Espelha a cadeia real: o teste carrega desk-boot-config por
     createRequire(...)(...) e config.cjs; config.cjs faz require do
     config-salvage. Sem seguir a cadeia, o salvamento aparecia sem teste. */
  const project = fakeMutantesProject({files: {
    'desk/tests/config-truncado-recuperacao.test.mjs':
      "const {loadBootConfig}=createRequire(import.meta.url)('../src/desk-boot-config.mts');\n" +
      "const {normalize}=createRequire(import.meta.url)('../config.cjs');\n",
    'desk/tests/template-import.test.mjs': "const m = await import(`../src/template-alvo.mts`);\n",
    'desk/tests/distante.test.mjs': "import {loadBootConfig} from '../src/desk-boot-config.mts';\n",
    'desk/src/desk-boot-config.mts': "import {normalize} from '../config.cjs';\n",
    'desk/config.cjs': "const {recover}=require('./src/config-salvage.mts');\n",
    'desk/src/config-salvage.mts': 'export const recover = 1;\n',
    'desk/src/template-alvo.mts': 'export const t = 1;\n',
  }});
  const targets = new Set(['desk/src/config-salvage.mts', 'desk/src/template-alvo.mts']);
  const map = indexTests({testFiles: project.testFiles, targets, read: project.read, exists: project.exists});
  /* Distância manda na ordem (#750): truncado chega ao salvamento em 2 saltos
     (via config.cjs direto); distante, em 3 (via desk-boot-config). */
  assert.deepEqual(map.get('desk/src/config-salvage.mts'), [
    'desk/tests/config-truncado-recuperacao.test.mjs',
    'desk/tests/distante.test.mjs',
  ]);
  assert.deepEqual(map.get('desk/src/template-alvo.mts'), ['desk/tests/template-import.test.mjs']);
});

/* #770: a cadeia de verdade do boot é teste → main.cjs → boot-host, com o
   teste chamando o main pelo apelido do createRequire (`require2` no
   core.test.mjs). Sem o apelido, o teste que exercita o boot sumia do mapa;
   com a referência de tipo do `live` seguindo como aresta, teste de host
   qualquer virava teste do main inteiro — os dois juntos deram 0 mortos na
   #763. Os literais do apelido vão montados por partes: escritos em cheio
   neste arquivo, eles virariam aresta fantasma no mapa do repo real. */
test('apelido de createRequire liga quem carrega o main; referência de tipo não (#770)', () => {
  const apelido = 'require' + '2';
  const ligaMain = `const ${apelido}=createRequire(import.meta.url);\n${apelido}('../main` + `.cjs');\n`;
  const project = fakeMutantesProject({files: {
    'desk/tests/core.test.mjs': ligaMain,
    'desk/tests/dinamico.test.mjs': "const m = await import('../src/boot-alvo.mts');\n",
    'desk/tests/host.test.mjs': "import {host} from '../src/host.mts';\n",
    'desk/main.cjs': "const {x} = require('./src/boot-alvo.mts');\n",
    'desk/src/boot-alvo.mts': 'export const x = 1;\n',
    'desk/src/host.mts':
      "/**\n * @param {{live: " + "import('../main" + ".cjs')" + ".DeskLive}} deps\n */\n" +
      "import type {DeskLive} from " + "'../main" + ".cjs'" + ";\n" +
      "type Outro = " + "import('../main" + ".cjs')" + ".DeskLive;\n" +
      'export const host = 1;\n',
  }});
  const map = indexTests({testFiles: project.testFiles, targets: new Set(['desk/src/boot-alvo.mts']), read: project.read, exists: project.exists});
  /* Direto primeiro (dinâmico, 1 salto), depois via main.cjs pelo apelido
     (2 saltos); o host, que só cita o main em tipo, fica fora. */
  assert.deepEqual(map.get('desk/src/boot-alvo.mts'), [
    'desk/tests/dinamico.test.mjs',
    'desk/tests/core.test.mjs',
  ]);
});

/* #750: string cujo conteúdo é código de fixture (o teste do mapeador cita
   os arquivos dos casos em literais) não carrega módulo em runtime. Sem
   isto, este arquivo virava teste de `desk-boot-config.mts` no mapa real —
   aresta fantasma que o sandbox reprovava e que custava tempo de mutante. */
test('string com código de fixture não cria aresta; require de verdade cria (#750)', () => {
  const texto = `const fixture = "const {x}=createRequire(import.meta.url)('../src/alvo.cjs');\\n";\nconst real = require('../src/real.cjs');\n`;
  assert.deepEqual(parseImports(texto), ['../src/real.cjs']);
});

test('teste homônimo vem primeiro e a lista corta no teto por arquivo', () => {
  const tests = Array.from({length: 12}, (_, index) => `desk/tests/t${String(index).padStart(2, '0')}.test.mjs`);
  tests.push('desk/tests/a.test.mjs');
  const picked = pickTests(A, tests);
  assert.equal(picked.length, 8);
  assert.equal(picked[0], 'desk/tests/a.test.mjs');
});

test('acima do orçamento a amostra distribui as linhas e diz quais arquivos ficaram de fora', () => {
  const rangesByFile = new Map([
    [A, [{start: 1, end: 10}]],
    [B, [{start: 1, end: 20}]],
    [C, [{start: 1, end: 5}]],
  ]);
  const testMap = new Map([[A, [TEST_A]], [B, [TEST_B]]]);
  const plan = planMutation({files: [A, B, C], rangesByFile, testMap, budgetLines: 15});
  assert.equal(plan.runs.length, 1);
  assert.equal(plan.runs[0].file, B);
  assert.equal(plan.runs[0].changedLines, 20);
  assert.equal(plan.runs[0].sampled, true);
  assert.equal(plan.selectedLines, 15);
  assert.equal(plan.totalLines, 30);
  assert.equal(plan.sampled, true);
  assert.deepEqual(plan.noTest, [C]);
  assert.deepEqual(plan.skipped, [A]);
});

test('abaixo do orçamento todos os arquivos rodam inteiros, sem amostra', () => {
  const rangesByFile = new Map([[A, [{start: 1, end: 10}]], [B, [{start: 1, end: 20}]]]);
  const testMap = new Map([[A, [TEST_A]], [B, [TEST_B]]]);
  const plan = planMutation({files: [A, B], rangesByFile, testMap, budgetLines: 100});
  assert.deepEqual(plan.runs.map((run) => run.file), [B, A]);
  assert.equal(plan.selectedLines, 30);
  assert.equal(plan.sampled, false);
  assert.deepEqual(plan.skipped, []);
});

test('amostra devolve exatamente o limite de linhas, mesmo com faixas separadas', () => {
  const sampled = sampleRanges([{start: 1, end: 5}, {start: 20, end: 24}], 4);
  const count = sampled.reduce((sum, range) => sum + range.end - range.start + 1, 0);
  assert.equal(count, 4);
  assert.ok(sampled[0].start >= 1 && sampled[sampled.length - 1].end <= 24);
  assert.deepEqual(sampleRanges([{start: 1, end: 2}], 5), [{start: 1, end: 2}]);
  assert.deepEqual(sampleRanges([{start: 1, end: 2}], 0), []);
});

function reportFor({plan, runs, errors = [], skippedByTime = [], elapsedMs = 1000}) {
  return {plan, runs, errors, skippedByTime, elapsedMs, budgetMs: 600_000};
}

test('placar conta mortos, sobreviventes e inválidos e lista arquivo:linha', () => {
  const planned = {file: A, ranges: [{start: 5, end: 6}], tests: [TEST_A], testsTotal: 1, changedLines: 2, sampled: false};
  const plan = {
    runs: [planned],
    noTest: [B],
    noLines: [],
    skipped: [C],
    totalLines: 10,
    selectedLines: 8,
    sampled: true,
  };
  const mutants = [
    {file: A, line: 5, column: 3, mutator: 'EqualityOperator', status: 'Killed'},
    {file: A, line: 6, column: 7, mutator: 'ConditionalExpression', status: 'Survived', replacement: 'true'},
    {file: A, line: 6, column: 9, mutator: 'BooleanLiteral', status: 'NoCoverage'},
    {file: A, line: 5, column: 11, mutator: 'ArithmeticOperator', status: 'Timeout'},
    {file: A, line: 6, column: 12, mutator: 'StringLiteral', status: 'CompileError'},
  ];
  const markdown = formatScoreboard(reportFor({
    plan,
    runs: [{...planned, mutants, durationMs: 900}],
    errors: [{file: C, message: 'dry run falhou'}],
  }));
  assert.match(markdown, /^<!-- mutantes-do-diff -->\n### Mutantes do diff/);
  assert.match(markdown, /2 mortos, 2 sobreviventes, 1 inválido/);
  assert.match(markdown, /50% dos válidos/);
  assert.match(markdown, /`desk\/src\/a\.cjs:6`/);
  assert.match(markdown, /sobreviveu \| ConditionalExpression → `true`/);
  assert.match(markdown, /sem cobertura/);
  assert.match(markdown, /Amostra:\*\* 8 de 10 linhas alteradas/);
  assert.match(markdown, /Fora da rodada: `desk\/src\/c\.cjs`/);
  assert.match(markdown, /Sem teste mapeado:\*\* `desk\/src\/b\.cjs`/);
  assert.match(markdown, /dry run falhou/);
});

test('sem sobrevivente o placar ainda mostra o resumo e o teto', () => {
  const planned = {file: A, ranges: [{start: 5, end: 5}], tests: [TEST_A], testsTotal: 1, changedLines: 1, sampled: false};
  const plan = {runs: [planned], noTest: [], noLines: [], skipped: [], totalLines: 1, selectedLines: 1, sampled: false};
  const markdown = formatScoreboard(reportFor({
    plan,
    runs: [{...planned, mutants: [{file: A, line: 5, column: 1, mutator: 'BooleanLiteral', status: 'Killed'}], durationMs: 10}],
  }));
  assert.match(markdown, /1 morto, 0 sobreviventes/);
  assert.match(markdown, /100% dos válidos/);
  assert.doesNotMatch(markdown, /\| Arquivo:linha \|/);
});

test('sem arquivo mutável o check sai como não aplicável', () => {
  const plan = {runs: [], noTest: [], noLines: [], skipped: [], totalLines: 0, selectedLines: 0, sampled: false};
  const markdown = formatScoreboard(reportFor({plan, runs: [], elapsedMs: 0}));
  assert.match(markdown, /NÃO APLICÁVEL/);
  assert.match(markdown, /não altera arquivo de produção/);
});

test('tudo parado pelo tempo não vira NÃO APLICÁVEL: o placar diz o tempo esgotado (#683)', () => {
  const plan = {runs: [], noTest: [], noLines: [], skipped: [], totalLines: 10, selectedLines: 0, sampled: true};
  const markdown = formatScoreboard(reportFor({plan, runs: [], skippedByTime: [A, B], elapsedMs: 600_000}));
  assert.doesNotMatch(markdown, /NÃO APLICÁVEL/);
  assert.match(markdown, /Tempo esgotado: `desk\/src\/a\.cjs`, `desk\/src\/b\.cjs`/);
  assert.match(markdown, /sem mutantes válidos/);
});

test('arquivo sem teste mapeado aparece como não aplicável, não como zero mutantes', () => {
  const plan = {runs: [], noTest: [B], noLines: [], skipped: [], totalLines: 0, selectedLines: 0, sampled: false};
  const markdown = formatScoreboard(reportFor({plan, runs: [], elapsedMs: 0}));
  assert.match(markdown, /NÃO APLICÁVEL/);
  assert.match(markdown, /não têm teste Node mapeado/);
  assert.match(markdown, /não medido/);
  assert.match(markdown, /`desk\/src\/b\.cjs`/);
});

test('placar diz "não medido" com motivo para erro, tempo, sem teste e fora da amostra (#750)', () => {
  const planned = {file: A, ranges: [{start: 5, end: 5}], tests: [TEST_A], testsTotal: 1, changedLines: 1, sampled: false};
  const plan = {runs: [planned], noTest: [B], noLines: [], skipped: [C], totalLines: 10, selectedLines: 5, sampled: true};
  const markdown = formatScoreboard(reportFor({
    plan,
    runs: [{...planned, mutants: [{file: A, line: 5, column: 1, mutator: 'BooleanLiteral', status: 'Killed'}], durationMs: 10}],
    errors: [
      {file: 'desk/src/d.cjs', message: 'Stryker não terminou: spawnSync ETIMEDOUT'},
      {file: 'desk/src/e.cjs', message: 'Stryker saiu com 1: dry run falhou'},
    ],
    skippedByTime: ['desk/src/f.cjs'],
  }));
  assert.match(markdown, /\*\*Não medido:\*\*/);
  assert.match(markdown, /`desk\/src\/b\.cjs` \(sem teste mapeado\)/);
  assert.match(markdown, /`desk\/src\/f\.cjs` \(tempo\)/);
  assert.match(markdown, /`desk\/src\/d\.cjs` \(tempo\)/);
  assert.match(markdown, /`desk\/src\/e\.cjs` \(erro no Stryker\)/);
  assert.match(markdown, /`desk\/src\/c\.cjs` \(fora da amostra\)/);
});

test('judgeMutation roda só o arquivo com teste, nas faixas do diff e com o teste mapeado', () => {
  const {git} = fakeMutantesGit({
    changedFiles: `M\t${A}\nM\t${B}\nM\t${TEST_A}\nM\tdesk/scripts/ignorado.mts\n`,
    head: [A, B],
    diffs: {
      [A]: '@@ -1,0 +5,2 @@\n+x\n+y',
      [B]: '@@ -0,0 +3,1 @@\n+z',
    },
  });
  const project = fakeMutantesProject({files: {
    [A]: 'const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\nconst e = 5;\nconst f = 6;\n',
    [B]: 'const z = 1;\n',
    [TEST_A]: "const {a} = require('../src/a.cjs');\n",
  }});
  const {runner, calls} = fakeMutantesStryker({mutantsByFile: {
    [A]: [{file: A, line: 6, column: 4, mutator: 'EqualityOperator', status: 'Survived', replacement: '==='}],
  }});
  const report = judgeMutation({git, project, runner, budgetLines: 100, budgetMs: 600_000, now: () => 0});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].file, A);
  assert.deepEqual(calls[0].ranges, [{start: 5, end: 6}]);
  assert.deepEqual(calls[0].tests, [TEST_A]);
  assert.deepEqual(report.plan.noTest, [B]);
  const markdown = formatScoreboard(report);
  assert.match(markdown, /`desk\/src\/a\.cjs:6`/);
  assert.match(markdown, /1 sobrevivente/);
});

test('teto de tempo pula os arquivos seguintes e o placar avisa', () => {
  const {git} = fakeMutantesGit({
    changedFiles: `M\t${A}\nM\t${B}\n`,
    head: [A, B],
    diffs: {[A]: '@@ -1,0 +5,2 @@\n+x\n+y', [B]: '@@ -0,0 +3,1 @@\n+z'},
  });
  const project = fakeMutantesProject({files: {
    [A]: 'a\nb\nc\nd\ne\nf\n',
    [B]: 'z\n',
    [TEST_A]: "require('../src/a.cjs');\n",
    [TEST_B]: "require('../src/b.cjs');\n",
  }});
  const {runner, calls} = fakeMutantesStryker({mutantsByFile: {
    [A]: [{file: A, line: 5, column: 1, mutator: 'BooleanLiteral', status: 'Killed'}],
  }});
  let tick = 0;
  const now = () => {
    tick += 6_000;
    return tick;
  };
  const report = judgeMutation({git, project, runner, budgetLines: 100, budgetMs: 12_000, now});
  assert.equal(calls.length, 1);
  assert.deepEqual(report.skippedByTime, [B]);
  const markdown = formatScoreboard(report);
  assert.match(markdown, /Tempo esgotado: `desk\/src\/b\.cjs`/);
});

test('parseArgs aceita os orçamentos e mantém os padrões da #546', () => {
  assert.equal(parseArgs([]).base, '');
  assert.equal(parseArgs(['--base', 'origin/main']).head, 'HEAD');
  const args = parseArgs(['--base', 'origin/main', '--budget-lines', '50', '--budget-minutes', '3', '--output', 'placar.md']);
  assert.equal(args.budgetLines, 50);
  assert.equal(args.budgetMinutes, 3);
  assert.equal(args.output, 'placar.md');
  assert.equal(parseArgs(['--base', 'x', '--budget-lines', '0']).budgetLines, 120);
  assert.equal(parseArgs(['--base', 'x', '--budget-minutes', 'nada']).budgetMinutes, 10);
});

/* O casamento abaixo reproduz a semântica do Stryker (node-glob, estilo
   gitignore): padrão com `/` inicial ou no meio ancora na raiz (o cwd,
   `desk/`); sem `/`, casa qualquer segmento do caminho. É a regra que a
   documentação do `ignorePatterns` promete: "/foo.js matches foo.js but not
   subdir/foo.js". Sem âncora, 'study-data' excluía `src/study-data/` do
   sandbox e o dry run morria com ERR_MODULE_NOT_FOUND (#655). */
function segmentMatchesIgnore(patternSegment, segment) {
  const escaped = patternSegment.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
  return new RegExp(`^${escaped}$`).test(segment);
}

function matchesIgnorePattern(pattern, deskRelativePath) {
  const pathSegments = deskRelativePath.split('/');
  const body = pattern.startsWith('/') ? pattern.slice(1) : pattern;
  const anchored = pattern.startsWith('/') || body.includes('/');
  const patternSegments = body.split('/');
  if (anchored) return patternSegments.every((segment, index) => index < pathSegments.length && segmentMatchesIgnore(segment, pathSegments[index]));
  return pathSegments.some((segment) => segmentMatchesIgnore(body, segment));
}

function generatedIgnorePatterns() {
  /* Namespace + assert em vez de import nomeado: sem o conserto (casca da
     base, reposta pelo portão da #544) o arquivo ainda carrega e a asserção
     falha — vermelho de verdade, não erro de carga. */
  const {configFor} = strykerCasca;
  assert.equal(typeof configFor, 'function', 'configFor devia montar o config do Stryker (#546)');
  return configFor({
    desk: '/repo/desk',
    file: 'desk/src/error-detail.mjs',
    ranges: [{start: 1, end: 1}],
    tests: ['desk/tests/error-detail.test.mjs'],
    report: '/tmp/mutation.json',
  }).ignorePatterns;
}

test('ignorePatterns do Stryker ficam ancorados na raiz de desk/', () => {
  const patterns = generatedIgnorePatterns();
  assert.deepEqual(patterns, ['/.runtime', '/out', '/dist', '/study-data', '/reports', '/coverage', '/*.log']);
  assert.ok(patterns.every((pattern) => pattern.startsWith('/')), `padrão sem âncora em ${patterns.join(', ')}`);
  assert.equal(matchesIgnorePattern('/study-data', 'study-data/aluno.json'), true);
  assert.equal(matchesIgnorePattern('/study-data', 'src/study-data/material-search.cjs'), false);
  assert.equal(matchesIgnorePattern('study-data', 'src/study-data/material-search.cjs'), true);
  assert.equal(matchesIgnorePattern('/out', 'src/out/fake.cjs'), false);
  assert.equal(matchesIgnorePattern('/*.log', 'desk.log'), true);
  assert.equal(matchesIgnorePattern('/*.log', 'src/x.log'), false);
});

test('nenhum arquivo rastreado de desk/src casa os ignorePatterns do config gerado', (t) => {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const tracked = execFileSync('git', ['ls-files', 'desk/src'], {cwd: repo, encoding: 'utf8'})
    .split('\n')
    .filter(Boolean)
    .map((file) => file.replace(/^desk\//, ''));
  /* No sandbox do Stryker não há clone: a árvore copiada não é o repo e o
     ls-files volta vazio (#750). Fora de um clone a checagem não roda,
     como nos testes de zip do agents-md. */
  if (!tracked.length) return t.skip('sem arquivos rastreados: fora de um clone (sandbox do Stryker)');
  const patterns = generatedIgnorePatterns();
  const offenders = tracked.filter((file) => patterns.some((pattern) => matchesIgnorePattern(pattern, file)));
  assert.deepEqual(offenders, []);
});
