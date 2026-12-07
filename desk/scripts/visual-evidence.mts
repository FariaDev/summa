/* Portão de evidência visual (#522): a 1.5.0 saiu depois de mais de cem PRs
   mesclados sem ninguém abrir o app. PR que mexe em tela agora precisa mostrar
   antes/depois no corpo; o job `.github/workflows/evidencia-visual.yml` roda
   este script só em pull_request e reroda quando o corpo é editado.

   Uso no CI:
     node scripts/visual-evidence.mts --files-file <lista> --body-file <corpo>
   O arquivo de lista tem um caminho por linha (saída de `git diff --name-only`).
   A saída é 0 quando passa, 1 quando falta evidência e 2 no uso errado. */

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/** Regras do que conta como "mexeu em tela" (o mesmo conjunto da tarefa). */
const SCREEN_PATTERNS = [
  /^desk\/src\/.+\.mjs$/i,
  /^desk\/.+\.css$/i,
  /^desk\/index\.html$/i,
];
const SKIPPED_DIRECTORIES = /(^|\/)(node_modules|out|vendor|\.runtime)(\/|$)/;
const EVIDENCE_HEADING = /^\s*evid[êe]ncia\b/i;
const IMAGE = /!\[[^\]]*\]\([^)\s]+(?:\s+[^)]*)?\)|<img\b[^>]*>/gi;
const BEFORE = /\bantes\b/i;
const AFTER = /\bdepois\b/i;

export type VisualEvidenceVerdict = {
  ok: boolean;
  screenFiles: string[];
  images: number;
  before: boolean;
  after: boolean;
  problem: string;
};

/** Normaliza um caminho de diff para `desk/...` com barra. */
export function normalizePath(file: string): string {
  return String(file || '').trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

/**
 * Filtra os arquivos alterados que mexem na tela.
 * @param {string[]} changedFiles saída de `git diff --name-only`
 * @returns {string[]} caminhos normalizados, sem repetição
 * @example screenFiles(['desk/src/foo.mjs', 'README.md']) // ['desk/src/foo.mjs']
 */
export function screenFiles(changedFiles: string[]): string[] {
  const found = new Set<string>();
  for (const file of changedFiles || []) {
    const rel = normalizePath(file);
    if (!rel || SKIPPED_DIRECTORIES.test(rel)) continue;
    if (SCREEN_PATTERNS.some((pattern) => pattern.test(rel))) found.add(rel);
  }
  return [...found];
}

/**
 * Extrai a seção de evidência do corpo da PR, do título até o próximo heading
 * de nível igual ou maior. Aceita `# Evidência`, `## Evidência` e `### Evidência`.
 * @param {string} body corpo da PR
 * @returns {{level: number, text: string} | null}
 * @example evidenceSection('## Evidência\nantes\n') // {level: 2, text: 'antes'}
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

/**
 * Conta imagens e as marcas "antes"/"depois" dentro da seção.
 * @param {string} body corpo da PR
 * @returns {{images: number, before: boolean, after: boolean}}
 * @example visualEvidence('## Evidência\nAntes: ![a](x)\nDepois: ![b](y)') // {images: 2, before: true, after: true}
 */
export function visualEvidence(body: string): {images: number; before: boolean; after: boolean} {
  const section = evidenceSection(body);
  if (!section) return {images: 0, before: false, after: false};
  return {
    images: section.text.match(IMAGE)?.length ?? 0,
    before: BEFORE.test(section.text),
    after: AFTER.test(section.text),
  };
}

/**
 * Decide se a PR cumpriu a evidência visual. Sem arquivo de tela, passa sem
 * olhar o corpo; com tela, exige a seção, duas imagens e antes/depois.
 * @param {{changedFiles: string[], body: string}} input
 * @returns {VisualEvidenceVerdict}
 * @example judgeVisualEvidence({changedFiles: ['desk/src/a.mjs'], body: ''}).ok // false
 */
export function judgeVisualEvidence({changedFiles, body}: {changedFiles: string[]; body: string}): VisualEvidenceVerdict {
  const screens = screenFiles(changedFiles);
  const evidence = visualEvidence(body);
  const base = {...evidence, screenFiles: screens, ok: true, problem: ''};
  if (!screens.length) return base;
  const problems: string[] = [];
  if (!evidenceSection(body)) problems.push('falta a seção "## Evidência" no corpo da PR');
  else {
    if (evidence.images < 2) problems.push(`a seção "## Evidência" tem ${evidence.images} imagem(ns); o mínimo é 2`);
    if (!evidence.before) problems.push('falta a marcação "antes"');
    if (!evidence.after) problems.push('falta a marcação "depois"');
  }
  return {...base, ok: problems.length === 0, problem: problems.join('; ')};
}

/**
 * Mensagem de falha que diz o arquivo que disparou o portão e o formato aceito.
 * @param {VisualEvidenceVerdict} verdict
 * @returns {string}
 * @example console.error(missingEvidenceMessage(judgeVisualEvidence({changedFiles, body})))
 */
export function missingEvidenceMessage(verdict: VisualEvidenceVerdict): string {
  const files = verdict.screenFiles.join(', ');
  return [
    `Evidência visual ausente: esta PR mexe em tela (${files}), mas o corpo não mostra antes/depois.`,
    `O que falta: ${verdict.problem}.`,
    '',
    'Formato esperado no corpo da PR:',
    '',
    '## Evidência',
    'Antes:',
    '![antes](https://.../antes.png)',
    'Depois:',
    '![depois](https://.../depois.png)',
    '',
    'São pelo menos duas imagens (![...](...) ou <img ...>) e as palavras "antes" e "depois" dentro da seção.',
  ].join('\n');
}

function argumentValue(argv: string[], name: string): string {
  const index = argv.indexOf(name);
  return index >= 0 ? String(argv[index + 1] || '') : '';
}

function readLines(file: string): string[] {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => line.trim() !== '');
}

function main(): void {
  const argv = process.argv.slice(2);
  const filesFile = argumentValue(argv, '--files-file');
  const bodyFile = argumentValue(argv, '--body-file');
  if (!filesFile || !bodyFile) {
    console.error('uso: node scripts/visual-evidence.mts --files-file <lista> --body-file <corpo-da-pr>');
    process.exit(2);
  }
  const verdict = judgeVisualEvidence({changedFiles: readLines(filesFile), body: fs.readFileSync(bodyFile, 'utf8')});
  if (!verdict.ok) {
    console.error(missingEvidenceMessage(verdict));
    process.exit(1);
  }
  console.log(verdict.screenFiles.length
    ? `evidência visual: ok (${verdict.screenFiles.length} arquivo(s) de tela; ${verdict.images} imagens na seção)`
    : 'evidência visual: ok (a PR não mexe em tela)');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
