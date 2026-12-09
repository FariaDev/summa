/* Textos do veredito do check "vermelho sem o conserto" (#544, #678, #682):
   o `judgeRegression` apura os fatos (rodadas Node, de janela e de provas,
   com a produção da base e, quando vermelho, a confirmação com a da PR) e
   este módulo diz o resultado em frase, com os tempos de cada rodada. */

import {windowState} from './vermelho-sem-conserto-janela.mts';
import type {WindowRun} from './vermelho-sem-conserto-janela.mts';
import type {NodeRun} from './vermelho-sem-conserto-node.mts';
import type {ProofRun} from './vermelho-sem-conserto-provas.mts';

/** Veredito final do check. `ok` é o que vira exit 0/1 no CI. */
export type Verdict = {
  state: 'red' | 'green' | 'load-only' | 'not-applicable' | 'fails-on-head';
  ok: boolean;
  testFiles: string[];
  productionFiles: string[];
  nodeTests: string[];
  windowTests: string[];
  windowDropped: string[];
  windowRuns: WindowRun[];
  proofFiles: string[];
  proofRun: ProofRun | null;
  productionActions: string[];
  reason: string;
  output: string;
};

/** Fatos apurados das rodadas, crus, para montar a frase do veredito. */
export type Facts = {
  nodeTests: string[];
  node: NodeRun | null;
  proofFiles: string[];
  proofRun: ProofRun | null;
  windowRuns: WindowRun[];
  windowDropped: string[];
  unrunnable: string[];
  productionActions: string[];
  maxWindowTests: number;
};

function secondsOf(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

function timingLines(facts: Facts): string[] {
  const lines: string[] = [];
  if (facts.node) lines.push(`Testes Node: ${facts.nodeTests.length} arquivo(s) em ${secondsOf(facts.node.ms)}.`);
  if (facts.proofRun) lines.push(`Provas do núcleo: ${facts.proofFiles.length} arquivo(s) em ${secondsOf(facts.proofRun.ms)}.`);
  if (facts.windowRuns.length) {
    const files = facts.windowRuns.reduce((total, run) => total + run.passed.length + run.failed.length + run.skipped.length, 0);
    const ms = facts.windowRuns.reduce((total, run) => total + run.ms, 0);
    lines.push(`Testes de janela: ${files} arquivo(s) em ${secondsOf(ms)}.`);
  }
  if (facts.windowDropped.length) lines.push(`Limite de ${facts.maxWindowTests} testes de janela: ficaram de fora ${facts.windowDropped.join(', ')}.`);
  return lines;
}

function productionLine(facts: Facts): string[] {
  return facts.productionActions.length ? [`Produção revertida: ${facts.productionActions.join('; ')}.`] : [];
}

/**
 * Diz se o corpo da PR traz a linha de motivo da saída de emergência
 * (`Motivo sem-teste-vermelho: <texto>`), que a label sozinha não dispensa
 * (#682). Aceita a linha com `-`, `*` ou `>` na frente.
 * @param {string} body corpo da PR
 * @returns {boolean}
 * @example hasEmergencyReason('Motivo sem-teste-vermelho: tela sem teste de janela') // true
 */
export function hasEmergencyReason(body: string): boolean {
  return /(?:^|\n)[ \t]*(?:>[ \t]*)?(?:[-*][ \t]*)?motivo\s+sem-teste-vermelho\s*:\s*\S+/i.test(body);
}

/** PR de bug sem arquivo de teste tocado: não há prova, então reprova (#682). */
export function notApplicableReason(): string {
  return 'VERMELHO SEM O CONSERTO: reprovado. A PR de bug não cria nem altera arquivo de teste (desk/tests/**, core/laws/**, core/proofs/**): sem teste tocado, não há vermelho que prove o conserto. Escreva o teste de regressão ou use a saída de emergência (label sem-teste-vermelho com o motivo no corpo da PR).';
}

/**
 * Frase do vermelho confirmado dos dois lados (#678): falhou sem a produção
 * da PR e passou com ela.
 * @param {Facts} facts rodadas com a produção da base
 * @param {string[]} confirmedFiles arquivos que passaram com a produção da PR
 * @returns {string}
 * @example redReason(facts, ['desk/tests/calc.test.mjs']) // começa com 'VERMELHO SEM O CONSERTO: ok.'
 */
export function redReason(facts: Facts, confirmedFiles: string[]): string {
  const parts = ['VERMELHO SEM O CONSERTO: ok.'];
  if (facts.node?.red) {
    parts.push(`Sem a produção da PR, o(s) teste(s) ${facts.nodeTests.join(', ')} falhou/falharam (exit ${facts.node.code}).`);
  }
  if (facts.proofRun?.red) {
    parts.push(`Sem a produção da PR, as provas ${facts.proofFiles.join(', ')} falharam.`);
  }
  for (const run of facts.windowRuns) {
    if (!run.failed.length || run.loadOnly) continue;
    parts.push(`Sem a produção da PR, o(s) teste(s) de janela ${run.failed.join(', ')} falhou/falharam.`);
  }
  if (confirmedFiles.length) parts.push(`Com a produção da PR, ${confirmedFiles.join(', ')} passou/passaram.`);
  parts.push('É o teste de regressão que o check procura.');
  parts.push(...productionLine(facts));
  parts.push(...timingLines(facts));
  return parts.join(' ');
}

/**
 * Frase da reprovação por teste verde sem o conserto: nada falhou com a
 * produção da base, então nada prova o conserto.
 * @param {Facts} facts rodadas com a produção da base
 * @returns {string}
 * @example greenReason(facts) // começa com 'VERMELHO SEM O CONSERTO: reprovado.'
 */
export function greenReason(facts: Facts): string {
  const green = [
    ...(facts.node?.green ? facts.nodeTests : []),
    ...(facts.proofRun?.green ? facts.proofFiles : []),
    ...facts.windowRuns.filter((run) => windowState(run) === 'green').flatMap((run) => run.passed),
  ];
  const parts = [
    'VERMELHO SEM O CONSERTO: reprovado.',
    `Com a produção restaurada da base, o(s) teste(s) ${green.join(', ') || 'tocados'} continuou/continuaram verde(s).`,
    'O teste não prova o conserto: escreva uma asserção que falhe sem o comportamento novo.',
  ];
  parts.push(...productionLine(facts));
  parts.push(...timingLines(facts));
  return parts.join(' ');
}

/**
 * Frase da reprovação por falha dos dois lados (#678): falha também com a
 * produção da PR, então não é prova do conserto.
 * @param {Facts} facts rodadas com a produção da base
 * @param {string[]} baseRedFiles arquivos que falharam sem a produção da PR
 * @returns {string}
 * @example failsOnHeadReason(facts, ['desk/tests/calc.test.mjs']) // começa com 'VERMELHO SEM O CONSERTO: reprovado.'
 */
export function failsOnHeadReason(facts: Facts, baseRedFiles: string[]): string {
  const parts = [
    'VERMELHO SEM O CONSERTO: reprovado.',
    `O(s) teste(s) ${baseRedFiles.join(', ') || 'tocados'} falhou/falharam também com a produção da PR, não só sem ela.`,
    'Falha dos dois lados não prova o conserto: corrija a asserção para passar com o comportamento novo — ou era falha preexistente, confira à mão.',
  ];
  parts.push(...productionLine(facts));
  parts.push(...timingLines(facts));
  return parts.join(' ');
}

/**
 * Frase do só carga: nenhum teste rodou sem o conserto — saída explícita
 * para conferência manual, nunca vermelho nem reprovação (#682 mantém).
 * @param {Facts} facts rodadas (quando houve)
 * @param {string} detail o porquê, quando ele já se sabe antes de rodar
 * @returns {string}
 * @example loadOnlyReason(facts, '') // começa com 'SÓ CARGA:'
 */
export function loadOnlyReason(facts: Facts, detail: string): string {
  const code = facts.node?.loadOnly ? ` (exit ${facts.node.code})` : '';
  const parts = [`SÓ CARGA: nenhum teste rodou sem o conserto${code}; confira à mão.`];
  if (detail) parts.push(detail);
  if (facts.node?.loadOnly) {
    parts.push(`O(s) teste(s) ${facts.nodeTests.join(', ')} nem carregam sem a produção da PR (import de módulo novo).`);
  }
  if (facts.proofRun?.loadOnly) {
    parts.push(`As provas do núcleo ${facts.proofFiles.join(', ')} não rodaram sem a produção da PR (bend ausente ou módulo importado que só existe na PR).`);
  }
  for (const run of facts.windowRuns) {
    const total = run.passed.length + run.failed.length + run.skipped.length;
    if (!total) parts.push(`O corredor de ${run.suite} não rodou arquivo nenhum (exit ${run.code}); confira a saída.`);
    if (run.loadOnly) parts.push(`O(s) teste(s) de janela ${run.failed.join(', ')} nem carregam sem a produção da PR.`);
    if (run.skipped.length) parts.push(`Pulado(s): ${run.skipped.join(', ')}.`);
  }
  parts.push(...productionLine(facts));
  parts.push(...timingLines(facts));
  return parts.join(' ');
}
