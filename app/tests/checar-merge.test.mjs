// @ts-check
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  analisarLogSuite,
  analisarRangeDiff,
  avaliarRunCi,
  checarMerge,
  conferirDiffECrlf,
  escolherRunCiBuilds,
  lerArgumentosChecarMerge,
} from '../scripts/checar-merge.mjs';

const CAMINHO_CASCA_GIT = 'app/casca.html';

/** @param {string} dir @returns {string} */
function caminhoCascaFs(dir) {
  return path.join(dir, 'app', 'casca.html');
}

/** Executa git num repo temporário com identidade local fixa. @param {string} cwd @param {string[]} args */
function gitTemp(cwd, args) {
  return execFileSync('git', ['-c', 'user.name=Teste', '-c', 'user.email=teste@local', '-c', 'core.autocrlf=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/** Cria repo git temporário com branch base e branch candidata. */
function criarRepoTemp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'checar-merge-'));
  gitTemp(dir, ['init', '-b', 'base']);
  fs.writeFileSync(path.join(dir, 'app.txt'), 'linha 1\nlinha 2\n', 'utf8');
  fs.mkdirSync(path.dirname(caminhoCascaFs(dir)), {recursive: true});
  fs.writeFileSync(caminhoCascaFs(dir), '<html>v1</html>\n', 'utf8');
  gitTemp(dir, ['add', '.']);
  gitTemp(dir, ['commit', '-m', 'base inicial']);
  const baseInicial = gitTemp(dir, ['rev-parse', 'HEAD']);
  return {dir, baseInicial};
}

/** Fake nomeado de CI com jobs no SHA indicado. @param {string} headSha @param {number} total */
function criarRunCiFake(headSha, total) {
  const jobsBase = [
    'confirmar SHA já verificado em t3/*',
    'testes (macos)',
    'testes (windows)',
    'testes (linux)',
    'dois-monitores-linux',
    'resumo final',
  ];
  const extras = total > 6 ? ['checagem rápida (macos)', 'checagem rápida (windows)', 'checagem rápida (linux)'] : [];
  const jobs = [...jobsBase, ...extras].slice(0, total).map((name) => ({name, status: 'completed', conclusion: 'success'}));
  return {headSha, status: 'completed', conclusion: 'success', jobs};
}

/** Fakes nomeados de git para reproduzir falha explícita de `git show` sem repo real. */
function criarExecutoresComFalhaGitShow() {
  /** @param {string[]} args @param {string} cwd @returns {{status: number, stdout: string, stderr: string}} */
  const executarGit = (args, cwd) => {
    if (args[0] === 'merge-base') return {status: 0, stdout: 'base123\n', stderr: ''};
    if (args[0] === 'diff' && args.includes('--check')) return {status: 0, stdout: '', stderr: ''};
    if (args[0] === 'diff' && args.includes('--name-only')) {
      assert.ok(args.includes('-z'), `git diff sem -z em ${cwd}: ${args.join(' ')}`);
      return {status: 0, stdout: 'arquivo.txt\0', stderr: ''};
    }
    throw new Error(`git texto inesperado em ${cwd}: ${args.join(' ')}`);
  };
  /** @param {string[]} args @returns {{status: number, stdout: Buffer, stderr: string}} */
  const executarGitBin = (args) => {
    assert.equal(args[0], 'show');
    return {status: 128, stdout: Buffer.alloc(0), stderr: 'blob ausente'};
  };
  return {executarGit, executarGitBin};
}

test('lerArgumentosChecarMerge valida SHA único e par range-base/range-tip', () => {
  const op = lerArgumentosChecarMerge(['abc123', '--base', 'main', '--exigir-jobs', '6', '--json']);
  assert.equal(op.sha, 'abc123');
  assert.equal(op.base, 'main');
  assert.equal(op.exigirJobs, '6');
  assert.equal(op.json, true);
  assert.throws(() => lerArgumentosChecarMerge([]), /SHA ausente/);
  assert.throws(() => lerArgumentosChecarMerge(['abc', '--range-base', 'r1']), /juntos/);
});

test('checarMerge passa em merge limpo com log de suíte e CI 6/6 ou 9/9 via fake', () => {
  const {dir} = criarRepoTemp();
  try {
    gitTemp(dir, ['checkout', '-b', 'feat']);
    fs.writeFileSync(path.join(dir, 'novo.txt'), 'conteudo limpo\n', 'utf8');
    gitTemp(dir, ['add', 'novo.txt']);
    gitTemp(dir, ['commit', '-m', 'feat limpa']);
    const sha = gitTemp(dir, ['rev-parse', 'HEAD']);
    const logPath = path.join(dir, 'suite.log');
    fs.writeFileSync(logPath, '10/10 casos passaram em 42.0 s\nRESULTADO: 4/4 PASS\n### SUITE OK\n', 'utf8');
    const ciPath = path.join(dir, 'ci.json');
    fs.writeFileSync(ciPath, JSON.stringify(criarRunCiFake(sha, 6)), 'utf8');
    gitTemp(dir, ['checkout', 'base']);

    const rel6 = checarMerge({
      sha, base: 'base', cwd: dir, rangeBase: null, rangeTip: null,
      logSuite: logPath, ciJson: ciPath, consultarCi: false, exigirJobs: '6', json: false,
    });
    assert.equal(rel6.ok, true);
    assert.equal(rel6.mergeTree.status, 'limpo');
    assert.equal(rel6.diffCrlf.ok, true);
    assert.equal(rel6.logSuite?.ok, true);
    assert.equal(rel6.ci?.ok, true);

    const rel9 = avaliarRunCi(sha, criarRunCiFake(sha, 9), '9');
    assert.equal(rel9.ok, true);
    assert.equal(rel9.totalJobs, 9);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('checarMerge separa conflito exclusivo de casca.html de conflito real', () => {
  const {dir} = criarRepoTemp();
  try {
    gitTemp(dir, ['checkout', '-b', 'so-casca']);
    fs.writeFileSync(caminhoCascaFs(dir), '<html>branch</html>\n', 'utf8');
    gitTemp(dir, ['add', CAMINHO_CASCA_GIT]);
    gitTemp(dir, ['commit', '-m', 'altera casca']);
    const shaCasca = gitTemp(dir, ['rev-parse', 'HEAD']);

    gitTemp(dir, ['checkout', '-b', 'conflito-real', 'base']);
    fs.writeFileSync(path.join(dir, 'app.txt'), 'linha 1 branch\nlinha 2\n', 'utf8');
    gitTemp(dir, ['add', 'app.txt']);
    gitTemp(dir, ['commit', '-m', 'altera app']);
    const shaReal = gitTemp(dir, ['rev-parse', 'HEAD']);

    gitTemp(dir, ['checkout', 'base']);
    fs.writeFileSync(caminhoCascaFs(dir), '<html>base nova</html>\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'app.txt'), 'linha 1 base nova\nlinha 2\n', 'utf8');
    gitTemp(dir, ['add', '.']);
    gitTemp(dir, ['commit', '-m', 'base avanca']);

    const relCasca = checarMerge({
      sha: shaCasca, base: 'base', cwd: dir, rangeBase: null, rangeTip: null,
      logSuite: null, ciJson: null, consultarCi: false, exigirJobs: null, json: false,
    });
    assert.equal(relCasca.mergeTree.status, 'apenas-casca');
    assert.equal(relCasca.mergeTree.ok, true);
    assert.deepEqual(relCasca.mergeTree.conflitosCasca, [CAMINHO_CASCA_GIT]);

    const relCascaCwdTauri = checarMerge({
      sha: shaCasca, base: 'base', cwd: path.join(dir, 'app'), rangeBase: null, rangeTip: null,
      logSuite: null, ciJson: null, consultarCi: false, exigirJobs: null, json: false,
    });
    assert.equal(relCascaCwdTauri.mergeTree.status, 'apenas-casca');
    assert.deepEqual(relCascaCwdTauri.mergeTree.conflitosCasca, ['casca.html']);

    const relReal = checarMerge({
      sha: shaReal, base: 'base', cwd: dir, rangeBase: null, rangeTip: null,
      logSuite: null, ciJson: null, consultarCi: false, exigirJobs: null, json: false,
    });
    assert.equal(relReal.mergeTree.status, 'conflito-real');
    assert.equal(relReal.ok, false);
    assert.deepEqual(relReal.mergeTree.conflitosReais, ['app.txt']);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('checarMerge detecta CRLF nos arquivos tocados e ignora binário com byte zero', () => {
  const {dir} = criarRepoTemp();
  try {
    gitTemp(dir, ['checkout', '-b', 'com-crlf']);
    fs.writeFileSync(path.join(dir, 'crlf.txt'), 'um\r\ndois\r\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'é açaí.txt'), 'três\r\nquatro\r\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'img.bin'), Buffer.from([0x89, 0x00, 0x0d, 0x0a]));
    gitTemp(dir, ['add', '.']);
    gitTemp(dir, ['commit', '-m', 'adiciona crlf e binario']);
    const sha = gitTemp(dir, ['rev-parse', 'HEAD']);
    gitTemp(dir, ['checkout', 'base']);

    const rel = checarMerge({
      sha, base: 'base', cwd: dir, rangeBase: null, rangeTip: null,
      logSuite: null, ciJson: null, consultarCi: false, exigirJobs: null, json: false,
    });
    assert.equal(rel.ok, false);
    assert.equal(rel.diffCrlf.arquivosComCrlf.length, 2);
    assert.ok(rel.diffCrlf.arquivosComCrlf.includes('crlf.txt'));
    assert.ok(rel.diffCrlf.arquivosComCrlf.includes('é açaí.txt'));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('conferirDiffECrlf falha explicitamente quando git show não lê um arquivo listado', () => {
  const fake = criarExecutoresComFalhaGitShow();
  const res = conferirDiffECrlf('base123', 'sha456', '/tmp/repo-fake', fake.executarGit, fake.executarGitBin);
  assert.equal(res.ok, false);
  assert.match(res.erro ?? '', /git show sha456:arquivo\.txt saiu 128: blob ausente/);
  assert.deepEqual(res.arquivosTocados, ['arquivo.txt']);
});

test('analisarRangeDiff e checarMerge distinguem diferença apenas em casca.html', () => {
  const {dir, baseInicial} = criarRepoTemp();
  try {
    gitTemp(dir, ['checkout', '-b', 'orig', baseInicial]);
    fs.writeFileSync(path.join(dir, 'app.txt'), 'linha 1\nlinha 2\nfeat\n', 'utf8');
    fs.writeFileSync(caminhoCascaFs(dir), '<html>orig</html>\n', 'utf8');
    gitTemp(dir, ['add', '.']);
    gitTemp(dir, ['commit', '-m', 'feat']);
    const origTip = gitTemp(dir, ['rev-parse', 'HEAD']);

    gitTemp(dir, ['checkout', '-b', 'rebased', baseInicial]);
    fs.writeFileSync(path.join(dir, 'app.txt'), 'linha 1\nlinha 2\nfeat\n', 'utf8');
    fs.writeFileSync(caminhoCascaFs(dir), '<html>rebased</html>\n', 'utf8');
    gitTemp(dir, ['add', '.']);
    gitTemp(dir, ['commit', '-m', 'feat']);
    const rebasedTip = gitTemp(dir, ['rev-parse', 'HEAD']);

    const rel = checarMerge({
      sha: rebasedTip, base: 'base', cwd: dir, rangeBase: baseInicial, rangeTip: origTip,
      logSuite: null, ciJson: null, consultarCi: false, exigirJobs: null, json: false,
    });
    assert.equal(rel.rangeDiff?.ok, true, JSON.stringify(rel.rangeDiff));
    assert.equal(rel.rangeDiff?.apenasCasca, true);
    assert.deepEqual(rel.rangeDiff?.diferencasCasca, [CAMINHO_CASCA_GIT]);

    const diffOutro = analisarRangeDiff([
      '1:  1111111 ! 1:  2222222 muda outro',
      '    @@ src/outro.js',
      '    -+velho',
      '    ++novo',
    ].join('\n'));
    assert.equal(diffOutro.ok, false);
    assert.deepEqual(diffOutro.diferencasReais, ['src/outro.js']);

    const diffSecaoNova = analisarRangeDiff([
      '1:  1111111 ! 1:  2222222 arquivo extra',
      '    + ## src/extra.js (new) ##',
      '    ++linha',
    ].join('\n'));
    assert.equal(diffSecaoNova.ok, false);
    assert.deepEqual(diffSecaoNova.diferencasReais, ['src/extra.js']);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('analisarRangeDiff extrai caminho antes de contexto e não amplia casca para fixtures', () => {
  const comContextoReal = analisarRangeDiff([
    '1:  1111111 ! 1:  2222222 muda real',
    `    @@ src/real.js: // espelha ${CAMINHO_CASCA_GIT}`,
    '    -+velho',
    '    ++novo',
  ].join('\n'));
  assert.equal(comContextoReal.ok, false);
  assert.equal(comContextoReal.apenasCasca, false);
  assert.deepEqual(comContextoReal.diferencasReais, ['src/real.js']);
  assert.deepEqual(comContextoReal.diferencasCasca, []);

  const fixture = analisarRangeDiff([
    '1:  1111111 ! 1:  2222222 muda fixture',
    '    @@ fixtures/casca.html',
    '    -+velho',
    '    ++novo',
  ].join('\n'));
  assert.equal(fixture.ok, false);
  assert.equal(fixture.apenasCasca, false);
  assert.deepEqual(fixture.diferencasReais, ['fixtures/casca.html']);
  assert.deepEqual(fixture.diferencasCasca, []);

  const canonicoComContexto = analisarRangeDiff([
    '1:  1111111 ! 1:  2222222 muda casca',
    `    @@ ${CAMINHO_CASCA_GIT}: contexto do hunk`,
    '    -+velho',
    '    ++novo',
  ].join('\n'));
  assert.equal(canonicoComContexto.ok, true);
  assert.equal(canonicoComContexto.apenasCasca, true);
  assert.deepEqual(canonicoComContexto.diferencasCasca, [CAMINHO_CASCA_GIT]);
});

test('analisarRangeDiff trata modo alterado em casca.html como diferença real', () => {
  for (const linhaModo of ['+new file mode 100755', '-old mode 100644', '+new mode 100755']) {
    const res = analisarRangeDiff([
      '1:  1111111 ! 1:  2222222 muda modo',
      `    @@ ${CAMINHO_CASCA_GIT}`,
      `    ${linhaModo}`,
    ].join('\n'));
    assert.equal(res.ok, false, linhaModo);
    assert.equal(res.apenasCasca, false, linhaModo);
    assert.deepEqual(res.diferencasReais, [CAMINHO_CASCA_GIT], linhaModo);
    assert.deepEqual(res.diferencasCasca, [], linhaModo);
  }

  const porSecao = analisarRangeDiff([
    '1:  1111111 ! 1:  2222222 muda modo',
    `    - ## ${CAMINHO_CASCA_GIT} (mode change 100644 => 100755) ##`,
    `    + ## ${CAMINHO_CASCA_GIT} ##`,
  ].join('\n'));
  assert.equal(porSecao.ok, false);
  assert.deepEqual(porSecao.diferencasReais, [CAMINHO_CASCA_GIT]);
  assert.deepEqual(porSecao.diferencasCasca, []);
});

test('analisarLogSuite e avaliarRunCi reprovam falha, SHA divergente e job ausente', () => {
  const okLog = analisarLogSuite('10/10 casos passaram\nRESULTADO: 4/4 PASS\n### SUITE OK\n');
  assert.equal(okLog.ok, true);
  assert.equal(analisarLogSuite('9/10 casos passaram\n### SUITE OK\n').ok, false);
  assert.equal(analisarLogSuite('10/10 casos passaram\n### SUITE FALHOU: janela=1\n').ok, false);
  assert.equal(analisarLogSuite('### SUITE OK\n').ok, false);

  const sha = 'a'.repeat(40);
  const shaOutro = 'b'.repeat(40);
  assert.equal(avaliarRunCi(sha, criarRunCiFake(shaOutro, 6), null).ok, false);
  const comFalha = criarRunCiFake(sha, 6);
  comFalha.jobs[1].conclusion = 'failure';
  assert.equal(avaliarRunCi(sha, comFalha, null).ok, false);
  assert.equal(avaliarRunCi(sha, criarRunCiFake(sha, 6), '9').ok, false);
});

test('avaliarRunCi exige run completed+success mesmo com todos os jobs verdes', () => {
  const sha = 'c'.repeat(40);
  const emAndamento = criarRunCiFake(sha, 6);
  emAndamento.status = 'in_progress';
  emAndamento.conclusion = null;
  const resAndamento = avaliarRunCi(sha, emAndamento, null);
  assert.equal(resAndamento.ok, false);
  assert.match(resAndamento.erro ?? '', /status=in_progress/);

  const runFalho = criarRunCiFake(sha, 6);
  runFalho.conclusion = 'failure';
  const resFalha = avaliarRunCi(sha, runFalho, null);
  assert.equal(resFalha.ok, false);
  assert.match(resFalha.erro ?? '', /conclusion=failure/);
});

test('escolherRunCiBuilds ignora workflow arbitrário e escolhe o rerun mais recente', () => {
  const sha = 'd'.repeat(40);
  const antigo = {databaseId: 10, workflowName: 'app-testes', headSha: sha, createdAt: '2026-12-20T10:00:00Z'};
  const recente = {databaseId: 11, workflowName: 'app-testes', headSha: sha, createdAt: '2026-12-20T11:00:00Z'};
  const arbitrarioMaisNovo = {databaseId: 99, workflowName: 'app-instaladores', headSha: sha, createdAt: '2026-12-20T12:00:00Z'};
  assert.equal(escolherRunCiBuilds([antigo, arbitrarioMaisNovo, recente], sha)?.databaseId, 11);
  assert.equal(escolherRunCiBuilds([arbitrarioMaisNovo], sha), null);

  const rerunMesmaHora = {databaseId: 12, workflowName: 'app-testes', headSha: sha, createdAt: recente.createdAt};
  assert.equal(escolherRunCiBuilds([recente, rerunMesmaHora], sha)?.databaseId, 12);
});
