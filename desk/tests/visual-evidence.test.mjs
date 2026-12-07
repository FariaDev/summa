import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  changedPaths,
  evidenceSection,
  judgeVisualEvidence,
  missingEvidenceMessage,
  normalizePath,
  parseDiff,
  screenFiles,
  visualEvidence,
} from '../scripts/visual-evidence.mts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const evidenceBody = [
  '## Resumo',
  'Muda a tela.',
  '',
  '## Evidência',
  'Antes: ![antes do ajuste](https://example.test/antes.png)',
  'Depois: ![depois do ajuste](https://example.test/depois.png)',
  '',
  '## Notas',
  'Nada aqui conta.',
].join('\n');
const evidenceDiff = parseDiff('M\tdesk/index.html');
const fakeFiles = (files) => (rel) => {
  if (Object.hasOwn(files, rel)) return files[rel];
  throw Error(`arquivo ausente no fake: ${rel}`);
};
const screen = (text, options) => screenFiles(parseDiff(text), options);

test('PR sem arquivo de tela passa sem exigir evidência', () => {
  const verdict = judgeVisualEvidence({diff: parseDiff('M\tREADME.md\nM\tdocs/agents/portoes.md\nM\tdesk/tests/x.test.mjs'), body: ''});
  assert.equal(verdict.ok, true);
  assert.deepEqual(verdict.screenFiles, []);
});

test('PR com tela e sem evidência falha citando o arquivo que disparou o portão', () => {
  const verdict = judgeVisualEvidence({diff: parseDiff('M\tdesk/src/chat/chat.mjs\nM\tREADME.md'), body: '## Resumo\nSó texto.', root: ROOT});
  assert.equal(verdict.ok, false);
  assert.deepEqual(verdict.screenFiles, ['desk/src/chat/chat.mjs']);
  const message = missingEvidenceMessage(verdict);
  assert.match(message, /Evidência visual ausente/);
  assert.match(message, /desk\/src\/chat\/chat\.mjs/);
  assert.match(message, /Antes: !\[antes\]/);
  assert.match(message, /Depois: !\[depois\]/);
});

test('PR com tela, linhas ancoradas e imagens próprias passa', () => {
  const verdict = judgeVisualEvidence({diff: evidenceDiff, body: evidenceBody});
  assert.equal(verdict.ok, true);
  assert.equal(verdict.images, 2);
  assert.equal(verdict.before, true);
  assert.equal(verdict.after, true);
});

test('prosa com antes/depois soltos não passa, mesmo com duas imagens', () => {
  const body = [
    '## Evidência',
    'O antes tinha um problema e o depois ficou melhor.',
    '![antes](https://example.test/a.png)',
    '![depois](https://example.test/b.png)',
  ].join('\n');
  const verdict = judgeVisualEvidence({diff: evidenceDiff, body});
  assert.equal(verdict.ok, false);
  assert.match(verdict.problem, /Antes/);
  assert.match(verdict.problem, /Depois/);
});

test('imagem na linha seguinte à etiqueta não conta como imagem própria', () => {
  const body = '## Evidência\nAntes:\n![a](https://example.test/a.png)\nDepois:\n![b](https://example.test/b.png)';
  const verdict = judgeVisualEvidence({diff: evidenceDiff, body});
  assert.equal(verdict.ok, false);
  assert.match(verdict.problem, /linha\(s\) sem imagem/);
});

test('a mesma imagem repetida e data URI são recusadas', () => {
  const repeated = '## Evidência\nAntes: ![a](https://example.test/a.png)\nDepois: ![b](https://example.test/a.png)';
  const repeatedVerdict = judgeVisualEvidence({diff: evidenceDiff, body: repeated});
  assert.equal(repeatedVerdict.ok, false);
  assert.match(repeatedVerdict.problem, /imagem repetida/);
  const dataUri = '## Evidência\nAntes: ![a](data:image/png;base64,AAA)\nDepois: ![b](https://example.test/b.png)';
  const dataVerdict = judgeVisualEvidence({diff: evidenceDiff, body: dataUri});
  assert.equal(dataVerdict.ok, false);
  assert.match(dataVerdict.problem, /data URI/);
});

test('HTML inline funciona e a seção termina no próximo heading de nível igual', () => {
  const body = [
    '## Evidência',
    'Antes: <img src="https://example.test/a.png" alt="antes">',
    'Depois: <img src="https://example.test/b.png" alt="depois">',
    '## Outra seção',
    'Antes: ![fora](https://example.test/c.png)',
    'Depois: ![fora](https://example.test/d.png)',
  ].join('\n');
  const section = evidenceSection(body);
  assert.ok(section);
  assert.doesNotMatch(section.text, /Outra seção/);
  assert.deepEqual(visualEvidence(body), {images: 2, beforeImages: 1, afterImages: 1, emptyLabels: [], duplicates: [], dataUris: []});
  assert.equal(judgeVisualEvidence({diff: evidenceDiff, body}).ok, true);
});

test('heading que só contém a palavra não vale como seção Evidência', () => {
  const body = '## Sem evidência\nAntes: ![a](a.png)\nDepois: ![b](b.png)';
  assert.equal(evidenceSection(body), null);
  assert.equal(judgeVisualEvidence({diff: evidenceDiff, body}).ok, false);
});

test('mensagem cita todos os arquivos de tela', () => {
  const missing = judgeVisualEvidence({diff: parseDiff('M\tdesk/a.css\nM\tdesk/index.html'), body: ''});
  const message = missingEvidenceMessage(missing);
  assert.match(message, /desk\/a\.css/);
  assert.match(message, /desk\/index\.html/);
});

test('critério: DOM no próprio arquivo ou importado; lógica pura e Node-only ficam de fora', () => {
  const files = {
    'desk/renderer.mjs': "import './src/a.mjs';",
    'desk/src/a.mjs': "import './b.mjs';",
    'desk/src/b.mjs': 'document.body.append(document.createElement("div"));',
    'desk/src/puro.mjs': 'export const soma = (a, b) => a + b;',
    'desk/src/study-data/x.mjs': 'document.body.textContent = "só Node";',
  };
  const readFile = fakeFiles(files);
  assert.deepEqual(screen('M\tdesk/src/a.mjs', {readFile}), ['desk/src/a.mjs'], 'DOM transitivo conta');
  assert.deepEqual(screen('M\tdesk/src/b.mjs', {readFile}), ['desk/src/b.mjs']);
  assert.deepEqual(screen('M\tdesk/src/puro.mjs', {readFile}), []);
  assert.deepEqual(screen('M\tdesk/src/study-data/x.mjs', {readFile}), []);
});

test('critério: HTML, CSS, renderer, icons e window-background sempre contam', () => {
  const readFile = fakeFiles({'desk/renderer.mjs': '', 'desk/icons.mjs': '', 'desk/src/window-background.mts': ''});
  const files = [
    'desk/renderer.mjs',
    'desk/icons.mjs',
    'desk/src/window-background.mts',
    'desk/index.html',
    'desk/pdf-render.html',
    'desk/src/ajuda.html',
    'desk/src/livros/leitor.css',
  ];
  assert.deepEqual(screen(files.map((file) => `M\t${file}`).join('\n'), {readFile}), files);
});

test('critério: generated core.js só conta se o renderer alcança; Node-only não conta', () => {
  const files = {
    'desk/renderer.mjs': "import './src/a.mjs';",
    'desk/src/a.mjs': "import './generated/a.core.js';",
    'desk/src/generated/a.core.js': 'export default {};',
    'desk/src/generated/b.core.js': 'export default {};',
  };
  const readFile = fakeFiles(files);
  assert.deepEqual(screen('M\tdesk/src/generated/a.core.js', {readFile}), ['desk/src/generated/a.core.js']);
  assert.deepEqual(screen('M\tdesk/src/generated/b.core.js', {readFile}), []);
  assert.deepEqual(screen('M\tdesk/src/extensions/summa-mcp/x.mjs', {readFile}), []);
});

test('critério no repositório real: índice/hifenização puros não contam; leitura com DOM conta', () => {
  assert.deepEqual(screenFiles(parseDiff('M\tdesk/src/livros/indice-linhas.mjs'), {root: ROOT}), []);
  assert.deepEqual(screenFiles(parseDiff('M\tdesk/src/livros/hifenizacao.mjs'), {root: ROOT}), []);
  assert.deepEqual(screenFiles(parseDiff('M\tdesk/src/livros/leitura-texto.mjs'), {root: ROOT}), ['desk/src/livros/leitura-texto.mjs']);
  assert.deepEqual(screenFiles(parseDiff('M\tdesk/src/generated/conferir.core.js'), {root: ROOT}), ['desk/src/generated/conferir.core.js']);
  assert.deepEqual(screenFiles(parseDiff('M\tdesk/src/generated/quizcard.core.js'), {root: ROOT}), []);
});

test('R100 não conta como mudança de tela; renomeio com edição olha os dois caminhos', () => {
  assert.deepEqual(screen('R100\tdesk/renderer.mjs\tdesk/novo-entry.mjs'), []);
  assert.deepEqual(screen('R090\tdesk/renderer.mjs\tdesk/novo-entry.mjs'), ['desk/renderer.mjs']);
  assert.deepEqual(changedPaths(parseDiff('R090\tdesk/renderer.mjs\tdesk/novo-entry.mjs')), ['desk/renderer.mjs', 'desk/novo-entry.mjs']);
});

function git(cwd, args) {
  return execFileSync('git', args, {cwd, encoding: 'utf8'});
}

function write(cwd, file, text) {
  fs.mkdirSync(path.dirname(path.join(cwd, file)), {recursive: true});
  fs.writeFileSync(path.join(cwd, file), text);
}

test('repo git temporário: R100 puro ignora; renomeio com edição e acento usam merge-base', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidencia-git-'));
  try {
    git(dir, ['init', '-q']);
    git(dir, ['config', 'user.email', 'ci@example.test']);
    git(dir, ['config', 'user.name', 'CI']);
    write(dir, 'desk/renderer.mjs', "import './src/a.mjs';\n");
    write(dir, 'desk/src/a.mjs', 'document.body;\n');
    write(dir, 'desk/src/puro.mjs', 'export const x = 1;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-qm', 'base']);
    const base = git(dir, ['rev-parse', 'HEAD']).trim();
    git(dir, ['mv', 'desk/renderer.mjs', 'desk/novo-entry.mjs']);
    fs.appendFileSync(path.join(dir, 'desk/novo-entry.mjs'), '// edição\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-qm', 'renomeia com edição']);
    const renamed = git(dir, ['rev-parse', 'HEAD']).trim();
    const editDiff = git(dir, ['-c', 'core.quotePath=false', 'diff', '--name-status', '-M', `${base}...${renamed}`]);
    assert.match(editDiff, /^R\d+\tdesk\/renderer\.mjs\tdesk\/novo-entry\.mjs$/m);
    assert.deepEqual(screenFiles(parseDiff(editDiff), {root: dir}), ['desk/renderer.mjs']);

    git(dir, ['mv', 'desk/src/puro.mjs', 'desk/src/puro-renomeado.mjs']);
    git(dir, ['commit', '-qam', 'renomeia puro']);
    const pure = git(dir, ['rev-parse', 'HEAD']).trim();
    const pureDiff = git(dir, ['-c', 'core.quotePath=false', 'diff', '--name-status', '-M', `${renamed}...${pure}`]);
    assert.match(pureDiff, /^R100\tdesk\/src\/puro\.mjs\tdesk\/src\/puro-renomeado\.mjs$/m);
    assert.deepEqual(screenFiles(parseDiff(pureDiff), {root: dir}), []);

    write(dir, 'desk/src/ação.mjs', 'document.body;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-qm', 'arquivo com acento']);
    const accent = git(dir, ['rev-parse', 'HEAD']).trim();
    const accentDiff = git(dir, ['-c', 'core.quotePath=false', 'diff', '--name-status', '-M', `${base}...${accent}`]);
    assert.match(accentDiff, /A\tdesk\/src\/ação\.mjs/);
    assert.ok(screenFiles(parseDiff(accentDiff), {root: dir}).includes('desk/src/ação.mjs'));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('merge-base: a main à frente não vira arquivo de tela da PR', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidencia-mergebase-'));
  try {
    git(dir, ['init', '-q']);
    git(dir, ['config', 'user.email', 'ci@example.test']);
    git(dir, ['config', 'user.name', 'CI']);
    write(dir, 'desk/src/feature.mjs', 'document.body;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-qm', 'base']);
    const base = git(dir, ['rev-parse', 'HEAD']).trim();
    git(dir, ['checkout', '-qb', 'feature']);
    write(dir, 'desk/src/feature.mjs', 'document.body.append("feature");\n');
    git(dir, ['commit', '-qam', 'feature']);
    const head = git(dir, ['rev-parse', 'HEAD']).trim();
    git(dir, ['checkout', '-q', base]);
    write(dir, 'desk/src/main-only.mjs', 'document.body;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-qm', 'main à frente']);
    const baseTip = git(dir, ['rev-parse', 'HEAD']).trim();
    const twoDots = git(dir, ['-c', 'core.quotePath=false', 'diff', '--name-status', `${baseTip}`, head]);
    const threeDots = git(dir, ['-c', 'core.quotePath=false', 'diff', '--name-status', `${baseTip}...${head}`]);
    assert.match(twoDots, /main-only/);
    assert.doesNotMatch(threeDots, /main-only/);
    assert.deepEqual(screenFiles(parseDiff(threeDots), {root: dir}), ['desk/src/feature.mjs']);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('caminho do Windows e com ./ é normalizado antes de casar', () => {
  assert.equal(normalizePath('.\\desk\\src\\a.mjs'), 'desk/src/a.mjs');
  assert.deepEqual(screen('M\t.\\desk\\index.html'), ['desk/index.html']);
});
