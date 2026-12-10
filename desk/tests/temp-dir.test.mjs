/* Apagação de runtime com teto (#821): o `fs.rmSync` recursivo repete em
   EBUSY no Windows sem limite e prendeu um `ui-smoke` já verde por 193 s —
   sozinho no retrato do corredor, sem Electron nem driver vivos. O `rm` e o
   `sleep` são fakes com nome: arquivo ocupado vira erro com código, sem
   precisar de Windows nem de segurar arquivo de verdade. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {removeDirBounded} from './temp-dir.mjs';

/** Erro de arquivo ocupado, como o Windows entrega ao `rmSync`. */
function busyError(code = 'EBUSY') {
  const error = Error(`busy: ${code}`);
  error.code = code;
  return error;
}

test('removeDirBounded apaga a pasta e some com ela no caminho feliz', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-rmdir-'));
  try {
    fs.writeFileSync(path.join(dir, 'arquivo.txt'), 'x');
    removeDirBounded(dir);
    assert.equal(fs.existsSync(dir), false);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('arquivo ocupado para no teto de tentativas em vez de repetir sem fim (#821)', () => {
  let calls = 0;
  const slept = [];
  assert.throws(
    () => removeDirBounded('/runtime/fake', {
      tries: 3,
      delayMs: 7,
      rm: () => { calls++; throw busyError(); },
      sleep: (ms) => slept.push(ms),
    }),
    /busy: EBUSY/,
    'estouradas as tentativas, o erro ocupado chega a quem chamou',
  );
  assert.equal(calls, 3, 'tentou exatamente o teto, não uma vez a mais');
  assert.deepEqual(slept, [7, 7], 'dormiu entre tentativas, nunca depois da última');
});

test('removeDirBounded passa maxRetries ao Node em toda tentativa (#821)', () => {
  const seen = [];
  removeDirBounded('/runtime/fake', {
    tries: 2,
    rm: (dir, options) => { seen.push(options); if (seen.length < 2) throw busyError('EPERM'); },
    sleep: () => {},
  });
  assert.equal(seen.length, 2, 'a segunda tentativa (livre) apaga');
  for (const options of seen) {
    assert.equal(options.maxRetries, 2, 'o rmSync do Node também nasce com teto');
    assert.equal(options.recursive, true);
    assert.equal(options.force, true);
  }
});

/* Cada tentativa lenta no Windows (árvore sob antivírus) passava dos 300 s
   mesmo com o teto por contagem (`first-run-ui` na CI da PR, #821): o prazo
   de parede corta por tempo, não só por número de tentativas. */
test('removeDirBounded para no prazo de parede com tentativas lentas (#821)', () => {
  let calls = 0;
  const started = Date.now();
  assert.throws(
    () => removeDirBounded('/runtime/fake', {
      tries: 100,
      deadlineMs: 80,
      delayMs: 30,
      rm: () => { calls++; throw busyError(); },
    }),
    /busy: EBUSY/,
  );
  const elapsed = Date.now() - started;
  assert.ok(calls < 100, `parou pelo prazo, não pelas ${calls} tentativas`);
  assert.ok(elapsed < 2000, `o teto de parede segurou a rodada em ${elapsed} ms`);
});

test('erro que não é arquivo ocupado lança na primeira, sem repetir (#821)', () => {
  let calls = 0;
  assert.throws(
    () => removeDirBounded('/runtime/fake', {
      tries: 5,
      rm: () => { calls++; throw busyError('ENOENT'); },
      sleep: () => { throw Error('não devia dormir'); },
    }),
    /busy: ENOENT/,
  );
  assert.equal(calls, 1);
});
