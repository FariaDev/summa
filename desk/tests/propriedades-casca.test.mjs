/* A casca do fast-check (#545): o CI é determinístico por padrão, `FC_RUNS`
   eleva também o `numRuns` explícito das propriedades e a falha sempre mostra a
   seed para reproduzir. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {propriedade, fc} from './support/propriedade.mjs';

test('FC_RUNS eleva o numRuns explícito', async () => {
  const anterior = process.env.FC_RUNS;
  process.env.FC_RUNS = '7';
  try {
    let execucoes = 0;
    await propriedade('conta execuções', fc.constant(1), () => { execucoes += 1; return true; }, {numRuns: 1});
    assert.ok(execucoes >= 7, `rodou ${execucoes} vez(es); FC_RUNS=7 deveria elevar o numRuns=1`);
  } finally {
    if (anterior === undefined) delete process.env.FC_RUNS;
    else process.env.FC_RUNS = anterior;
  }
});

test('a falha imprime a seed e o contraexemplo', async () => {
  await assert.rejects(
    propriedade('falha de propósito', fc.constant(1), () => false, {seed: 12345, numRuns: 3}),
    (error) => /seed 12345/.test(error.message) && /Counterexample/.test(error.message),
  );
});
