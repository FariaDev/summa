import {ptMatches} from './pt-text.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {resolveDrop, suggestedDataFolder, prepareDataFolder} = require('../first-run.cjs');

/* Tudo numa pasta temporária: nada toca a pasta pessoal nem material de curso. */
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-first-run-'));
test.after(() => fs.rmSync(root, {recursive: true, force: true}));
const make = (...parts) => {
  const file = path.join(root, ...parts);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, '%PDF-1.4\n');
  return file;
};

test('uma pasta solta vira a pasta da matéria e conta os PDFs dela', () => {
  make('calculo', 'a.pdf');
  make('calculo', 'b.PDF');
  make('calculo', 'notas.txt');
  const out = resolveDrop([path.join(root, 'calculo')]);
  assert.equal(out.folder, path.join(root, 'calculo'));
  assert.equal(out.kind, 'folder');
  assert.equal(out.pdfCount, 2);
  assert.deepEqual(out.pdfNames, ['a.pdf', 'b.PDF']);
  assert.equal(out.elsewhere, 0);
});

/* #64: a tela de PDFs mostra os primeiros nomes, em ordem natural, e quantos sobram. */
test('a pasta solta traz os quatro primeiros nomes de PDF em ordem natural', () => {
  for (const name of ['Lista 10.pdf', 'Lista 2.pdf', 'Lista 1.pdf', 'Formulário.pdf', 'Limites.pdf', 'notas.txt']) make('nomes', name);
  const out = resolveDrop([path.join(root, 'nomes')]);
  assert.equal(out.pdfCount, 5);
  assert.deepEqual(out.pdfNames, ['Formulário.pdf', 'Limites.pdf', 'Lista 1.pdf', 'Lista 2.pdf']);
});

/* #70: a pasta com os PDFs em subpastas dava zero no setup, mas a biblioteca
   da matéria (courseLibrary) lista as subpastas. Os dois contam igual. */
test('#70: a pasta conta os PDFs das subpastas, como a biblioteca da matéria', () => {
  make('apostilas', 'Unidade 1', 'Limites.pdf');
  make('apostilas', 'Unidade 2', 'Provas', 'P1.pdf');
  make('apostilas', 'Ementa.pdf');
  const folder = path.join(root, 'apostilas');
  const out = resolveDrop([folder]);
  assert.equal(out.pdfCount, 3);
  assert.deepEqual(out.pdfNames, ['Ementa.pdf', 'Limites.pdf', 'P1.pdf']);
  const {courseLibrary} = require('../courses.cjs');
  assert.equal(out.pdfCount, courseLibrary(folder).length, 'o mesmo número que a biblioteca vai mostrar');
});

test('PDFs soltos vêm da pasta do primeiro; os de outra pasta não entram e são contados', () => {
  const a = make('fisica', 'lista1.pdf');
  const b = make('fisica', 'lista2.pdf');
  const c = make('outra', 'prova.pdf');
  const out = resolveDrop([a, b, c]);
  assert.equal(out.folder, path.join(root, 'fisica'));
  assert.equal(out.kind, 'pdfs');
  assert.equal(out.pdfCount, 2);
  assert.deepEqual(out.pdfNames, ['lista1.pdf', 'lista2.pdf'], 'só os da pasta da matéria');
  assert.equal(out.elsewhere, 1);
});

test('uma pasta junto de PDFs: vale a pasta; PDF de fora dela é contado', () => {
  const inside = make('algebra', 'a.pdf');
  const outside = make('solto', 'x.pdf');
  const out = resolveDrop([outside, path.join(root, 'algebra'), inside]);
  assert.equal(out.folder, path.join(root, 'algebra'));
  assert.equal(out.elsewhere, 1);
});

test('arquivo que não é PDF, caminho que não existe e caminho relativo são ignorados', () => {
  const txt = path.join(root, 'ler.txt');
  fs.writeFileSync(txt, 'oi');
  assert.throws(() => resolveDrop([txt, path.join(root, 'nao-existe.pdf'), 'relativo.pdf']), ptMatches(/Solte PDFs ou uma pasta/));
  assert.throws(() => resolveDrop([]), ptMatches(/Solte PDFs ou uma pasta/));
  assert.throws(() => resolveDrop(null), ptMatches(/Solte PDFs ou uma pasta/));
});

test('o que foi solto nunca é alterado', () => {
  const file = make('intacta', 'a.pdf');
  const before = fs.readFileSync(file);
  const stat = fs.statSync(file).mtimeMs;
  resolveDrop([file, path.join(root, 'intacta')]);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.equal(fs.statSync(file).mtimeMs, stat);
  assert.deepEqual(fs.readdirSync(path.join(root, 'intacta')), ['a.pdf']);
});

test('a pasta de dados sugerida é a da configuração ou Documentos/Summa', () => {
  const home = path.join(root, 'home');
  assert.equal(suggestedDataFolder({vaultPath: ''}, home), path.join(home, 'Documents', 'Summa'));
  assert.equal(suggestedDataFolder(null, home), path.join(home, 'Documents', 'Summa'));
  assert.equal(suggestedDataFolder({vaultPath: '/dados/minha'}, home), '/dados/minha');
});

test('Documents respeita OneDrive no Windows e Documentos no Linux', () => {
  assert.equal(suggestedDataFolder(null, 'C:\\Users\\Ana', 'C:\\Users\\Ana\\OneDrive\\Documents', 'C:\\Users\\Ana', path.win32), 'C:\\Users\\Ana\\OneDrive\\Documents\\Summa');
  assert.equal(suggestedDataFolder(null, '/home/ana', '/home/ana/Documentos', '/home/ana', path.posix), '/home/ana/Documentos/Summa');
});

test('Documents dentro do home do Electron acompanha HOME isolado', () => {
  assert.equal(suggestedDataFolder(null, '/isolated', '/home/ana/Documentos', '/home/ana', path.posix), '/isolated/Documentos/Summa');
  assert.equal(suggestedDataFolder(null, 'C:\\isolated', 'c:\\users\\ana\\OneDrive\\Documents', 'C:\\Users\\Ana', path.win32), 'C:\\isolated\\OneDrive\\Documents\\Summa');
});

test('Documents fora do home não muda, inclusive em outra unidade ou prefixo parecido', () => {
  assert.equal(suggestedDataFolder(null, 'C:\\isolated', 'D:\\Docs', 'C:\\Users\\Ana', path.win32), 'D:\\Docs\\Summa');
  assert.equal(suggestedDataFolder(null, '/isolated', '/home/ana-other/Docs', '/home/ana', path.posix), '/home/ana-other/Docs/Summa');
  assert.equal(suggestedDataFolder(null, '/isolated', '/shared/Docs', '/home/ana', path.posix), '/shared/Docs/Summa');
});

test('Documents ausente, relativo ou igual ao home usa Documents no HOME efetivo', () => {
  for (const [paths, home, electronHome] of [[path.posix, '/isolated', '/home/ana'], [path.win32, 'C:\\isolated', 'C:\\Users\\Ana']]) {
    for (const documents of [undefined, null, '', 'relative', electronHome, home]) {
      assert.equal(suggestedDataFolder(null, home, documents, electronHome, paths), paths.join(home, 'Documents', 'Summa'));
    }
    assert.equal(suggestedDataFolder({vaultPath: ' configured '}, home, '/shared/Docs', electronHome, paths), 'configured');
  }
});

/* #636: com o conjunto entregue pelo main, caminho fora dele não cria nada;
   o caminho do conjunto é criado. */
test('#636: prepareDataFolder com conjunto entregue recusa caminho fora e não cria nada', () => {
  const allowed = path.join(root, 'dados', 'Summa');
  const hostile = path.join(root, 'dados', 'invasora');
  assert.throws(() => prepareDataFolder(hostile, new Set([allowed])), ptMatches(/pasta de dados válida/));
  assert.equal(fs.existsSync(hostile), false, 'nada é criado para caminho fora do conjunto');
  assert.equal(prepareDataFolder(allowed, [allowed]), allowed);
  assert.equal(fs.statSync(allowed).isDirectory(), true);
});

/* Ressalva da revisão: sem conjunto entregue, a função exportada recusa —
   não há default permissivo que crie pasta. */
test('sem conjunto entregue, prepareDataFolder recusa e não cria nada', () => {
  const target = path.join(root, 'sem-conjunto', 'Summa');
  assert.throws(() => prepareDataFolder(target), ptMatches(/pasta de dados válida/));
  assert.throws(() => prepareDataFolder(target, null), ptMatches(/pasta de dados válida/));
  assert.equal(fs.existsSync(target), false);
});

test('preparar a pasta de dados cria só ela e recusa o que não é caminho absoluto', () => {
  const target = path.join(root, 'home', 'Documents', 'Summa');
  assert.equal(fs.existsSync(target), false, 'nada é criado antes de confirmar');
  assert.equal(prepareDataFolder(target, [target]), target);
  assert.equal(fs.statSync(target).isDirectory(), true);
  assert.deepEqual(fs.readdirSync(target), []);
  assert.throws(() => prepareDataFolder('', [target]), ptMatches(/pasta de dados válida/));
  assert.throws(() => prepareDataFolder('relativa/pasta', [target]), ptMatches(/pasta de dados válida/));
  const file = make('arquivo.pdf');
  assert.throws(() => prepareDataFolder(file, [file]), /Error|pasta/);
});

/* Mutantes (#546): o filtro do arrasto rejeita tipo errado sem derrubar a leitura. */
test('itens que não são caminho são ignorados, não derrubam o arrasto', () => {
  const pdf = make('filtro', 'a.pdf');
  const resolved = resolveDrop([42, null, {}, '', pdf]);
  assert.equal(resolved.kind, 'pdfs');
  assert.equal(resolved.pdfCount, 1);
  assert.deepEqual(resolved.pdfNames, ['a.pdf']);
});

test('caminho relativo existente é ignorado: só soltura absoluta conta', () => {
  const relativeName = 'm154-relativo-drop.pdf';
  const created = path.join(process.cwd(), relativeName);
  fs.writeFileSync(created, '%PDF-1.4\n');
  try {
    assert.throws(() => resolveDrop([relativeName]), ptMatches(/Solte PDFs ou uma pasta/));
  } finally {
    fs.rmSync(created, {force: true});
  }
});

test('arquivo que não é PDF não abre matéria; PDF maiúsculo abre', () => {
  assert.throws(() => resolveDrop([make('soltos', 'notas.txt')]), ptMatches(/Solte PDFs ou uma pasta/));
  assert.throws(() => resolveDrop([make('soltos', 'notaspdf')]), ptMatches(/Solte PDFs ou uma pasta/), 'sem o ponto não é PDF');
  const upper = resolveDrop([make('soltos', 'CAPA.PDF')]);
  assert.equal(upper.kind, 'pdfs');
  assert.deepEqual(upper.pdfNames, ['CAPA.PDF']);
});

test('pasta solta junto do PDF de dentro dela não conta nada de fora', () => {
  const folder = path.join(root, 'materia-dentro');
  const inside = make('materia-dentro', 'a.pdf');
  const resolved = resolveDrop([folder, inside]);
  assert.equal(resolved.kind, 'folder');
  assert.equal(resolved.elsewhere, 0, 'o PDF de dentro não é de outra pasta');
});

test('pasta e PDF do vizinho de caixa diferente contam como fora no POSIX', (t) => {
  if (process.platform === 'win32') { t.skip('no Windows caixa não distingue caminho'); return; }
  const inside = make('Pasta', 'a.pdf');
  const lower = path.join(root, 'pasta');
  fs.mkdirSync(lower, {recursive: true});
  const resolved = resolveDrop([lower, inside]);
  assert.equal(resolved.elsewhere, 1, 'caixa diferente é outra pasta');
});

test('PDFs soltos: nomes na ordem natural e só os quatro primeiros', () => {
  const loose = ['a10.pdf', 'a2.pdf', 'b.pdf', 'c.pdf', 'd.pdf'].map((name) => make('loose', name));
  const resolved = resolveDrop(loose);
  assert.equal(resolved.pdfCount, 5);
  assert.deepEqual(resolved.pdfNames, ['a2.pdf', 'a10.pdf', 'b.pdf', 'c.pdf']);
});

test('a soltura lê no máximo 200 caminhos', () => {
  const dirs = [];
  for (let index = 0; index <= 200; index += 1) {
    const dir = path.join(root, `cap-${index}`);
    fs.mkdirSync(dir, {recursive: true});
    dirs.push(dir);
  }
  const resolved = resolveDrop(dirs);
  assert.equal(resolved.folder, dirs[0]);
  assert.equal(resolved.elsewhere, 199, 'o 201º caminho nunca é lido');
});

/* Mutantes (#546): bordas da sugestão da pasta de dados. */
test('sugestão: vault só de espaços, não-texto ou ausente cai para Documentos', () => {
  const home = path.join(path.sep, 'home', 'ana');
  const docs = path.join(home, 'Documentos');
  assert.equal(suggestedDataFolder({vaultPath: '   '}, home, docs, '/elsewhere'), path.join(docs, 'Summa'));
  assert.equal(suggestedDataFolder({vaultPath: 42}, home, docs, '/elsewhere'), path.join(docs, 'Summa'));
  assert.equal(suggestedDataFolder({}, home, docs, '/elsewhere'), path.join(docs, 'Summa'));
});

test('sugestão: home do Electron inválido não quebra nem rebaseia', () => {
  const home = path.join(path.sep, 'home', 'ana');
  const docs = path.join(home, 'Documentos');
  assert.equal(suggestedDataFolder(null, home, docs, 42), path.join(docs, 'Summa'));
  assert.equal(suggestedDataFolder(null, home, docs, 'relativo'), path.join(docs, 'Summa'));
});

test('sugestão: Documents no pai do home do Electron ou igual a ele', () => {
  const home = path.join(path.sep, 'home', 'ana');
  const electronHome = path.join(path.sep, 'electron', 'home');
  const parent = path.sep + 'electron';
  assert.equal(suggestedDataFolder(null, home, parent, electronHome), path.join(parent, 'Summa'), 'pai fica como está');
  assert.equal(suggestedDataFolder(null, home, electronHome, electronHome), path.join(home, 'Documents', 'Summa'), 'igual ao home do Electron volta ao HOME');
  const sibling = path.join(path.sep, 'eh', '..foo');
  assert.equal(suggestedDataFolder(null, home, sibling, path.sep + 'eh'), path.join(home, '..foo', 'Summa'), 'vizinho de um nível rebaseia para o HOME');
});

/* Mutantes (#546): guarda da pasta de dados com a mensagem certa em cada recusa. */
test('prepareDataFolder recusa tipo errado com a frase do aviso, sem criar', () => {
  const target = path.join(root, 'guarda', 'Summa');
  assert.throws(() => prepareDataFolder(42, [target]), ptMatches(/pasta de dados válida/));
  assert.throws(() => prepareDataFolder(target, 42), ptMatches(/pasta de dados válida/));
  assert.throws(() => prepareDataFolder(target, [42]), ptMatches(/pasta de dados válida/), 'item não-texto na lista não concede');
  assert.throws(() => prepareDataFolder(target, [null]), ptMatches(/pasta de dados válida/));
  assert.throws(() => prepareDataFolder(target, [path.join(root, 'outro')]), ptMatches(/pasta de dados válida/));
  assert.equal(fs.existsSync(target), false, 'nenhuma recusa cria a pasta');
});
