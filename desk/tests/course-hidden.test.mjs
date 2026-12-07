import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const {hiddenCoursesAfterSave,mergeCourses,withHiddenCourses}=createRequire(import.meta.url)('../courses.cjs');
const {normalize,readConfig}=createRequire(import.meta.url)('../config.cjs');
const {writeConfigPreservingExtras}=createRequire(import.meta.url)('../config-write.cjs');

/* #516: remover uma matéria nas Configurações a esconde da descoberta do
   cofre (`<vault>/Courses/<matéria>/_state.md`) sem apagar a pasta;
   re-adicionar a mesma pasta a traz de volta. O núcleo é `core/courses.bend`
   (`hiddenAfterSave`/`mergeCourses`); aqui a ida e volta pelo config.json. */

function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'desk-oculta-'));
 const vault=path.join(root,'vault');
 const discovered=path.join(vault,'Courses','Calculus I');
 const manual=path.join(root,'minha-materia');
 fs.mkdirSync(discovered,{recursive:true});
 fs.mkdirSync(manual,{recursive:true});
 fs.writeFileSync(path.join(discovered,'_state.md'),'---\ncourse: Calculus I\n---\n');
 fs.writeFileSync(path.join(manual,'lista.pdf'),'%PDF-1.4\n%%EOF\n');
 return {root,vault,discovered,manual,file:path.join(root,'config.json')};
}

const discoveredEntry=discovered=>({id:'Calculus I',name:'Cálculo I',path:discovered});
const manualEntry=manual=>({id:'minha-materia',name:'Minha matéria',path:manual});

test('#516: matéria descoberta removida e salva não volta depois de reiniciar',()=>{
 const {root,vault,discovered,manual,file}=fixture();
 try{
  const config=normalize({vaultPath:vault,courses:[discoveredEntry(discovered),manualEntry(manual)]});
  assert.equal(mergeCourses(config).length,2,'as duas aparecem antes de remover');
  const hidden=hiddenCoursesAfterSave(config,[]);
  const saved=normalize({...config,courses:[],hiddenCourses:hidden});
  writeConfigPreservingExtras(file,saved);
  const reopened=readConfig(file);
  assert.deepEqual(reopened.hiddenCourses,[
   {id:'Calculus I',path:discovered},
   {id:'minha-materia',path:manual}
  ],'as duas removidas ficam ocultas no config.json');
  assert.deepEqual(mergeCourses(reopened),[],'nenhuma volta na abertura seguinte');
  assert.equal(fs.readFileSync(path.join(discovered,'_state.md'),'utf8'),'---\ncourse: Calculus I\n---\n','a pasta da matéria continua no cofre');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('#516: remover só a descoberta mantém a matéria adicionada por pasta',()=>{
 const {root,vault,discovered,manual}=fixture();
 try{
  const config=normalize({vaultPath:vault,courses:[discoveredEntry(discovered),manualEntry(manual)]});
  const hidden=hiddenCoursesAfterSave(config,[manualEntry(manual)]);
  assert.deepEqual(hidden,[{id:'Calculus I',path:discovered}],'só a que saiu do formulário fica oculta');
  const merged=mergeCourses(normalize({...config,courses:[manualEntry(manual)],hiddenCourses:hidden}));
  assert.deepEqual(merged.map(c=>c.id),['minha-materia'],'a manual fica');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('#516: re-adicionar a mesma pasta tira a matéria da lista de ocultas',()=>{
 const {root,vault,discovered,manual}=fixture();
 try{
  const config=normalize({vaultPath:vault,courses:[discoveredEntry(discovered),manualEntry(manual)]});
  const hidden=hiddenCoursesAfterSave(config,[manualEntry(manual)]);
  const afterRemove=normalize({...config,courses:[manualEntry(manual)],hiddenCourses:hidden});
  assert.deepEqual(mergeCourses(afterRemove).map(c=>c.id),['minha-materia']);
  const readded=hiddenCoursesAfterSave(afterRemove,[manualEntry(manual),discoveredEntry(discovered)]);
  assert.deepEqual(readded,[],'a pasta que voltou sai da lista');
  const merged=mergeCourses(normalize({...afterRemove,courses:[manualEntry(manual),discoveredEntry(discovered)],hiddenCourses:readded}));
  assert.deepEqual(merged.map(c=>c.id).sort(),['Calculus I','minha-materia'],'a descoberta volta a aparecer');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('#516: salvar sem remover ninguém não cria oculta nem muda a lista',()=>{
 const {root,vault,discovered,manual}=fixture();
 try{
  const config=normalize({vaultPath:vault,courses:[discoveredEntry(discovered),manualEntry(manual)]});
  assert.deepEqual(hiddenCoursesAfterSave(config,[discoveredEntry(discovered),manualEntry(manual)]),[],'nada foi removido');
  assert.deepEqual(mergeCourses(config).map(c=>c.id).sort(),['Calculus I','minha-materia']);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('#516: path com barra no fim casa com a descoberta e é gravado normalizado',()=>{
 const {root,vault,discovered}=fixture();
 try{
  const config=normalize({vaultPath:vault,courses:[{id:'Calculus I',name:'Cálculo I',path:discovered+path.sep}]});
  const hidden=hiddenCoursesAfterSave(config,[]);
  assert.deepEqual(hidden,[{id:'Calculus I',path:discovered}],'a barra final não impede a oculta');
  assert.deepEqual(mergeCourses(normalize({...config,courses:[],hiddenCourses:hidden})),[],'não volta');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('#516: config explícito vence a oculta (re-adicionar à mão mostra)',()=>{
 const {root,vault,discovered}=fixture();
 try{
  const config=normalize({
   vaultPath:vault,
   courses:[discoveredEntry(discovered)],
   hiddenCourses:[{id:'Calculus I',path:discovered}]
  });
  assert.deepEqual(mergeCourses(config).map(c=>c.id),['Calculus I'],'a linha do config continua visível');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('#516: descoberta fora do config.courses removida no formulário fica oculta',()=>{
 const {root,vault,discovered,manual}=fixture();
 try{
  /* O caso principal do review: a matéria vem só do cofre; o config.courses
     tem apenas a adicionada por pasta. O formulário mostra as mescladas. */
  const config=normalize({vaultPath:vault,courses:[manualEntry(manual)]});
  const visible=mergeCourses(config);
  assert.deepEqual(visible.map(c=>c.id).sort(),['Calculus I','minha-materia'],'a descoberta aparece no que o usuário vê');
  const incoming=normalize({vaultPath:vault,courses:[manualEntry(manual)]});
  const saved=withHiddenCourses(visible,config.hiddenCourses,incoming);
  assert.deepEqual(saved.hiddenCourses,[{id:'Calculus I',path:discovered}],'a descoberta removida entra na lista');
  const reopened=normalize({...config,courses:[manualEntry(manual)],hiddenCourses:saved.hiddenCourses});
  assert.deepEqual(mergeCourses(reopened).map(c=>c.id),['minha-materia'],'a descoberta não volta na abertura seguinte');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('#516: salvar sem remover a descoberta fora do config.courses não a oculta',()=>{
 const {root,vault,discovered,manual}=fixture();
 try{
  const config=normalize({vaultPath:vault,courses:[manualEntry(manual)]});
  const visible=mergeCourses(config);
  const incoming=normalize({vaultPath:vault,courses:[discoveredEntry(discovered),manualEntry(manual)]});
  const saved=withHiddenCourses(visible,config.hiddenCourses,incoming);
  assert.deepEqual(saved.hiddenCourses,[],'nada foi removido');
  assert.deepEqual(mergeCourses(normalize({...config,courses:incoming.courses,hiddenCourses:saved.hiddenCourses})).map(c=>c.id).sort(),['Calculus I','minha-materia']);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('#516: withHiddenCourses devolve o config do Salvar e loga só quando a lista muda',()=>{
 const {root,vault,discovered,manual}=fixture();
 try{
  const config=normalize({vaultPath:vault,courses:[discoveredEntry(discovered),manualEntry(manual)]});
  const incoming=normalize({vaultPath:vault,courses:[manualEntry(manual)]});
  const logs=[];
  const saved=withHiddenCourses(mergeCourses(config),config.hiddenCourses,incoming,(area,line)=>logs.push([area,line]));
  assert.deepEqual(saved.hiddenCourses,[{id:'Calculus I',path:discovered}],'a removida entra na lista');
  assert.deepEqual(saved.courses.map(c=>c.id),['minha-materia'],'o formulário manda nas linhas visíveis');
  assert.deepEqual(logs,[['config','matérias ocultas: Calculus I']],'uma linha de diário quando muda');
  withHiddenCourses(mergeCourses(saved),saved.hiddenCourses,incoming,()=>logs.push(['config','de novo']));
  assert.equal(logs.length,1,'sem mudança na lista, sem linha de diário');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('#516: ocultas inválidas caem e o campo ausente nasce vazio',()=>{
 assert.deepEqual(normalize({}).hiddenCourses,[],'config antigo não ganha ocultas');
 assert.deepEqual(normalize({hiddenCourses:[{id:'',path:''},{id:'  A  ',path:'  /v/A  '}]}).hiddenCourses,[{id:'A',path:'/v/A'}],'trim e registro vazio fora');
});
