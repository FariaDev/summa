/* Fakes nomeados do git e do projeto para o check de mutantes (#546): o script
   recebe `git` e `project` por parâmetro; estes fakes respondem o diff e os
   arquivos em memória, sem tocar no repositório nem no disco. */

/**
 * Git falso: `changedFiles` é a saída literal de `git diff --name-status -M`;
 * `diffs` mapeia caminho para a saída de `git diff --unified=0`.
 * @param {{changedFiles?: string, head?: string[], diffs?: Record<string, string>}} [input]
 * @returns {{calls: string[], git: object}}
 * @example fakeMutantesGit({changedFiles: 'M\tdesk/src/a.cjs', head: ['desk/src/a.cjs']})
 */
export function fakeMutantesGit({changedFiles = '', head = [], diffs = {}} = {}) {
  const headSet = new Set(head);
  const calls = [];
  return {
    calls,
    git: {
      changedFiles: () => changedFiles,
      diffForFile: (rel) => {
        calls.push(rel);
        return diffs[rel] || '';
      },
      existsAtHead: (rel) => headSet.has(rel),
    },
  };
}

/**
 * Projeto falso em memória: `files` é caminho → conteúdo. `testFiles` assume os
 * `desk/tests/*.test.mjs` presentes no mapa.
 * @param {{files?: Record<string, string>, testFiles?: string[]}} [input]
 * @returns {object}
 * @example fakeMutantesProject({files: {'desk/tests/a.test.mjs': "require('../src/a.cjs')"}})
 */
export function fakeMutantesProject({files = {}, testFiles = undefined} = {}) {
  const entries = new Map(Object.entries(files));
  const tests = testFiles || [...entries.keys()].filter((file) => /^desk\/tests\/[^/]+\.test\.mjs$/.test(file));
  return {
    testFiles: [...tests].sort(),
    read: (rel) => {
      if (!entries.has(rel)) throw new Error(`arquivo ausente no fake: ${rel}`);
      return entries.get(rel);
    },
    exists: (rel) => entries.has(rel),
  };
}
