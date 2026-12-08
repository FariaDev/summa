import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {classifyFiles, judgeRegression, nodeTestsOf, parseArgs, restoreProduction} from '../scripts/vermelho-sem-conserto.mts';
import {parseDiff} from '../scripts/visual-evidence.mts';
import {fakeRegressionGit, fakeRegressionRunner} from './fixtures/fake-regression-check.mjs';

const SCRIPT = path.join(import.meta.dirname, '..', 'scripts', 'vermelho-sem-conserto.mts');
const diff = (text) => parseDiff(text);

test('separa teste (desk/tests, core/laws, core/proofs) de produção', () => {
  const {testFiles, productionFiles} = classifyFiles(diff([
    'M\tdesk/src/calc.mjs',
    'A\tdesk/tests/calc.test.mjs',
    'M\tcore/laws/livros.bend',
    'M\tcore/proofs/livros.bend',
    'M\tdesk/tests/fixtures/acervo.mjs',
  ].join('\n')));
  assert.deepEqual(testFiles, [
    'core/laws/livros.bend',
    'core/proofs/livros.bend',
    'desk/tests/calc.test.mjs',
    'desk/tests/fixtures/acervo.mjs',
  ]);
  assert.deepEqual(productionFiles, ['desk/src/calc.mjs']);
});

test('só roda teste .test.mjs/.test.mts na raiz de desk/tests', () => {
  assert.deepEqual(nodeTestsOf([
    'desk/tests/calc.test.mjs',
    'desk/tests/calc.test.mts',
    'desk/tests/calc-ui.mjs',
    'desk/tests/hunt-calc.mjs',
    'desk/tests/fixtures/x.test.mjs',
    'core/proofs/livros.bend',
  ]), ['desk/tests/calc.test.mjs', 'desk/tests/calc.test.mts']);
});

test('restaura produção que existe na base e remove a que só existe na PR', () => {
  const {git, calls} = fakeRegressionGit({base: ['desk/src/velho.mjs'], head: ['desk/src/novo.mjs']});
  const actions = restoreProduction(['desk/src/novo.mjs', 'desk/src/velho.mjs'], git);
  assert.deepEqual(actions, ['removeu desk/src/novo.mjs', 'restaurou desk/src/velho.mjs']);
  assert.deepEqual(calls, actions);
});

test('teste que falha sem a produção da PR deixa o check vermelho (ok)', () => {
  const {git, calls: gitCalls} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const {runner, calls: runnerCalls} = fakeRegressionRunner({code: 1, output: 'not ok 1 - soma'});
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'red');
  assert.equal(verdict.ok, true);
  assert.deepEqual(verdict.nodeTests, ['desk/tests/calc.test.mjs']);
  assert.deepEqual(runnerCalls, [['desk/tests/calc.test.mjs']]);
  assert.ok(gitCalls.includes('restaurou desk/src/calc.mjs'));
  assert.match(verdict.reason, /VERMELHO SEM O CONSERTO: ok/);
  assert.match(verdict.reason, /falhou\/falharam \(exit 1\)/);
});

test('teste que nem carrega sem o módulo novo conta como vermelho e diz a causa', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const {runner} = fakeRegressionRunner({code: 1, output: 'Error [ERR_MODULE_NOT_FOUND]: Cannot find module ../src/novo.mjs'});
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'red');
  assert.equal(verdict.ok, true);
  assert.match(verdict.reason, /nem carrega sem o módulo novo/);
  assert.match(verdict.reason, /conta como vermelho/);
});

test('teste que continua verde sem o conserto reprova o check', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const {runner} = fakeRegressionRunner({code: 0, output: 'ok 1 - soma'});
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'green');
  assert.equal(verdict.ok, false);
  assert.match(verdict.reason, /VERMELHO SEM O CONSERTO: reprovado/);
  assert.match(verdict.reason, /continuou\/continuaram verde/);
  assert.match(verdict.reason, /não prova o conserto/);
  assert.ok(verdict.productionActions.includes('restaurou desk/src/calc.mjs'));
});

test('PR só com teste de janela sai como NÃO APLICÁVEL, sem restaurar nem rodar', () => {
  const {git, calls: gitCalls} = fakeRegressionGit({diff: 'A\tdesk/tests/calc-ui.mjs', head: ['desk/tests/calc-ui.mjs']});
  const {runner, calls: runnerCalls} = fakeRegressionRunner({code: 0});
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'not-applicable');
  assert.equal(verdict.ok, true);
  assert.equal(gitCalls.length, 0);
  assert.equal(runnerCalls.length, 0);
  assert.match(verdict.reason, /NÃO APLICÁVEL/);
  assert.match(verdict.reason, /npm run ui/);
  assert.match(verdict.reason, /node --test/);
  assert.match(verdict.reason, /não vale como verde/);
});

test('PR sem teste e PR que só remove teste também saem como NÃO APLICÁVEL', () => {
  const semTeste = judgeRegression({
    git: fakeRegressionGit({diff: 'M\tdesk/src/calc.mjs', head: ['desk/src/calc.mjs']}).git,
    runner: fakeRegressionRunner().runner,
  });
  assert.equal(semTeste.state, 'not-applicable');
  assert.match(semTeste.reason, /não cria nem altera arquivo de teste/);
  const removeu = judgeRegression({
    git: fakeRegressionGit({diff: 'D\tdesk/tests/velho.test.mjs', base: ['desk/tests/velho.test.mjs'], head: []}).git,
    runner: fakeRegressionRunner({code: 0}).runner,
  });
  assert.equal(removeu.state, 'not-applicable');
  assert.match(removeu.reason, /só remove teste/);
});

test('parseArgs exige --base e assume HEAD e a raiz do script', () => {
  assert.deepEqual(parseArgs(['--base', 'abc']), {
    base: 'abc',
    head: 'HEAD',
    repo: path.resolve(import.meta.dirname, '..', '..'),
  });
  assert.equal(parseArgs([]).base, '');
  assert.equal(parseArgs(['--base', 'abc', '--head', 'def', '--repo', os.tmpdir()]).repo, path.resolve(os.tmpdir()));
});

function git(dir, args) {
  return execFileSync('git', args, {cwd: dir, encoding: 'utf8'}).trim();
}

function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vermelho-sem-conserto-'));
  git(dir, ['init', '-q']);
  git(dir, ['config', 'user.email', 'ci@example.test']);
  git(dir, ['config', 'user.name', 'CI']);
  return dir;
}

function write(dir, rel, text) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), {recursive: true});
  fs.writeFileSync(path.join(dir, rel), text);
}

function commit(dir, message) {
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-qm', message]);
  return git(dir, ['rev-parse', 'HEAD']);
}

function runCheck(dir, base) {
  try {
    const output = execFileSync(process.execPath, [SCRIPT, '--repo', dir, '--base', base], {cwd: dir, encoding: 'utf8'});
    return {code: 0, output};
  } catch (error) {
    return {code: error.status, output: `${error.stdout || ''}${error.stderr || ''}`};
  }
}

test('repo git temporário: teste que falha sem o conserto deixa o check vermelho', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a - b;\n');
    const base = commit(dir, 'base com bug');
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a + b;\n');
    write(dir, 'desk/tests/calc.test.mjs', [
      "import test from 'node:test';",
      "import assert from 'node:assert/strict';",
      "import {soma} from '../src/calc.mjs';",
      "test('soma', () => assert.equal(soma(2, 2), 4));",
      '',
    ].join('\n'));
    const head = commit(dir, 'conserta a soma');
    const result = runCheck(dir, base);
    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /VERMELHO SEM O CONSERTO: ok/);
    assert.equal(git(dir, ['show', `${head}:desk/src/calc.mjs`]).replace(/\r\n/g, '\n'), 'export const soma = (a, b) => a + b;');
    assert.equal(
      fs.readFileSync(path.join(dir, 'desk/src/calc.mjs'), 'utf8').replace(/\r\n/g, '\n'),
      'export const soma = (a, b) => a - b;\n',
    );
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('repo git temporário: teste que passa sem o conserto reprova o check', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/marca.mjs', 'export const marca = 1;\n');
    const base = commit(dir, 'base');
    write(dir, 'desk/src/marca.mjs', 'export const marca = 1;\nexport const extra = () => 2;\n');
    write(dir, 'desk/tests/marca.test.mjs', [
      "import test from 'node:test';",
      "import assert from 'node:assert/strict';",
      "import {marca} from '../src/marca.mjs';",
      "test('marca não muda', () => assert.equal(marca, 1));",
      '',
    ].join('\n'));
    commit(dir, 'mexe na produção sem teste que prove');
    const result = runCheck(dir, base);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /VERMELHO SEM O CONSERTO: reprovado/);
    assert.match(result.output, /não prova o conserto/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
