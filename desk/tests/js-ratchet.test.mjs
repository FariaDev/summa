/* Catraca de arquivos JS em desk/: impede novos .cjs/.js fora de tests/ e
   src/generated/, e impede novos .mjs nas áreas só-Node (raiz de desk/,
   scripts/, src/study-data/ e src/extensions/summa-mcp/). Módulo novo do
   processo principal ou de script nasce em .mts dentro de desk/src/ ou
   desk/scripts/. Módulos de renderer em desk/src/**\/*.mjs ficam fora da trava
   porque o Electron carrega o HTML direto do fonte sem bundler (Chromium não
   executa .mts) e já passam por `// @ts-check` + `strictNullChecks`.
   A lista em `scripts/js-legacy-files.json` só encolhe. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const DESK = path.resolve(import.meta.dirname, '..');
const SKIPPED_DIRS = new Set(['node_modules', 'tests', 'assets', 'out', 'vendor']);
const NODE_ONLY_MJS_PREFIXES = ['scripts/', 'src/study-data/', 'src/extensions/summa-mcp/'];

/**
 * Diz se um caminho relativo a `desk/` entra no escopo congelado de JS legado.
 * @param {string} rel caminho relativo a `desk/` com `/`
 * @returns {boolean}
 * @example isFrozenJsPath('src/agents/novo.cjs') // true
 */
export function isFrozenJsPath(rel) {
  if (rel.startsWith('src/generated/') || rel.startsWith('tests/')) return false;
  if (rel.endsWith('.cjs') || rel.endsWith('.js')) return true;
  if (!rel.endsWith('.mjs')) return false;
  if (!rel.includes('/')) return true;
  return NODE_ONLY_MJS_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

/**
 * Compara os arquivos JS encontrados com a lista congelada.
 * @param {string[]} found arquivos encontrados no escopo congelado
 * @param {string[]} frozen lista registrada em `scripts/js-legacy-files.json`
 * @returns {{fresh: string[], gone: string[], duplicates: string[], unsorted: boolean}}
 * @example judgeJsRatchet(['a.cjs', 'b.cjs'], ['a.cjs']) // {fresh: ['b.cjs'], gone: [], duplicates: [], unsorted: false}
 */
export function judgeJsRatchet(found, frozen) {
  const seen = new Set();
  const duplicates = [];
  for (const file of frozen) {
    if (seen.has(file)) duplicates.push(file);
    seen.add(file);
  }
  const foundSet = new Set(found);
  const fresh = found.filter((file) => !seen.has(file)).sort();
  const gone = [...seen].filter((file) => !foundSet.has(file)).sort();
  const unsorted = frozen.some((file, index) => index > 0 && frozen[index - 1] > file);
  return {fresh, gone, duplicates, unsorted};
}

function listFrozenJsFiles(dir = DESK, prefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (entry.name.startsWith('.')) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (SKIPPED_DIRS.has(entry.name) || rel === 'src/generated') continue;
      out.push(...listFrozenJsFiles(path.join(dir, entry.name), rel));
    } else if (isFrozenJsPath(rel)) {
      out.push(rel);
    }
  }
  return out.sort();
}

test('isFrozenJsPath congela .cjs/.js e .mjs só-Node, e libera .mts e .mjs de renderer', () => {
  assert.equal(isFrozenJsPath('novo-host.cjs'), true);
  assert.equal(isFrozenJsPath('src/agents/novo.cjs'), true);
  assert.equal(isFrozenJsPath('src/helper.js'), true);
  assert.equal(isFrozenJsPath('novo-raiz.mjs'), true);
  assert.equal(isFrozenJsPath('scripts/novo-script.mjs'), true);
  assert.equal(isFrozenJsPath('src/study-data/novo.mjs'), true);
  assert.equal(isFrozenJsPath('src/extensions/summa-mcp/novo.mjs'), true);

  assert.equal(isFrozenJsPath('src/agents/novo.mts'), false);
  assert.equal(isFrozenJsPath('scripts/novo-script.mts'), false);
  assert.equal(isFrozenJsPath('src/chat/novo-painel.mjs'), false);
  assert.equal(isFrozenJsPath('src/pdf/novo.mjs'), false);
  assert.equal(isFrozenJsPath('src/generated/foo.core.js'), false);
  assert.equal(isFrozenJsPath('tests/novo.test.mjs'), false);
});

test('judgeJsRatchet reprova arquivo JS novo, entrada obsoleta, duplicata e fora de ordem', () => {
  assert.deepEqual(
    judgeJsRatchet(['a.cjs', 'novo.cjs'], ['b.cjs', 'a.cjs', 'a.cjs']),
    {fresh: ['novo.cjs'], gone: ['b.cjs'], duplicates: ['a.cjs'], unsorted: true},
  );
  assert.deepEqual(
    judgeJsRatchet(['a.cjs', 'b.cjs'], ['a.cjs', 'b.cjs']),
    {fresh: [], gone: [], duplicates: [], unsorted: false},
  );
});

test('nenhum arquivo JS novo entra no escopo congelado de desk/ e a lista só encolhe', () => {
  const {files: frozen} = JSON.parse(fs.readFileSync(path.join(DESK, 'scripts', 'js-legacy-files.json'), 'utf8'));
  const found = listFrozenJsFiles();
  const {fresh, gone, duplicates, unsorted} = judgeJsRatchet(found, frozen);
  assert.deepEqual(
    fresh,
    [],
    `arquivo JS novo fora da lista legada: ${fresh.join(', ')}. Escreva módulo novo de Node/main ou script em .mts dentro de desk/src/ ou desk/scripts/ (veja AGENTS.md).`,
  );
  assert.deepEqual(
    gone,
    [],
    `arquivo já migrado ou removido continua em scripts/js-legacy-files.json: ${gone.join(', ')}. Tire-o da lista (ela só encolhe).`,
  );
  assert.deepEqual(duplicates, [], `entradas repetidas em scripts/js-legacy-files.json: ${duplicates.join(', ')}`);
  assert.equal(unsorted, false, 'mantenha scripts/js-legacy-files.json em ordem alfabética.');
});

/* Catraca do estado tipado (#690-4): `S.panels`/`S.library`/`S.bookmarks`
   nascem tipados no `state.mjs`; cast por arquivo sobre esses campos mentia
   em silêncio quando o estado mudasse. Cast novo sobre eles reprova aqui. */
const CAST_FIELDS = /\bS\.(panels|library|bookmarks)\b/;

/**
 * Linhas (1-based) com cast sobre `S.panels`/`S.library`/`S.bookmarks`: inline
 * (cast inline sobre `S.` ou anotação `@type` logo acima da atribuição).
 * @param {string} text conteúdo do arquivo
 * @returns {number[]}
 * @example castLinesSobreEstado(anotacaoAcimaDe('const panels=S.panels;')) // [1]
 */
export function castLinesSobreEstado(text) {
  const lines = String(text).split('\n');
  const hits = [];
  lines.forEach((line, index) => {
    if (!/@type/.test(line)) return;
    const next = lines[index + 1] ?? '';
    if (/\*\/\s*\(S\.(panels|library|bookmarks)\b/.test(line) || CAST_FIELDS.test(next) || /=\s*S\s*;/.test(next)) hits.push(index + 1);
  });
  return hits;
}

function listRendererMjs(dir = path.join(DESK, 'src'), prefix = 'src') {
  const found = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (entry.name.startsWith('.')) continue;
    const rel = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      if (rel !== 'src/generated') found.push(...listRendererMjs(path.join(dir, entry.name), rel));
    } else if (entry.name.endsWith('.mjs') && rel !== 'src/state.mjs') {
      found.push(path.join(DESK, rel));
    }
  }
  return found;
}

test('castLinesSobreEstado pega inline e anotação acima da atribuição (#690-4)', () => {
  assert.deepEqual(castLinesSobreEstado('/** @type {PdfPanel[]} */\nconst panels=S.panels;'), [1]);
  assert.deepEqual(castLinesSobreEstado('const x=/** @type {any} */ (S.library);'), [1]);
  assert.deepEqual(castLinesSobreEstado('/** @type {Estado} */\nconst estado=S;'), [1]);
  assert.deepEqual(castLinesSobreEstado('const panels=S.panels;'), []);
});

test('nenhum cast sobre S.panels/library/bookmarks fora do state.mjs (#690-4)', () => {
  const offenders = [];
  for (const file of listRendererMjs()) {
    for (const line of castLinesSobreEstado(fs.readFileSync(file, 'utf8'))) {
      offenders.push(`${path.relative(DESK, file)}:${line}`);
    }
  }
  assert.deepEqual(offenders, [], `cast sobre o estado tipado fora do state.mjs: ${offenders.join(', ')}. Tipou em state.mjs, use o campo como está.`);
});
