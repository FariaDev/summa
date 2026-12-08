import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {classifyFiles, countsAsProof, judgeRegression, nodeTestsOf, parseArgs, restoreProduction, windowTestsOf} from '../scripts/vermelho-sem-conserto.mts';
import {parseDiff} from '../scripts/visual-evidence.mts';
import {fakeRegressionGit, fakeRegressionRunner} from './fixtures/fake-regression-check.mjs';

const SCRIPT = path.join(import.meta.dirname, '..', 'scripts', 'vermelho-sem-conserto.mts');
const diff = (text) => parseDiff(text);

/* Saída no formato de `tests/run-suite.mjs`: uma linha de status por arquivo e
   uma seção com o texto de cada falha. */
function windowOk(names) {
  return [
    ...names.map((name) => `ok    ${name} (12s)`),
    '',
    `==== janelas: ${names.length} ok, 0 com falha, 0 pulados em 12s (2 por vez) ====`,
  ].join('\n');
}

function windowFail(name, text) {
  return [
    `FALHA ${name} (12s)`,
    '',
    `===== ${name} =====`,
    text,
    '',
    '==== janelas: 0 ok, 1 com falha, 0 pulados em 12s (2 por vez) ====',
  ].join('\n');
}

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

test('só roda teste .test.mjs na raiz de desk/tests; .test.mts fica de fora', () => {
  assert.deepEqual(nodeTestsOf([
    'desk/tests/calc.test.mjs',
    'desk/tests/calc.test.mts',
    'desk/tests/calc-ui.mjs',
    'desk/tests/hunt-calc.mjs',
    'desk/tests/fixtures/x.test.mjs',
    'core/proofs/livros.bend',
  ]), ['desk/tests/calc.test.mjs']);
});

test('teste novo conta como prova; alterado só conta se ganhou asserção nova', () => {
  assert.equal(countsAsProof('A', ''), true);
  assert.equal(countsAsProof('M', 'await page.reload();'), false);
  assert.equal(countsAsProof('M', "import assert from 'node:assert/strict';"), false);
  assert.equal(countsAsProof('M', 'assert.equal(soma(2, 2), 4);'), true);
  assert.equal(countsAsProof('M', 'assertLayout(preview, "900x650", {readers: 1});'), true);
  assert.equal(countsAsProof('M', 'await expect(page.locator("#x")).toBeVisible();'), true);
  assert.equal(countsAsProof('M', 'if (!painel) throw new Error("sem painel");'), true);
});

test('seleciona só os testes de janela tocados que o corredor roda', () => {
  const testFiles = [
    'desk/tests/calc-ui.mjs',
    'desk/tests/chat-ui.mjs',
    'desk/tests/hunt-nav.mjs',
    'desk/tests/helpers.mjs',
    'desk/tests/fixtures/calc-ui.mjs',
    'desk/tests/calc-ui.test.mjs',
    'core/proofs/livros.bend',
  ];
  assert.deepEqual(windowTestsOf(testFiles, {ui: ['calc-ui.mjs', 'chat-ui.mjs'], hunts: ['hunt-nav.mjs']}), {
    ui: ['calc-ui.mjs', 'chat-ui.mjs'],
    hunts: ['hunt-nav.mjs'],
  });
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

test('teste que nem carrega sem o módulo novo sai como SÓ CARGA, não como ok', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const {runner} = fakeRegressionRunner({code: 1, output: 'Error [ERR_MODULE_NOT_FOUND]: Cannot find module ../src/novo.mjs\nnot ok 1 - tests/calc.test.mjs'});
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'load-only');
  assert.equal(verdict.ok, true);
  assert.match(verdict.reason, /^SÓ CARGA: nenhum teste rodou sem o conserto/);
  assert.match(verdict.reason, /confira à mão/);
  assert.match(verdict.reason, /nem carregam sem a produção da PR/);
  assert.doesNotMatch(verdict.reason, /VERMELHO SEM O CONSERTO: ok/);
});

test('módulo existente sem o export novo também é SÓ CARGA, não prova o conserto', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const {runner} = fakeRegressionRunner({
    code: 1,
    output: "SyntaxError: The requested module '../scripts/calc.mjs' does not provide an export named 'novo'\n✖ calc.test.mjs (2ms)",
  });
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'load-only');
  assert.equal(verdict.ok, true);
});

test('carga quebrada junto com um teste que rodou e falhou continua sendo vermelho (ok)', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const {runner} = fakeRegressionRunner({
    code: 1,
    output: 'Error [ERR_MODULE_NOT_FOUND]: Cannot find module ../src/novo.mjs\nnot ok 1 - soma',
  });
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'red');
  assert.equal(verdict.ok, true);
  assert.match(verdict.reason, /VERMELHO SEM O CONSERTO: ok/);
});

test('TAP do Windows com barra escapada no nome do arquivo continua sendo SÓ CARGA', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const {runner} = fakeRegressionRunner({
    code: 1,
    output: 'Error [ERR_MODULE_NOT_FOUND]: Cannot find module ..\\src\\novo.mjs\nnot ok 1 - tests\\\\calc.test.mjs',
  });
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'load-only');
  assert.equal(verdict.ok, true);
  assert.match(verdict.reason, /^SÓ CARGA/);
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

test('teste de janela novo que passa sem o conserto reprova o check', () => {
  const {git, calls: gitCalls} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc-ui.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc-ui.mjs'],
  });
  const {runner: node, calls: nodeCalls} = fakeRegressionRunner();
  const {runner: ui, calls: uiCalls} = fakeRegressionRunner({code: 0, output: windowOk(['calc-ui.mjs'])});
  const verdict = judgeRegression({git, runner: node, windowRunner: ui, selection: {ui: ['calc-ui.mjs'], hunts: []}});
  assert.equal(verdict.state, 'green');
  assert.equal(verdict.ok, false);
  assert.deepEqual(verdict.nodeTests, []);
  assert.deepEqual(verdict.windowTests, ['calc-ui.mjs']);
  assert.deepEqual(nodeCalls, []);
  assert.deepEqual(uiCalls, [['calc-ui.mjs']]);
  assert.ok(gitCalls.includes('restaurou desk/src/calc.mjs'));
  assert.match(verdict.reason, /VERMELHO SEM O CONSERTO: reprovado/);
  assert.match(verdict.reason, /não prova o conserto/);
  assert.match(verdict.reason, /Testes de janela: 1 arquivo\(s\) em \d/);
});

test('teste de janela que falha sem o conserto deixa o check vermelho (ok)', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc-ui.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc-ui.mjs'],
  });
  const {runner: ui} = fakeRegressionRunner({code: 1, output: windowFail('calc-ui.mjs', 'Error: expect(received).toBeVisible()')});
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, windowRunner: ui, selection: {ui: ['calc-ui.mjs'], hunts: []}});
  assert.equal(verdict.state, 'red');
  assert.equal(verdict.ok, true);
  assert.match(verdict.reason, /VERMELHO SEM O CONSERTO: ok/);
  assert.match(verdict.reason, /teste\(s\) de janela calc-ui\.mjs falhou\/falharam/);
});

test('teste de janela que nem carrega sem o módulo novo sai como SÓ CARGA', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc-ui.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc-ui.mjs'],
  });
  const {runner: ui} = fakeRegressionRunner({code: 1, output: windowFail('calc-ui.mjs', 'Error [ERR_MODULE_NOT_FOUND]: Cannot find module ../src/novo.mjs')});
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, windowRunner: ui, selection: {ui: ['calc-ui.mjs'], hunts: []}});
  assert.equal(verdict.state, 'load-only');
  assert.equal(verdict.ok, true);
  assert.match(verdict.reason, /^SÓ CARGA/);
  assert.match(verdict.reason, /nem carregam sem a produção da PR/);
});

test('teste de janela alterado só no setup sai como SÓ CARGA, sem rodar', () => {
  const {git, calls: gitCalls} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nM\tdesk/tests/calc-ui.mjs',
    base: ['desk/src/calc.mjs', 'desk/tests/calc-ui.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc-ui.mjs'],
    added: {'desk/tests/calc-ui.mjs': 'await page.reload();'},
  });
  const {runner: ui, calls: uiCalls} = fakeRegressionRunner({code: 0, output: windowOk(['calc-ui.mjs'])});
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, windowRunner: ui, selection: {ui: ['calc-ui.mjs'], hunts: []}});
  assert.equal(verdict.state, 'load-only');
  assert.equal(verdict.ok, true);
  assert.deepEqual(uiCalls, []);
  assert.deepEqual(gitCalls, []);
  assert.match(verdict.reason, /SÓ CARGA/);
  assert.match(verdict.reason, /não ganharam asserção nova/);
});

test('teste de janela alterado com asserção nova roda e reprova se ficar verde', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nM\tdesk/tests/calc-ui.mjs',
    base: ['desk/src/calc.mjs', 'desk/tests/calc-ui.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc-ui.mjs'],
    added: {'desk/tests/calc-ui.mjs': 'assert.equal(await page.locator("#x").count(), 1);'},
  });
  const {runner: ui, calls: uiCalls} = fakeRegressionRunner({code: 0, output: windowOk(['calc-ui.mjs'])});
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, windowRunner: ui, selection: {ui: ['calc-ui.mjs'], hunts: []}});
  assert.equal(verdict.state, 'green');
  assert.equal(verdict.ok, false);
  assert.deepEqual(uiCalls, [['calc-ui.mjs']]);
});

test('teste de hunt tocado roda no corredor de hunts, não no de janelas', () => {
  const {git} = fakeRegressionGit({diff: 'A\tdesk/tests/hunt-nav.mjs', head: ['desk/tests/hunt-nav.mjs']});
  const {runner: ui, calls: uiCalls} = fakeRegressionRunner({code: 0});
  const {runner: hunts, calls: huntCalls} = fakeRegressionRunner({code: 0, output: windowOk(['hunt-nav.mjs'])});
  const verdict = judgeRegression({
    git,
    runner: fakeRegressionRunner().runner,
    windowRunner: ui,
    huntRunner: hunts,
    selection: {ui: [], hunts: ['hunt-nav.mjs']},
  });
  assert.equal(verdict.state, 'green');
  assert.deepEqual(verdict.windowTests, ['hunt-nav.mjs']);
  assert.deepEqual(uiCalls, []);
  assert.deepEqual(huntCalls, [['hunt-nav.mjs']]);
});

test('limita os testes de janela e registra a duração no resumo', () => {
  const files = ['a-ui.mjs', 'b-ui.mjs', 'c-ui.mjs'];
  const {git} = fakeRegressionGit({
    diff: files.map((name) => `A\tdesk/tests/${name}`).join('\n'),
    head: files.map((name) => `desk/tests/${name}`),
  });
  let received = [];
  const ui = (names) => {
    received = [...names];
    return {code: 0, output: windowOk(names)};
  };
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, windowRunner: ui, selection: {ui: files, hunts: []}, maxWindowTests: 2});
  assert.deepEqual(received, ['a-ui.mjs', 'b-ui.mjs']);
  assert.deepEqual(verdict.windowTests, ['a-ui.mjs', 'b-ui.mjs']);
  assert.deepEqual(verdict.windowDropped, ['c-ui.mjs']);
  assert.equal(verdict.state, 'green');
  assert.match(verdict.reason, /Testes de janela: 2 arquivo\(s\) em \d/);
  assert.match(verdict.reason, /Limite de 2 testes de janela: ficaram de fora c-ui\.mjs/);
});

test('PR que só toca .test.mts sai como SÓ CARGA porque nenhum corredor o executa', () => {
  const {git} = fakeRegressionGit({diff: 'A\tdesk/tests/calc.test.mts', head: ['desk/tests/calc.test.mts']});
  const {runner, calls} = fakeRegressionRunner({code: 0});
  const verdict = judgeRegression({git, runner, selection: {ui: [], hunts: []}});
  assert.equal(verdict.state, 'load-only');
  assert.equal(verdict.ok, true);
  assert.equal(calls.length, 0);
  assert.match(verdict.reason, /^SÓ CARGA/);
  assert.match(verdict.reason, /desk\/tests\/calc\.test\.mts/);
  assert.doesNotMatch(verdict.reason, /NÃO APLICÁVEL/);
});

test('PR sem teste é NÃO APLICÁVEL; PR que só remove teste é SÓ CARGA', () => {
  const semTeste = judgeRegression({
    git: fakeRegressionGit({diff: 'M\tdesk/src/calc.mjs', head: ['desk/src/calc.mjs']}).git,
    runner: fakeRegressionRunner().runner,
  });
  assert.equal(semTeste.state, 'not-applicable');
  assert.equal(semTeste.ok, true);
  assert.match(semTeste.reason, /não cria nem altera arquivo de teste/);
  const removeu = judgeRegression({
    git: fakeRegressionGit({diff: 'D\tdesk/tests/velho.test.mjs', base: ['desk/tests/velho.test.mjs'], head: []}).git,
    runner: fakeRegressionRunner({code: 0}).runner,
  });
  assert.equal(removeu.state, 'load-only');
  assert.equal(removeu.ok, true);
  assert.match(removeu.reason, /^SÓ CARGA/);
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
  const result = spawnSync(process.execPath, [SCRIPT, '--repo', dir, '--base', base], {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  return {code: result.status, stdout, stderr, output: `${stdout}${stderr}`};
}

function testSoma(importPath = '../src/calc.mjs') {
  return [
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    `import {soma} from '${importPath}';`,
    "test('soma', () => assert.equal(soma(2, 2), 4));",
    '',
  ].join('\n');
}

test('repo git temporário: teste que falha sem o conserto deixa o check vermelho', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a - b;\n');
    const base = commit(dir, 'base com bug');
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a + b;\n');
    write(dir, 'desk/tests/calc.test.mjs', testSoma());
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

test('repo git temporário: teste alterado só no setup não reprova o check', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a - b;\n');
    write(dir, 'desk/tests/calc.test.mjs', testSoma());
    const base = commit(dir, 'base');
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a + b;\n');
    write(dir, 'desk/tests/calc.test.mjs', `${testSoma()}// setup novo\n`);
    commit(dir, 'só mexe no setup do teste');
    const result = runCheck(dir, base);
    assert.equal(result.code, 0, result.stdout.slice(0, 4000));
    assert.match(result.output, /SÓ CARGA/);
    assert.match(result.output, /não ganharam asserção nova/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('repo git temporário: teste de janela novo chama o corredor com o nome exato', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/marca.mjs', 'export const marca = 1;\n');
    write(dir, 'desk/tests/run-ui.mjs', [
      "import fs from 'node:fs';",
      "fs.writeFileSync(new URL('./args.json', import.meta.url), JSON.stringify(process.argv.slice(2)));",
      "console.log('ok    about-ui.mjs (0s)');",
      "console.log('');",
      "console.log('==== janelas: 1 ok, 0 com falha, 0 pulados em 0s (2 por vez) ====');",
      '',
    ].join('\n'));
    const base = commit(dir, 'base');
    write(dir, 'desk/src/marca.mjs', 'export const marca = 2;\n');
    write(dir, 'desk/tests/about-ui.mjs', '// teste de janela novo\n');
    commit(dir, 'teste de janela que passa sem o conserto');
    const result = runCheck(dir, base);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /VERMELHO SEM O CONSERTO: reprovado/);
    assert.match(result.output, /about-ui\.mjs/);
    const args = JSON.parse(fs.readFileSync(path.join(dir, 'desk/tests/args.json'), 'utf8'));
    assert.deepEqual(args, ['--files', 'about-ui.mjs', '--jobs', '2', '--timeout', '300']);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('repo git temporário: rename puro de teste não conta como prova (SÓ CARGA)', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a - b;\n');
    write(dir, 'desk/tests/calc.test.mjs', testSoma());
    const base = commit(dir, 'base');
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a + b;\n');
    git(dir, ['mv', 'desk/tests/calc.test.mjs', 'desk/tests/soma.test.mjs']);
    commit(dir, 'conserta e renomeia o teste');
    const result = runCheck(dir, base);
    assert.equal(result.code, 0, result.stdout.slice(0, 4000));
    assert.match(result.output, /SÓ CARGA/);
    assert.doesNotMatch(result.output, /VERMELHO SEM O CONSERTO: ok/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('repo git temporário: rename com edição restaura o caminho antigo e remove o novo', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a - b;\n');
    write(dir, 'desk/src/legado.mjs', 'export const legado = 1;\n');
    const base = commit(dir, 'base');
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a + b;\n');
    git(dir, ['mv', 'desk/src/legado.mjs', 'desk/src/legado-2.mjs']);
    fs.appendFileSync(path.join(dir, 'desk/src/legado-2.mjs'), 'export const extra = 2;\n');
    write(dir, 'desk/tests/calc.test.mjs', testSoma());
    commit(dir, 'conserta e renomeia com edição');
    const result = runCheck(dir, base);
    assert.equal(result.code, 0, result.stdout.slice(0, 4000));
    assert.match(result.output, /VERMELHO SEM O CONSERTO: ok/);
    assert.equal(fs.existsSync(path.join(dir, 'desk/src/legado.mjs')), true);
    assert.equal(fs.existsSync(path.join(dir, 'desk/src/legado-2.mjs')), false);
    assert.doesNotMatch(result.stderr, /fatal:|exists on disk|Not a valid object name/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('repo git temporário: produção apagada volta da base', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a - b;\n');
    write(dir, 'desk/src/obsoleto.mjs', 'export const obsoleto = 1;\n');
    const base = commit(dir, 'base');
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a + b;\n');
    fs.rmSync(path.join(dir, 'desk/src/obsoleto.mjs'));
    write(dir, 'desk/tests/calc.test.mjs', testSoma());
    commit(dir, 'conserta e apaga o obsoleto');
    const result = runCheck(dir, base);
    assert.equal(result.code, 0, result.stdout.slice(0, 4000));
    assert.match(result.output, /VERMELHO SEM O CONSERTO: ok/);
    assert.equal(fs.existsSync(path.join(dir, 'desk/src/obsoleto.mjs')), true);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('repo git temporário: arquivo em desk/src/generated é produção e volta da base', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/generated/package.json', '{"type": "module"}\n');
    write(dir, 'desk/src/generated/calc.core.js', 'export const soma = (a, b) => a - b;\n');
    const base = commit(dir, 'base gerada');
    write(dir, 'desk/src/generated/calc.core.js', 'export const soma = (a, b) => a + b;\n');
    write(dir, 'desk/tests/calc.test.mjs', testSoma('../src/generated/calc.core.js'));
    commit(dir, 'gera o conserto');
    const result = runCheck(dir, base);
    assert.equal(result.code, 0, result.stdout.slice(0, 4000));
    assert.match(result.output, /VERMELHO SEM O CONSERTO: ok/);
    assert.equal(
      fs.readFileSync(path.join(dir, 'desk/src/generated/calc.core.js'), 'utf8').replace(/\r\n/g, '\n'),
      'export const soma = (a, b) => a - b;\n',
    );
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('repo git temporário: módulo novo ausente sai como SÓ CARGA e a sonda não polui o stderr', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a - b;\n');
    const base = commit(dir, 'base');
    write(dir, 'desk/src/novo.mjs', 'export const soma = (a, b) => a + b;\n');
    write(dir, 'desk/tests/calc.test.mjs', testSoma('../src/novo.mjs'));
    commit(dir, 'módulo novo com o conserto');
    const result = runCheck(dir, base);
    assert.equal(result.code, 0, result.stdout.slice(0, 4000));
    assert.match(result.output, /SÓ CARGA: nenhum teste rodou sem o conserto/);
    assert.doesNotMatch(result.output, /VERMELHO SEM O CONSERTO: ok/);
    assert.doesNotMatch(result.stderr, /fatal:|exists on disk|Not a valid object name/);
    assert.equal(fs.existsSync(path.join(dir, 'desk/src/novo.mjs')), false);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('repo git temporário: saída de 2 MB não estoura o buffer do runner', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a - b;\n');
    const base = commit(dir, 'base');
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a + b;\n');
    write(dir, 'desk/tests/barulho.test.mjs', [
      "import test from 'node:test';",
      "import assert from 'node:assert/strict';",
      "test('barulho', () => {",
      "  process.stdout.write('x'.repeat(2 * 1024 * 1024) + '\\n');",
      "  assert.equal(1, 2);",
      "});",
      '',
    ].join('\n'));
    commit(dir, 'conserta com saída grande');
    const result = runCheck(dir, base);
    assert.equal(result.code, 0, result.stdout.slice(0, 2000));
    assert.match(result.stdout.slice(-4000), /VERMELHO SEM O CONSERTO: ok/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
