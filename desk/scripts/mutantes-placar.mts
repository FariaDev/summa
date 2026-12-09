/* Placar em Markdown do check de mutantes (#546). Fica separado do diff para
   cada módulo ter uma responsabilidade e caber no teto de 500 linhas; o
   `.github/workflows/mutantes-do-diff.yml` grava este texto no comentário da PR
   e no resumo do job. */

import type {MutationPlan, MutationReport, Mutant} from './mutantes-do-diff.mts';

const MARKER = '<!-- mutantes-do-diff -->';
const MAX_SURVIVORS_LISTED = 40;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, '0')}s`;
}

function code(value: string): string {
  return `\`${String(value).replace(/`/g, '\\`')}\``;
}

function cell(value: string): string {
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function countMutants(mutants: Mutant[]): {killed: number; survived: number; invalid: number; ignored: number} {
  const counts = {killed: 0, survived: 0, invalid: 0, ignored: 0};
  for (const mutant of mutants) {
    if (mutant.status === 'Killed' || mutant.status === 'Timeout') counts.killed += 1;
    else if (mutant.status === 'Survived' || mutant.status === 'NoCoverage') counts.survived += 1;
    else if (mutant.status === 'RuntimeError' || mutant.status === 'CompileError') counts.invalid += 1;
    else if (mutant.status === 'Ignored') counts.ignored += 1;
  }
  return counts;
}

function survivorRow(mutant: Mutant): string {
  const status = mutant.status === 'NoCoverage' ? 'sem cobertura' : 'sobreviveu';
  const change = mutant.replacement ? `${mutant.mutator} → ${code(mutant.replacement)}` : mutant.mutator;
  return `| ${code(`${mutant.file}:${mutant.line}`)} | ${status} | ${cell(change)} |`;
}

function isTimeoutError(message: string): boolean {
  return /ETIMEDOUT|timed?\s*out|tempo esgotado/i.test(String(message || ''));
}

/* Arquivo que a rodada não mediu, com o motivo (#750): sem teste, erro ou
   tempo. Sem esta lista, erro e tempo somavam zero e liam como placar medido. */
function notMeasured(report: MutationReport): string[] {
  const items: string[] = [];
  const seen = new Set<string>();
  const add = (file: string, reason: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    items.push(`${code(file)} (${reason})`);
  };
  for (const file of report.plan.noTest) add(file, 'sem teste mapeado');
  for (const file of report.skippedByTime) add(file, 'tempo');
  for (const error of report.errors) add(error.file, isTimeoutError(error.message) ? 'tempo' : 'erro no Stryker');
  for (const file of report.plan.skipped) add(file, 'fora da amostra');
  return items;
}

function notApplicable(plan: MutationPlan): string {
  const reason = plan.noTest.length
    ? `NÃO APLICÁVEL: os arquivos de produção do diff não têm teste Node mapeado (${plan.noTest.map(code).join(', ')}) — não medido. O mutante sobreviveria por falta de teste, mas não há suíte para rodar.`
    : 'NÃO APLICÁVEL: a PR não altera arquivo de produção que o Stryker muta (JS/TS em `desk/`, fora de tests/, scripts/, runtime, build, estudo e generated).';
  return [MARKER, '### Mutantes do diff', '', reason].join('\n');
}

/**
 * Monta o placar em Markdown do comentário da PR: resumo, sobreviventes com
 * arquivo:linha, amostra, arquivos sem teste e erros.
 * @param {MutationReport} report saída de `judgeMutation`
 * @returns {string}
 * @example formatScoreboard(report).startsWith('<!-- mutantes-do-diff -->') // true
 */
export function formatScoreboard(report: MutationReport): string {
  /* Tudo parado pelo orçamento não é "não aplicável" (#683): o motivo é o
     tempo esgotado, que a seção Amostra deste mesmo placar já declara. */
  if (!report.runs.length && !report.errors.length && !report.skippedByTime.length) return notApplicable(report.plan);
  const mutants = report.runs.flatMap((run) => run.mutants);
  const counts = countMutants(mutants);
  const valid = counts.killed + counts.survived;
  const score = valid ? Math.round((counts.killed / valid) * 100) : null;
  const lines = [
    MARKER,
    '### Mutantes do diff',
    '',
    'Stryker nos arquivos de produção alterados; informativo (#546), sem reprovar a PR.',
    '',
    `**Placar:** ${plural(counts.killed, 'morto', 'mortos')}, ${plural(counts.survived, 'sobrevivente', 'sobreviventes')}` +
      `${counts.invalid ? `, ${plural(counts.invalid, 'inválido', 'inválidos')}` : ''}` +
      ` — ${score === null ? 'sem mutantes válidos' : `${score}% dos válidos`} em ${plural(report.runs.length, 'arquivo', 'arquivos')}.` +
      ` Tempo: ${formatDuration(report.elapsedMs)} de ${formatDuration(report.budgetMs)}.`,
  ];
  const survivors = mutants
    .filter((mutant) => mutant.status === 'Survived' || mutant.status === 'NoCoverage')
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
  if (survivors.length) {
    lines.push('', '| Arquivo:linha | Status | Mutação |', '|---|---|---|');
    for (const mutant of survivors.slice(0, MAX_SURVIVORS_LISTED)) lines.push(survivorRow(mutant));
    if (survivors.length > MAX_SURVIVORS_LISTED) {
      lines.push('', `_... e mais ${survivors.length - MAX_SURVIVORS_LISTED} sobreviventes no log do job._`);
    }
  }
  const outside = [...report.plan.skipped, ...report.skippedByTime];
  if (report.plan.sampled || outside.length) {
    const stopped = report.skippedByTime.length ? ` Tempo esgotado: ${report.skippedByTime.map(code).join(', ')}.` : '';
    lines.push('', `**Amostra:** ${report.plan.selectedLines} de ${report.plan.totalLines} linhas alteradas.` +
      `${outside.length ? ` Fora da rodada: ${outside.map(code).join(', ')}.` : ''}${stopped}`);
  }
  const unmeasured = notMeasured(report);
  if (unmeasured.length) {
    lines.push('', `**Não medido:** ${unmeasured.join(', ')}.`);
  }
  if (report.plan.noTest.length) {
    lines.push('', `**Sem teste mapeado:** ${report.plan.noTest.map(code).join(', ')} — nenhum \`desk/tests/*.test.mjs\` alcança o arquivo (import, require, createRequire ou import(), direto ou por intermediário).`);
  }
  if (report.errors.length) {
    lines.push('', '**Erros:**');
    for (const error of report.errors) lines.push(`- ${code(error.file)}: ${cell(error.message)}`);
  }
  lines.push('', '<sub>Job informativo da #546; a decisão de virar obrigatório é depois da avaliação de 2 semanas.</sub>');
  return lines.join('\n');
}
