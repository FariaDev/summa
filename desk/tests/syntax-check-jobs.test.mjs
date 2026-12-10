import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {chooseSyntaxCheckJobs} from '../scripts/syntax-check-jobs.mts';

const DESK = path.resolve(import.meta.dirname, '..');
const SYNTAX_CHECK = path.join(DESK, 'tests', 'syntax-check.mjs');
const BROKEN_FIXTURE = path.join(DESK, 'tests', 'fixtures', 'sintaxe-quebrada.txt');

function choose(env, availableParallelism = 8, fileCount = 100) {
  return chooseSyntaxCheckJobs({env, availableParallelism, fileCount});
}

test('sem env, o teto continua o histórico de 8 (limitado pelos arquivos)', () => {
  assert.equal(choose({}), 8);
  assert.equal(choose({}, 8, 3), 3);
  assert.equal(choose({}, 8, 0), 1);
});

test('SUMMA_AGENT=1 limita a um quarto dos núcleos (mínimo 1)', () => {
  assert.equal(choose({SUMMA_AGENT: '1'}, 8), 2);
  assert.equal(choose({SUMMA_AGENT: '1'}, 16), 4);
  assert.equal(choose({SUMMA_AGENT: '1'}, 7), 1);
  assert.equal(choose({SUMMA_AGENT: '1'}, 4), 1);
});

test('SUMMA_AGENT diferente de "1" não liga o modo agente', () => {
  assert.equal(choose({SUMMA_AGENT: '0'}), 8);
  assert.equal(choose({SUMMA_AGENT: ''}), 8);
});

test('SUMMA_CHECK_JOBS válido vence o padrão e o modo agente', () => {
  assert.equal(choose({SUMMA_CHECK_JOBS: '2'}), 2);
  assert.equal(choose({SUMMA_CHECK_JOBS: ' 3 '}), 3);
  assert.equal(choose({SUMMA_CHECK_JOBS: '1', SUMMA_AGENT: '1'}, 16), 1);
  assert.equal(choose({SUMMA_CHECK_JOBS: '999'}, 8, 10), 10);
});

test('SUMMA_CHECK_JOBS inválido reprova com o valor recebido e o formato esperado', () => {
  for (const value of ['0', '-1', '2.5', 'abc', '', '2 jobs']) {
    assert.throws(
      () => choose({SUMMA_CHECK_JOBS: value}),
      new RegExp(`SUMMA_CHECK_JOBS=${JSON.stringify(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} inválido: esperado inteiro`),
      `valor ${JSON.stringify(value)} devia reprovar`,
    );
  }
});

test('check acusa arquivo com erro de sintaxe (fixture copiado para tests/fixtures)', () => {
  const brokenName = `sintaxe-quebrada-${process.pid}.mjs`;
  const brokenPath = path.join(DESK, 'tests', 'fixtures', brokenName);
  fs.copyFileSync(BROKEN_FIXTURE, brokenPath);
  try {
    const run = spawnSync(process.execPath, [SYNTAX_CHECK], {
      cwd: DESK,
      encoding: 'utf8',
      env: {...process.env, SUMMA_CHECK_JOBS: '1'},
    });
    assert.equal(run.status, 1, `stderr: ${run.stderr}`);
    assert.match(run.stderr, new RegExp(brokenName.replace('.', '\\.')));
    assert.match(run.stderr, /1 arquivo\(s\) com erro de sintaxe/);
  } finally {
    fs.rmSync(brokenPath, {force: true});
  }
});

test('SUMMA_CHECK_JOBS inválido no processo do check reprova com o valor e o formato', () => {
  const run = spawnSync(process.execPath, [SYNTAX_CHECK], {
    cwd: DESK,
    encoding: 'utf8',
    env: {...process.env, SUMMA_CHECK_JOBS: 'abc'},
  });
  assert.equal(run.status, 1, `stderr: ${run.stderr}`);
  assert.match(run.stderr, /SUMMA_CHECK_JOBS="abc" inválido: esperado inteiro ≥ 1/);
});
