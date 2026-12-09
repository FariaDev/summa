/* Portão de evidência visual (#522): a 1.5.0 saiu depois de mais de cem PRs
   mesclados sem ninguém abrir o app. PR que mexe em tela agora precisa mostrar
   antes/depois no corpo; o job `.github/workflows/evidencia-visual.yml` roda
   este script só em pull_request e reroda quando o corpo é editado.

   Critério de "mexeu em tela" (testado em `tests/visual-evidence.test.mjs`):
   - conta todo arquivo alcançável pelo grafo de imports a partir de
     `desk/renderer.mjs`, dos `.html` do app e do gerador do HTML do Quadro
     (`desk/src/quadro/kit-roteiro/documento.cjs`); o grafo lê `import`/
     `import()` (inclusive template literal estático, sem interpolação),
     `require`/`createRequire(...)()` em `.mjs`/`.mts`/`.js`/`.cjs`, o
     `src`/`href` dos HTML e o `@import`/`url(...)` dos CSS — é assim que
     fonte e imagem referenciadas (ex.: `url("fonts/...woff2")` de
     `fonts.css`, ligado por `@import` em `desk-areas.css`) entram;
   - contam sempre `*.css`, os `.html` do app, `desk/src/locales/*.json` e os
     `generated/*.core.js` alcançados; as 4 variantes do ícone de marca
     (`integral-<tema>-<acento>-128.png`, montadas por template literal em
     `accent-state.mjs`, que regex não resolve) contam sempre;
   - specifier interpolado (``import(`./${nome}.mjs`)``) ou concatenado não é
     resolvível estaticamente e fica fora por construção — limite conhecido:
     tocar o importador conta, e é ele que aparece no diff;
   - `study-data/**` e `extensions/summa-mcp/**` ficam de fora;
   - a única exceção é a allowlist explícita de lógica pura em
     `scripts/visual-pure-allowlist.json` (vazia desde a #680: os `indice-*`
     calculam caixa/posição de layout e `quizcard`/`hifenizacao`/`cards/input`
     decidem conteúdo visível); o teste falha se um item da lista tocar DOM
     de forma óbvia. Falso positivo custa uma captura; falso negativo é o que
     este portão evita.

   A evidência é removida de cercas ``` e comentários <!-- --> antes da
   leitura; exige linhas ancoradas `Antes:` e `Depois:` com imagem própria,
   aceita só imagem hospedada no GitHub (sem rede), rejeita repetição
   (ignorando query/fragmento) e data URI.

   Uso no CI:
     node scripts/visual-evidence.mts --diff-file <name-status> --body-file <corpo>
     [--root <raiz-do-grafo> --allowlist-file <allowlist.json>]
   O arquivo de diff tem uma linha `git diff --name-status -M base...head` por
   linha. A saída é 0 quando passa, 1 quando falta evidência e 2 no uso errado.
   Sem as flags, raiz e allowlist derivam da posição do script (uso local).
   No CI o job roda a cópia da base com as duas flags apontando para o checkout
   da base (#679): a PR não edita o portão que a confere — mudança no script ou
   na allowlist só vale a partir da mesclagem, e quem depende dela nesta PR
   precisa da evidência como qualquer mudança de tela. */

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export type DiffEntry = {status: string; similarity: number | null; paths: string[]};
export type ScreenOptions = {
  root?: string;
  readFile?: (rel: string) => string;
  htmlFiles?: string[];
  allowlist?: string[];
  allowlistFile?: string;
};
export type VisualEvidenceVerdict = {
  ok: boolean;
  screenFiles: string[];
  images: number;
  before: boolean;
  after: boolean;
  problem: string;
};
type EvidenceCounts = {
  images: number;
  beforeImages: number;
  afterImages: number;
  emptyLabels: string[];
  duplicates: string[];
  dataUris: string[];
  untrusted: string[];
};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');
const ALLOWLIST_FILE = path.join(HERE, 'visual-pure-allowlist.json');
const NODE_ONLY = /^desk\/src\/(?:study-data|extensions\/summa-mcp)\//;
const SKIPPED_DIRECTORIES = /(^|\/)(node_modules|out|vendor|\.runtime)(\/|$)/;
// Template literal só casa sem interpolação: [^`$]+ recusa `${...}`, que é
// irresolúvel estaticamente (limite declarado no cabeçalho) — #680.
const IMPORT = /(?:from\s+|import\s*\(\s*|import\s+)(?:'([^']+)'|"([^"]+)"|`([^`$]+)`)/g;
const REQUIRE = /\brequire\(\s*(?:'([^']+)'|"([^"]+)"|`([^`$]+)`)\s*\)/g;
const CREATE_REQUIRE = /\bcreateRequire\s*\([^)]*\)\s*\(\s*(?:'([^']+)'|"([^"]+)"|`([^`$]+)`)\s*\)/g;
const CSS_IMPORT = /@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)')/gi;
const CSS_URL = /url\(\s*(?:"([^"]+)"|'([^']+)'|([^)\s'"]+))\s*\)/gi;
const ASSET_FILE = /\.(?:woff2?|png|jpe?g|gif|ico|svg)$/i;
const HTML_REF = /\b(?:src|href)\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
const EVIDENCE_HEADING = /^\s*evid[êe]ncia\b/i;
const LABEL_LINE = /^\s*(?:[-*+]\s+)?(?:\*\*)?(antes|depois)(?:\*\*)?\s*:\s*(.*)$/i;
const UI_ROOTS = ['desk/renderer.mjs', 'desk/src/quadro/kit-roteiro/documento.cjs'];

function defaultReadFile(options: ScreenOptions): (rel: string) => string {
  if (options.readFile) return options.readFile;
  const root = options.root || REPO_ROOT;
  return (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
}

function readAllowlist(allowlistFile: string = ALLOWLIST_FILE): string[] {
  try {
    const data = JSON.parse(fs.readFileSync(allowlistFile, 'utf8'));
    return Array.isArray(data?.files) ? data.files.filter((item: unknown) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function listHtmlFiles(options: ScreenOptions): string[] {
  if (options.htmlFiles) return options.htmlFiles;
  const root = path.join(options.root || REPO_ROOT, 'desk');
  const found: string[] = [];
  const walk = (dir: string, prefix: string): void => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      if (entry.name.startsWith('.') || ['node_modules', 'out', 'vendor', 'tests'].includes(entry.name)) continue;
      const rel = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), rel);
      else if (entry.name.endsWith('.html')) found.push(rel);
    }
  };
  walk(root, 'desk');
  return found;
}

/** Normaliza um caminho de diff para `desk/...` com barra. */
export function normalizePath(file: string): string {
  return String(file || '').trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

/**
 * Lê a saída de `git diff --name-status -M`. Renomeios viram `{status:'R',
 * similarity:100, paths:[antigo, novo]}`.
 * @param {string} text saída do git
 * @returns {DiffEntry[]}
 * @example parseDiff('M\tdesk/a.mjs\nR100\told.mjs\tnew.mjs')
 */
export function parseDiff(text: string): DiffEntry[] {
  const entries: DiffEntry[] = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [rawStatus, ...rawPaths] = line.split('\t');
    const match = /^([ACDMRTUXB])(\d{1,3})?$/.exec(rawStatus.trim());
    if (!match) continue;
    entries.push({
      status: match[1],
      similarity: match[2] ? Number(match[2]) : null,
      paths: rawPaths.map((item) => normalizePath(item.replace(/^"(.*)"$/, '$1'))).filter(Boolean),
    });
  }
  return entries;
}

/**
 * Caminhos que representam mudança de conteúdo. `R100`/`C100` são ignorados;
 * renomeio com edição devolve os dois caminhos.
 * @param {DiffEntry[]} entries
 * @returns {string[]}
 * @example changedPaths(parseDiff('R100\ta.mjs\tb.mjs')) // []
 */
export function changedPaths(entries: DiffEntry[]): string[] {
  const paths = new Set<string>();
  for (const entry of entries) {
    const move = entry.status === 'R' || entry.status === 'C';
    if (move && entry.similarity === 100) continue;
    for (const file of entry.paths) paths.add(file);
  }
  return [...paths];
}

/** Arquivos do próprio portão: mudá-los na PR não muda o veredito dela (#679). */
export const GATE_FILES = [
  'desk/scripts/visual-evidence.mts',
  'desk/scripts/visual-pure-allowlist.json',
  '.github/workflows/evidencia-visual.yml',
];

/**
 * Arquivos do portão tocados pelo diff, para avisar no log do job.
 * @param {DiffEntry[]} entries saída de parseDiff
 * @returns {string[]} subset de GATE_FILES presente no diff
 * @example gateFilesTouched(parseDiff('M\tdesk/scripts/visual-pure-allowlist.json')) // ['desk/scripts/visual-pure-allowlist.json']
 */
export function gateFilesTouched(entries: DiffEntry[]): string[] {
  const changed = new Set(changedPaths(entries));
  return GATE_FILES.filter((file) => changed.has(file));
}

function matchedSpec(match: RegExpMatchArray): string {
  return match.slice(1).find((value) => value !== undefined) ?? '';
}

function specifiersOf(text: string, patterns: RegExp[]): string[] {
  const found: string[] = [];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) found.push(matchedSpec(match));
  }
  return found;
}

/**
 * Specifiers de código JS/TS (`import`/`import()`/`from`, `require`,
 * `createRequire(...)()` com literal) — mesmo leitor do grafo (#712),
 * reusado pelo mapeamento do mutantes do diff (#750).
 * @param {string} text conteúdo do arquivo
 * @returns {string[]} specifiers sem repetição, ordenados
 * @example codeImportSpecifiers("require('../a.cjs')") // ['../a.cjs']
 */
export function codeImportSpecifiers(text: string): string[] {
  return [...new Set(specifiersOf(String(text || ''), [IMPORT, REQUIRE, CREATE_REQUIRE]))].sort();
}

function cssRefUsable(value: string): boolean {
  // data:, http: e absoluto não são arquivo do repo; relativo sem `./`
  // (`fonts/x.woff2`) é o caso real do fonts.css — #680.
  return Boolean(value) && !/^(?:[a-z][a-z0-9+.-]*:|#|\/)/i.test(value);
}

function refsOf(rel: string, text: string): string[] {
  if (ASSET_FILE.test(rel)) return [];
  const found: string[] = [];
  found.push(...specifiersOf(text, [IMPORT]).filter((spec) => spec.startsWith('.')));
  if (/\.(?:mjs|mts|js|cjs)$/i.test(rel)) {
    found.push(...specifiersOf(text, [REQUIRE, CREATE_REQUIRE]).filter((spec) => spec.startsWith('.')));
  }
  if (rel.endsWith('.html')) {
    for (const match of text.matchAll(HTML_REF)) {
      const value = match[1] || match[2];
      if (value && !/^(?:[a-z]+:|#|\/)/i.test(value)) found.push(value);
    }
  }
  if (rel.endsWith('.css')) {
    for (const pattern of [CSS_IMPORT, CSS_URL]) {
      for (const match of text.matchAll(pattern)) {
        const value = matchedSpec(match);
        if (cssRefUsable(value)) found.push(value);
      }
    }
  }
  return found;
}

function resolveRelative(from: string, spec: string, readFile: (rel: string) => string): string | null {
  const clean = spec.split(/[?#]/)[0];
  if (!clean) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), clean));
  const candidates = [base, `${base}.mjs`, `${base}.mts`, `${base}.js`, `${base}.cjs`, `${base}.json`, `${base}.css`, `${base}.html`, `${base}/index.mjs`];
  for (const candidate of candidates) {
    try {
      readFile(candidate);
      return candidate;
    } catch {
      /* tenta a próxima extensão */
    }
  }
  return null;
}

function reachableFiles(options: ScreenOptions): Set<string> {
  const readFile = defaultReadFile(options);
  const seeds = [...UI_ROOTS, ...listHtmlFiles(options)];
  const seen = new Set<string>();
  const queue = [...seeds];
  while (queue.length) {
    const rel = queue.shift() as string;
    if (seen.has(rel)) continue;
    seen.add(rel);
    let text: string;
    try {
      text = readFile(rel);
    } catch {
      continue;
    }
    for (const spec of refsOf(rel, text)) {
      const next = resolveRelative(rel, spec, readFile);
      if (next && !seen.has(next)) queue.push(next);
    }
  }
  return seen;
}

function alwaysScreen(rel: string): boolean {
  // Montadas por template literal em accent-state.mjs:34 (`integral-${...}-128.png`):
  // regex nenhuma resolve a interpolação, então as 4 variantes runtime contam — #680.
  if (/^desk\/assets\/app-icon\/integral-(?:light|dark)-(?:graphite|violet)-128\.png$/i.test(rel)) return true;
  if (/^desk\/renderer\.mjs$/i.test(rel)) return true;
  if (/^desk\/src\/quadro\/kit-roteiro\/documento\.cjs$/i.test(rel)) return true;
  if (/^desk\/.*\.css$/i.test(rel)) return true;
  if (/^desk\/[^/]+\.html$/i.test(rel)) return true;
  if (/^desk\/src\/(?:.+\/)?[^/]+\.html$/i.test(rel)) return true;
  return /^desk\/src\/locales\/[^/]+\.json$/i.test(rel);
}

/**
 * Filtra os caminhos que mexem na tela segundo o critério do topo.
 * @param {DiffEntry[]} entries saída de parseDiff
 * @param {ScreenOptions} [options] raiz, leitor, HTMLs e allowlist para os testes
 * @returns {string[]} caminhos normalizados, sem repetição
 * @example screenFiles(parseDiff('M\tdesk/src/chat/chat.mjs'))
 */
export function screenFiles(entries: DiffEntry[], options: ScreenOptions = {}): string[] {
  const reachable = reachableFiles(options);
  const allow = new Set(options.allowlist ?? readAllowlist(options.allowlistFile));
  const found = new Set<string>();
  for (const rel of changedPaths(entries)) {
    if (SKIPPED_DIRECTORIES.test(rel) || NODE_ONLY.test(rel) || allow.has(rel)) continue;
    if (alwaysScreen(rel) || reachable.has(rel)) found.add(rel);
  }
  return [...found];
}

function stripIgnored(body: string): string {
  return String(body ?? '').replace(/```[\s\S]*?```/g, '').replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * Extrai a seção de evidência do corpo da PR, do título até o próximo heading
 * de nível igual ou maior, depois de remover cercas ``` e comentários HTML.
 * @param {string} body corpo da PR
 * @returns {{level: number, text: string} | null}
 * @example evidenceSection('## Evidência\nAntes: ![a](https://github.com/user-attachments/assets/a)\n') // {level: 2, text: 'Antes: ...'}
 */
export function evidenceSection(body: string): {level: number; text: string} | null {
  const lines = stripIgnored(body).split(/\r?\n/);
  let start = -1;
  let level = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const match = /^(#{1,6})\s+(.*)$/.exec(lines[index]);
    if (match && EVIDENCE_HEADING.test(match[2])) {
      start = index;
      level = match[1].length;
      break;
    }
  }
  if (start < 0) return null;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    const match = /^(#{1,6})\s+/.exec(lines[index]);
    if (match && match[1].length <= level) {
      end = index;
      break;
    }
  }
  return {level, text: lines.slice(start + 1, end).join('\n')};
}

function imageUrls(text: string): string[] {
  const urls: string[] = [];
  for (const match of text.matchAll(/!\[[^\]]*\]\(\s*([^)\s]+)(?:\s+[^)]*)?\)/g)) urls.push(match[1].replace(/^<|>$/g, ''));
  for (const match of text.matchAll(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>/gi)) urls.push(match[1] || match[2] || match[3]);
  return urls;
}

function githubImage(raw: string): {url: string; allowed: boolean; data: boolean} {
  const value = String(raw || '').trim();
  if (/^data:/i.test(value)) return {url: value, allowed: false, data: true};
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return {url: value, allowed: false, data: false};
  }
  parsed.search = '';
  parsed.hash = '';
  const host = parsed.hostname.toLowerCase();
  let allowed = false;
  if (parsed.protocol === 'https:') {
    if (host === 'github.com') allowed = parsed.pathname.startsWith('/user-attachments/');
    else if (host === 'private-user-images.githubusercontent.com' || host === 'user-images.githubusercontent.com') allowed = parsed.pathname.length > 1;
    else if (host === 'raw.githubusercontent.com') allowed = /^\/FariaDev\/summa\/[0-9a-f]{40}\//i.test(parsed.pathname);
  }
  return {url: parsed.href, allowed, data: false};
}

/**
 * Conta as imagens ancoradas em linhas `Antes:`/`Depois:`. Prosa solta com as
 * palavras não conta; cada linha precisa da própria imagem. A repetição ignora
 * query/fragmento e só imagem do GitHub é aceita.
 * @param {string} body corpo da PR
 * @returns {EvidenceCounts}
 * @example visualEvidence('## Evidência\nAntes: ![a](https://github.com/user-attachments/assets/a)\nDepois: ![b](https://github.com/user-attachments/assets/b)').beforeImages // 1
 */
export function visualEvidence(body: string): EvidenceCounts {
  const section = evidenceSection(body);
  const counts: EvidenceCounts = {images: 0, beforeImages: 0, afterImages: 0, emptyLabels: [], duplicates: [], dataUris: [], untrusted: []};
  if (!section) return counts;
  const seen = new Set<string>();
  for (const line of section.text.split(/\r?\n/)) {
    const label = LABEL_LINE.exec(line);
    if (!label) continue;
    const urls = imageUrls(label[2]);
    if (!urls.length) counts.emptyLabels.push(label[1]);
    for (const raw of urls) {
      const image = githubImage(raw);
      counts.images += 1;
      if (label[1].toLowerCase() === 'antes') counts.beforeImages += 1;
      else counts.afterImages += 1;
      if (image.data) counts.dataUris.push(raw.slice(0, 40));
      else if (!image.allowed) counts.untrusted.push(raw.slice(0, 80));
      else if (seen.has(image.url)) counts.duplicates.push(image.url);
      else seen.add(image.url);
    }
  }
  return counts;
}

/**
 * Decide se a PR cumpriu a evidência visual. Sem arquivo de tela, passa sem
 * olhar o corpo; com tela, exige as duas linhas ancoradas com imagens próprias,
 * hospedadas no GitHub, sem repetição e sem data URI.
 * @param {{diff: DiffEntry[], body: string} & ScreenOptions} input
 * @returns {VisualEvidenceVerdict}
 * @example judgeVisualEvidence({diff: parseDiff('M\tdesk/renderer.mjs'), body: ''}).ok // false
 */
export function judgeVisualEvidence({diff, body, root, readFile, htmlFiles, allowlist, allowlistFile}: {diff: DiffEntry[]; body: string} & ScreenOptions): VisualEvidenceVerdict {
  const screens = screenFiles(diff, {root, readFile, htmlFiles, allowlist, allowlistFile});
  const evidence = visualEvidence(body);
  const base = {screenFiles: screens, images: evidence.images, before: evidence.beforeImages > 0, after: evidence.afterImages > 0, ok: true, problem: ''};
  if (!screens.length) return base;
  const problems: string[] = [];
  if (!evidenceSection(body)) problems.push('falta a seção "## Evidência" no corpo da PR');
  else {
    if (!evidence.beforeImages) problems.push('falta a linha "Antes:" com uma imagem própria na mesma linha');
    if (!evidence.afterImages) problems.push('falta a linha "Depois:" com uma imagem própria na mesma linha');
    if (evidence.emptyLabels.length) problems.push(`linha(s) sem imagem: ${[...new Set(evidence.emptyLabels)].join(', ')}`);
    if (evidence.duplicates.length) problems.push(`imagem repetida na evidência: ${[...new Set(evidence.duplicates)].join(', ')}`);
    if (evidence.dataUris.length) problems.push(`data URI não vale como captura: ${evidence.dataUris.join(', ')}`);
    if (evidence.untrusted.length) problems.push(`imagem fora do GitHub: ${evidence.untrusted.join(', ')}`);
  }
  return {...base, ok: problems.length === 0, problem: problems.join('; ')};
}

/**
 * Mensagem de falha que diz os arquivos que dispararam o portão e o formato aceito.
 * O exemplo usa URLs inválidas de propósito: colar o exemplo não passa.
 * @param {VisualEvidenceVerdict} verdict
 * @returns {string}
 * @example console.error(missingEvidenceMessage(judgeVisualEvidence({diff, body})))
 */
export function missingEvidenceMessage(verdict: VisualEvidenceVerdict): string {
  const files = verdict.screenFiles.join(', ');
  return [
    `Evidência visual ausente: esta PR mexe em tela (${files}), mas o corpo não mostra antes/depois.`,
    `O que falta: ${verdict.problem}.`,
    '',
    'Formato esperado no corpo da PR (uma imagem própria em cada linha):',
    '',
    '## Evidência',
    'Antes: ![antes](https://exemplo.invalid/antes.png)',
    'Depois: ![depois](https://exemplo.invalid/depois.png)',
    '',
    'Só vale imagem hospedada no GitHub (github.com/user-attachments, private-user-images.githubusercontent.com, user-images.githubusercontent.com ou raw.githubusercontent.com/FariaDev/summa/<sha de 40 hex>/...). Não repita a mesma imagem e não use data URI.',
  ].join('\n');
}

function argumentValue(argv: string[], name: string): string {
  const index = argv.indexOf(name);
  return index >= 0 ? String(argv[index + 1] || '') : '';
}

function main(): void {
  const argv = process.argv.slice(2);
  const diffFile = argumentValue(argv, '--diff-file');
  const bodyFile = argumentValue(argv, '--body-file');
  if (!diffFile || !bodyFile) {
    console.error('uso: node scripts/visual-evidence.mts --diff-file <name-status> --body-file <corpo-da-pr> [--root <raiz> --allowlist-file <arquivo>]');
    process.exit(2);
  }
  const diff = parseDiff(fs.readFileSync(diffFile, 'utf8'));
  const gateTouched = gateFilesTouched(diff);
  if (gateTouched.length) {
    console.error(`nota: esta PR muda o próprio portão (${gateTouched.join(', ')}); o veredito usa script, allowlist e grafo da base (#679).`);
  }
  const root = argumentValue(argv, '--root') || undefined;
  const allowlistFile = argumentValue(argv, '--allowlist-file') || undefined;
  const verdict = judgeVisualEvidence({diff, body: fs.readFileSync(bodyFile, 'utf8'), root, allowlistFile});
  if (!verdict.ok) {
    console.error(missingEvidenceMessage(verdict));
    process.exit(1);
  }
  console.log(verdict.screenFiles.length
    ? `evidência visual: ok (${verdict.screenFiles.length} arquivo(s) de tela; ${verdict.images} imagens na seção)`
    : 'evidência visual: ok (a PR não mexe em tela)');
}

// realpath dos dois lados: invocar por caminho com symlink (ex.: /var no macOS)
// não pode virar saída 0 silenciosa sem main() rodar.
function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) main();
