/* Escolha do paralelismo do `tests/syntax-check.mjs`.
   Sem env, o teto continua o histórico de 8 processos (o CI roda sozinho e
   não divide a máquina). Com `SUMMA_AGENT=1` — sinal explícito de agente (#571),
   quando vários agentes e o Electron dividem o Mac — o teto cai para um quarto
   dos núcleos disponíveis (`availableParallelism()/4`, mínimo 1): num Mac de 8
   núcleos são 2 processos, e o pico de load do push volta a ser o de um ou dois
   agentes, não o de oito `node --check` sustentados por ~30s. `SUMMA_CHECK_JOBS`
   (inteiro ≥ 1) vence os dois casos para ajuste manual; o valor é teto, então
   nunca passa do número de arquivos. */

/**
 * @param options ambiente e máquina observados pelo chamador
 * @param options.env variáveis de ambiente (`SUMMA_CHECK_JOBS`, `SUMMA_AGENT`)
 * @param options.availableParallelism núcleos disponíveis (`os.availableParallelism()`)
 * @param options.fileCount arquivos coletados para checar
 * @returns número de processos do check de sintaxe (≥ 1)
 * @example chooseSyntaxCheckJobs({env: {}, availableParallelism: 8, fileCount: 100}) // 8
 * @example chooseSyntaxCheckJobs({env: {SUMMA_AGENT: '1'}, availableParallelism: 8, fileCount: 100}) // 2
 * @example chooseSyntaxCheckJobs({env: {SUMMA_CHECK_JOBS: '3'}, availableParallelism: 8, fileCount: 100}) // 3
 */
export function chooseSyntaxCheckJobs(options: {
  env: Record<string, string | undefined>;
  availableParallelism: number;
  fileCount: number;
}): number {
  const requested = options.env.SUMMA_CHECK_JOBS;
  if (requested !== undefined) {
    const trimmed = requested.trim();
    if (!/^\d+$/.test(trimmed) || Number(trimmed) < 1) {
      throw new Error(
        `SUMMA_CHECK_JOBS=${JSON.stringify(requested)} inválido: esperado inteiro ≥ 1 (ex.: SUMMA_CHECK_JOBS=2).`,
      );
    }
    return Math.max(1, Math.min(Number(trimmed), options.fileCount || 1));
  }
  if (options.env.SUMMA_AGENT === '1') {
    return Math.max(1, Math.floor(options.availableParallelism / 4));
  }
  return Math.max(1, Math.min(8, options.fileCount || 1));
}
