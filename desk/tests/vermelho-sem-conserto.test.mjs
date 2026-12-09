import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {classifyFiles, countsAsProof, hasEmergencyReason, judgeRegression, nodeTestsOf, parseArgs, restoreHeadProduction, restoreProduction, windowTestsOf} from '../scripts/vermelho-sem-conserto.mts';
import {analyzeWindowOutput, windowState} from '../scripts/vermelho-sem-conserto-janela.mts';
import {classifyProofRun} from '../scripts/vermelho-sem-conserto-provas.mts';
import {parseDiff} from '../scripts/visual-evidence.mts';
import {formatStatusLine} from './run-suite.mjs';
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
    'M\tcore/PROOF.bend',
    'M\tdesk/tests/fixtures/acervo.mjs',
  ].join('\n')));
  /* `core/PROOF.bend` é fiação das provas, não produção: restaurá-lo da base
     apagaria a prova nova da rodada (#682). */
  assert.deepEqual(testFiles, [
    'core/PROOF.bend',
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

test('devolve a produção ao head para a confirmação dos dois lados (#678)', () => {
  const {git, calls} = fakeRegressionGit({base: ['desk/src/velho.mjs'], head: ['desk/src/novo.mjs']});
  const actions = restoreHeadProduction(['desk/src/novo.mjs', 'desk/src/velho.mjs'], git);
  assert.deepEqual(actions, ['restaurou do head desk/src/novo.mjs', 'removeu desk/src/velho.mjs']);
  assert.deepEqual(calls, actions);
});

test('classifica a saída do portão de provas pelos textos reais do bend (#682)', () => {
  assert.equal(classifyProofRun(1, 'SOME PROOFS FAIL\nError:', 1).red, true);
  assert.equal(classifyProofRun(0, 'ALL PROOFS CHECK', 1).green, true);
  assert.equal(classifyProofRun(0, 'All terms check.', 1).green, true);
  /* Bend ausente sai 0 com "provas ignoradas": nunca verde. */
  const ignorado = classifyProofRun(0, 'bend não encontrado; provas ignoradas (instale: https://bend-lang.com)', 1);
  assert.equal(ignorado.loadOnly, true);
  assert.equal(ignorado.green, false);
  /* Módulo importado que só existe na PR: carga na base, não lei caída. */
  const semModulo = classifyProofRun(1, 'SOME PROOFS FAIL\n- message  : no such file: /repo/core/mod.bend', 1);
  assert.equal(semModulo.loadOnly, true);
  assert.equal(semModulo.red, false);
  /* Exit 0 sem o marcador de fechamento não é verde (F2 da revisão #697):
     saída que não diz que as provas fecharam é só carga. */
  const semMarcador = classifyProofRun(0, 'bend rodou e calou', 1);
  assert.equal(semMarcador.loadOnly, true);
  assert.equal(semMarcador.green, false);
});

const CORE_DIFF = 'M\tcore/calc.bend\nA\tcore/laws/calc.bend\nA\tcore/proofs/calc.bend\nM\tcore/PROOF.bend';
const CORE_PROOF_FILES = ['core/PROOF.bend', 'core/laws/calc.bend', 'core/proofs/calc.bend'];

function coreGit() {
  return fakeRegressionGit({
    diff: CORE_DIFF,
    base: ['core/calc.bend', 'core/PROOF.bend'],
    head: ['core/calc.bend', 'core/PROOF.bend', 'core/laws/calc.bend', 'core/proofs/calc.bend'],
  });
}

test('PR só de núcleo: prova que cai na base e fecha na PR deixa o check vermelho (#682)', () => {
  const {git, calls: gitCalls} = coreGit();
  const {runner: node, calls: nodeCalls} = fakeRegressionRunner();
  const {runner: proof, calls: proofCalls} = fakeRegressionRunner({results: [
    {code: 1, output: 'SOME PROOFS FAIL\nError:\n- expected : 0\n- observed : 4'},
    {code: 0, output: 'ALL PROOFS CHECK'},
  ]});
  const verdict = judgeRegression({git, runner: node, proofRunner: proof});
  assert.equal(verdict.state, 'red');
  assert.equal(verdict.ok, true);
  assert.deepEqual(verdict.proofFiles, CORE_PROOF_FILES);
  assert.deepEqual(proofCalls, [CORE_PROOF_FILES, CORE_PROOF_FILES]);
  assert.deepEqual(nodeCalls, []);
  assert.ok(gitCalls.includes('restaurou core/calc.bend'));
  assert.ok(gitCalls.includes('restaurou do head core/calc.bend'));
  assert.match(verdict.reason, /as provas .*core\/laws\/calc\.bend.*falharam/);
  assert.match(verdict.reason, /Com a produção da PR, .*passou/);
  assert.match(verdict.reason, /Provas do núcleo: 3 arquivo\(s\) em \d/);
});

test('PR só de núcleo: lei que já valia na base reprova o check (#682)', () => {
  const {git} = coreGit();
  const {runner: proof, calls: proofCalls} = fakeRegressionRunner({code: 0, output: 'ALL PROOFS CHECK'});
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, proofRunner: proof});
  assert.equal(verdict.state, 'green');
  assert.equal(verdict.ok, false);
  assert.deepEqual(proofCalls, [CORE_PROOF_FILES]);
  assert.match(verdict.reason, /VERMELHO SEM O CONSERTO: reprovado/);
  assert.match(verdict.reason, /core\/laws\/calc\.bend.*verde/);
});

test('PR só de núcleo sem bend sai como SÓ CARGA, nunca verde calado (#682)', () => {
  const {git} = coreGit();
  const {runner: proof} = fakeRegressionRunner({code: 0, output: 'bend não encontrado; provas ignoradas (instale: https://bend-lang.com)'});
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, proofRunner: proof});
  assert.equal(verdict.state, 'load-only');
  assert.equal(verdict.ok, true);
  assert.match(verdict.reason, /^SÓ CARGA/);
  assert.match(verdict.reason, /provas do núcleo .* não rodaram sem a produção da PR/);
});

test('PR só de núcleo: exit 0 sem ALL PROOFS CHECK é SÓ CARGA, não verde (F2)', () => {
  const {git} = coreGit();
  const {runner: proof} = fakeRegressionRunner({code: 0, output: 'bend rodou e calou'});
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, proofRunner: proof});
  assert.equal(verdict.state, 'load-only');
  assert.equal(verdict.ok, true);
  assert.match(verdict.reason, /^SÓ CARGA/);
  assert.doesNotMatch(verdict.reason, /continuou\/continuaram verde/);
});

test('linha de motivo da saída de emergência no corpo da PR (#682)', () => {
  assert.equal(hasEmergencyReason('Motivo sem-teste-vermelho: tela sem corredor'), true);
  assert.equal(hasEmergencyReason('texto\n- Motivo sem-teste-vermelho: porque sim\n'), true);
  assert.equal(hasEmergencyReason('> MOTIVO SEM-TESTE-VERMELHO: x'), true);
  assert.equal(hasEmergencyReason('sem motivo nenhum'), false);
  assert.equal(hasEmergencyReason('Motivo sem-teste-vermelho:'), false);
  assert.equal(hasEmergencyReason('falar do motivo sem-teste-vermelho no meio da frase'), false);
});

test('CLI confere o motivo da saída de emergência pelo corpo da PR (#682)', () => {
  const run = (body) => spawnSync(process.execPath, [SCRIPT, '--check-emergency-reason'], {
    encoding: 'utf8',
    env: {...process.env, PR_BODY: body},
  });
  const comMotivo = run('Motivo sem-teste-vermelho: a tela não tem teste automatizado');
  assert.equal(comMotivo.status, 0, `${comMotivo.stdout || ''}${comMotivo.stderr || ''}`);
  assert.match(comMotivo.stdout, /saída de emergência/);
  const semMotivo = run('corpo sem a linha');
  assert.equal(semMotivo.status, 1, `${semMotivo.stdout || ''}${semMotivo.stderr || ''}`);
  assert.match(semMotivo.stderr, /sem motivo no corpo da PR/);
});

test('teste que falha sem a produção da PR deixa o check vermelho (ok)', () => {
  const {git, calls: gitCalls} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const {runner, calls: runnerCalls} = fakeRegressionRunner({results: [
    {code: 1, output: 'not ok 1 - soma'},
    {code: 0, output: 'ok 1 - soma'},
  ]});
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'red');
  assert.equal(verdict.ok, true);
  assert.deepEqual(verdict.nodeTests, ['desk/tests/calc.test.mjs']);
  /* Os dois lados (#678): falha com a produção da base e passa com a da PR. */
  assert.deepEqual(runnerCalls, [['desk/tests/calc.test.mjs'], ['desk/tests/calc.test.mjs']]);
  assert.ok(gitCalls.includes('restaurou desk/src/calc.mjs'));
  assert.ok(gitCalls.includes('restaurou do head desk/src/calc.mjs'));
  assert.match(verdict.reason, /VERMELHO SEM O CONSERTO: ok/);
  assert.match(verdict.reason, /falhou\/falharam \(exit 1\)/);
  assert.match(verdict.reason, /Com a produção da PR, .*calc\.test\.mjs.*passou/);
});

test('teste que falha também com a produção da PR não conta como prova (#678)', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  /* Lote na base, lote no head, arquivo na base, arquivo no head (F3). */
  const {runner, calls: runnerCalls} = fakeRegressionRunner({results: [
    {code: 1, output: 'not ok 1 - soma'},
    {code: 1, output: 'not ok 1 - soma'},
    {code: 1, output: 'not ok 1 - soma'},
    {code: 1, output: 'not ok 1 - soma'},
  ]});
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'fails-on-head');
  assert.equal(verdict.ok, false);
  assert.deepEqual(runnerCalls, [
    ['desk/tests/calc.test.mjs'],
    ['desk/tests/calc.test.mjs'],
    ['desk/tests/calc.test.mjs'],
    ['desk/tests/calc.test.mjs'],
  ]);
  assert.match(verdict.reason, /VERMELHO SEM O CONSERTO: reprovado/);
  assert.match(verdict.reason, /falhou\/falharam também com a produção da PR/);
  assert.match(verdict.reason, /não prova o conserto/);
  assert.doesNotMatch(verdict.reason, /VERMELHO SEM O CONSERTO: ok\./);
});

test('Node confirma arquivo a arquivo: um que prova basta, o que falha dos dois lados não derruba (F3)', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/x.test.mjs\nA\tdesk/tests/y.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/x.test.mjs', 'desk/tests/y.test.mjs'],
  });
  /* Ordem: lote base, lote head, x na base, y na base, x no head, y no head.
     x falha na base e passa no head (prova); y falha dos dois lados. */
  const {runner, calls: runnerCalls} = fakeRegressionRunner({results: [
    {code: 1, output: 'not ok 1 - x\nnot ok 2 - y'},
    {code: 1, output: 'not ok 1 - y'},
    {code: 1, output: 'not ok 1 - x'},
    {code: 1, output: 'not ok 1 - y'},
    {code: 0, output: 'ok 1 - x'},
    {code: 1, output: 'not ok 1 - y'},
  ]});
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'red');
  assert.equal(verdict.ok, true);
  assert.deepEqual(runnerCalls, [
    ['desk/tests/x.test.mjs', 'desk/tests/y.test.mjs'],
    ['desk/tests/x.test.mjs', 'desk/tests/y.test.mjs'],
    ['desk/tests/x.test.mjs'],
    ['desk/tests/y.test.mjs'],
    ['desk/tests/x.test.mjs'],
    ['desk/tests/y.test.mjs'],
  ]);
  assert.match(verdict.reason, /Com a produção da PR, desk\/tests\/x\.test\.mjs passou/);
  assert.doesNotMatch(verdict.reason, /Com a produção da PR, .*y\.test\.mjs.*passou/);
});

test('Node arquivo a arquivo sem nenhum que passe no head reprova com a lista dos dois lados (F3)', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/x.test.mjs\nA\tdesk/tests/y.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/x.test.mjs', 'desk/tests/y.test.mjs'],
  });
  const {runner} = fakeRegressionRunner({results: [
    {code: 1, output: 'not ok 1 - x\nnot ok 2 - y'},
    {code: 1, output: 'not ok 1 - x\nnot ok 2 - y'},
    {code: 1, output: 'not ok 1 - x'},
    {code: 1, output: 'not ok 1 - y'},
    {code: 1, output: 'not ok 1 - x'},
    {code: 1, output: 'not ok 1 - y'},
  ]});
  const verdict = judgeRegression({git, runner});
  assert.equal(verdict.state, 'fails-on-head');
  assert.equal(verdict.ok, false);
  assert.match(verdict.reason, /desk\/tests\/x\.test\.mjs, desk\/tests\/y\.test\.mjs falhou\/falharam também com a produção da PR/);
});

test('árvore volta ao head também nos caminhos verde e só carga (F1)', () => {
  const verde = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const verdictVerde = judgeRegression({git: verde.git, runner: fakeRegressionRunner({code: 0, output: 'ok 1 - soma'}).runner});
  assert.equal(verdictVerde.state, 'green');
  assert.ok(verde.calls.includes('restaurou do head desk/src/calc.mjs'), verde.calls.join('; '));

  const carga = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const verdictCarga = judgeRegression({
    git: carga.git,
    runner: fakeRegressionRunner({code: 1, output: 'Error [ERR_MODULE_NOT_FOUND]: Cannot find module ../src/novo.mjs\nnot ok 1 - tests/calc.test.mjs'}).runner,
  });
  assert.equal(verdictCarga.state, 'load-only');
  assert.ok(carga.calls.includes('restaurou do head desk/src/calc.mjs'), carga.calls.join('; '));
});

test('exceção na rodada devolve a produção ao head e propaga (F1)', () => {
  const {git, calls: gitCalls} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  const {runner} = fakeRegressionRunner({error: new Error('runner explodiu')});
  assert.throws(() => judgeRegression({git, runner}), /runner explodiu/);
  assert.ok(gitCalls.includes('restaurou do head desk/src/calc.mjs'), gitCalls.join('; '));
});

test('restore do head que lança vira erro claro para sair com exit 2 (F1)', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc.test.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc.test.mjs'],
  });
  git.restoreFromHead = () => {
    throw new Error('checkout do head falhou no apply');
  };
  const {runner} = fakeRegressionRunner({code: 0, output: 'ok 1 - soma'});
  assert.throws(
    () => judgeRegression({git, runner}),
    /não consegui devolver a produção da PR à árvore \(restore do head\): checkout do head falhou no apply/,
  );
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
  const {runner} = fakeRegressionRunner({results: [
    {code: 1, output: 'Error [ERR_MODULE_NOT_FOUND]: Cannot find module ../src/novo.mjs\nnot ok 1 - soma'},
    {code: 0, output: 'ok 1 - soma'},
  ]});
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
  const {runner: ui, calls: uiCalls} = fakeRegressionRunner({results: [
    {code: 1, output: windowFail('calc-ui.mjs', 'Error: expect(received).toBeVisible()')},
    {code: 0, output: windowOk(['calc-ui.mjs'])},
  ]});
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, windowRunner: ui, selection: {ui: ['calc-ui.mjs'], hunts: []}});
  assert.equal(verdict.state, 'red');
  assert.equal(verdict.ok, true);
  assert.deepEqual(uiCalls, [['calc-ui.mjs'], ['calc-ui.mjs']]);
  assert.match(verdict.reason, /VERMELHO SEM O CONSERTO: ok/);
  assert.match(verdict.reason, /teste\(s\) de janela calc-ui\.mjs falhou\/falharam/);
  assert.match(verdict.reason, /Com a produção da PR, .*calc-ui\.mjs.*passou/);
});

test('janela: só o arquivo que passa com a PR confirma o vermelho (#678)', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/a-ui.mjs\nA\tdesk/tests/b-ui.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/a-ui.mjs', 'desk/tests/b-ui.mjs'],
  });
  const baseFalha = [
    'FALHA a-ui.mjs (1s)',
    'FALHA b-ui.mjs (1s)',
    '',
    '===== a-ui.mjs =====',
    'Error: assert a',
    '',
    '===== b-ui.mjs =====',
    'Error: assert b',
  ].join('\n');
  const headMisto = [
    'ok    a-ui.mjs (1s)',
    'FALHA b-ui.mjs (1s)',
    '',
    '===== b-ui.mjs =====',
    'Error: assert b',
  ].join('\n');
  const {runner: ui, calls: uiCalls} = fakeRegressionRunner({results: [
    {code: 1, output: baseFalha},
    {code: 1, output: headMisto},
  ]});
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, windowRunner: ui, selection: {ui: ['a-ui.mjs', 'b-ui.mjs'], hunts: []}});
  assert.equal(verdict.state, 'red');
  assert.equal(verdict.ok, true);
  assert.deepEqual(uiCalls, [['a-ui.mjs', 'b-ui.mjs'], ['a-ui.mjs', 'b-ui.mjs']]);
  assert.match(verdict.reason, /Com a produção da PR, .*a-ui\.mjs.*passou/);
  assert.doesNotMatch(verdict.reason, /Com a produção da PR, .*b-ui\.mjs.*passou/);
});

test('linhas do corredor com repetição após estouro entram em passed/failed/pulado (#677)', () => {
  /* Linhas geradas pelo `formatStatusLine` real, não montadas à mão: os dois
     formatos não podem voltar a divergir em silêncio (#677). */
  const falha = formatStatusLine({status: 'falha', retried: true, timeoutSeconds: 300}, 'calc-ui.mjs', 310);
  const ok = formatStatusLine({status: 'ok', retried: true, timeoutSeconds: 300}, 'calc-ui.mjs', 312);
  const pulado = formatStatusLine({status: 'pulado', retried: true, timeoutSeconds: 300}, 'calc-ui.mjs', 313);
  const runFalha = analyzeWindowOutput('janelas', ['calc-ui.mjs'], 1, falha);
  assert.deepEqual(runFalha.failed, ['calc-ui.mjs']);
  assert.equal(windowState(runFalha), 'red');
  const runOk = analyzeWindowOutput('janelas', ['calc-ui.mjs'], 0, ok);
  assert.deepEqual(runOk.passed, ['calc-ui.mjs']);
  assert.equal(windowState(runOk), 'green');
  assert.deepEqual(analyzeWindowOutput('janelas', ['calc-ui.mjs'], 77, pulado).skipped, ['calc-ui.mjs']);
});

test('teste de janela repetido aprovado sem o conserto reprova o check (#677)', () => {
  const {git} = fakeRegressionGit({
    diff: 'M\tdesk/src/calc.mjs\nA\tdesk/tests/calc-ui.mjs',
    base: ['desk/src/calc.mjs'],
    head: ['desk/src/calc.mjs', 'desk/tests/calc-ui.mjs'],
  });
  const linha = formatStatusLine({status: 'ok', retried: true, timeoutSeconds: 300}, 'calc-ui.mjs', 312);
  const {runner: ui} = fakeRegressionRunner({code: 0, output: linha});
  const verdict = judgeRegression({git, runner: fakeRegressionRunner().runner, windowRunner: ui, selection: {ui: ['calc-ui.mjs'], hunts: []}});
  assert.equal(verdict.state, 'green');
  assert.equal(verdict.ok, false);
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

test('PR de bug sem teste reprova o check; PR que só remove teste é SÓ CARGA (#682)', () => {
  const semTeste = judgeRegression({
    git: fakeRegressionGit({diff: 'M\tdesk/src/calc.mjs', head: ['desk/src/calc.mjs']}).git,
    runner: fakeRegressionRunner().runner,
  });
  assert.equal(semTeste.state, 'not-applicable');
  /* Sem teste tocado não há prova: reprova, salvo a saída de emergência com
     motivo no corpo da PR (label tratada no workflow, #682). */
  assert.equal(semTeste.ok, false);
  assert.match(semTeste.reason, /VERMELHO SEM O CONSERTO: reprovado/);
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
    assert.match(result.output, /Com a produção da PR, .*calc\.test\.mjs.*passou/);
    assert.equal(git(dir, ['show', `${head}:desk/src/calc.mjs`]).replace(/\r\n/g, '\n'), 'export const soma = (a, b) => a + b;');
    /* A confirmação dos dois lados devolve a árvore ao head da PR (#678). */
    assert.equal(
      fs.readFileSync(path.join(dir, 'desk/src/calc.mjs'), 'utf8').replace(/\r\n/g, '\n'),
      'export const soma = (a, b) => a + b;\n',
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
    /* Árvore de volta ao head depois da confirmação (#678). */
    assert.equal(fs.existsSync(path.join(dir, 'desk/src/legado.mjs')), false);
    assert.equal(fs.existsSync(path.join(dir, 'desk/src/legado-2.mjs')), true);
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
    /* Árvore de volta ao head depois da confirmação (#678). */
    assert.equal(fs.existsSync(path.join(dir, 'desk/src/obsoleto.mjs')), false);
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
    /* Árvore de volta ao head depois da confirmação (#678). */
    assert.equal(
      fs.readFileSync(path.join(dir, 'desk/src/generated/calc.core.js'), 'utf8').replace(/\r\n/g, '\n'),
      'export const soma = (a, b) => a + b;\n',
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
    /* O finally devolve a produção ao head também no só carga (F1). */
    assert.equal(fs.existsSync(path.join(dir, 'desk/src/novo.mjs')), true);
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
      "import {soma} from '../src/calc.mjs';",
      "test('barulho', () => {",
      "  process.stdout.write('x'.repeat(2 * 1024 * 1024) + '\\n');",
      "  assert.equal(soma(2, 2), 4);",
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

test('repo git temporário: teste que nunca passa reprova o check, mesmo falhando sem o conserto (#678)', () => {
  const dir = makeRepo();
  try {
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a - b;\n');
    const base = commit(dir, 'base com bug');
    write(dir, 'desk/src/calc.mjs', 'export const soma = (a, b) => a + b;\n');
    write(dir, 'desk/tests/calc.test.mjs', [
      "import test from 'node:test';",
      "import assert from 'node:assert/strict';",
      "import {soma} from '../src/calc.mjs';",
      "test('soma', () => assert.equal(soma(2, 2), 999));",
      '',
    ].join('\n'));
    commit(dir, 'conserto com asserção errada');
    const result = runCheck(dir, base);
    assert.equal(result.code, 1, result.output.slice(0, 4000));
    assert.match(result.output, /VERMELHO SEM O CONSERTO: reprovado/);
    assert.match(result.output, /também com a produção da PR/);
    assert.doesNotMatch(result.output, /VERMELHO SEM O CONSERTO: ok\./);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
