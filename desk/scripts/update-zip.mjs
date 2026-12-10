/* Zip publicado do updater (#80, #900): `git archive` só dos arquivos que
   `releaseManagedFiles` lista, com o `.update-manifest.json` da versão dentro
   (#153). Zip e manifesto têm o mesmo conjunto por construção — o updater
   instalaria exatamente eles, e quem extrai o zip à mão roda com eles
   (`desk/package.json`, o lock e o SETUP já são gerenciados). Arquivar a tag
   inteira levava `evidencias/` e o `docs/` pesado que o updater nunca
   instala: 95% do `ZIP_MAX_BYTES` na 1.5.3, a uma release de estourar o teto
   que as versões já instaladas impõem ao download. Só builtins — o release
   não ganha dependência nova. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {isReplaceable} = require('../updater-files.cjs');

function git(repoRoot, args) {
  return execFileSync('git', args, {cwd: repoRoot, encoding: 'utf8'}).trim();
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/**
 * Arquivos da tag que o updater gerencia — o que o manifesto do zip lista.
 * @param {string} repoRoot raiz do clone
 * @param {string} version versão sem `v`
 * @returns {string[]} caminhos relativos aceitos por `isReplaceable`
 * @example releaseManagedFiles('/repo', '1.2.0').includes('desk/main.cjs') // true
 */
export function releaseManagedFiles(repoRoot, version) {
  return git(repoRoot, ['ls-tree', '-r', '--name-only', `v${version}`])
    .split('\n')
    .filter((rel) => rel && isReplaceable(rel));
}

/**
 * Monta o zip estável só com os arquivos gerenciados da tag, com o manifesto
 * da instalação dentro (#153, #900).
 * @param {{repoRoot: string, version: string, outDir: string}} input
 * @returns {{zipName: string, zipFile: string, zipBytes: number, zipSha256: string, files: string[]}}
 * @example buildReleaseZip({repoRoot, version: '1.2.0', outDir: '/tmp/assets'})
 */
export function buildReleaseZip({repoRoot, version, outDir}) {
  const files = releaseManagedFiles(repoRoot, version);
  const zipName = `mesa-estudos-${version}.zip`;
  const zipFile = path.join(outDir, zipName);
  fs.rmSync(zipFile, {force: true});
  const manifestDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-release-manifest-'));
  const manifestFile = path.join(manifestDir, '.update-manifest.json');
  try {
    fs.writeFileSync(manifestFile, JSON.stringify({version, at: new Date().toISOString(), files}, null, 2) + '\n');
    /* Índice temporário só com os gerenciados, virado árvore e arquivado:
       passar os caminhos por argv estoura o limite de linha de comando do
       Windows (80 mil caracteres na 1.5.3). `--add-file` põe o manifesto sob
       o mesmo prefixo do zip; o updater o ignora ao aplicar (caminho
       protegido), mas a extração manual o leva. */
    const env = {...process.env, GIT_INDEX_FILE: path.join(manifestDir, 'index')};
    const tree = execFileSync('git', ['ls-tree', '-r', '-z', `v${version}`], {cwd: repoRoot, env, maxBuffer: 1 << 28}).toString('utf8');
    const managed = tree.split('\0').filter(Boolean).filter((record) => isReplaceable(record.slice(record.indexOf('\t') + 1)));
    execFileSync('git', ['update-index', '-z', '--index-info'], {cwd: repoRoot, env, input: managed.length ? managed.join('\0') + '\0' : ''});
    const managedTree = execFileSync('git', ['write-tree'], {cwd: repoRoot, env, encoding: 'utf8'}).trim();
    git(repoRoot, ['archive', '--format=zip', `--prefix=summa-${version}/`, `--add-file=${manifestFile}`, `--output=${zipFile}`, managedTree]);
  } finally {
    fs.rmSync(manifestDir, {recursive: true, force: true});
  }
  return {zipName, zipFile, zipBytes: fs.statSync(zipFile).size, zipSha256: sha256File(zipFile), files};
}
