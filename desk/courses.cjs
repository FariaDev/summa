// @ts-check
const fs=require('node:fs');const path=require('node:path');
const {scanFiles}=require('./file-scan.cjs');
const core=require('./src/generated/courses.core.js').default;
const DEFAULT_LABELS={'Calculus I':'Cálculo I','Discrete Math':'Matemática Discreta','Physics I':'Física I','Algorithms II':'Algoritmos II'};

/* Tradutores para o formato do artefato Bend (registros sem tag; listas
   Con/Nil). O núcleo é core/courses.bend. */
const toCourses=xs=>xs.reduceRight((tail,c)=>({$:'Con',head:{id:c.id,name:c.name,path:c.path},tail}),{$:'Nil'});
const fromCourses=ls=>{const out=[];for(let l=ls;l&&l.$==='Con';l=l.tail)out.push({id:l.head.id,name:l.head.name,path:l.head.path});return out;};
const toPdfs=xs=>xs.reduceRight((tail,p)=>({$:'Con',head:{name:p.name,path:p.path,canonical:p.canonical},tail}),{$:'Nil'});
const fromPdfs=ls=>{const out=[];for(let l=ls;l&&l.$==='Con';l=l.tail)out.push({name:l.head.name,path:l.head.path,canonical:l.head.canonical});return out;};
const toHidden=xs=>xs.reduceRight((tail,h)=>({$:'Con',head:{id:String(h?.id??''),path:String(h?.path??'')},tail}),{$:'Nil'});
const fromHidden=ls=>{const out=[];for(let l=ls;l&&l.$==='Con';l=l.tail)out.push({id:l.head.id,path:l.head.path});return out;};
const hiddenPath=value=>{const text=String(value??'');const bare=text.replace(/[\\/]+$/,'')||text;return bare?path.normalize(bare).normalize('NFC'):'';};
/* Identidade para casar oculta/config com o descoberto (#665-1): caixa e
   forma Unicode (NFC/NFD) não distinguem a mesma pasta — o FS não diferencia
   caixa e o nome pode vir composto ou decomposto. A dobra é só da comparação
   no host (o núcleo casa exato); o caminho/id exibidos ficam os originais. */
const foldIdentity=value=>String(value??'').normalize('NFC').toLowerCase();
const sameIdentity=(a,b)=>!!((a.id&&b.id&&a.id===b.id)||(a.path&&b.path&&a.path===b.path));
const foldedEntry=entry=>({id:foldIdentity(entry?.id),path:foldIdentity(hiddenPath(entry?.path))});

/* Pasta de verdade, symlink incluso: `statSync` segue o link (o Dirent de
   `readdirSync` diz que symlink de pasta não é diretório, #665-3); link
   quebrado ou sem permissão não é matéria. */
const isCourseFolder=(root,name)=>{try{return fs.statSync(path.join(root,name)).isDirectory();}catch{return false;}};

/**
 * Matérias descobertas em `<vault>/Courses` (pasta com `_state.md`).
 * @param {string} vault cofre
 * @param {Record<string, string>} [labels] rótulos por id
 * @param {(area: string, line: string) => void} [log] diário do host (`appendLog`)
 * @returns {Array<{id: string, name: string, path: string}>}
 * @example discoverCourses('/cofre', {}, appendLog) // [{id: 'Calculus I', name: 'Cálculo I', path: '/cofre/Courses/Calculus I'}]
 */
function discoverCourses(vault,labels={},log=()=>{}){
 if(!vault)return [];
 const root=path.join(vault,'Courses');
 if(!fs.existsSync(root))return [];
 const names={...DEFAULT_LABELS,...labels};
 let entries;
 /* `Courses` virar arquivo ou perder a leitura não pode derrubar o boot
    (#665-2): sem descoberta, o config explícito segue valendo. */
 try{entries=fs.readdirSync(root);}
 catch(error){log('courses',`pasta Courses do cofre ilegível (${error?.code||'erro'}): nenhuma matéria descoberta`);return [];}
 return entries.filter(name=>isCourseFolder(root,name)&&fs.existsSync(path.join(root,name,'_state.md'))).map(name=>({id:name,name:names[name]||name,path:path.join(root,name)}));
}

/* Os .pdf da matéria vêm da varredura compartilhada (`file-scan.cjs`), a
   mesma dos cadernos: o `seen` corta os ciclos de symlink e a dedupe por
   canônico fica no núcleo. */

/* Pastas varridas atrás de PDFs: `Sources/`, as `source_roots` do `_state.md` ou,
   sem nenhuma, a própria pasta da matéria. */
function sourceRoots(course){
 const roots=[];
 const sources=path.join(course,'Sources');
 if(fs.existsSync(sources))roots.push(sources);
 const state=path.join(course,'_state.md');
 if(fs.existsSync(state)){
  const text=fs.readFileSync(state,'utf8');
  const block=text.match(/^source_roots:\s*\n((?:[ \t]+.*\n?)*)/m)?.[1]||'';
  for(const line of block.split('\n')){
   const raw=line.match(/^\s*-\s*(.+?)\s*$/)?.[1];
   if(raw)roots.push(path.resolve(course,raw.replace(/^["']|["']$/g,'')));
  }
 }
 if(!roots.length)roots.push(course);
 return roots;
}

/* Onde o usuário deve jogar um PDF para a biblioteca da matéria o ver: a
   primeira pasta varrida que existe (a da matéria, quando não há outra). */
function courseDropFolder(course){
 if(!course||!fs.existsSync(course))return '';
 return sourceRoots(course).find(root=>{try{return fs.statSync(root).isDirectory();}catch{return false;}})||course;
}

/* A subpasta de um PDF da biblioteca, relativa à raiz que a varredura usa
   (`Sources`/`source_roots`/a matéria), para o seletor agrupar por capítulo
   (#74). Um PDF gerado pela Mesa em `Materiais da Mesa` fica na raiz: não é
   subpasta do usuário. Vazio = raiz. */
function folderBases(course){
 return [...sourceRoots(course),path.join(course,'Materiais da Mesa')].map(base=>path.resolve(base));
}
function folderWithin(bases,file){
 const target=path.resolve(file);
 const base=bases.filter(entry=>target===entry||target.startsWith(entry+path.sep)).sort((a,b)=>b.length-a.length)[0];
 if(!base)return '';
 const dir=path.dirname(path.relative(base,target));
 return dir==='.'?'':dir.split(path.sep).join('/');
}
/**
 * A subpasta de um PDF relativa à raiz varrida que o contém, para o seletor de
 * material agrupar por capítulo (#74). `''` é a raiz.
 * @param {string} course pasta da matéria
 * @param {string} file caminho do PDF
 * @returns {string} ex.: `'Cap 3 - Derivadas'` ou `'Listas/2024'`
 * @example pdfFolderOf('/vault/Calc', '/vault/Calc/Sources/Listas/2024/a.pdf') // 'Listas/2024'
 */
function pdfFolderOf(course,file){
 if(!course||!file)return '';
 return folderWithin(folderBases(course),file);
}
/**
 * A biblioteca com `folder` em cada entrada, lendo as raízes da matéria uma vez
 * só (o `initialData` e a releitura da pasta chamam isto a cada abertura).
 * @param {string} course pasta da matéria
 * @param {Array<{name: string, path: string}>} entries a `courseLibrary(course)`
 * @returns {Array<{name: string, path: string, folder: string}>}
 * @example withPdfFolders('/vault/Calc', courseLibrary('/vault/Calc'))
 */
function withPdfFolders(course,entries){
 const bases=folderBases(course);
 return (entries||[]).map(entry=>({...entry,folder:folderWithin(bases,entry.path)}));
}

function courseLibrary(course){
 if(!course||!fs.existsSync(course))return [];
 const roots=sourceRoots(course);
 const generated=path.join(course,'Materiais da Mesa');
 if(fs.existsSync(generated))roots.push(generated);
 const seen=new Set(),all=[];
 roots.forEach(r=>scanFiles({dir:r,seen,result:all,isMatch:(name)=>/\.pdf$/i.test(name)}));
 const order=new Map();
 all.forEach((p,i)=>{if(!order.has(p.canonical))order.set(p.canonical,i);});
 /* O núcleo dedupa (primeiro canônico vence); a ordem final fica a do app:
    nome em localeCompare e, no empate, a ordem de varredura (como o sort
    estável de antes). */
 return fromPdfs(core.courseLibrary(toPdfs(all)))
  .sort((a,b)=>a.name.localeCompare(b.name)||(order.get(a.canonical)??0)-(order.get(b.canonical)??0))
  .map(({name,path})=>({name,path}));
}

/**
 * Matérias visíveis: descobertas do cofre menos ocultas, com o config por cima.
 * @param {Record<string, any>} config config normalizada
 * @param {(area: string, line: string) => void} [log] diário do host (`appendLog`)
 * @returns {Array<{id: string, name: string, path: string}>}
 * @example mergeCourses(config, appendLog)
 */
function mergeCourses(config,log=()=>{}){
 const labels={};
 for(const c of config?.courses||[])if(c?.id&&c.name)labels[c.id]=c.name;
 const discovered=config?.vaultPath?discoverCourses(config.vaultPath,labels,log):[];
 const cfg=[];
 for(const c of config?.courses||[]){
  if(!c?.path||!fs.existsSync(c.path))continue;
  cfg.push({id:c.id||path.basename(c.path),name:c.name||'',path:c.path});
 }
 const hidden=(config?.hiddenCourses||[]).map(h=>({id:String(h?.id??''),path:hiddenPath(h?.path)}));
 const filtered=discovered.map(c=>({...c,path:hiddenPath(c.path)}));
 /* O núcleo casa id/path exatos; onde só a dobra casa (#665-1) o host resolve
    antes: descoberta oculta pela dobra sai (o config explícito vence a oculta
    ficando), e descoberta que a dobra liga a uma linha do config sai para a
    linha entrar uma vez só, herdando o rótulo descoberto se o config não trouxer nome. */
 const foldedHidden=hidden.map(foldedEntry);
 const exactHidden=entry=>hidden.some(h=>(h.id&&h.id===entry.id)||(h.path&&h.path===entry.path));
 const exactCfg=entry=>cfg.some(c=>(c.id&&c.id===entry.id)||(c.path&&c.path===entry.path));
 const visible=filtered.filter(course=>{
  const folded=foldedEntry(course);
  const byCfg=cfg.find(entry=>sameIdentity(foldedEntry(entry),folded));
  if(byCfg&&!exactCfg(course)){if(!byCfg.name)byCfg.name=course.name;return false;}
  if(!byCfg&&!exactHidden(course)&&foldedHidden.some(entry=>sameIdentity(entry,folded)))return false;
  return true;
 });
 return fromCourses(core.mergeCourses(toCourses(visible),toCourses(cfg),toHidden(hidden)));
}

/**
 * A lista de matérias ocultas depois do Salvar das Configurações (#516): quem
 * estava no config e saiu entra; quem voltou (mesmo id ou pasta) sai. O núcleo
 * é `core/courses.bend` (`hiddenAfterSave`), chamado pelo `save-config`; a
 * matéria continua no cofre — só a descoberta deixa de mostrá-la.
 * @param {{courses?: Array<{id: string, name: string, path: string}>, hiddenCourses?: Array<{id: string, path: string}>}} previous config em uso, antes do Salvar
 * @param {Array<{id?: string, name?: string, path?: string}>} nextCourses linhas que ficaram no formulário
 * @returns {Array<{id: string, path: string}>} ex.: `[{id: 'Calculus I', path: '/vault/Courses/Calculus I'}]`
 * @example hiddenCoursesAfterSave({courses: [{id: 'A', name: 'A', path: '/v/A'}], hiddenCourses: []}, [])
 */
function hiddenCoursesAfterSave(previous,nextCourses){
 const previousCourses=(previous?.courses||[]).map(c=>({...c,path:hiddenPath(c.path)}));
 const previousHidden=(previous?.hiddenCourses||[]).map(h=>({id:String(h?.id??''),path:hiddenPath(h?.path)}));
 const next=(nextCourses||[]).map(c=>({...c,path:hiddenPath(c.path)}));
 return fromHidden(core.hiddenAfterSave(toCourses(previousCourses),toCourses(next),toHidden(previousHidden)));
}

/* Mesma matéria por id ou path, como o `sameCourse` do núcleo: id derivado do
   basename quando o registro não traz id; path normalizado (barra final fora).
   Campo vazio nunca casa. */
const savedCourseId=entry=>{
 const id=String(entry?.id??'').trim();
 if(id)return id;
 const folder=String(entry?.path??'').replace(/[\\/]+$/,'');
 return folder?path.basename(folder):'';
};
function sameSavedCourse(a,b){
 /* Mesma dobra do merge (#665-1): caixa e forma Unicode não distinguem. */
 return sameIdentity(foldedEntry({...a,id:savedCourseId(a)}),foldedEntry({...b,id:savedCourseId(b)}));
}

/* As linhas do formulário mais as matérias salvas que ele nunca viu (#663):
   pasta ausente na abertura sai de `mergeCourses` e não vira linha, mas
   continua em `config.courses` — sem isto o Salvar a apagava do disco. Quem
   estava visível e foi removido não volta (vira oculta); duplicar não pode. */
function coursesPreservedAfterSave(savedCourses,visibleCourses,nextCourses){
 const courses=[...(nextCourses||[])];
 for(const entry of savedCourses||[]){
  if(!entry||typeof entry!=='object')continue;
  if((visibleCourses||[]).some(course=>sameSavedCourse(entry,course)))continue;
  if(courses.some(course=>sameSavedCourse(entry,course)))continue;
  courses.push({...entry});
 }
 return courses;
}

/**
 * Prepara a config que o Salvar das Configurações vai adotar (#516): compara as
 * linhas do formulário com o que o usuário via (`previousCourses`, já mesclado
 * com a descoberta do cofre) e recalcula a lista de ocultas. A pasta da
 * removida continua no cofre. O config explícito vence a oculta no merge.
 * Matéria salva que o formulário nunca viu (pasta temporariamente ausente,
 * #663) é preservada em `courses`, intacta, em vez de apagada do config.
 * @param {Array<{id: string, name: string, path: string}>} previousCourses matérias visíveis em uso (`mergeCourses(config)`)
 * @param {Array<{id: string, path: string}>} previousHidden `config.hiddenCourses` antes do Salvar
 * @param {Record<string, any>} incoming config normalizada que veio do formulário
 * @param {(area: string, line: string) => void} [log] diário do host (`appendLog`)
 * @param {Array<{id: string, name: string, path: string}>} [previousSavedCourses] `config.courses` salvo antes do Salvar; sem ele vale `previousCourses`
 * @returns {Record<string, any>} `incoming` com `courses` preservadas e `hiddenCourses` novo
 * @example withHiddenCourses(mergeCourses(config), config.hiddenCourses, normalize(next), appendLog, config.courses)
 */
function withHiddenCourses(previousCourses,previousHidden,incoming,log=()=>{},previousSavedCourses=previousCourses){
 const nextCourses=incoming?.courses||[];
 const courses=coursesPreservedAfterSave(previousSavedCourses,previousCourses,nextCourses);
 const hidden=hiddenCoursesAfterSave({courses:previousCourses,hiddenCourses:previousHidden},courses);
 if(JSON.stringify(hidden)!==JSON.stringify(previousHidden||[]))log('config',`matérias ocultas: ${hidden.map(item=>item.id||path.basename(item.path)).join(', ')||'nenhuma'}`);
 const preserved=courses.slice(nextCourses.length);
 if(preserved.length)log('config',`matérias com pasta ausente preservadas no config: ${preserved.map(item=>savedCourseId(item)||hiddenPath(item.path)).join(', ')}`);
 return {...incoming,courses,hiddenCourses:hidden};
}

module.exports={DEFAULT_LABELS,discoverCourses,courseLibrary,courseDropFolder,pdfFolderOf,withPdfFolders,mergeCourses,hiddenCoursesAfterSave,withHiddenCourses};
