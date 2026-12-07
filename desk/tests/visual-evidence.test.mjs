import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evidenceSection,
  judgeVisualEvidence,
  missingEvidenceMessage,
  normalizePath,
  screenFiles,
  visualEvidence,
} from '../scripts/visual-evidence.mts';

const evidenceBody = [
  '## Resumo',
  'Muda a tela.',
  '',
  '## Evidência',
  'Antes:',
  '![antes do ajuste](https://example.test/antes.png)',
  'Depois:',
  '![depois do ajuste](https://example.test/depois.png)',
  '',
  '## Notas',
  'Nada aqui conta.',
].join('\n');

test('PR sem arquivo de tela passa sem exigir evidência', () => {
  const verdict = judgeVisualEvidence({changedFiles: ['README.md', 'docs/agents/portoes.md', 'desk/tests/x.test.mjs'], body: ''});
  assert.equal(verdict.ok, true);
  assert.deepEqual(verdict.screenFiles, []);
});

test('PR com tela e sem evidência falha citando o arquivo que disparou o portão', () => {
  const verdict = judgeVisualEvidence({changedFiles: ['desk/src/chat/chat.mjs', 'README.md'], body: '## Resumo\nSó texto.'});
  assert.equal(verdict.ok, false);
  assert.deepEqual(verdict.screenFiles, ['desk/src/chat/chat.mjs']);
  const message = missingEvidenceMessage(verdict);
  assert.match(message, /Evidência visual ausente/);
  assert.match(message, /desk\/src\/chat\/chat\.mjs/);
  assert.match(message, /## Evidência/);
  assert.match(message, /!\[antes\]/);
  assert.match(message, /!\[depois\]/);
});

test('PR com tela, duas imagens e antes/depois passa', () => {
  const verdict = judgeVisualEvidence({changedFiles: ['desk/src/chat/chat.mjs'], body: evidenceBody});
  assert.equal(verdict.ok, true);
  assert.equal(verdict.images, 2);
  assert.equal(verdict.before, true);
  assert.equal(verdict.after, true);
});

test('duas imagens sem as palavras antes e depois não bastam', () => {
  const body = '## Evidência\n![um](a.png)\n![dois](b.png)';
  const verdict = judgeVisualEvidence({changedFiles: ['desk/src/chat/chat.mjs'], body});
  assert.equal(verdict.ok, false);
  assert.match(verdict.problem, /antes/);
  assert.match(verdict.problem, /depois/);
});

test('imagens fora da seção Evidência não contam', () => {
  const body = ['## Antes e depois', '![antes](a.png)', '![depois](b.png)', '', '## Evidência', 'Sem imagem.'].join('\n');
  const verdict = judgeVisualEvidence({changedFiles: ['desk/src/chat/chat.mjs'], body});
  assert.equal(verdict.ok, false);
  assert.equal(verdict.images, 0);
  assert.match(verdict.problem, /0 imagem/);
});

test('a seção termina no próximo heading de nível igual, mas aceita subheadings', () => {
  const body = [
    '## Evidência',
    '### Antes',
    '![antes](a.png)',
    '### Depois',
    '<img src="b.png" alt="depois">',
    '## Outra seção',
    '![fora](c.png)',
  ].join('\n');
  const section = evidenceSection(body);
  assert.ok(section);
  assert.match(section.text, /Antes/);
  assert.doesNotMatch(section.text, /Outra seção/);
  assert.deepEqual(visualEvidence(body), {images: 2, before: true, after: true});
  assert.equal(judgeVisualEvidence({changedFiles: ['desk/index.html'], body}).ok, true);
});

test('CSS em qualquer pasta do desk e index.html disparam; JS de teste não', () => {
  const files = [
    'desk/src/livros/leitor.css',
    'desk/index.html',
    'desk/src/pdf/pdf.mjs',
    'desk/src/generated/foo.core.js',
    'desk/tests/visual-evidence.test.mjs',
    'desk/scripts/visual-evidence.mts',
    'desk/node_modules/pacote/estilo.css',
  ];
  assert.deepEqual(screenFiles(files), ['desk/src/livros/leitor.css', 'desk/index.html', 'desk/src/pdf/pdf.mjs']);
});

test('caminho do Windows e com ./ é normalizado antes de casar', () => {
  assert.equal(normalizePath('.\\desk\\src\\a.mjs'), 'desk/src/a.mjs');
  assert.deepEqual(screenFiles(['.\\desk\\src\\a.mjs']), ['desk/src/a.mjs']);
});

test('heading que só contém a palavra não vale como seção Evidência', () => {
  const body = '## Sem evidência\nAntes: ![a](a.png)\nDepois: ![b](b.png)';
  assert.equal(evidenceSection(body), null);
  assert.equal(judgeVisualEvidence({changedFiles: ['desk/index.html'], body}).ok, false);
});

test('html de imagem e markdown contam, e a mensagem cita todos os arquivos de tela', () => {
  const body = '## Evidência\nANTES\n<img src="a.png">\nDEPOIS\n<img src="b.png">';
  const verdict = judgeVisualEvidence({changedFiles: ['desk/a.css', 'desk/src/b.mjs'], body});
  assert.equal(verdict.ok, true);
  assert.equal(verdict.images, 2);
  const missing = judgeVisualEvidence({changedFiles: ['desk/a.css', 'desk/src/b.mjs'], body: ''});
  const message = missingEvidenceMessage(missing);
  assert.match(message, /desk\/a\.css/);
  assert.match(message, /desk\/src\/b\.mjs/);
});
