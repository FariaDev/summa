import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
const {discoverCourses,courseLibrary,mergeCourses}=createRequire(import.meta.url)('../courses.cjs');
test('subjects require course configuration; libraries follow Sources and deduplicate canonical roots',()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'desk-courses-'));try{fs.mkdirSync(path.join(root,'Courses','Calculus I'),{recursive:true});fs.mkdirSync(path.join(root,'Courses','not-course'));const source=path.join(root,'pdfs');fs.mkdirSync(source);fs.writeFileSync(path.join(source,'a.pdf'),'test');fs.writeFileSync(path.join(source,'ignore.txt'),'test');const course=path.join(root,'Courses','Calculus I');fs.writeFileSync(path.join(course,'_state.md'),`---\nsource_roots:\n  - ${source}\n---\n`);fs.symlinkSync(source,path.join(course,'Sources'));fs.symlinkSync(source,path.join(source,'loop'));assert.deepEqual(discoverCourses(root).map(c=>c.name),['Cálculo I']);assert.equal(courseLibrary(course).length,1);}finally{fs.rmSync(root,{recursive:true,force:true});}});

/* #665-2: `Courses` como arquivo (conflito de sync, restauro) devolve lista
   vazia com linha no log, em vez de derrubar o boot com ENOTDIR. */
test('#665-2: Courses como arquivo não lança; descobre nada e registra no log',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'desk-courses-file-'));
 try{
  fs.mkdirSync(path.join(root,'Courses'));
  fs.rmdirSync(path.join(root,'Courses'));
  fs.writeFileSync(path.join(root,'Courses'),'sou um arquivo');
  const logs=[];
  assert.deepEqual(discoverCourses(root,{},(area,line)=>logs.push([area,line])),[]);
  assert.equal(logs.length,1);
  assert.equal(logs[0][0],'courses');
  assert.match(logs[0][1],/ilegível \(ENOTDIR\)/);
  assert.deepEqual(mergeCourses({vaultPath:root,courses:[]},()=>{}),[],'o merge do boot sobrevive');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

/* #665-3: pasta de matéria alcançada por symlink (cofre organizado com
   links) é descoberta como pasta comum. */
test('#665-3: matéria descoberta por symlink de pasta aparece',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'desk-courses-link-'));
 try{
  const real=path.join(root,'fora','Linkada');
  fs.mkdirSync(real,{recursive:true});
  fs.writeFileSync(path.join(real,'_state.md'),'---\ncourse: Linkada\n---\n');
  fs.mkdirSync(path.join(root,'vault','Courses'),{recursive:true});
  fs.symlinkSync(real,path.join(root,'vault','Courses','Linkada'));
  assert.deepEqual(discoverCourses(path.join(root,'vault')).map(c=>c.id),['Linkada']);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
