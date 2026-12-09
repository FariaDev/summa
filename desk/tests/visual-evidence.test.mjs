import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  changedPaths,
  evidenceSection,
  gateFilesTouched,
  judgeVisualEvidence,
  missingEvidenceMessage,
  normalizePath,
  parseDiff,
  screenFiles,
  visualEvidence,
} from '../scripts/visual-evidence.mts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const BEFORE = 'https://user-images.githubusercontent.com/1/antes.png';
const AFTER = 'https://user-images.githubusercontent.com/1/depois.png';
const evidenceBody = [
  '## Resumo',
  'Muda a tela.',
  '',
  '## Evidência',
  `Antes: ![antes do ajuste](${BEFORE})`,
  `Depois: ![depois do ajuste](${AFTER})`,
  '',
  '## Notas',
  'Nada aqui conta.',
].join('\n');
const evidenceDiff = parseDiff('M\tdesk/index.html');
const fakeFiles = (files) => (rel) => {
  if (Object.hasOwn(files, rel)) return files[rel];
  throw Error(`arquivo ausente no fake: ${rel}`);
};
const screen = (text, options = {}) => screenFiles(parseDiff(text), {htmlFiles: [], ...options});
const allowlist = JSON.parse(fs.readFileSync(path.join(ROOT, 'desk/scripts/visual-pure-allowlist.json'), 'utf8')).files;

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
  assert.match(message, /exemplo\.invalid/);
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
    `![antes](${BEFORE})`,
    `![depois](${AFTER})`,
  ].join('\n');
  const verdict = judgeVisualEvidence({diff: evidenceDiff, body});
  assert.equal(verdict.ok, false);
  assert.match(verdict.problem, /Antes/);
  assert.match(verdict.problem, /Depois/);
});

test('cerca ``` e comentário <!-- --> não contam como seção nem como imagem', () => {
  const fenced = ['## Evidência', '```', `Antes: ![a](${BEFORE})`, `Depois: ![b](${AFTER})`, '```'].join('\n');
  assert.equal(judgeVisualEvidence({diff: evidenceDiff, body: fenced}).ok, false);
  const commented = ['## Evidência', `<!-- Antes: ![a](${BEFORE}) Depois: ![b](${AFTER}) -->`].join('\n');
  assert.equal(judgeVisualEvidence({diff: evidenceDiff, body: commented}).ok, false);
});

test('imagem na linha seguinte à etiqueta não conta como imagem própria', () => {
  const body = `## Evidência\nAntes:\n![a](${BEFORE})\nDepois:\n![b](${AFTER})`;
  const verdict = judgeVisualEvidence({diff: evidenceDiff, body});
  assert.equal(verdict.ok, false);
  assert.match(verdict.problem, /linha\(s\) sem imagem/);
});

test('a mesma imagem repetida (ignorando query/fragmento) e data URI são recusadas', () => {
  const repeated = `## Evidência\nAntes: ![a](${BEFORE}?x=2)\nDepois: ![b](${BEFORE})`;
  const repeatedVerdict = judgeVisualEvidence({diff: evidenceDiff, body: repeated});
  assert.equal(repeatedVerdict.ok, false);
  assert.match(repeatedVerdict.problem, /imagem repetida/);
  const dataUri = `## Evidência\nAntes: ![a](data:image/png;base64,AAA)\nDepois: ![b](${AFTER})`;
  const dataVerdict = judgeVisualEvidence({diff: evidenceDiff, body: dataUri});
  assert.equal(dataVerdict.ok, false);
  assert.match(dataVerdict.problem, /data URI/);
});

test('só imagem hospedada no GitHub passa; exemplo e repetição com query são recusados', () => {
  const allowed = [
    'https://github.com/user-attachments/assets/123',
    'https://private-user-images.githubusercontent.com/1/a.png',
    'https://user-images.githubusercontent.com/1/a.png',
    'https://raw.githubusercontent.com/FariaDev/summa/0123456789abcdef0123456789abcdef01234567/a.png',
  ];
  for (const url of allowed) {
    const body = `## Evidência\nAntes: ![a](${url})\nDepois: ![b](${AFTER})`;
    assert.equal(judgeVisualEvidence({diff: evidenceDiff, body, allowlist: []}).ok, true, url);
  }
  const example = '## Evidência\nAntes: ![a](https://exemplo.invalid/antes.png)\nDepois: ![b](https://exemplo.invalid/depois.png)';
  const verdict = judgeVisualEvidence({diff: evidenceDiff, body: example});
  assert.equal(verdict.ok, false);
  assert.match(verdict.problem, /fora do GitHub/);
  const badRaw = '## Evidência\nAntes: ![a](https://raw.githubusercontent.com/outro/repo/0123456789abcdef0123456789abcdef01234567/a.png)\nDepois: ![b](https://user-images.githubusercontent.com/1/b.png)';
  assert.equal(judgeVisualEvidence({diff: evidenceDiff, body: badRaw}).ok, false);
});

test('HTML inline funciona e a seção termina no próximo heading de nível igual', () => {
  const body = [
    '## Evidência',
    `Antes: <img src="${BEFORE}" alt="antes">`,
    `Depois: <img src="${AFTER}" alt="depois">`,
    '## Outra seção',
    `Antes: ![fora](${BEFORE})`,
    `Depois: ![fora](${AFTER})`,
  ].join('\n');
  const section = evidenceSection(body);
  assert.ok(section);
  assert.doesNotMatch(section.text, /Outra seção/);
  assert.deepEqual(visualEvidence(body), {images: 2, beforeImages: 1, afterImages: 1, emptyLabels: [], duplicates: [], dataUris: [], untrusted: []});
  assert.equal(judgeVisualEvidence({diff: evidenceDiff, body}).ok, true);
});

test('heading que só contém a palavra não vale como seção Evidência', () => {
  const body = `## Sem evidência\nAntes: ![a](${BEFORE})\nDepois: ![b](${AFTER})`;
  assert.equal(evidenceSection(body), null);
  assert.equal(judgeVisualEvidence({diff: evidenceDiff, body}).ok, false);
});

test('mensagem cita todos os arquivos de tela', () => {
  const missing = judgeVisualEvidence({diff: parseDiff('M\tdesk/a.css\nM\tdesk/index.html'), body: ''});
  const message = missingEvidenceMessage(missing);
  assert.match(message, /desk\/a\.css/);
  assert.match(message, /desk\/index\.html/);
});

test('allowlist é explícita, existe e não toca DOM de forma óbvia', () => {
  const obvious = /\b(?:document|window|HTMLElement|querySelector|classList|innerHTML|createElement|getComputedStyle|matchMedia|requestAnimationFrame|localStorage|navigator)\b/;
  assert.equal(new Set(allowlist).size, allowlist.length);
  for (const file of allowlist) {
    const abs = path.join(ROOT, file);
    assert.ok(fs.existsSync(abs), `allowlist cita arquivo inexistente: ${file}`);
    assert.doesNotMatch(fs.readFileSync(abs, 'utf8'), obvious, `allowlist com DOM óbvio: ${file}`);
  }
});

test('critério: grafo do renderer inclui desk/*.mjs e imports transitivos; órfão fica fora', () => {
  const files = {
    'desk/renderer.mjs': "import './src/a.mjs'; import './highlight.mjs';",
    'desk/src/a.mjs': "import './b.mjs'; import './generated/a.core.js';",
    'desk/src/b.mjs': 'export const x = 1;',
    'desk/src/orfao.mjs': 'export const y = 1;',
    'desk/highlight.mjs': 'export const z = 1;',
    'desk/src/generated/a.core.js': 'export default {};',
    'desk/src/generated/b.core.js': 'export default {};',
  };
  const readFile = fakeFiles(files);
  const options = {readFile, htmlFiles: [], allowlist: []};
  assert.deepEqual(screen('M\tdesk/src/a.mjs', options), ['desk/src/a.mjs']);
  assert.deepEqual(screen('M\tdesk/src/b.mjs', options), ['desk/src/b.mjs']);
  assert.deepEqual(screen('M\tdesk/highlight.mjs', options), ['desk/highlight.mjs']);
  assert.deepEqual(screen('M\tdesk/src/orfao.mjs', options), []);
  assert.deepEqual(screen('M\tdesk/src/generated/a.core.js', options), ['desk/src/generated/a.core.js']);
  assert.deepEqual(screen('M\tdesk/src/generated/b.core.js', options), []);
});

test('critério: HTML do app é raiz; CSS e locales contam sempre; Node-only nunca', () => {
  const files = {
    'desk/foo.html': '<script type="module" src="app.mjs"></script>',
    'desk/app.mjs': 'export const app = true;',
    'desk/src/study-data/x.mjs': 'document.body;',
    'desk/src/extensions/summa-mcp/y.mjs': 'document.body;',
  };
  const readFile = fakeFiles(files);
  const options = {readFile, htmlFiles: ['desk/foo.html'], allowlist: []};
  assert.deepEqual(screen('M\tdesk/app.mjs', options), ['desk/app.mjs']);
  assert.deepEqual(screen('M\tdesk/src/locales/pt-BR.json', options), ['desk/src/locales/pt-BR.json']);
  assert.deepEqual(screen('M\tdesk/a.css', options), ['desk/a.css']);
  assert.deepEqual(screen('M\tdesk/src/study-data/x.mjs', options), []);
  assert.deepEqual(screen('M\tdesk/src/extensions/summa-mcp/y.mjs', options), []);
});

test('critério real: study-stats-incomplete/range, inspecionar, locales, highlight, text e meter-usage contam', () => {
  const files = [
    'desk/src/study/study-stats-incomplete.mjs',
    'desk/src/study/study-stats-range.mjs',
    'desk/src/quadro/kit-roteiro/inspecionar.mjs',
    'desk/src/locales/pt-BR.json',
    'desk/src/locales/en.json',
    'desk/highlight.mjs',
    'desk/text.mjs',
    'desk/src/meter-usage.mjs',
  ];
  for (const file of files) assert.deepEqual(screenFiles(parseDiff(`M\t${file}`), {root: ROOT}), [file], file);
});

test('critério real: allowlist vazia na #680 — layout e conteúdo visível contam, leitura com DOM entra', () => {
  assert.deepEqual(allowlist, [], 'allowlist esvaziada na #680; item novo exige prova de que não alimenta layout nem conteúdo visível');
  const antesAllowlist = [
    'desk/src/cards/input.mjs',
    'desk/src/generated/quizcard.core.js',
    'desk/src/livros/hifenizacao.mjs',
    'desk/src/livros/indice-caixas.mjs',
    'desk/src/livros/indice-colunas.mjs',
    'desk/src/livros/indice-exercicios.mjs',
    'desk/src/livros/indice-figuras.mjs',
    'desk/src/livros/indice-linhas.mjs',
    'desk/src/livros/indice-paragrafos.mjs',
    'desk/src/livros/indice-passos.mjs',
    'desk/src/livros/indice-sumario.mjs',
    'desk/src/livros/indice-tipos.mjs',
  ];
  for (const file of antesAllowlist) {
    assert.deepEqual(screenFiles(parseDiff(`M\t${file}`), {root: ROOT}), [file], file);
  }
  assert.deepEqual(screenFiles(parseDiff('M\tdesk/src/livros/leitura-texto.mjs'), {root: ROOT}), ['desk/src/livros/leitura-texto.mjs']);
});

test('critério: meter-usage só conta se o renderer alcança', () => {
  const base = {
    'desk/renderer.mjs': '',
    'desk/src/meter-usage.mjs': 'export const meter = true;',
  };
  assert.deepEqual(screen('M\tdesk/src/meter-usage.mjs', {readFile: fakeFiles(base), htmlFiles: [], allowlist: []}), []);
  const reached = {...base, 'desk/renderer.mjs': "import './src/meter-usage.mjs';"};
  assert.deepEqual(screen('M\tdesk/src/meter-usage.mjs', {readFile: fakeFiles(reached), htmlFiles: [], allowlist: []}), ['desk/src/meter-usage.mjs']);
});

test('#680: cadeia CSS @import -> url() alcança fonte e imagem; data:/http ignorados; órfão fica fora', () => {
  const files = {
    'desk/foo.html': '<link href="src/areas.css" rel="stylesheet">',
    'desk/src/areas.css': [
      "@import url('fonts.css');",
      '.x{background:url("img/disco.png")}',
      '.y{background:url(data:image/svg+xml,abc)}',
      '.z{background:url(https://exemplo.invalid/x.png)}',
    ].join('\n'),
    'desk/src/fonts.css': '@font-face{src:url("fonts/real.woff2") format("woff2")}',
    'desk/src/fonts/real.woff2': 'woff2-falso',
    'desk/src/fonts/orfao.woff2': 'woff2-falso',
    'desk/src/img/disco.png': 'png-falso',
  };
  const options = {readFile: fakeFiles(files), htmlFiles: ['desk/foo.html'], allowlist: []};
  assert.deepEqual(screen('M\tdesk/src/fonts/real.woff2', options), ['desk/src/fonts/real.woff2']);
  assert.deepEqual(screen('M\tdesk/src/img/disco.png', options), ['desk/src/img/disco.png']);
  assert.deepEqual(screen('M\tdesk/src/fonts/orfao.woff2', options), []);
});

test('#680: fonte real referenciada por fonts.css conta na árvore real', () => {
  const file = 'desk/src/fonts/IBMPlexSans-Regular.woff2';
  assert.deepEqual(screenFiles(parseDiff(`M\t${file}`), {root: ROOT}), [file]);
});

test('#680: ícone de marca montado por template conta nas 4 variantes; PNG sem referência não', () => {
  const options = {readFile: fakeFiles({'desk/renderer.mjs': ''}), htmlFiles: [], allowlist: []};
  for (const tema of ['light', 'dark']) {
    for (const tinta of ['graphite', 'violet']) {
      const file = `desk/assets/app-icon/integral-${tema}-${tinta}-128.png`;
      assert.deepEqual(screen(`M\t${file}`, options), [file], file);
    }
  }
  assert.deepEqual(screen('M\tdesk/assets/mesa-1024.png', options), []);
});

test('#680: import dinâmico por template literal estático entra no grafo; interpolado não', () => {
  const estatico = {
    'desk/renderer.mjs': 'const carrega = () => import(`./lazy.mjs`);\n',
    'desk/lazy.mjs': 'export const lazy = true;',
  };
  assert.deepEqual(
    screen('M\tdesk/lazy.mjs', {readFile: fakeFiles(estatico), htmlFiles: [], allowlist: []}),
    ['desk/lazy.mjs'],
  );
  const interpolado = {
    'desk/renderer.mjs': 'const carrega = (nome) => import(`./${nome}.mjs`);\n',
    'desk/lazy.mjs': 'export const lazy = true;',
  };
  assert.deepEqual(
    screen('M\tdesk/lazy.mjs', {readFile: fakeFiles(interpolado), htmlFiles: [], allowlist: []}),
    [],
  );
});

test('#680: createRequire em .mjs entra no grafo; sob study-data continua fora', () => {
  const files = {
    'desk/renderer.mjs': "import {createRequire} from 'node:module';\nconst req = createRequire(import.meta.url)('./tela.cjs');\n",
    'desk/tela.cjs': 'module.exports = {};',
    'desk/src/study-data/x.mjs': "import {createRequire} from 'node:module';\ncreateRequire(import.meta.url)('./y.cjs');\n",
    'desk/src/study-data/y.cjs': 'module.exports = {};',
  };
  const comStudyData = {...files, 'desk/renderer.mjs': `${files['desk/renderer.mjs']}import './src/study-data/x.mjs';\n`};
  const options = {readFile: fakeFiles(comStudyData), htmlFiles: [], allowlist: []};
  assert.deepEqual(screen('M\tdesk/tela.cjs', options), ['desk/tela.cjs']);
  assert.deepEqual(screen('M\tdesk/src/study-data/y.cjs', options), []);
  assert.deepEqual(screen('M\tdesk/src/study-data/x.mjs', options), []);
});

test('#680: negativos — núcleo Bend, teste e docs não contam como tela', () => {
  const options = {readFile: fakeFiles({'desk/renderer.mjs': ''}), htmlFiles: [], allowlist: []};
  assert.deepEqual(screen('M\tcore/quizcard.bend', options), []);
  assert.deepEqual(screen('M\tdesk/tests/visual-evidence.test.mjs', options), []);
  assert.deepEqual(screen('M\tdocs/agents/portoes.md', options), []);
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
    assert.deepEqual(screenFiles(parseDiff(editDiff), {root: dir, htmlFiles: [], allowlist: []}), ['desk/renderer.mjs']);

    git(dir, ['mv', 'desk/src/puro.mjs', 'desk/src/puro-renomeado.mjs']);
    git(dir, ['commit', '-qam', 'renomeia puro']);
    const pure = git(dir, ['rev-parse', 'HEAD']).trim();
    const pureDiff = git(dir, ['-c', 'core.quotePath=false', 'diff', '--name-status', '-M', `${renamed}...${pure}`]);
    assert.match(pureDiff, /^R100\tdesk\/src\/puro\.mjs\tdesk\/src\/puro-renomeado\.mjs$/m);
    assert.deepEqual(screenFiles(parseDiff(pureDiff), {root: dir, htmlFiles: [], allowlist: []}), []);

    write(dir, 'desk/src/ação.mjs', 'document.body;\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-qm', 'arquivo com acento']);
    const accent = git(dir, ['rev-parse', 'HEAD']).trim();
    const accentDiff = git(dir, ['-c', 'core.quotePath=false', 'diff', '--name-status', '-M', `${base}...${accent}`]);
    assert.match(accentDiff, /A\tdesk\/src\/ação\.mjs/);
    assert.ok(parseDiff(accentDiff).some((entry) => entry.paths.includes('desk/src/ação.mjs')));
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
    write(dir, 'desk/renderer.mjs', "import './src/feature.mjs';\n");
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
    assert.deepEqual(screenFiles(parseDiff(threeDots), {root: dir, htmlFiles: [], allowlist: []}), ['desk/src/feature.mjs']);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('caminho do Windows e com ./ é normalizado antes de casar', () => {
  assert.equal(normalizePath('.\\desk\\src\\a.mjs'), 'desk/src/a.mjs');
  assert.deepEqual(screen('M\t.\\desk\\index.html'), ['desk/index.html']);
});

// --- Portão da base (#679): a PR não pode esvaziar o check que a confere ---

const GATE_SCRIPT = path.join(ROOT, 'desk/scripts/visual-evidence.mts');

/** Monta uma árvore mínima (renderer -> chat) com allowlist dada e cópia do script real. */
function arvoreDoPortao(dir, filesAllowlist) {
  write(dir, 'desk/renderer.mjs', "import './src/chat/chat.mjs';\n");
  write(dir, 'desk/src/chat/chat.mjs', 'export const tela = 1;\n');
  write(dir, 'desk/scripts/visual-pure-allowlist.json', JSON.stringify({files: filesAllowlist}));
  fs.mkdirSync(path.join(dir, 'desk/scripts'), {recursive: true});
  fs.copyFileSync(GATE_SCRIPT, path.join(dir, 'desk/scripts/visual-evidence.mts'));
}

/** Roda o CLI do portão como o job roda; opções ausentes omitem a flag. */
function rodaPortaoCli(dir, {script, root, allowlistFile, diffText, bodyText}) {
  write(dir, 'alterados.txt', diffText);
  write(dir, 'corpo.md', bodyText);
  const args = [script, '--diff-file', path.join(dir, 'alterados.txt'), '--body-file', path.join(dir, 'corpo.md')];
  if (root) args.push('--root', root);
  if (allowlistFile) args.push('--allowlist-file', allowlistFile);
  return spawnSync(process.execPath, args, {encoding: 'utf8'});
}

test('#679: tela + allowlist esvaziada na PR reprova no portão da base, mas passava no portão da PR', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidencia-base-'));
  try {
    const base = path.join(dir, 'base');
    const head = path.join(dir, 'head');
    arvoreDoPortao(base, []);
    arvoreDoPortao(head, ['desk/src/chat/chat.mjs']);
    // Cópia solta do script da base, com raiz e allowlist explícitas: é o desenho do job.
    const gateDir = path.join(dir, 'gate');
    fs.mkdirSync(gateDir, {recursive: true});
    const baseScript = path.join(gateDir, 'visual-evidence.mts');
    fs.copyFileSync(GATE_SCRIPT, baseScript);
    const diffText = 'M\tdesk/src/chat/chat.mjs\nM\tdesk/scripts/visual-pure-allowlist.json\n';
    const novo = rodaPortaoCli(dir, {
      script: baseScript,
      root: base,
      allowlistFile: path.join(base, 'desk/scripts/visual-pure-allowlist.json'),
      diffText,
      bodyText: '',
    });
    assert.equal(novo.status, 1, novo.stdout + novo.stderr);
    assert.match(novo.stderr, /muda o próprio portão/);
    assert.match(novo.stderr, /Evidência visual ausente/);
    assert.match(novo.stderr, /desk\/src\/chat\/chat\.mjs/);
    // Vetor antigo, como controle: script+allowlist da própria PR aprovavam sem evidência.
    const antigo = rodaPortaoCli(dir, {script: path.join(head, 'desk/scripts/visual-evidence.mts'), diffText, bodyText: ''});
    assert.equal(antigo.status, 0, antigo.stdout + antigo.stderr);
    assert.match(antigo.stdout, /não mexe em tela/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('#679: sem tela passa; só allowlist passa sem depender dela; tela com evidência passa', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidencia-base-'));
  try {
    const base = path.join(dir, 'base');
    arvoreDoPortao(base, []);
    const gateDir = path.join(dir, 'gate');
    fs.mkdirSync(gateDir, {recursive: true});
    const baseScript = path.join(gateDir, 'visual-evidence.mts');
    fs.copyFileSync(GATE_SCRIPT, baseScript);
    const rodaBase = (diffText, bodyText) => rodaPortaoCli(dir, {
      script: baseScript,
      root: base,
      allowlistFile: path.join(base, 'desk/scripts/visual-pure-allowlist.json'),
      diffText,
      bodyText,
    });
    assert.equal(rodaBase('M\tREADME.md\n', '').status, 0);
    const soAllowlist = rodaBase('M\tdesk/scripts/visual-pure-allowlist.json\n', '');
    assert.equal(soAllowlist.status, 0, soAllowlist.stdout + soAllowlist.stderr);
    const telaComEvidencia = rodaBase(
      'M\tdesk/src/chat/chat.mjs\nM\tdesk/scripts/visual-pure-allowlist.json\n',
      evidenceBody,
    );
    assert.equal(telaComEvidencia.status, 0, telaComEvidencia.stdout + telaComEvidencia.stderr);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('#679: gateFilesTouched cita só os arquivos do portão presentes no diff', () => {
  const diff = parseDiff('M\tdesk/scripts/visual-pure-allowlist.json\nM\t.github/workflows/evidencia-visual.yml\nM\tdesk/src/chat/chat.mjs\n');
  assert.deepEqual(gateFilesTouched(diff), [
    'desk/scripts/visual-pure-allowlist.json',
    '.github/workflows/evidencia-visual.yml',
  ]);
  assert.deepEqual(gateFilesTouched(parseDiff('M\tREADME.md\n')), []);
});

test('#679: o job evidência visual roda o script da base, sem pull_request_target e com token só de leitura', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/evidencia-visual.yml'), 'utf8');
  assert.match(workflow, /name: evidência visual/);
  assert.match(workflow, /github\.event\.pull_request\.base\.sha/);
  assert.match(workflow, /gate-base\/desk\/scripts\/visual-evidence\.mts/);
  assert.match(workflow, /--allowlist-file/);
  assert.match(workflow, /--root gate-base/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /contents: read/);
  assert.doesNotMatch(workflow, /^\s*pull_request_target\s*:/m);
});
