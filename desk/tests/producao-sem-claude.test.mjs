/* Produção sem o Claude (#721 etapa 2): nenhum chamador de produção pode
   exigir um `claude-*`. Os arquivos `claude-*` em si (e os testes) ainda
   citam o que é deles; fora isso, `require("...claude-...")` tem de sumir —
   é o que deixa a etapa 3 apagar os arquivos sem quebrar a carga do app.
   Equivale a: rg -l "require\\(.*claude-" desk --glob '!tests/**'
   excluindo os próprios `claude-*`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const DESK = path.resolve(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.runtime', 'tests', 'dist']);
const SOURCE = /\.(cjs|mjs|mts|js)$/;

/** Arquivos-fonte chamadores num diretório, recursivo. */
function sourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.test-runtime')) continue;
      out.push(...sourceFiles(path.join(dir, entry.name)));
    } else if (SOURCE.test(entry.name) && !entry.name.startsWith('claude-')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

test('produção não exige nenhum claude-* fora dos próprios arquivos claude-*', () => {
  const offenders = sourceFiles(DESK)
    .filter((file) => !file.includes(`${path.sep}src${path.sep}generated${path.sep}`))
    .filter((file) => /require\(\s*['"][^'"]*claude-/.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(DESK, file));
  assert.deepEqual(offenders, [], `require de claude-* em produção: ${offenders.join(', ')}`);
});
