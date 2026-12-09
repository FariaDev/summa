/* Chave do portão do núcleo (`scripts/core-gate.mjs`).

   O hash tem de cobrir EXATAMENTE o que pode mudar o resultado de
   `build:bend` + `test:proof` + `test:parity`. O que entra:

   - `core/**`: o núcleo Bend, as leis, as provas e os scripts dos três passos;
   - os artefatos gerados (`desk/src/generated`);
   - o runner de paridade (`tests/parity.mjs`), cada verificador
     (`tests/*-parity.mjs` — a MESMA varredura que o runner faz) e tudo o que
     eles importam por caminho relativo: é aí que ficam os hosts comparados
     contra o núcleo (`rpc.cjs`, `state-adapter.cjs`, `src/worklog/worklog.mjs`…), e
     mexer num deles muda o veredito da paridade sem tocar em `core/**`;
   - o `package.json` e o `package-lock.json`, que definem os três passos e
     a versão pinada das dependências deles.

   Fica de fora de propósito o resto de `desk/` (app, testes de
   comportamento, estilo): quem cobre isso é `npm test`, que roda sempre.

   O que a varredura NÃO enxerga: dependência resolvida em tempo de execução
   (caminho montado em string, require condicional) (#681). Por isso
   `import(`/`require(` não literal (template, concatenação, variável) num
   verificador fecha o cache — `gateHash` devolve `hash: null` e o portão roda
   sempre; num host importado só alarga a chave para todo `desk/src` e os
   arquivos da raiz de `desk/`, onde o alvo necessariamente mora. Comentário
   é apagado antes da varredura — menção em prosa não é chamada (#695);
   `tests/coregate.test.mjs` fixa os comportamentos. */
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', '.git', '.runtime']);
const PARITY_SUFFIX = '-parity.mjs';
/* `from './x.mjs'`, `import './x.mjs'` (efeito colateral), `require('./x.cjs')`,
   `import('../x.mjs')` — literal relativo, que é o que dá para resolver sem
   executar o arquivo. */
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"](\.[^'"]+)['"]/g;
/* `import(` ou `require(` cujo argumento não é UM literal simples: template,
   concatenação `'../src/' + 'host.mjs'` (depois do literal vem `+`, não `,`/`)),
   variável, condicional. Qualquer grafia opaca cai aqui sem regex nova (#681). */
const DYNAMIC_CALL = /\b(?:import|require)\s*\(/g;
const SIMPLE_LITERAL = /^\s*(['"])[^'"]+\1\s*[,)]/;

function hasOpaqueDynamicImport(text) {
  for (const match of text.matchAll(DYNAMIC_CALL)) {
    if (!SIMPLE_LITERAL.test(text.slice(match.index + match[0].length))) return true;
  }
  return false;
}

/* Apaga comentários antes de varrer: menção em prosa (um `require()` num
   comentário de `ui-text.mjs`) não é chamada (#695). Cada caractere de
   comentário vira espaço, mantendo quebras de linha e o conteúdo das strings
   — é onde moram os specifiers literais. Máquina de estados mínima (código,
   linha, bloco, strings, template, regex); template tem o texto apagado
   (fica o backtick, que é o que denuncia o import opaco) e `${}` volta a
   código. Regex entra pela heurística do último token (`return /re/`, `= /re/`
   valem; `a / b` é divisão). Sem dependência nova: o portão roda antes do
   `npm ci` em máquina nova. */
const WORDS_BEFORE_REGEX = new Set(['return', 'typeof', 'case', 'delete', 'void', 'in', 'of', 'instanceof', 'new', 'yield', 'await', 'do', 'else']);
const CHARS_BEFORE_REGEX = '([{,=;:?!&|+-*%<>^~';

function stripComments(text) {
  const out = text.split('');
  const blank = (i) => { if (out[i] !== '\n') out[i] = ' '; };
  let mode = 'code';
  const exprStack = [];
  let word = '';
  let canBeRegex = true;
  const endValue = () => { word = ''; canBeRegex = false; };
  const noteCodeChar = (ch) => {
    if (/[\w$]/.test(ch)) { word += ch; canBeRegex = WORDS_BEFORE_REGEX.has(word); return; }
    word = '';
    if (!/\s/.test(ch)) canBeRegex = CHARS_BEFORE_REGEX.includes(ch);
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1] ?? '';
    if (mode === 'line') { if (ch === '\n') mode = 'code'; else blank(i); continue; }
    if (mode === 'block') { blank(i); if (ch === '*' && next === '/') { blank(i + 1); i++; mode = 'code'; } continue; }
    if (mode === 'sq' || mode === 'dq') {
      if (ch === '\\') { i++; continue; }
      if (ch === (mode === 'sq' ? "'" : '"') || ch === '\n') { mode = 'code'; endValue(); }
      continue;
    }
    if (mode === 'tpl') {
      if (ch === '\\') { blank(i); if (i + 1 < text.length) blank(i + 1); i++; continue; }
      if (ch === '`') { mode = 'code'; endValue(); continue; }
      if (ch === '$' && next === '{') { exprStack.push(1); mode = 'code'; canBeRegex = true; i++; continue; }
      blank(i);
      continue;
    }
    if (mode === 'regex' || mode === 'regexClass') {
      if (ch === '\\') { i++; continue; }
      if (ch === '[') mode = 'regexClass';
      else if (ch === ']') mode = 'regex';
      else if (ch === '/' && mode === 'regex') { mode = 'code'; endValue(); }
      else if (ch === '\n') { mode = 'code'; endValue(); }
      continue;
    }
    if (ch === '/' && next === '/') { blank(i); blank(i + 1); i++; mode = 'line'; continue; }
    if (ch === '/' && next === '*') { blank(i); blank(i + 1); i++; mode = 'block'; continue; }
    if (ch === '/' && canBeRegex) { mode = 'regex'; continue; }
    if (ch === "'") { mode = 'sq'; continue; }
    if (ch === '"') { mode = 'dq'; continue; }
    if (ch === '`') { mode = 'tpl'; continue; }
    if (exprStack.length && ch === '{') exprStack[exprStack.length - 1]++;
    if (exprStack.length && ch === '}') {
      exprStack[exprStack.length - 1]--;
      if (exprStack[exprStack.length - 1] === 0) { exprStack.pop(); mode = 'tpl'; endValue(); continue; }
    }
    noteCodeChar(ch);
  }
  return out.join('');
}

function walk(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, {withFileTypes: true});
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

/* Ordem das tentativas: primeiro o caminho como veio, depois as extensões que
   o Node resolveria, depois o index de pasta. */
function candidates(file) {
  return [file, `${file}.mjs`, `${file}.cjs`, `${file}.js`, `${file}.json`, path.join(file, 'index.mjs'), path.join(file, 'index.cjs'), path.join(file, 'index.js')];
}

function resolveSpecifier(from, specifier) {
  const base = path.resolve(path.dirname(from), specifier);
  for (const candidate of candidates(base)) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* tentativa seguinte */
    }
  }
  return null;
}

function withImports(file, out, root, opaque, isEntry) {
  if (out.has(file)) return;
  out.add(file);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return;
  }
  const scanned = stripComments(text);
  if (hasOpaqueDynamicImport(scanned)) opaque[isEntry ? 'entry' : 'deep'] = true;
  for (const match of scanned.matchAll(SPECIFIER)) {
    const target = resolveSpecifier(file, match[1]);
    /* Só o que está na árvore: pacote de `node_modules` não entra na chave
       (quem pina a versão dele é o `package-lock.json`) (#695). */
    const inPackages = target !== null && target.includes(`${path.sep}node_modules${path.sep}`);
    if (target && !inPackages && target.startsWith(root + path.sep)) withImports(target, out, root, opaque, false);
  }
}

/* Arquivos de primeiro nível de `desk/` (os hosts `.cjs`): entram na chave
   alargada quando um host carrega algo por import opaco (#681). */
function topLevelFiles(dir) {
  try {
    return fs.readdirSync(dir, {withFileTypes: true}).filter((e) => e.isFile()).map((e) => path.join(dir, e.name));
  } catch {
    return [];
  }
}

/* O runner roda `tests/*-parity.mjs` por varredura; a chave tem de usar a mesma
   regra, senão um verificador novo entra no portão sem invalidar o cache. */
export function parityEntries(desk) {
  const tests = path.join(desk, 'tests');
  let names;
  try {
    names = fs.readdirSync(tests);
  } catch {
    names = [];
  }
  const entries = [path.join(tests, 'parity.mjs'), ...names.filter((name) => name.endsWith(PARITY_SUFFIX)).sort().map((name) => path.join(tests, name))];
  return entries.filter((file) => fs.existsSync(file));
}

function collectGateFiles({root, desk}) {
  const files = new Set([
    ...walk(path.join(root, 'core')),
    ...walk(path.join(desk, 'src', 'generated')),
  ]);
  const opaque = {entry: false, deep: false};
  for (const entry of parityEntries(desk)) withImports(entry, files, root, opaque, true);
  /* Host com import opaco interno: o alvo não se enumera por literal, então a
     chave cobre por diretório (`desk/src` + raiz de `desk/`) em vez de fechar. */
  if (opaque.deep) {
    for (const file of walk(path.join(desk, 'src'))) files.add(file);
    for (const file of topLevelFiles(desk)) files.add(file);
  }
  for (const name of ['package.json', 'package-lock.json']) {
    const pkg = path.join(desk, name);
    if (fs.existsSync(pkg)) files.add(pkg);
  }
  return {files: [...files].sort(), opaque};
}

/** Lista ordenada dos arquivos que a chave cobre. */
export function gateFiles({root, desk}) {
  return collectGateFiles({root, desk}).files;
}

/** `{hash, count, files}` — o conteúdo e o NOME de cada arquivo entram no hash.
    `hash` é `null` quando um verificador tem import dinâmico não literal
    (#681): cache fechado, o portão roda sempre e nunca reusa verde. */
export function gateHash({root, desk}) {
  const {files, opaque} = collectGateFiles({root, desk});
  if (opaque.entry) return {hash: null, count: files.length, files};
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(path.relative(root, file));
    hash.update('\0');
    hash.update(fs.readFileSync(file));
    hash.update('\0');
  }
  return {hash: hash.digest('hex'), count: files.length, files};
}
