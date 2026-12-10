import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {buildReleaseZip, releaseManagedFiles} from '../scripts/update-zip.mjs';

/* Zip da release (#900): o updater só instala os arquivos de
   `releaseManagedFiles`, então o zip leva exatamente esses mais o
   `.update-manifest.json` — `evidencias/` e o `docs/` pesado ficam fora.
   Quem extrai o zip à mão roda com esse conjunto (`desk/package.json` +
   lock + SETUP já são gerenciados). O tamanho fica aquém de metade do
   `ZIP_MAX_BYTES` que as versões instaladas impõem ao download. */
const require = createRequire(import.meta.url);
const {isReplaceable, readZip, stripCommonRoot} = require('../updater-files.cjs');
const signature = require('../updater-signature.cjs');

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const ZIP_BUDGET_BYTES = signature.ZIP_MAX_BYTES / 2;

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-release-zip-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  return dir;
}

function writeTree(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), {recursive: true});
    fs.writeFileSync(path.join(root, rel), content);
  }
}

function commitAll(root, message) {
  const git = (...args) => execFileSync('git', ['-c', 'user.email=teste@mesa', '-c', 'user.name=Teste', ...args], {cwd: root, stdio: 'ignore'});
  git('add', '-A');
  git('commit', '-m', message);
  git('tag', message);
}

function taggedRepo(t, files) {
  const root = tempDir(t);
  execFileSync('git', ['init'], {cwd: root, stdio: 'ignore'});
  writeTree(root, files);
  commitAll(root, `v${JSON.parse(files['desk/package.json']).version}`);
  return root;
}

function zipEntriesByName(zipFile) {
  return new Map(stripCommonRoot(readZip(fs.readFileSync(zipFile))).map((entry) => [entry.name, entry.data]));
}

test('zip da release leva só os gerenciados e o manifesto, sem evidencias/ nem docs pesado (#900)', (t) => {
  const root = taggedRepo(t, {
    'desk/package.json': '{"name":"mesa","version":"0.1.0"}\n',
    'desk/package-lock.json': '{"name":"mesa","lockfileVersion":3,"packages":{}}\n',
    'desk/main.cjs': 'main',
    'desk/SETUP.md': '# Instalação\n',
    'desk/config.cjs': 'config',
    'README.md': 'raiz',
    'docs/agents/portoes.md': 'portões',
    'evidencias/captura.png': 'PNG falso',
    'evidencias/sub/outra.png': 'outra captura',
    'docs/adr/0001-decisao.md': 'adr',
    'docs/design/captura.png': 'captura de design',
    'desk/types/agent.d.ts': 'tipos só de compilação',
    'site/build.mjs': 'site',
  });
  const zip = buildReleaseZip({repoRoot: root, version: '0.1.0', outDir: tempDir(t)});
  const byName = zipEntriesByName(zip.zipFile);
  const managed = releaseManagedFiles(root, '0.1.0');
  assert.deepEqual([...byName.keys()].sort(), [...managed, '.update-manifest.json'].sort());
  assert.ok(![...byName.keys()].some((name) => name.startsWith('evidencias/')), 'zip não pode levar evidencias/');
  assert.deepEqual(JSON.parse(byName.get('.update-manifest.json').toString('utf8')).files.sort(), [...managed].sort());
  assert.ok(byName.has('desk/package.json'), 'extração manual precisa de desk/package.json');
  assert.ok(byName.has('desk/package-lock.json'), 'extração manual precisa do lock para o npm ci');
});

test('zip da release não passa de metade do teto do updater mesmo com evidencias pesada (#900)', (t) => {
  const root = taggedRepo(t, {
    'desk/package.json': '{"name":"mesa","version":"0.1.0"}\n',
    'desk/main.cjs': 'main',
    'evidencias/big.png': crypto.randomBytes(ZIP_BUDGET_BYTES + 1024 * 1024),
  });
  const zip = buildReleaseZip({repoRoot: root, version: '0.1.0', outDir: tempDir(t)});
  assert.ok(zip.zipBytes <= ZIP_BUDGET_BYTES, `zip ${zip.zipBytes} bytes; orçamento ${ZIP_BUDGET_BYTES} (metade de ZIP_MAX_BYTES=${signature.ZIP_MAX_BYTES})`);
  assert.ok(![...zipEntriesByName(zip.zipFile).keys()].some((name) => name.startsWith('evidencias/')), 'zip não pode levar evidencias/');
});

test('conteúdo gerenciado da árvore real cabe em metade do teto do updater (#900)', () => {
  const tree = execFileSync('git', ['ls-tree', '-r', '-l', 'HEAD'], {cwd: REPO_ROOT, encoding: 'utf8'});
  let managedBytes = 0;
  let managedCount = 0;
  for (const line of tree.trim().split('\n')) {
    const match = line.match(/^\d+ \w+ [0-9a-f]+\s+(\d+|-)\t(.+)$/);
    if (!match || match[1] === '-' || !isReplaceable(match[2])) continue;
    managedBytes += Number(match[1]);
    managedCount++;
  }
  assert.ok(managedCount > 0, 'árvore real sem arquivo gerenciado: ls-tree falhou?');
  assert.ok(managedBytes <= ZIP_BUDGET_BYTES, `gerenciado ${managedBytes} bytes em ${managedCount} arquivos; orçamento ${ZIP_BUDGET_BYTES} (metade de ZIP_MAX_BYTES=${signature.ZIP_MAX_BYTES})`);
});
