// @ts-check
/* Teste do auxiliar de fixture: simula Windows com path.win32 sem mudar o
   sistema; raiz Windows crua e em JSON viram a forma posix marcada e
   backslashes fora dos caminhos ficam intactos. */
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';

import {normalizarCaminhoDeFixture} from './caminho-de-fixture.mjs';

const RAIZ_POSIX = '/Users/ana/tmp/base/runtime';
const RAIZ_WIN = 'C:\\Users\\ana\\AppData\\Local\\Temp\\base\\runtime';
const OPCOES_WIN = {pathImpl: path.win32};

test('Windows cru: raiz e separadores depois dela viram a forma posix marcada', () => {
  const entrada = `antes ${RAIZ_WIN}\\Estudo (B.1)\\sintetico-1000.pdf depois`;
  const saida = normalizarCaminhoDeFixture(entrada, [[RAIZ_WIN, '<RAIZ>']], OPCOES_WIN);
  assert.equal(saida, 'antes <RAIZ>/Estudo (B.1)/sintetico-1000.pdf depois');
});

test('Windows em JSON: raiz escapada e resto do caminho viram a mesma forma posix', () => {
  const entrada = JSON.stringify({
    path: `${RAIZ_WIN}\\Estudo (B.1)\\sintetico-1000.pdf`,
    session: `${RAIZ_WIN}\\conversations\\opencode-1.json`,
    vaultPath: RAIZ_WIN,
  }, null, 2);
  const saida = normalizarCaminhoDeFixture(entrada, [[RAIZ_WIN, '<RAIZ>']], OPCOES_WIN);
  const esperado = JSON.stringify({
    path: '<RAIZ>/Estudo (B.1)/sintetico-1000.pdf',
    session: '<RAIZ>/conversations/opencode-1.json',
    vaultPath: '<RAIZ>',
  }, null, 2);
  assert.equal(saida, esperado);
});

test('Windows e posix produzem o mesmo texto marcado para o mesmo conteúdo', () => {
  const conteudo = (raiz) => JSON.stringify({
    path: `${raiz}/Estudo (B.1)/sintetico-1000.pdf`,
    vaultPath: raiz,
    aberto: 'texto \\ fora',
  });
  const win = normalizarCaminhoDeFixture(conteudo(RAIZ_WIN), [[RAIZ_WIN, '<RAIZ>']], OPCOES_WIN);
  const posix = normalizarCaminhoDeFixture(conteudo(RAIZ_POSIX), [[RAIZ_POSIX, '<RAIZ>']], {pathImpl: path.posix});
  assert.equal(win, posix);
  assert.match(win, /"path":"<RAIZ>\/Estudo \(B\.1\)\/sintetico-1000\.pdf"/);
  assert.match(win, /"aberto":"texto \\\\ fora"/);
});

test('texto fora do caminho com barra invertida crua ou em JSON continua igual', () => {
  const fora = String.raw`fora \ texto \ solto`;
  assert.equal(normalizarCaminhoDeFixture(fora, [[RAIZ_WIN, '<RAIZ>']], OPCOES_WIN), fora);
  const foraJson = String.raw`{"fora":"um\\dois\\tres"}`;
  assert.equal(normalizarCaminhoDeFixture(foraJson, [[RAIZ_WIN, '<RAIZ>']], OPCOES_WIN), foraJson);
  const misto = String.raw`{"fora":"um\\dois","path":"C:\\Users\\ana\\AppData\\Local\\Temp\\base\\runtime\\curso\\nota.md"}`;
  assert.equal(
    normalizarCaminhoDeFixture(misto, [[RAIZ_WIN, '<RAIZ>']], OPCOES_WIN),
    String.raw`{"fora":"um\\dois","path":"<RAIZ>/curso/nota.md"}`,
  );
});

test('valor de caminho (readlink): raiz vira marca e caminho fora dela fica posix', () => {
  const dentro = normalizarCaminhoDeFixture(
    `${RAIZ_WIN}\\casca\\curso-b1`,
    [[RAIZ_WIN, '{{RAIZ}}']],
    {...OPCOES_WIN, valorDeCaminho: true},
  );
  assert.equal(dentro, '{{RAIZ}}/casca/curso-b1');
  const fora = normalizarCaminhoDeFixture(String.raw`D:\tmp\pack938-fixture`, [], {...OPCOES_WIN, valorDeCaminho: true});
  assert.equal(fora, '/tmp/pack938-fixture');
  const posix = normalizarCaminhoDeFixture('/tmp/pack938-fixture', [], {valorDeCaminho: true});
  assert.equal(posix, '/tmp/pack938-fixture');
});
