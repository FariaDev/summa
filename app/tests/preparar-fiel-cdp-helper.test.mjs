// @ts-check
/* xournal-captura-fiel: a montagem da cópia isolada da fiel (ref153) leva o
   helper `visual-check/windows` para o lugar que o `captureHelper` fiel
   procura (`deskDir/../visual-check/windows`, `boot-host.mts:236`), com os
   mesmos bytes do binário de origem, permissão de execução, sha256
   registrado e conferido, de forma idempotente. O teste roda em diretório
   temporário, sem tocar no ref153 real nem em ~/Developer/summa. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';

import {marcarCopiaCompleta, sincronizarHelperVisualCheck} from '../scripts/preparar-fiel-cdp.mjs';

/** @param {Buffer} bytes @returns {string} */
function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

test('ref153: montagem copia o helper fiel com sha256 igual, execução e idempotência', () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'summa-ref153-helper-'));
  try {
    const origem = path.join(raiz, 'origem', 'desk');
    const helper = path.join(raiz, 'fiel', 'visual-check', 'windows');
    const destino = path.join(raiz, 'cache', 'ref153');
    mkdirSync(origem, {recursive: true});
    mkdirSync(path.dirname(helper), {recursive: true});
    mkdirSync(destino, {recursive: true});
    const bytes = Buffer.from('#!/bin/sh\nprintf helper-fiel\n');
    writeFileSync(helper, bytes);
    chmodSync(helper, 0o755);
    const esperado = sha256(bytes);

    const primeira = sincronizarHelperVisualCheck({origem, destino, helper});
    const alvo = path.join(raiz, 'cache', 'visual-check', 'windows');
    const registro = path.join(raiz, 'cache', 'visual-check', 'windows.sha256');
    assert.equal(primeira.helper, alvo);
    assert.equal(primeira.sha256, esperado);
    assert.equal(primeira.copiou, true);
    assert.deepEqual(readFileSync(alvo), bytes, 'bytes do helper têm de ser iguais aos da origem');
    /* O helper é ferramenta de macOS; no Windows o NTFS não guarda bit de
       execução e o `mode` não o reflete (CI 50107454736, Windows). */
    if (process.platform !== 'win32') {
      assert.notEqual(statSync(alvo).mode & 0o111, 0, 'helper copiado precisa ter permissão de execução');
    }
    assert.equal(readFileSync(registro, 'utf8').trim().split(/\s+/)[0], esperado);

    const mtime = statSync(alvo).mtimeMs;
    const segunda = sincronizarHelperVisualCheck({origem, destino, helper});
    assert.equal(segunda.copiou, false, 'segunda montagem com tudo igual não reescreve o helper');
    assert.equal(segunda.sha256, esperado);
    assert.equal(statSync(alvo).mtimeMs, mtime);
    assert.equal(readFileSync(registro, 'utf8').trim().split(/\s+/)[0], esperado);

    writeFileSync(alvo, 'stub');
    const terceira = sincronizarHelperVisualCheck({origem, destino, helper});
    assert.equal(terceira.copiou, true, 'helper divergente é restaurado pela cópia fiel');
    assert.deepEqual(readFileSync(alvo), bytes);
    assert.equal(sha256(readFileSync(alvo)), esperado);

    rmSync(registro);
    const quarta = sincronizarHelperVisualCheck({origem, destino, helper});
    assert.equal(quarta.copiou, false, 'helper igual com registro ausente não reescreve o binário');
    assert.equal(readFileSync(registro, 'utf8').trim().split(/\s+/)[0], esperado, 'registro sha256 é regravado');

    const ausente = path.join(raiz, 'nao-existe');
    assert.throws(
      () => sincronizarHelperVisualCheck({origem, destino, helper: ausente}),
      (erro) => erro instanceof Error && erro.message.includes(ausente),
    );

    marcarCopiaCompleta(destino);
    assert.ok(existsSync(path.join(destino, '.copia-completa')));
  } finally {
    rmSync(raiz, {recursive: true, force: true});
  }
});

test('ref153: sem --helper, a montagem acha o irmão visual-check/windows da origem', () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'summa-ref153-irmao-'));
  try {
    const origem = path.join(raiz, 'fiel', 'desk');
    const helper = path.join(raiz, 'fiel', 'visual-check', 'windows');
    const destino = path.join(raiz, 'cache', 'ref153');
    mkdirSync(origem, {recursive: true});
    mkdirSync(path.dirname(helper), {recursive: true});
    mkdirSync(destino, {recursive: true});
    const bytes = Buffer.from('helper-irmao');
    writeFileSync(helper, bytes);
    chmodSync(helper, 0o755);

    const resultado = sincronizarHelperVisualCheck({origem, destino});
    assert.equal(resultado.sha256, sha256(bytes));
    assert.deepEqual(readFileSync(path.join(raiz, 'cache', 'visual-check', 'windows')), bytes);
  } finally {
    rmSync(raiz, {recursive: true, force: true});
  }
});
