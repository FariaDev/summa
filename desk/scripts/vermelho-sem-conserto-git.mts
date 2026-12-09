/* Git de verdade do check "vermelho sem o conserto" (#544): resolve o
   merge-base da PR e expõe o diff, a existência de arquivo nos dois lados
   (no commit, nunca na árvore que a restauração suja) e o vaivém da
   produção entre base (#678, primeiro lado) e head (confirmação). */

import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** Operações de git que o check precisa; a base já vem resolvida. */
export type Git = {
  changedFiles: () => string;
  existsAtBase: (rel: string) => boolean;
  existsAtHead: (rel: string) => boolean;
  addedLines: (rel: string, previous?: string) => string;
  restoreFromBase: (rel: string) => void;
  restoreFromHead: (rel: string) => void;
  remove: (rel: string) => void;
};

/**
 * Liga o `Git` ao repositório: o diff é merge-base...head, a existência é
 * `cat-file` no commit (a árvore mente depois que a base é restaurada) e
 * restaurar é `checkout` do lado pedido.
 * @param {string} repo raiz do repositório
 * @param {string} base ref da base (o script resolve o merge-base com o head)
 * @param {string} head ref do head da PR
 * @returns {Git}
 * @example realGit('/repo', 'origin/main', 'HEAD').existsAtBase('desk/src/a.mjs') // true
 */
export function realGit(repo: string, base: string, head: string): Git {
  const run = (args: string[]): string => String(execFileSync('git', ['-c', 'core.quotePath=false', ...args], {cwd: repo, encoding: 'utf8'}));
  const mergeBase = run(['merge-base', base, head]).trim();
  const existsAtRef = (ref: string, rel: string): boolean => {
    try {
      execFileSync('git', ['-c', 'core.quotePath=false', 'cat-file', '-e', `${ref}:${rel}`], {
        cwd: repo,
        stdio: 'ignore',
      });
      return true;
    } catch {
      return false;
    }
  };
  return {
    changedFiles: () => run(['diff', '--name-status', '-M', `${mergeBase}...${head}`]),
    existsAtBase: (rel: string) => existsAtRef(mergeBase, rel),
    existsAtHead: (rel: string) => existsAtRef(head, rel),
    addedLines: (rel: string, previous?: string) => {
      const paths = previous ? [previous, rel] : [rel];
      const diff = run(['diff', '--no-color', '--no-ext-diff', '-M', '-U0', `${mergeBase}...${head}`, '--', ...paths]);
      return diff
        .split(/\r?\n/)
        .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
        .map((line) => line.slice(1))
        .join('\n');
    },
    restoreFromBase: (rel: string) => {
      run(['checkout', mergeBase, '--', rel]);
    },
    restoreFromHead: (rel: string) => {
      run(['checkout', head, '--', rel]);
    },
    remove: (rel: string) => fs.rmSync(path.join(repo, rel), {force: true}),
  };
}
