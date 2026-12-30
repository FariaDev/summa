// @ts-check
/* Trava a barra overlay determinística nos roteiros Mac ativos:
   -AppleShowScrollBars WhenScrolling impede a calha de flipar para
   clássica se o mouse BT desconectar no meio da captura (caso b11sel).
   phonepar tem dois lançamentos por roteiro (viewer Electron + app). */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const SCRIPTS = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'scripts');
const PIN = "'-AppleShowScrollBars', 'WhenScrolling'";

/** Roteiros Mac ativos e o número de lançamentos de app de cada um. */
const ROTEIROS = [
  ['capturar-par-tela.mjs', 2],
  ['capturar-153-b11editor.mjs', 1],
  ['provar-tauri-b11editor.mjs', 1],
  ['capturar-153-b11f5.mjs', 1],
  ['provar-tauri-b11f5.mjs', 1],
  ['capturar-153-b11f8.mjs', 1],
  ['provar-tauri-b11f8.mjs', 1],
  ['capturar-153-b11f10.mjs', 1],
  ['provar-tauri-b11f10.mjs', 1],
  ['capturar-153-phonepar.mjs', 2],
  ['provar-tauri-phonepar.mjs', 2],
];

test('roteiros Mac ativos: cada lançamento fixa -AppleShowScrollBars WhenScrolling', () => {
  for (const [nome, lancamentos] of ROTEIROS) {
    const fonte = readFileSync(path.join(SCRIPTS, nome), 'utf8');
    const chamadas = fonte.match(/lancarAppIsolado\(/g) ?? [];
    assert.equal(chamadas.length, lancamentos, `${nome}: lançamentos via lancarAppIsolado`);
    const pins = fonte.split(PIN).length - 1;
    assert.equal(pins, lancamentos, `${nome}: um pin ${PIN} por lançamento (evita flip de calha)`);
  }
});
