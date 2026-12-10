// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import {tempoMark, tempoMeasure, summaTempoSnapshot, tempoLogEnabled} from '../src/startup-marks.mjs';

test('tempoMark registra nome, época e detalhe na ordem', () => {
  tempoMark('summa:test-a', 'painel-0');
  tempoMark('summa:test-b');
  const marks = summaTempoSnapshot().filter(mark => mark.name.startsWith('summa:test-'));
  assert.deepEqual(marks.map(mark => mark.name), ['summa:test-a', 'summa:test-b']);
  assert.equal(marks[0].detail, 'painel-0');
  assert.ok(Number.isFinite(marks[0].epochMs) && marks[0].epochMs > 0);
  assert.ok(marks[1].relMs >= marks[0].relMs);
});

test('tempoMeasure mede entre duas marcas e devolve null sem uma delas', () => {
  tempoMark('summa:test-from');
  tempoMark('summa:test-to');
  const duration = tempoMeasure('summa:test-medida', 'summa:test-from', 'summa:test-to');
  assert.ok(duration != null && duration >= 0, `esperava duração >= 0, recebi ${duration}`);
  assert.equal(tempoMeasure('summa:test-medida-2', 'summa:test-from', 'summa:nao-existe'), null);
});

test('o snapshot é cópia: mexer nele não vaza para o registro', () => {
  const before = summaTempoSnapshot().length;
  summaTempoSnapshot().push({name: 'summa:test-falsa', epochMs: 0, relMs: 0});
  assert.equal(summaTempoSnapshot().length, before);
});

test('sem o main pedindo, o log linha a linha fica desligado', () => {
  assert.equal(tempoLogEnabled(), false);
});
