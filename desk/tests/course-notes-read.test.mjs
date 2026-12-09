import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {tempDir} from './temp-dir.mjs';
import notes from '../src/study-data/course-notes.cjs';
import host from '../course-notes-host.cjs';

function noteFixture() {
  const vault = fs.realpathSync(tempDir('mesa-notes-read'));
  const root = path.join(vault, 'Courses', 'Lógica');
  const dir = path.join(root, 'Notas');
  fs.mkdirSync(dir, {recursive:true});
  fs.writeFileSync(path.join(dir, 'Indução.md'), '# Indução\n\nA base é $P(0)$.');
  fs.writeFileSync(path.join(dir, 'Indução-2.md'), 'Outra versão.');
  return {vault, root, dir};
}

test('lista as notas da matéria e lê uma cópia pelo identificador relativo', () => {
  const {vault, root} = noteFixture();
  const rows = notes.listCourseNotes(root);
  assert.deepEqual(rows.map(row => row.rel).sort(), ['Notas/Indução-2.md', 'Notas/Indução.md'].sort());
  assert.equal(rows[0].mtime > 0, true);
  const note = notes.readCourseNote(root, 'Notas/Indução-2.md', vault);
  assert.equal(note.title, 'Indução-2');
  assert.equal(note.content, 'Outra versão.');
  assert.equal(note.displayPath, 'Courses/Lógica/Notas/Indução-2.md');
  assert.equal(notes.noteReferenceExists(root, 'note:Notas/Indução-2.md'), true);
  assert.equal(notes.noteReferenceExists(root, 'note:Notas/inexistente.md'), false);
});

test('não cria Notas/ ao listar uma matéria vazia', () => {
  const root = fs.realpathSync(tempDir('mesa-notes-empty'));
  assert.deepEqual(notes.listCourseNotes(root), []);
  assert.equal(fs.existsSync(path.join(root, 'Notas')), false);
});

test('recusa raiz, pasta Notas e arquivo que são links', {
  skip:process.platform === 'win32' && !process.env.CI,
}, () => {
  const {vault, root, dir} = noteFixture();
  const rootLink = path.join(vault, 'link-raiz');
  fs.symlinkSync(root, rootLink, 'junction');
  assert.throws(() => notes.listCourseNotes(rootLink));
  const fileLink = path.join(dir, 'link.md');
  fs.symlinkSync(path.join(dir, 'Indução.md'), fileLink, 'file');
  assert.throws(() => notes.readCourseNote(root, 'Notas/link.md', vault));
  assert.ok(!notes.listCourseNotes(root).some(row => row.rel === 'Notas/link.md'));
  const outside = path.join(vault, 'outros');
  fs.renameSync(dir, outside);
  fs.symlinkSync(outside, dir, 'junction');
  assert.throws(() => notes.listCourseNotes(root));
});

test('recusa travessia, subpastas, arquivos externos e arquivos acima do limite', () => {
  const {vault, root, dir} = noteFixture();
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'sub', 'oculta.md'), 'subpasta');
  fs.writeFileSync(path.join(root, 'externa.md'), 'fora de Notas/');
  fs.writeFileSync(path.join(dir, 'grande.md'), Buffer.alloc(400001));
  fs.writeFileSync(path.join(dir, 'grande-ascii.md'), 'a'.repeat(100001));
  for (const rel of ['Notas/../externa.md', 'Notas/sub/oculta.md', 'externa.md', 'Notas/grande.md', 'Notas/grande-ascii.md']) {
    assert.throws(() => notes.readCourseNote(root, rel, vault));
  }
  assert.equal(notes.listCourseNotes(root).length, 2);
});

function fakeDesktopForNotes(handling) {
  const routes = new Map();
  const calls = [];
  const record = method => async value => { calls.push([method,value]); return ''; };
  return {
    routes,calls,
    registrar:{handle:(channel,handler)=>routes.set(channel,handler)},
    app:{getApplicationNameForProtocol:()=>handling},
    shell:{openExternal:record('openExternal'),openPath:record('openPath'),showItemInFolder:record('showItemInFolder')},
  };
}

test('só expõe notas da matéria atual e usa o app padrão se Obsidian não existe', async () => {
  const {root,vault,dir} = noteFixture();
  for (const installed of ['', 'Obsidian']) {
    const fake = fakeDesktopForNotes(installed);
    const trusted = {};
    const target = {courseId:'logica',rel:'Notas/Indução.md'};
    const current = () => ({courseId:'logica',root,vault});
    const {open} = host.registerCourseNotesHost({...fake,current,allowSender:event=>event===trusted,t:key=>key});
    assert.equal(fake.routes.get('course-notes-obsidian')(), !!installed, 'o rótulo do Caderno segue o app instalado (#584)');
    const read = fake.routes.get('course-notes-read');
    assert.throws(() => read({},target));
    assert.throws(() => read(trusted,{...target,courseId:'outra'}));
    assert.equal(read(trusted,target).path,undefined);
    const file = path.join(dir,'Indução.md');
    await open(trusted,target);
    fake.routes.get('course-notes-reveal')(trusted,target);
    assert.deepEqual(fake.calls, [
      installed ? ['openExternal',`obsidian://open?path=${encodeURIComponent(file)}`] : ['openPath',file],
      ['showItemInFolder',file],
    ]);
  }
});

/* Editar no Caderno (2026-12-04): regrava só uma nota que já existe, com as
   guardas da leitura, e recusa quando o arquivo mudou depois da leitura. */
test('editar regrava a nota lida e recusa arquivo mudado, travessia e texto vazio', () => {
  const {vault, root, dir} = noteFixture();
  const read = notes.readCourseNote(root, 'Notas/Indução.md', vault);
  assert.equal(typeof read.mtime, 'number');
  const saved = notes.updateCourseNote(root, 'Notas/Indução.md', '# Indução\n\nBase e passo.', read.mtime, {revision:read.revision});
  assert.equal(fs.readFileSync(path.join(dir, 'Indução.md'), 'utf8'), '# Indução\n\nBase e passo.');
  assert.equal(saved.rel, 'Notas/Indução.md');
  assert.throws(() => notes.updateCourseNote(root, 'Notas/Indução.md', 'de novo', read.mtime, {revision:read.revision}), /err\.note\.changed|mudou/, 'a leitura antiga não sobrescreve');
  const fresh = notes.readCourseNote(root, 'Notas/Indução.md', vault);
  assert.equal(fresh.mtime, saved.mtime);
  assert.equal(fresh.revision, saved.revision);
  for (const rel of ['Notas/../externa.md', 'externa.md', 'Notas/nova.md']) {
    assert.throws(() => notes.updateCourseNote(root, rel, 'x', fresh.mtime, {revision:fresh.revision}));
  }
  assert.throws(() => notes.updateCourseNote(root, 'Notas/Indução.md', '   ', fresh.mtime, {revision:fresh.revision}));
  assert.equal(fs.existsSync(path.join(dir, 'nova.md')), false, 'editar não cria nota nova');
  assert.deepEqual(fs.readdirSync(dir).filter(name => name.endsWith('.tmp')), [], 'sem temporário largado');
});

test('recusa nota substituída com o mesmo tamanho e mtime', () => {
  const {root, dir} = noteFixture();
  const rel = 'Notas/Indução.md';
  const file = path.join(dir, 'Indução.md');
  const replacement = path.join(dir, 'replacement.tmp');
  const stamp = 1700000000;
  fs.writeFileSync(file, 'original');
  fs.utimesSync(file, stamp, stamp);
  const read = notes.readCourseNote(root, rel);

  fs.writeFileSync(replacement, 'externa!');
  fs.utimesSync(replacement, stamp, stamp);
  fs.renameSync(replacement, file);
  const stat = fs.statSync(file);
  assert.equal(stat.mtimeMs, read.mtime);
  assert.equal(stat.size, Buffer.byteLength(read.content));
  assert.throws(() => notes.updateCourseNote(root, rel, 'edição antiga', read.mtime, {revision:read.revision}), /err\.note\.changed|mudou/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'externa!');
});

test('o host grava só na matéria atual e pelo caminho relativo', () => {
  const {root, vault, dir} = noteFixture();
  const fake = fakeDesktopForNotes('');
  const trusted = {};
  host.registerCourseNotesHost({...fake, current:() => ({courseId:'logica', root, vault}), allowSender:event => event === trusted, t:key => key});
  const write = fake.routes.get('course-notes-write');
  const request = {courseId:'logica', rel:'Notas/Indução.md'};
  const read = fake.routes.get('course-notes-read');
  const {mtime, revision} = read(trusted, request);
  assert.match(revision, /^[a-f0-9]{64}$/);
  assert.throws(() => write({}, {courseId:'logica', rel:'Notas/Indução.md', content:'x', mtime}));
  assert.throws(() => write(trusted, {courseId:'outra', rel:'Notas/Indução.md', content:'x', mtime}));
  assert.throws(() => write(trusted, {...request, content:'x', mtime, revision:'antiga'}), /err\.note\.changed|mudou/);
  assert.throws(() => write(trusted, {...request, content:'x', mtime:0}), /err\.note\.changed|mudou/);
  const saved = write(trusted, {...request, content:'editada', mtime});
  assert.equal(saved.revision, read(trusted, request).revision);
  assert.equal(fs.readFileSync(path.join(dir, 'Indução.md'), 'utf8'), 'editada');
});
