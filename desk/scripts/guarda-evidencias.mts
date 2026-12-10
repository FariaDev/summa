/* Guarda do branch órfão `evidencias` (#901): desde a #792 as PRs commitavam
   capturas em `evidencias/` no main (414 PNG, 42 MB na árvore, peso em todo
   clone, worktree e zip da release). A decisão é que captura de PR mora no
   branch órfão `evidencias` do origin e entra no corpo da PR pelo link
   `raw.githubusercontent.com/FariaDev/summa/<sha>/...`, que o portão de
   evidência visual já aceita de qualquer commit.

   Este script reprova o diff da PR que adiciona ou modifica arquivo sob
   `evidencias/` (status A/M/R/C/T; em R/C vale o caminho novo). Remoção (D)
   passa: é a saída do main, não entrada nova. O job `evidencia` de
   `.github/workflows/evidencia-visual.yml` roda a cópia da BASE
   (`gate-base/`), no mesmo padrão do #679: a PR entra só como dado
   (name-status do diff) e mudar este script só vale depois da mesclagem.

   Uso no CI:
     node scripts/guarda-evidencias.mts --diff-file <name-status>
   O arquivo de diff tem uma linha `git diff --name-status -M base...head`
   por linha. A saída é 0 quando passa, 1 quando há arquivo proibido e 2 no
   uso errado. */

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseDiff} from './visual-evidence.mts';
import type {DiffEntry} from './visual-evidence.mts';

const PREFIXO = 'evidencias/';
const INSTRUCAO = 'capture em evidencias/<pr-ou-tema>/ no branch órfão evidencias (nunca no main) e linke no corpo da PR por https://raw.githubusercontent.com/FariaDev/summa/<sha-de-40-hex>/evidencias/<pr-ou-tema>/<arquivo>.png';

/**
 * Caminho novo de uma entrada do diff: em R/C o segundo caminho, nos demais
 * o único (ou o primeiro, se vier mais de um).
 * @param {DiffEntry} entry entrada de parseDiff
 * @returns {string} caminho de destino, ou '' quando a entrada não tem caminho
 * @example caminhoNovo({status: 'R', similarity: 90, paths: ['a.png', 'evidencias/x.png']}) // 'evidencias/x.png'
 */
export function caminhoNovo(entry: DiffEntry): string {
  if (!entry.paths.length) return '';
  return entry.status === 'R' || entry.status === 'C'
    ? entry.paths[entry.paths.length - 1]
    : entry.paths[0];
}

/**
 * Arquivos sob `evidencias/` que o diff adiciona ou modifica. Remoção (D)
 * não conta: tirar captura do main é a direção certa (#901).
 * @param {DiffEntry[]} entries saída de parseDiff
 * @returns {string[]} caminhos proibidos, na ordem do diff
 * @example arquivosProibidos(parseDiff('A\tevidencias/901/antes.png\nD\tevidencias/901/depois.png')) // ['evidencias/901/antes.png']
 */
export function arquivosProibidos(entries: DiffEntry[]): string[] {
  const proibidos: string[] = [];
  for (const entry of entries) {
    if (entry.status === 'D') continue;
    const destino = caminhoNovo(entry);
    if (destino.startsWith(PREFIXO)) proibidos.push(destino);
  }
  return proibidos;
}

/**
 * Mensagem de reprovação: lista os arquivos e diz onde a captura mora.
 * @param {string[]} arquivos lista de arquivosProibidos
 * @returns {string} texto para o log do job
 * @example mensagemDeReprovacao(['evidencias/901/antes.png']) // texto com o arquivo e INSTRUCAO
 */
export function mensagemDeReprovacao(arquivos: string[]): string {
  return [
    `evidencias/ no main: ${arquivos.length} arquivo(s) proibido(s) neste diff:`,
    ...arquivos.map((arquivo) => `- ${arquivo}`),
    `Não commite captura no main (#901): ${INSTRUCAO}.`,
  ].join('\n');
}

/**
 * @param {string[]} argv argumentos restantes da linha de comando
 * @returns {string} valor de --diff-file, ou '' quando ausente
 * @example valorDoDiffFile(['--diff-file', 'diff.txt']) // 'diff.txt'
 */
function valorDoDiffFile(argv: string[]): string {
  const indice = argv.indexOf('--diff-file');
  return indice >= 0 && argv[indice + 1] ? argv[indice + 1] : '';
}

function main(): void {
  const diffFile = valorDoDiffFile(process.argv.slice(2));
  if (!diffFile) {
    console.error('uso: node scripts/guarda-evidencias.mts --diff-file <name-status>');
    process.exit(2);
  }
  const proibidos = arquivosProibidos(parseDiff(fs.readFileSync(diffFile, 'utf8')));
  if (proibidos.length) {
    console.error(mensagemDeReprovacao(proibidos));
    process.exit(1);
  }
  console.log('evidencias: ok (nenhum arquivo novo ou modificado sob evidencias/ no diff)');
}

// realpath dos dois lados: invocar por caminho com symlink (ex.: /var no macOS)
// não pode virar saída 0 silenciosa sem main() rodar (mesmo padrão do visual-evidence.mts).
function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) main();
