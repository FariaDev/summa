// node --test tests/review-grades.test.mjs — as respostas do Caderno contadas por
// período para a tela de Estatísticas (rodada 3 de revisão, 2026-12-04): só a
// janela pedida, por matéria ou todas, item que saiu do caderno ainda conta, e
// resultado desconhecido não entra.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const schedule = require('../src/study-data/review-schedule.cjs');
const {gradeCounts} = require('../src/study-data/review-grades.cjs');

const log = (day, result) => ({day, result, kind: 'none', at: day * 86400000});
const item = (id, history, active = true) => ({id, question: `questão ${id}`, attempt: '', solution: '', difficulty: '', errorKind: '', ref: {name: '', page: 0, path: ''},
  interval: 1, reps: history.length, lapses: 0, due: 100, lastResult: history[0]?.result || '', history, createdAt: 1, updatedAt: 1, active});

test('gradeCounts: conta por resposta na janela, por matéria ou todas', (t) => {
  const runtime = mkdtempSync(join(tmpdir(), 'review-grades-'));
  t.after(() => rmSync(runtime, {recursive: true, force: true}));
  schedule.writeStore(runtime, {version: 1, courses: {
    calc: {items: [
      item('a', [log(105, 'bom'), log(103, 'errei'), log(90, 'errei')]),
      item('b', [log(104, 'facil')], false),
    ]},
    fis: {items: [item('c', [log(104, 'dificil'), log(101, 'bom')])]},
  }});
  assert.deepEqual(gradeCounts(runtime, {courseId: 'calc', from: 100, to: 106}), {errei: 1, dificil: 0, bom: 1, facil: 1, total: 3}, 'fora da janela não conta; item inativo conta');
  assert.deepEqual(gradeCounts(runtime, {from: 100, to: 106}), {errei: 1, dificil: 1, bom: 2, facil: 1, total: 5}, 'sem matéria, soma todas');
  assert.deepEqual(gradeCounts(runtime, {courseId: 'calc', all: true}), {errei: 2, dificil: 0, bom: 1, facil: 1, total: 4}, 'Tudo ignora a janela');
  assert.deepEqual(gradeCounts(runtime, {courseId: 'outra', from: 0, to: 999}), {errei: 0, dificil: 0, bom: 0, facil: 0, total: 0});
});

test('gradeCounts: sem agenda gravada, tudo zero', (t) => {
  const runtime = mkdtempSync(join(tmpdir(), 'review-grades-'));
  t.after(() => rmSync(runtime, {recursive: true, force: true}));
  assert.equal(gradeCounts(runtime, {from: 0, to: 999}).total, 0);
});
