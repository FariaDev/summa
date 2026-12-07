/* Portão de evidência visual (#522): a 1.5.0 saiu depois de mais de cem PRs
   mesclados sem ninguém abrir o app. PR que mexe em tela agora precisa mostrar
   antes/depois no corpo; o job `.github/workflows/evidencia-visual.yml` roda
   este script só em pull_request e reroda quando o corpo é editado.

   Critério de "mexeu em tela" (verificável e testado em
   `tests/visual-evidence.test.mjs`):
   - HTML e CSS do app, `desk/renderer.mjs`, `desk/icons.mjs` e
     `desk/src/window-background.mts` sempre contam;
   - `.mjs`/`.mts` de `desk/src/**` contam quando o próprio arquivo, ou um
     import relativo transitivo, usa DOM/CSS (`document`, `window`,
     `querySelector`, `classList`, `matchMedia`, ...); lógica pura como
     `livros/indice-linhas.mjs` e `livros/hifenizacao.mjs` não conta;
   - `desk/src/generated/*.core.js` conta quando o `desk/renderer.mjs` alcança
     o arquivo pela cadeia de imports;
   - `desk/src/study-data/**` e `desk/src/extensions/summa-mcp/**` são só Node
     e nunca contam (a mesma lista de `tests/js-ratchet.test.mjs`);
   - renomeio puro (`R100`) não conta; renomeio com edição olha os dois
     caminhos.

   Uso no CI:
     node scripts/visual-evidence.mts --diff-file <name-status> --body-file <corpo>
   O arquivo de diff tem uma linha `git diff --name-status -M base...head` por
   linha. A saída é 0 quando passa, 1 quando falta evidência e 2 no uso errado. */

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export type DiffEntry = {status: string; similarity: number | null; paths: string[]};
export type ScreenOptions = {root?: string; readFile?: (rel: string) => string};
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
};

const NODE_ONLY = /^desk\/src\/(?:study-data|extensions\/summa-mcp)\//;
const GENERATED = /^desk\/src\/generated\/[^/]+\.core\.js$/;
const RENDERER_MODULE = /^desk\/src\/.+\.(?:mjs|mts)$/i;
const EXPLICIT_SCREEN = [
  /^desk\/renderer\.mjs$/i,
  /^desk\/icons\.mjs$/i,
  /^desk\/src\/window-background\.mts$/i,
  /^desk\/[^/]+\.html$/i,
  /^desk\/src\/(?:.+\/)?[^/]+\.html$/i,
  /^desk\/.+\.css$/i,
];
const SKIPPED_DIRECTORIES = /(^|\/)(node_modules|out|vendor|\.runtime)(\/|$)/;
const DOM_MARKER = /\b(?:document|window|HTMLElement|HTML\w+Element|querySelector|querySelectorAll|classList|innerHTML|outerHTML|getComputedStyle|matchMedia|requestAnimationFrame|cancelAnimationFrame|CSSStyleSheet|customElements|MutationObserver|ResizeObserver|localStorage|sessionStorage|navigator|addEventListener|dispatchEvent)\b/;
const IMPORT = /(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g;
const EVIDENCE_HEADING = /^\s*evid[êe]ncia\b/i;
const LABEL_LINE = /^\s*(?:[-*+]\s+)?(?:\*\*)?(antes|depois)(?:\*\*)?\s*:\s*(.*)$/i;
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function defaultReadFile(options: ScreenOptions): (rel: string) => string {
  if (options.readFile) return options.readFile;
  const root = options.root || REPO_ROOT;
  return (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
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

function importsOf(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(IMPORT)) if (match[1].startsWith('.')) found.push(match[1]);
  return found;
}

function resolveRelative(from: string, spec: string, readFile: (rel: string) => string): string | null {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  const candidates = [base, `${base}.mjs`, `${base}.mts`, `${base}.js`, `${base}.cjs`, `${base}/index.mjs`];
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

function rendererReachable(options: ScreenOptions): Set<string> {
  const readFile = defaultReadFile(options);
  const seen = new Set<string>();
  const queue = ['desk/renderer.mjs'];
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
    for (const spec of importsOf(text)) {
      const next = resolveRelative(rel, spec, readFile);
      if (next && !seen.has(next)) queue.push(next);
    }
  }
  return seen;
}

function touchesDom(rel: string, options: ScreenOptions, seen: Set<string>): boolean {
  if (seen.has(rel)) return false;
  seen.add(rel);
  const readFile = defaultReadFile(options);
  let text: string;
  try {
    text = readFile(rel);
  } catch {
    return false;
  }
  if (DOM_MARKER.test(text)) return true;
  return importsOf(text).some((spec) => {
    const next = resolveRelative(rel, spec, readFile);
    return Boolean(next && RENDERER_MODULE.test(next) && touchesDom(next, options, seen));
  });
}

function explicitScreen(rel: string): boolean {
  return !NODE_ONLY.test(rel) && !SKIPPED_DIRECTORIES.test(rel) && EXPLICIT_SCREEN.some((pattern) => pattern.test(rel));
}

/**
 * Filtra os caminhos que mexem na tela segundo o critério do topo.
 * @param {DiffEntry[]} entries saída de parseDiff
 * @param {ScreenOptions} [options] raiz e leitor para os testes
 * @returns {string[]} caminhos normalizados, sem repetição
 * @example screenFiles(parseDiff('M\tdesk/src/chat/chat.mjs'))
 */
export function screenFiles(entries: DiffEntry[], options: ScreenOptions = {}): string[] {
  const renderer = rendererReachable(options);
  const found = new Set<string>();
  for (const rel of changedPaths(entries)) {
    if (SKIPPED_DIRECTORIES.test(rel) || NODE_ONLY.test(rel)) continue;
    if (explicitScreen(rel)) {
      found.add(rel);
      continue;
    }
    if (GENERATED.test(rel)) {
      if (renderer.has(rel)) found.add(rel);
      continue;
    }
    if (RENDERER_MODULE.test(rel) && touchesDom(rel, options, new Set())) found.add(rel);
  }
  return [...found];
}

/**
 * Extrai a seção de evidência do corpo da PR, do título até o próximo heading
 * de nível igual ou maior. Aceita `# Evidência`, `## Evidência` e `### Evidência`.
 * @param {string} body corpo da PR
 * @returns {{level: number, text: string} | null}
 * @example evidenceSection('## Evidência\nAntes: ![a](x)\n') // {level: 2, text: 'Antes: ![a](x)'}
 */
export function evidenceSection(body: string): {level: number; text: string} | null {
  const lines = String(body ?? '').split(/\r?\n/);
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

/**
 * Conta as imagens ancoradas em linhas `Antes:`/`Depois:`. Prosa solta com as
 * palavras não conta; cada linha precisa da própria imagem.
 * @param {string} body corpo da PR
 * @returns {EvidenceCounts}
 * @example visualEvidence('## Evidência\nAntes: ![a](x)\nDepois: ![b](y)').beforeImages // 1
 */
export function visualEvidence(body: string): EvidenceCounts {
  const section = evidenceSection(body);
  const counts: EvidenceCounts = {images: 0, beforeImages: 0, afterImages: 0, emptyLabels: [], duplicates: [], dataUris: []};
  if (!section) return counts;
  const seen = new Set<string>();
  for (const line of section.text.split(/\r?\n/)) {
    const label = LABEL_LINE.exec(line);
    if (!label) continue;
    const urls = imageUrls(label[2]);
    if (!urls.length) counts.emptyLabels.push(label[1]);
    for (const url of urls) {
      counts.images += 1;
      if (label[1].toLowerCase() === 'antes') counts.beforeImages += 1;
      else counts.afterImages += 1;
      if (/^data:/i.test(url)) counts.dataUris.push(url.slice(0, 40));
      if (seen.has(url)) counts.duplicates.push(url);
      seen.add(url);
    }
  }
  return counts;
}

/**
 * Decide se a PR cumpriu a evidência visual. Sem arquivo de tela, passa sem
 * olhar o corpo; com tela, exige as duas linhas ancoradas com imagens próprias,
 * sem repetição e sem data URI.
 * @param {{diff: DiffEntry[], body: string} & ScreenOptions} input
 * @returns {VisualEvidenceVerdict}
 * @example judgeVisualEvidence({diff: parseDiff('M\tdesk/renderer.mjs'), body: ''}).ok // false
 */
export function judgeVisualEvidence({diff, body, root, readFile}: {diff: DiffEntry[]; body: string} & ScreenOptions): VisualEvidenceVerdict {
  const screens = screenFiles(diff, {root, readFile});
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
  }
  return {...base, ok: problems.length === 0, problem: problems.join('; ')};
}

/**
 * Mensagem de falha que diz os arquivos que dispararam o portão e o formato aceito.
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
    'Antes: ![antes](https://.../antes.png)',
    'Depois: ![depois](https://.../depois.png)',
    '',
    'Não repita a mesma imagem e não use data URI.',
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
    console.error('uso: node scripts/visual-evidence.mts --diff-file <name-status> --body-file <corpo-da-pr>');
    process.exit(2);
  }
  const diff = parseDiff(fs.readFileSync(diffFile, 'utf8'));
  const verdict = judgeVisualEvidence({diff, body: fs.readFileSync(bodyFile, 'utf8')});
  if (!verdict.ok) {
    console.error(missingEvidenceMessage(verdict));
    process.exit(1);
  }
  console.log(verdict.screenFiles.length
    ? `evidência visual: ok (${verdict.screenFiles.length} arquivo(s) de tela; ${verdict.images} imagens na seção)`
    : 'evidência visual: ok (a PR não mexe em tela)');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
