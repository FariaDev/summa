/* Fake nomeado do Stryker (#546): o check recebe `runner` por parâmetro e os
   testes não instalam nem abrem o Stryker de verdade. Cada chamada guarda
   arquivo, faixas, testes e o tempo recebido; `mutantsByFile` devolve o que o
   relatório real devolveria. */

/**
 * Runner falso do Stryker.
 * @param {{mutantsByFile?: Record<string, Array<object>>, errorsByFile?: Record<string, string>, durationMs?: number}} [input]
 * @returns {{calls: Array<object>, runner: (input: object) => {mutants: Array<object>, durationMs: number}}}
 * @example const {calls, runner} = fakeMutantesStryker({mutantsByFile: {'desk/src/a.cjs': [mutante]}})
 */
export function fakeMutantesStryker({mutantsByFile = {}, errorsByFile = {}, durationMs = 5} = {}) {
  const calls = [];
  return {
    calls,
    runner: (input) => {
      calls.push({...input, ranges: [...input.ranges], tests: [...input.tests]});
      if (errorsByFile[input.file]) throw new Error(errorsByFile[input.file]);
      return {mutants: mutantsByFile[input.file] || [], durationMs};
    },
  };
}
