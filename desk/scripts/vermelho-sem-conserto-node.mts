/* Testes Node do check "vermelho sem o conserto" (#544): roda o lote com
   `node --test` (pelo `Runner` injetado) e lê a saída TAP/spec para separar
   asserção quebrada de erro de carga (módulo novo que só existe na PR). */

import path from 'node:path';
import {LOAD_ERROR} from './vermelho-sem-conserto-janela.mts';
import type {Runner} from './vermelho-sem-conserto-janela.mts';

/** Resultado de uma rodada Node: código, saída, duração e a leitura dela. */
export type NodeRun = {code: number; output: string; ms: number; red: boolean; green: boolean; loadOnly: boolean};

/** Nomes nas linhas de falha do reporter TAP (`not ok`) e do spec (`✖`). */
function failedTestNames(output: string): string[] {
  const names: string[] = [];
  const linePattern = /^(?:not ok \d+ - |✖ )(.+?)(?:\s+\(\d+(?:\.\d+)?ms\))?$/u;
  for (const line of output.split(/\r?\n/)) {
    const match = linePattern.exec(line.trim());
    if (!match) continue;
    const name = match[1].trim();
    if (name && name !== 'failing tests:') names.push(name);
  }
  return names;
}

/** Diz se a linha de falha é do arquivo de teste inteiro, não de um teste que rodou. */
function isTestFileFailure(name: string, nodeTests: string[]): boolean {
  /* O TAP do Windows escapa a barra invertida (`tests\\calc.test.mjs`); some
     com a duplicata antes de comparar. */
  const normalized = name.replace(/\\/g, '/').replace(/\/+/g, '/');
  return nodeTests.some((file) => {
    const relative = file.replace(/^desk\//, '');
    return normalized === file || normalized === relative || normalized === path.posix.basename(file);
  });
}

/** Só conta como vermelho quando uma asserção de um teste que rodou falhou. */
function hasFailedTest(output: string, nodeTests: string[]): boolean {
  return failedTestNames(output).some((name) => !isTestFileFailure(name, nodeTests));
}

/**
 * Roda os testes Node pedidos e classifica a saída: verde quando o lote
 * passa, só carga quando nem carrega (import de módulo novo sem a produção
 * da PR) e vermelho quando uma asserção de teste que rodou falhou.
 * @param {Runner} runner corredor injetado (`node --test` de verdade no main)
 * @param {string[]} nodeTests arquivos `desk/tests/*.test.mjs` do lote
 * @returns {NodeRun}
 * @example runNode(runner, ['desk/tests/calc.test.mjs']).red // true quando a asserção falha sem o conserto
 */
export function runNode(runner: Runner, nodeTests: string[]): NodeRun {
  const started = Date.now();
  const result = runner(nodeTests);
  const ms = Date.now() - started;
  if (result.code === 0) return {...result, ms, red: false, green: true, loadOnly: false};
  if (LOAD_ERROR.test(result.output) && !hasFailedTest(result.output, nodeTests)) {
    return {...result, ms, red: false, green: false, loadOnly: true};
  }
  return {...result, ms, red: true, green: false, loadOnly: false};
}
