import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createRequire} from 'node:module';
import {calculate} from '../calculator.mjs';
import {ptMatches} from './pt-text.mjs';
import {message} from '../src/i18n.mjs';
import {text} from '../src/ui-text.mjs';
import {tempDir} from './temp-dir.mjs';
import {pollUntil} from './waits.mjs';
const require2=createRequire(import.meta.url);

test('calculator precedence, functions and angle units',()=>{assert.equal(calculate('2+3*4'),'14');assert.equal(calculate('(2+3)*4'),'20');assert.equal(calculate('2*(3+4*(1+1))'),'22');assert.equal(calculate('-2^2'),'-4');assert.equal(calculate('2^3^2'),'512');assert.equal(calculate('sqrt(16)+sin(pi/2)'),'5');assert.equal(calculate('sin(30)',true),'0.5');assert.equal(calculate('1,5+2'),'3.5');assert.equal(calculate('2^-2'),'0.25');assert.equal(calculate('2*pi'),'6.28318530718');assert.equal(calculate('1,5+1'),'2.5');assert.equal(calculate('log(100)'),'2');assert.equal(calculate('ln(e)'),'1');});
test('calculator rejects executable syntax and undefined results',()=>{for(const x of ['process.exit()','constructor(1)','1/0','sqrt(-1)','2;3','2+','sin(1','x=3'])assert.throws(()=>calculate(x),x);});
for(const expr of ['1/(1/0)','(1/0)^0','1/1e309','atan(exp(1000))','1/(2^1024)','1/(1e308+1e308)','sqrt(-1)^0']){
 test(`calculator rejects non-finite intermediates in ${expr}`,()=>{
  assert.throws(()=>calculate(expr),{message:message('calc.err.undefined')});
 });
}
test('calculator answers the reciprocal and the inverse functions',()=>{assert.equal(calculate('sec(0)'),'1');assert.equal(calculate('sec(60)',true),'2');assert.equal(calculate('csc(30)',true),'2');assert.equal(calculate('cot(45)',true),'1');assert.equal(calculate('cot(90)',true),'0');assert.equal(calculate('sec(pi)'),'-1');assert.equal(calculate('csc(pi/2)'),'1');assert.equal(calculate('asin(0.5)'),'0.523598775598');assert.equal(calculate('asin(0.5)',true),'30');assert.equal(calculate('acos(0.5)',true),'60');assert.equal(calculate('atan(1)',true),'45');assert.equal(calculate('atan(1)*4'),'3.14159265359');});
test('calculator is exact on exact angles and undefined at the poles',()=>{for(const [x,d,w] of [['cos(90)',true,'0'],['sin(180)',true,'0'],['tan(180)',true,'0'],['sec(180)',true,'-1'],['cot(90)',true,'0'],['cos(-90)',true,'0'],['cos(pi/2)',false,'0'],['sin(pi)',false,'0'],['tan(pi)',false,'0'],['sec(pi)',false,'-1'],['cot(pi/2)',false,'0']])assert.equal(calculate(x,d),w,x);for(const [x,d] of [['tan(90)',true],['sec(90)',true],['csc(0)',true],['cot(0)',true],['tan(pi/2)',false],['sec(pi/2)',false],['csc(pi)',false],['1/tan(90)',true],['asin(2)',false],['acos(-2)',true]])assert.throws(()=>calculate(x,d),x);});
test('calculator keeps small but legit values out of the exact-angle net',()=>{assert.equal(calculate('sin(0.0001)'),'0.0000999999998333');assert.equal(calculate('sin(1e-9)'),'1e-9');assert.equal(calculate('tan(89.9999)',true),'572957.795104');});

// Carrega o main.cjs REAL com um módulo `electron` de mentira, para exercitar os
// handlers de estado (init/save-state/switch-course → initialData/persist/applyCourse)
// em processo puro, isolado no runtime temporário.
function loadMainWithMockElectron(runtime){
 const handlers=new Map();const listeners=new Map();
 const bootPromises=[];
 const winEvents=new Map(),wcEvents=new Map();
 const record=(map,key,fn)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(fn);};
 const emitFor=map=>(key,...args)=>{for(const fn of map.get(key)||[])fn(...args);};
 const win={
  /* Janela principal viva (#633): o registrador único confere sender+frame
     contra ela, então o fake precisa ser a janela confiável — destruída, todo
     canal do main recusaria. */
  isDestroyed:()=>false,setBackgroundColor(){},
  /* Existe só no Windows (main.cjs chama para a barra de tarefas); o fake
     precisa da função para o boot não quebrar na plataforma do CI. */
  setAppDetails(){},
  webContents:{mainFrame:{},on:(name,fn)=>record(wcEvents,name,fn),getURL:()=>'',send(){},setWindowOpenHandler(){},session:{protocol:{handle(){}},webRequest:{onBeforeRequest(){}},setPermissionRequestHandler(){}}},
  contentView:{addChildView(){}},
  loadFile:async()=>{},on:(name,fn)=>record(winEvents,name,fn),getBounds:()=>({x:10,y:10,width:1200,height:800})
 };
 const app={
  setName(){},setPath(){},getVersion:()=>'0.4.0',setAboutPanelOptions(){},setAppUserModelId(){},
  dock:{setIcon(){}},getPath:()=>path.join(runtime,'electron'),
  /* O boot do main cria a janela dentro do `whenReady` (#633): o fake segura
     esta promise até o callback terminar, e o ipcMain de mentira só entrega o
     evento depois dela — o registrador confere a janela já na primeira chamada. */
  whenReady:()=>({then:(cb)=>{const promise=Promise.resolve().then(()=>cb());bootPromises.push(promise);return promise;}}),requestSingleInstanceLock:()=>true,hasSingleInstanceLock:()=>true,quit(){},
  on(name,cb){if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push(cb);}
 };
 // WebContentsView de mentira: eventos de webContents e scripts executados ficam
 // acessíveis para o teste dirigir load/reload do applet e do renderer.
 const ggbViews=[];
 class WebContentsView{
  constructor(){
   this.visible=false;this.bounds=null;this.scripts=[];
   const events=new Map();
   this.webContents={
    isDestroyed:()=>false,
    on:(name,fn)=>record(events,name,fn),
    emit:(name,...args)=>emitFor(events)(name,...args),
    loadFile:async()=>{},
    executeJavaScript:async script=>{this.scripts.push(script);return null;},
    session:{setPermissionRequestHandler(){}},setWindowOpenHandler(){},getURL:()=>''
   };
   ggbViews.push(this);
  }
  setBounds(bounds){this.bounds=bounds;}
  setVisible(value){this.visible=value;}
  capturePage(){return {isEmpty:()=>true,toPNG:()=>Buffer.alloc(0)};}
 }
 const electron={
  app,
  protocol:{registerSchemesAsPrivileged(){}},
  BrowserWindow:class{constructor(){return win;}},
  /* O ipcMain de mentira entrega o evento da janela principal quando o teste
     chama o handler só com o payload ({}): é o remetente que o Electron real
     colocaria — sender e mainFrame da janela fake acima (#633). */
  ipcMain:{handle:(name,fn)=>handlers.set(name,(event,...args)=>Promise.all(bootPromises).then(()=>fn(event&&event.sender?event:{sender:win.webContents,senderFrame:win.webContents.mainFrame},...args))),on(){}},
  dialog:{showOpenDialog:async()=>({canceled:true,filePaths:[]}),showSaveDialog:async()=>({canceled:true})},
  shell:{openPath:async()=>'',showItemInFolder(){}},
  Menu:{buildFromTemplate:()=>({}),setApplicationMenu(){}},
  screen:{getAllDisplays:()=>[{id:1,workArea:{x:0,y:0,width:1600,height:1000}}],getPrimaryDisplay:()=>({id:1,workArea:{x:0,y:0,width:1600,height:1000}})},
  systemPreferences:{getMediaAccessStatus:()=>'granted',askForMediaAccess:async()=>{}},
  nativeImage:{createFromBuffer:()=>({isEmpty:()=>true,getSize:()=>({width:0,height:0})})},
  WebContentsView
 };
 const Module=require2('node:module');const original=Module._load;
 Module._load=function(request,parent,isMain){if(request==='electron')return electron;return original.call(Module,request,parent,isMain);};
 const previousRuntime=process.env.LEARNING_DESK_RUNTIME;
 process.env.LEARNING_DESK_RUNTIME=runtime;
 /* main.cjs é um singleton de processo: sem limpar o cache, o segundo runtime do
    arquivo de teste veria o módulo (e os handlers) do primeiro. */
 const mainPath=require2.resolve('../main.cjs');delete require2.cache[mainPath];
 try{require2('../main.cjs');}finally{Module._load=original;if(previousRuntime===undefined)delete process.env.LEARNING_DESK_RUNTIME;else process.env.LEARNING_DESK_RUNTIME=previousRuntime;}
 return {handlers,ggbViews,shell:electron.shell,renderer:win.webContents,emitWin:emitFor(winEvents),emitRenderer:emitFor(wcEvents),quit:()=>{for(const cb of listeners.get('before-quit')||[])try{cb();}catch{}}};
}

test('open-xournal no Linux executa o binário configurado, sem usar o abridor de arquivos', {skip:process.platform!=='linux'}, async t=>{
 const runtime=tempDir('desk-launch-xournal');
 const xournalPath=path.join(runtime,'Xournal++ local.mjs');
 const logFile=path.join(runtime,'launch.log');
 fs.copyFileSync(new URL('./fake-xournalpp.mjs',import.meta.url),xournalPath);
 fs.chmodSync(xournalPath,0o755);
 fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({xournalPath}));
 const previousLog=process.env.FAKE_XOURNALPP_LOG;
 process.env.FAKE_XOURNALPP_LOG=logFile;
 t.after(()=>{
  if(previousLog===undefined)delete process.env.FAKE_XOURNALPP_LOG;
  else process.env.FAKE_XOURNALPP_LOG=previousLog;
 });
 const {handlers,shell,quit}=loadMainWithMockElectron(runtime);
 t.after(quit);
 const openPath=t.mock.method(shell,'openPath');

 await handlers.get('open-xournal')({});
 assert.equal(openPath.mock.callCount(),0,'o executável não é um documento para shell.openPath');
 const logged=await pollUntil(()=>fs.existsSync(logFile)?fs.readFileSync(logFile,'utf8'):'',Boolean,{what:'a chamada do Xournal++'});
 assert.deepEqual(JSON.parse(logged),{argv:[]});
});

test('open-xournal no Linux rejeita um caminho que não existe sem expor o caminho', {skip:process.platform!=='linux'}, async t=>{
 const runtime=tempDir('desk-launch-xournal');
 const xournalPath=path.join(runtime,'inexistente');
 fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({xournalPath}));
 const {handlers,quit}=loadMainWithMockElectron(runtime);
 t.after(quit);

 await assert.rejects(handlers.get('open-xournal')({}),error=>{
  const translated=text(error.message);
  assert.match(translated,/Xournal\+\+ \(ENOENT\)/);
  assert.equal(translated.includes(xournalPath),false);
  return true;
 });
});

test('desk.json round-trips through init/save-state/switch-course and ggbBase64 lives only in runtime/ggb',async()=>{
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'desk-state-'));
 try{
  const courseA=path.join(runtime,'learning','Courses','A');const courseB=path.join(runtime,'learning','Courses','B');
  fs.mkdirSync(courseA,{recursive:true});fs.mkdirSync(courseB,{recursive:true});
  const pdfA=path.join(courseA,'lista.pdf');fs.writeFileSync(pdfA,'pdf');const pdfB=path.join(courseA,'apoio.pdf');fs.writeFileSync(pdfB,'pdf');
  const xopp=path.join(runtime,'rascunho.xopp');fs.writeFileSync(xopp,'');
  const session=path.join(runtime,'pi-1700000000000.jsonl');fs.writeFileSync(session,'');
  const b64='Q1VCbyBmYWtlIHNuYXBzaG90';
  fs.mkdirSync(path.join(runtime,'ggb'),{recursive:true});
  fs.writeFileSync(path.join(runtime,'ggb','A.b64'),b64+'\n');
  fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({vaultPath:runtime,courses:[{id:'A',name:'Matéria A',path:courseA},{id:'B',name:'Matéria B',path:courseB}]}));
  fs.writeFileSync(path.join(runtime,'desk.json'),JSON.stringify({
   session,courseId:'A',theme:'dark',
   pdfs:[{path:pdfA,page:2,zoom:1.4,scrollX:5,scrollY:7}],
   referenceVisible:true,chatWidth:420,calcHeight:260,pdfSplit:.62,draft:'rascunho antigo',
   study:{title:'Lista 2 · 7b',xopp},
   courseStates:{A:{session,study:{title:'Lista 2 · 7b',xopp}}}
  }));
  const {handlers,quit}=loadMainWithMockElectron(runtime);
  try{
   const init=await handlers.get('init')({});
   assert.equal(init.courseId,'A');
   assert.equal(init.state.session,session,'o estado carregado ainda guarda o caminho antigo');
   assert.match(init.session,/conversations[\\/]opencode-[^\\/]+\.json$/,'o release só OpenCode abre uma sessão nova no boot');
   assert.notEqual(init.session,session,'a sessão Pi antiga não é reutilizada');
   assert.deepEqual(init.state.pdfs.map(p=>({path:p.path,page:p.page,zoom:p.zoom,scrollX:p.scrollX,scrollY:p.scrollY})),[{path:pdfA,page:2,zoom:1.4,scrollX:5,scrollY:7}],'pdf positions/zoom/scroll round-trip');
   assert.equal(init.state.pdfSplit,.62);
   assert.equal(init.state.theme,'dark');
   assert.equal(init.state.draft,'rascunho antigo');
   assert.deepEqual(init.state.study,{title:'Lista 2 · 7b',xopp},'study context is reauthorized on load');
   assert.equal(init.state.ggbBase64,b64,'boot fills ggbBase64 from runtime/ggb/<id>.b64');
   assert.ok(init.preferred[0]===pdfA||init.library.some(p=>p.path===pdfA),'library still lists the course PDFs');
   assert.equal(init.deskVersion.length>0,true,'deskVersion reaches the renderer payload');

   await handlers.get('save-state')({},{
    draft:'novo rascunho',study:{title:'Lista 3 · q8',xopp},
    pdfs:[{path:pdfA,page:3,zoom:1.2,rotation:90,scrollX:1,scrollY:2,invert:true,minimized:true},{path:pdfB,page:1,zoom:1,rotation:360,scrollX:0,scrollY:0,invert:false}],
    pdfRotations:{[pdfA]:90,[pdfB]:45,'':270},
    referenceVisible:true,chatWidth:420,calcHeight:260,pdfSplit:.62,theme:'light',
    modelRecents:{pi:[['xai','grok-4'],['lixo'],[7,8]],opencode:'ruim'},
    modelFavorites:{pi:[['xai','grok-4-fast'],['só um']],claude:7},
    modelLast:{provider:'opencode',id:'deepseek-v4.1-flash-free',effort:'high'}
   });
   let desk=JSON.parse(fs.readFileSync(path.join(runtime,'desk.json'),'utf8'));
   assert.equal(desk.draft,'novo rascunho');
   assert.deepEqual(desk.pdfs,[
    {path:pdfA,page:3,zoom:1.2,rotation:90,scrollX:1,scrollY:2,invert:true,minimized:true},
    {path:pdfB,page:1,zoom:1,rotation:0,scrollX:0,scrollY:0,invert:false,minimized:false}
   ],'both pdfs persist with invert, minimized e rotação (inválida vira 0)');
   assert.deepEqual(desk.pdfRotations,{[pdfA]:90},'o mapa de rotações por caminho só guarda orientação válida');
   assert.deepEqual(desk.courseStates.A.pdfRotations,{[pdfA]:90},'o estado da matéria carrega o mapa de rotações');
   assert.deepEqual(desk.modelRecents,{pi:[['xai','grok-4']]},'os recentes do seletor (#59) guardam só pares de texto, por motor');
   assert.deepEqual(desk.modelFavorites,{pi:[['xai','grok-4-fast']]},'os favoritos do seletor guardam só pares de texto, por motor');
   assert.deepEqual(desk.modelLast,{provider:'opencode',id:'deepseek-v4.1-flash-free',effort:'high'},'o último modelo usado (#76) fica no estado de interface');
   assert.equal(desk.theme,'light');assert.equal(desk.chatWidth,420);assert.equal(desk.calcHeight,260);assert.equal(desk.pdfSplit,.62);
   assert.equal(desk.session,init.session,'o save persiste a sessão OpenCode nova');assert.equal(desk.courseId,'A');
   assert.deepEqual(desk.courseStates.A.study,{title:'Lista 3 · q8',xopp},'course state carries the live study');
   assert.deepEqual(desk.courseStates.A.sessionStudies[init.session],{title:'Lista 3 · q8',xopp},'per-session study round-trips');
   assert.equal('ggbBase64' in desk,false,'desk.json no longer carries ggbBase64');
   assert.equal(desk.courseStates?.A?.ggbBase64,undefined,'courseStates no longer carry ggbBase64');
   assert.equal(fs.readFileSync(path.join(runtime,'ggb','A.b64'),'utf8').trim(),b64,'the snapshot file stays untouched');

   await handlers.get('save-state')({},{
    draft:'clampes',study:{title:'Lista 4 · clamp',xopp},pdfs:[{path:'/tmp/fora-da-mesa.pdf',page:1,zoom:1,scrollX:0,scrollY:0,invert:false}],
    referenceVisible:false,chatWidth:100,calcHeight:5000,pdfSplit:.05,theme:'rouge'
   });
   desk=JSON.parse(fs.readFileSync(path.join(runtime,'desk.json'),'utf8'));
   assert.equal(desk.pdfs.length,0,'pdfs outside the allowed set are dropped');
   assert.equal(desk.chatWidth,300);assert.equal(desk.calcHeight,900);assert.equal(desk.pdfSplit,.2);
   assert.equal(desk.theme,'light','unknown theme keeps the previous one');
   assert.deepEqual(desk.modelRecents,{pi:[['xai','grok-4']]},'um save sem recentes não apaga os guardados');
   assert.deepEqual(desk.modelFavorites,{pi:[['xai','grok-4-fast']]},'um save sem favoritos não apaga os guardados');
   assert.deepEqual(desk.modelLast,{provider:'opencode',id:'deepseek-v4.1-flash-free',effort:'high'},'um save sem o último modelo não apaga o guardado');
   assert.deepEqual((await handlers.get('init')({})).state.modelFavorites,{pi:[['xai','grok-4-fast']]},'os favoritos voltam no init');
   assert.deepEqual((await handlers.get('init')({})).state.modelRecents,{pi:[['xai','grok-4']]},'os recentes voltam no init');
   assert.deepEqual((await handlers.get('init')({})).state.modelLast,{provider:'opencode',id:'deepseek-v4.1-flash-free',effort:'high'},'o último modelo volta no init');
   assert.equal(desk.referenceVisible,false);
   assert.deepEqual(desk.courseStates.A.study,{title:'Lista 4 · clamp',xopp},'the latest study is the one persisted');

   const switched=await handlers.get('switch-course')({},'B');
   assert.equal(switched.courseId,'B');
   assert.equal(switched.state.pdfs.length,0);
   const back=await handlers.get('switch-course')({},'A');
   assert.equal(back.courseId,'A');
   assert.equal(back.state.ggbBase64,b64,'applyCourse restores ggbBase64 from runtime/ggb/A.b64');
   assert.equal(back.state.study.title,'Lista 4 · clamp','per-session study is restored with the course');
   desk=JSON.parse(fs.readFileSync(path.join(runtime,'desk.json'),'utf8'));
   assert.equal('ggbBase64' in desk,false,'switches never write ggbBase64 back into desk.json');
   assert.equal(fs.existsSync(path.join(runtime,'ggb','B.b64')),false,'no snapshot file is invented for B');
  }finally{quit();}
 }finally{fs.rmSync(runtime,{recursive:true,force:true});}
});

test('fila e bandeja guardadas: pending-save/tray-save gravam por conversa e o payload as devolve',async()=>{
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'desk-pending-'));
 try{
  const courseA=path.join(runtime,'learning','Courses','A');const courseB=path.join(runtime,'learning','Courses','B');
  fs.mkdirSync(courseA,{recursive:true});fs.mkdirSync(courseB,{recursive:true});
  const pdfA=path.join(courseA,'lista.pdf');fs.writeFileSync(pdfA,'pdf');
  fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({vaultPath:runtime,courses:[{id:'A',name:'Matéria A',path:courseA},{id:'B',name:'Matéria B',path:courseB}]}));
  fs.writeFileSync(path.join(runtime,'desk.json'),JSON.stringify({courseId:'A'}));
  const dataUrl='data:image/png;base64,QUFBQQ==';
  const {handlers,quit}=loadMainWithMockElectron(runtime);
  try{
   const init=await handlers.get('init')({});
   assert.deepEqual(init.pending,{items:[],attachments:[],pdfs:[],held:false,live:false},'sem nada guardado o payload vem vazio e não-live');
   fs.writeFileSync(init.session,'');

   const saved=await handlers.get('pending-save')({}, {items:[{id:'fila-1',text:'pendente',refs:[{path:pdfA,page:0}],images:[]},{text:'   ',refs:[],images:[]}],held:true});
   assert.deepEqual(saved.items.map(i=>i.text),['pendente'],'item sem texto e sem anexo não é guardado');
   assert.deepEqual(saved.items[0].refs,[{path:pdfA,page:1}],'página 0 vira 1');
   assert.equal(saved.held,true);
   const store=JSON.parse(fs.readFileSync(path.join(runtime,'pending.json'),'utf8'));
   assert.ok(store[init.session],'o arquivo é chaveado pelo caminho da conversa');

   const tray=await handlers.get('tray-save')({}, {images:[{dataUrl,mimeType:'image/png',name:'captura.png'}]});
   assert.equal(tray.attachments.length,1);
   assert.deepEqual(tray.items.map(i=>i.text),['pendente'],'o save da bandeja não mexe na fila');
   assert.equal(tray.held,true,'nem na guarda dela');

   const other=await handlers.get('switch-course')({},'B');
   assert.deepEqual(other.pending.items,[],'a outra matéria tem a fila dela');
   const back=await handlers.get('switch-course')({},'A');
   assert.deepEqual(back.pending.items.map(i=>i.text),['pendente'],'voltar para a matéria devolve a fila guardada');
   assert.equal(back.pending.attachments.length,1);
   assert.equal(back.pending.live,true,'gravado por esta execução (não é recuperação)');

   const fresh=await handlers.get('new-session')({});
   assert.deepEqual(fresh.pending.items,[],'conversa nova não herda a fila da anterior');
   const reopened=await handlers.get('open-session')({},init.session);
   assert.deepEqual(reopened.pending.items.map(i=>i.text),['pendente'],'voltar para a conversa devolve a fila dela');
   assert.equal(reopened.pending.held,true);
   assert.equal(reopened.pending.live,true);

   await assert.rejects(async()=>handlers.get('pending-save')({}, {items:'nada'}),ptMatches(/pending-save: items recebeu "nada"; esperado array\(0\.\.200\)/));
   await assert.rejects(async()=>handlers.get('tray-save')({}, {images:'nada'}),ptMatches(/tray-save: images recebeu "nada"; esperado array\(0\.\.16\)/));

   /* O que era da conversa antiga continua no disco depois de trocar. */
   await handlers.get('switch-course')({},'B');
   const stored=JSON.parse(fs.readFileSync(path.join(runtime,'pending.json'),'utf8'));
   assert.equal(stored[init.session].items.length,1,'a poda não leva a conversa que ainda existe');
  }finally{quit();}
 }finally{fs.rmSync(runtime,{recursive:true,force:true});}
});

test('Encerrar por hoje: end-day-save grava local e o registro volta no init; resume-clear apaga',async()=>{
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'desk-resume-'));
 try{
  const courseA=path.join(runtime,'learning','Courses','A');const courseB=path.join(runtime,'learning','Courses','B');
  fs.mkdirSync(courseA,{recursive:true});fs.mkdirSync(courseB,{recursive:true});
  const pdfA=path.join(courseA,'lista.pdf');fs.writeFileSync(pdfA,'pdf');
  const pdfB=path.join(courseB,'apoio.pdf');fs.writeFileSync(pdfB,'pdf');
  const xopp=path.join(runtime,'rascunho.xopp');fs.writeFileSync(xopp,'');
  fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({vaultPath:runtime,courses:[{id:'A',name:'Matéria A',path:courseA},{id:'B',name:'Matéria B',path:courseB}]}));
  fs.writeFileSync(path.join(runtime,'desk.json'),JSON.stringify({courseId:'A',pdfs:[{path:pdfA,page:2}],study:{title:'Lista 2 · 7b',xopp}}));
  const {handlers,quit}=loadMainWithMockElectron(runtime);
  try{
   const init=await handlers.get('init')({});
   assert.equal(init.resume,null,'sem registro não há cartão');

   const saved=await handlers.get('end-day-save')({}, {record:{
    stopped:'  travei na 3  ',next:'  fazer a 4  ',exercise:'  Lista 2 · 7b  ',xopp,
    pages:[{path:pdfA,page:0},{path:pdfB,page:3},{path:'/tmp/fora.pdf',page:9}]
   }});
   assert.deepEqual(saved,{
    stopped:'travei na 3',next:'fazer a 4',exercise:'Lista 2 · 7b',xopp,pages:[{path:pdfA,page:1}]
   },'o núcleo apara os textos e corta as páginas: só as da biblioteca desta matéria ficam');
   const stored=JSON.parse(fs.readFileSync(path.join(runtime,'resume.json'),'utf8'));
   assert.deepEqual(Object.keys(stored),['A'],'o arquivo é chaveado pela matéria');
   assert.deepEqual(stored.A.pages,[{path:pdfA,page:1}],'o disco guarda a página já levantada');

   assert.deepEqual((await handlers.get('init')({})).resume,saved,'o boot seguinte devolve o registro');
   const other=await handlers.get('switch-course')({},'B');
   assert.equal(other.resume,null,'o registro é da matéria, não da mesa');
   assert.deepEqual((await handlers.get('switch-course')({},'A')).resume,saved);

   /* `.xopp` fora do autorizado cai; o da questão (restaurado no boot) fica. */
   const outside=await handlers.get('end-day-save')({}, {record:{stopped:'onde',next:'próximo',xopp:'/tmp/fora.xopp',pages:[]}});
   assert.equal(outside.xopp,'');
   assert.equal((await handlers.get('end-day-save')({}, {record:{stopped:'onde',next:'próximo',xopp,pages:[]}})).xopp,xopp);

   await assert.rejects(async()=>handlers.get('end-day-save')({}, {record:{stopped:'   ',next:''}}),ptMatches(/Preencha onde parei/));
   await assert.rejects(async()=>handlers.get('end-day-save')({}, {record:'nada'}),ptMatches(/end-day-save: record recebeu "nada"; esperado object/));
   assert.equal(JSON.parse(fs.readFileSync(path.join(runtime,'resume.json'),'utf8')).A.next,'próximo','registro recusado não sobrescreve o que estava guardado');

   assert.equal(await handlers.get('resume-clear')({}),true);
   assert.equal((await handlers.get('init')({})).resume,null,'Retomar/Dispensar tiram o registro do arquivo');
   assert.equal(await handlers.get('resume-clear')({}),false,'limpar de novo não é erro');
  }finally{quit();}
 }finally{fs.rmSync(runtime,{recursive:true,force:true});}
});

test('favoritos e caderno: a tela mostra a lista filtrada e editar/remover vai pela identidade',async()=>{
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'desk-identity-'));
 try{
  const courseA=path.join(runtime,'learning','Courses','A');
  fs.mkdirSync(courseA,{recursive:true});
  const pdfA=path.join(courseA,'Limites.pdf');fs.writeFileSync(pdfA,'pdf');
  const fora=path.join(runtime,'fora','Sumiu.pdf');
  fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({vaultPath:runtime,courses:[{id:'A',name:'Matéria A',path:courseA}]}));
  fs.writeFileSync(path.join(runtime,'desk.json'),JSON.stringify({courseId:'A'}));
  /* O item OCULTO (PDF que saiu da biblioteca) vem PRIMEIRO: na tela o visível
     é a posição 0, mas no arquivo ele é o segundo. */
  fs.writeFileSync(path.join(runtime,'bookmarks.json'),JSON.stringify({A:[
   {name:'Sumido',path:fora,page:1},
   {name:'Limites',path:pdfA,page:3}
  ]}));
  fs.writeFileSync(path.join(runtime,'review.json'),JSON.stringify({A:[
   {question:'Oculto',attempt:'',difficulty:'',ref:{name:'Sumiu.pdf',page:1,path:fora}},
   {question:'Visível',attempt:'',difficulty:'',ref:{name:'Limites.pdf',page:3,path:pdfA}}
  ]}));
  const {handlers,quit}=loadMainWithMockElectron(runtime);
  try{
   const init=await handlers.get('init')({});
   assert.deepEqual(init.bookmarks,[{name:'Limites',path:pdfA,page:3}],'favorito de PDF fora da biblioteca não chega à tela');
   assert.deepEqual(init.review.map(one=>one.question),['Oculto','Visível'],'referência fora da biblioteca não apaga a questão da tela');
   assert.equal(init.review[0].refState,'missing');
   assert.equal(init.review[1].refState,'ok');

   /* O clique foi na linha 0 da tela (Limites); o arquivo tem ele na posição 1. */
   const afterRemove=await handlers.get('bookmarks-save')({}, {mode:'remove',item:{name:'Limites',path:pdfA,page:3}});
   assert.deepEqual(afterRemove,[],'a resposta do remove é a lista filtrada, como o init');
   assert.deepEqual(JSON.parse(fs.readFileSync(path.join(runtime,'bookmarks.json'),'utf8')).A,
    [{name:'Sumido',path:fora,page:1}],'remover o visível não toca no favorito oculto');

   const afterAdd=await handlers.get('bookmarks-save')({}, {mode:'add',item:{name:'Limites',path:pdfA,page:5}});
   assert.deepEqual(afterAdd,[{name:'Limites',path:pdfA,page:5}],'guardar devolve a lista filtrada (o oculto não reaparece na tela)');

   const edited=await handlers.get('review-save')({}, {mode:'edit',
    key:{question:'Visível',attempt:'',difficulty:'',ref:{name:'Limites.pdf',page:3,path:pdfA}},
    item:{question:'Visível (editado)',attempt:'',difficulty:'',ref:{name:'Limites.pdf',page:3,path:pdfA}}});
   assert.deepEqual(edited.map(one=>one.question),['Oculto','Visível (editado)'],'editar preserva a questão sem referência');
   assert.deepEqual(JSON.parse(fs.readFileSync(path.join(runtime,'review.json'),'utf8')).A.map(one=>one.question),
    ['Oculto','Visível (editado)'],'editar o visível não mexe no oculto (nem na posição dele)');

   const removed=await handlers.get('review-save')({}, {mode:'remove',
    key:{question:'Visível (editado)',attempt:'',difficulty:'',ref:{name:'Limites.pdf',page:3,path:pdfA}}});
   assert.deepEqual(removed.items.map(one=>one.question),['Oculto'],'remover preserva a questão sem referência');
   assert.equal(typeof removed.undoToken,'string');
   assert.deepEqual(JSON.parse(fs.readFileSync(path.join(runtime,'review.json'),'utf8')).A.map(one=>one.question),
    ['Oculto'],'remover o visível não leva o oculto');

   const orphanRemoved=await handlers.get('review-save')({}, {mode:'remove',key:init.review[0]});
   const undone=await handlers.get('review-undo')({}, {token:orphanRemoved.undoToken});
   assert.equal(undone.ok,true,'token do host restaura a questão órfã');
   assert.equal(undone.items[0].question,'Oculto');
   assert.equal(undone.items[0].refState,'missing','desfazer não autoriza o PDF');

   /* Chave que a tela ainda tem e o arquivo não: nada muda (a tela envelheceu). */
   const before=fs.readFileSync(path.join(runtime,'review.json'),'utf8');
   assert.deepEqual((await handlers.get('review-save')({}, {mode:'edit',
    key:{question:'Fantasma',attempt:'',difficulty:'',ref:{name:'Sumiu.pdf',page:1,path:fora}},
    item:{question:'Outro',attempt:'',difficulty:'',ref:{name:'Limites.pdf',page:3,path:pdfA}}})).map(one=>one.question),['Oculto']);
   assert.equal(fs.readFileSync(path.join(runtime,'review.json'),'utf8'),before,'chave velha não regrava o caderno');
  }finally{quit();}
 }finally{fs.rmSync(runtime,{recursive:true,force:true});}
});

test('desk.json corrompido não derruba o init: pdfs/session/bounds viram tipos seguros e o próximo save regrava sanado',async()=>{
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'desk-corrupt-'));
 try{
  const courseA=path.join(runtime,'learning','Courses','A');const courseB=path.join(runtime,'learning','Courses','B');
  fs.mkdirSync(courseA,{recursive:true});fs.mkdirSync(courseB,{recursive:true});
  fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({vaultPath:runtime,courses:[{id:'A',name:'Matéria A',path:courseA},{id:'B',name:'Matéria B',path:courseB}]}));
  fs.writeFileSync(path.join(runtime,'desk.json'),JSON.stringify({
   courseId:'A',session:123,pdfs:{a:1},bounds:'x',study:null,ggbBase64:{nope:true},
   viewLayout:{pdfSplit:1e308,chatWidth:null,calcHeight:''},
   courseStates:{A:{pdfs:{a:1},session:77,sessions:'nope',sessionStudies:'nada',study:null}}
  }));
  const {handlers,quit}=loadMainWithMockElectron(runtime);
  try{
   const init=await handlers.get('init')({});
   assert.equal(typeof init.session,'string');
   assert.ok(init.session.length>0,'a sessão efetiva é criada no lugar do número');
   assert.ok(Array.isArray(init.state.pdfs),'pdfs do topo viram array');
   assert.deepEqual(init.state.pdfs,[]);
   assert.equal(init.state.bounds,undefined,'bounds inválido é descartado antes do placeWindow');
   assert.equal(init.state.ggbBase64,'','ggbBase64 não-string vira string vazia');
   assert.deepEqual(init.state.viewLayout,{pdfSplit:0.8},'layout extremo não impede o init e medidas vazias são descartadas');
   assert.ok(Array.isArray(init.state.courseStates.A.pdfs),'pdfs da matéria viram array');
   assert.deepEqual(init.state.courseStates.A.pdfs,[]);
   assert.ok(Array.isArray(init.state.courseStates.A.sessions),'sessions da matéria viram array');
   assert.equal(typeof init.state.courseStates.A.session,'string','session da matéria vira string');
   assert.deepEqual(init.state.courseStates.A.sessionStudies,{});
   assert.deepEqual(init.state.courseStates.A.study,{});
   const switched=await handlers.get('switch-course')({},'B');
   assert.equal(switched.courseId,'B');
   assert.ok(Array.isArray(switched.state.pdfs));
   await handlers.get('save-state')({}, {pdfs:[],draft:'sanado',study:{title:'',xopp:''},referenceVisible:true,chatWidth:390,calcHeight:220,pdfSplit:.5,theme:'auto'});
   const desk=JSON.parse(fs.readFileSync(path.join(runtime,'desk.json'),'utf8'));
   assert.ok(Array.isArray(desk.pdfs),'desk.json sanado: pdfs array');
   assert.equal(typeof desk.session,'string','desk.json sanado: session string');
   assert.ok(desk.session.length>0);
   assert.ok(Array.isArray(desk.courseStates.B.pdfs));
   assert.ok(Array.isArray(desk.courseStates.B.sessions));
   assert.equal(typeof desk.courseStates.B.session,'string');
   assert.deepEqual(desk.bounds,{x:10,y:10,width:1200,height:800},'bounds ruim não volta ao arquivo: vale o da janela viva do fake, número a número');
  }finally{quit();}
 }finally{fs.rmSync(runtime,{recursive:true,force:true});}
});

test('ggb: reload do applet reaplica o snapshot; reload do renderer esconde a View nativa',async()=>{
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'desk-ggb-'));
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 try{
  const courseA=path.join(runtime,'learning','Courses','A');
  fs.mkdirSync(courseA,{recursive:true});
  const snapshot='ZmFrZSBnZ2Igc25hcHNob3Q=';
  fs.mkdirSync(path.join(runtime,'ggb'),{recursive:true});
  fs.writeFileSync(path.join(runtime,'ggb','A.b64'),snapshot+'\n');
  fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({vaultPath:runtime,courses:[{id:'A',name:'Matéria A',path:courseA}]}));
  fs.writeFileSync(path.join(runtime,'desk.json'),JSON.stringify({courseId:'A'}));
  const {handlers,ggbViews,emitWin,emitRenderer,quit}=loadMainWithMockElectron(runtime);
  try{
   await flush();
   const init=await handlers.get('init')({});
   assert.equal(init.state.ggbBase64,snapshot,'o boot carrega o snapshot da matéria');
   await handlers.get('ggb-view')({},{visible:true,rect:{x:0,y:0,width:320,height:240}});
   const view=ggbViews[0];
   assert.ok(view,'a ativação cria a View nativa');
   assert.equal(view.visible,true);
   assert.equal(view.scripts.some(script=>script.includes('setBase64')),false,'sem documento carregado ainda não aplica o snapshot');
   view.webContents.emit('did-finish-load');
   await flush();
   const restores=view.scripts.filter(script=>script.includes('setBase64'));
   assert.equal(restores.length,1,'o load do applet aplica o snapshot uma vez');
   assert.ok(restores[0].includes(JSON.stringify(snapshot)),'o script reaplica exatamente o snapshot da matéria');
   // reload do applet (o ggb.html recarrega no resize): novo documento, novo restore
   view.webContents.emit('did-finish-load');
   await flush();
   assert.equal(view.scripts.filter(script=>script.includes('setBase64')).length,2,'cada documento novo reaplica o snapshot');
   // trabalho ainda não salvo: o resize guarda a construção viva antes do reload
   const live='bm92YSBjb25zdHJ1Y2Fv';
   /* A captura (#689/#694) lê {data, epoch} e descarta leitura de outro documento;
      o fake devolve a época que o próprio script carimba. */
   view.webContents.executeJavaScript=async script=>{view.scripts.push(script);if(!script.includes('getBase64'))return true;const epoch=Number(/__ggbEpoch=(\d+)/.exec(script)?.[1]);return {data:live,epoch};};
   emitWin('resize');
   await flush();
   view.webContents.emit('did-finish-load');
   await flush();
   const last=view.scripts.filter(script=>script.includes('setBase64')).at(-1);
   assert.ok(last.includes(JSON.stringify(live)),'o resize capturou a construção viva antes do reload do applet');
   // reload do renderer: a view (e o ggb-shot) saem de cena
   emitRenderer('did-start-navigation',{},'file:///mesa/index.html',false,false);
   assert.equal(view.visible,true,'navegação de outro frame não esconde a view');
   emitRenderer('did-start-navigation',{},'file:///mesa/index.html',false,true);
   assert.equal(view.visible,false,'o reload do renderer esconde a View nativa');
   await assert.rejects(handlers.get('ggb-shot')({}),ptMatches(/Abra a aba GeoGebra primeiro/),'com a view fora, o ggb-shot recusa');
  }finally{quit();}
 }finally{fs.rmSync(runtime,{recursive:true,force:true});}
});

test('atalhos: o guard de diálogo modal vem antes de Configurações/Ajuda/Conferir/GeoGebra no keydown',()=>{
 const source=fs.readFileSync(new URL('../src/main.mjs',import.meta.url),'utf8');
 const start=source.indexOf("window.addEventListener('keydown'");
 const end=source.indexOf('initModelPicker({pick',start);
 assert.ok(start>0&&end>start,'handler de keydown localizado no main do renderer');
 const handler=source.slice(start,end);
 const at=needle=>{const i=handler.indexOf(needle);assert.ok(i>=0,`${needle} presente no handler`);return i;};
 const guard=at("document.querySelector('dialog[open]')");
 assert.match(handler.slice(guard,guard+72),/e\.key!==['"]Escape['"]/,'o guard de modal não engole o Esc dos diálogos');
 assert.equal(handler.indexOf("if(document.querySelector('dialog[open]'))return;"),-1,'o guard não fica depois dos atalhos');
 for(const needle of ["e.key===','","e.key==='/'","e.key.toLowerCase()==='c'","e.key.toLowerCase()==='g'"]){
  assert.ok(guard<at(needle),`o guard precede o atalho de ${needle}`);
 }
});

// Carrega o preload.cjs real com `electron` de mentira para exercitar a ponte:
// limpeza da mensagem de `invoke` e o dedupe `desk_error` × rejeição de conexão.
function loadPreloadWithMockElectron(){
 const exposed={},listeners=new Map(),state={handler:()=>Promise.resolve(null)};
 const ipcRenderer={
  invoke:(channel,...args)=>state.handler(channel,...args),
  on:(name,fn)=>{if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push(fn);}
 };
 const contextBridge={exposeInMainWorld:(name,api)=>{exposed[name]=api;}};
 const Module=require2('node:module');const original=Module._load;
 Module._load=function(request,parent,isMain){if(request==='electron')return {contextBridge,ipcRenderer};return original.call(Module,request,parent,isMain);};
 const previousWindow=globalThis.window;
 globalThis.window={addEventListener(){}};
 const preloadPath=require2.resolve('../preload.cjs');delete require2.cache[preloadPath];
 try{require2('../preload.cjs');}finally{Module._load=original;if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;}
 return {
  desk:exposed.desk,
  onInvoke:handler=>{state.handler=handler;},
  emit:(name,data)=>{for(const fn of listeners.get(name)||[])fn({},data);}
 };
}

test('preload: erro de pacote marcado chega traduzível ao renderer',async()=>{
 const {desk,onInvoke}=loadPreloadWithMockElectron();
 const token=message('err.pkg.collidingPaths',{first:'materials/A.pdf',second:'materials/a.pdf'});
 onInvoke(()=>Promise.reject(Error(`Error invoking remote method 'share-import-preview': PackageError: ${token}`)));
 await assert.rejects(desk.shareImportPreview({}),error=>{
  assert.equal(error.message,token);
  const translated=text(error.message);
  assert.match(translated,/pacote tem arquivos que colidem sem diferenciar maiúsculas/);
  assert.ok(translated.includes('"materials/A.pdf" e "materials/a.pdf"'));
  assert.doesNotMatch(translated,/[\uE000\uE001]/);
  return true;
 });
 for(const original of ['mensagem comum','PackageError: mensagem comum','packageError: '+token,'NotAnErrorName: '+token]){
  onInvoke(()=>Promise.reject(Error(`Error invoking remote method 'share-import-preview': Error: ${original}`)));
  await assert.rejects(desk.shareImportPreview({}),error=>error.message===original);
 }
});

test('preload: os canais do GeoGebra ligam cada gesto da aba ao host certo (#869)',async()=>{
 const {desk,onInvoke,emit}=loadPreloadWithMockElectron();
 const calls=[];
 onInvoke((channel,payload)=>{calls.push([channel,payload]);return Promise.resolve({ok:true});});
 assert.deepEqual(await desk.ggbShow({visible:true,rect:{x:1}}),{ok:true});
 assert.deepEqual(await desk.ggbFreeze(),{ok:true});
 assert.deepEqual(await desk.ggbShot(),{ok:true});
 assert.deepEqual(await desk.ggbSnapshot(),{ok:true});
 assert.deepEqual(await desk.ggbBoard(),{ok:true});
 assert.deepEqual(await desk.ggbRestore(),{ok:true});
 assert.deepEqual(await desk.ggbRetry(),{ok:true},'o resultado do host volta para a aba');
 assert.deepEqual(calls,[
  ['ggb-view',{visible:true,rect:{x:1}}],
  ['ggb-freeze',undefined],
  ['ggb-shot',undefined],
  ['ggb-snapshot',undefined],
  ['ggb-board',undefined],
  ['ggb-restore',undefined],
  ['ggb-retry',undefined],
 ],'cada gesto invoca o canal dele, com o payload certo');
 const ready=[],board=[];
 desk.onGgbReady(status=>ready.push(status));
 desk.onGgbBoard(status=>board.push(status));
 emit('ggb-ready',{ok:true});
 emit('ggb-board',{canGoBack:true});
 assert.deepEqual(ready,[{ok:true}],'o anúncio de pronto chega sem o evento cru do Electron');
 assert.deepEqual(board,[{canGoBack:true}],'o quadro do tutor chega idem');
 const opens=[];
 desk.onGgbOpen(event=>opens.push(event));
 emit('ggb-open',{source:'menu'});
 assert.equal(opens.length,1,'abrir a aba pelo menu chega ao renderer');
 assert.deepEqual(await desk.save({x:1}),{ok:true});
 assert.deepEqual(calls.at(-1),['save-state',{x:1}],'salvar o estado continua no canal dele');
});

test('preload: invoke perde o boilerplate do Electron e a conexão que falha gera um aviso só',async()=>{
 const {desk,onInvoke,emit}=loadPreloadWithMockElectron();
 const events=[];desk.onEvent(event=>events.push(event));
 const errors=()=>events.filter(event=>event.type==='desk_error').map(event=>event.message);
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const M='Pi encerrou (1). A conversa foi preservada; tente reconectar.';
 // mensagem original preservada, sem o embrulho do Electron
 onInvoke(()=>Promise.reject(Error(`Error invoking remote method 'pi-health': Error: ${M}`)));
 await assert.rejects(desk.health(),error=>error.message===M,'invoke devolve a mensagem original');
 // conexão em voo + desk_error com a mesma mensagem + rejeição → um único aviso
 let rejectConnect=null;
 onInvoke(channel=>channel==='pi-connect'?new Promise((_,reject)=>{rejectConnect=reject;}):Promise.resolve(null));
 const connectCall=desk.connect();
 emit('pi-event',{type:'desk_error',message:M});
 rejectConnect(Error(`Error invoking remote method 'pi-connect': Error: ${M}`));
 await assert.rejects(connectCall,error=>error.message===M);
 await sleep(300);
 assert.deepEqual(errors(),[],'desk_error coberto pela rejeição de pi-connect não é repassado');
 // evento sem rejeição equivalente segue normalmente
 emit('pi-event',{type:'desk_error',message:'Falha solta do Pi.'});
 await sleep(300);
 assert.deepEqual(errors(),['Falha solta do Pi.'],'evento sem rejeição é repassado');
 // rejeição de conexão que chega antes do evento também cobre o aviso
 onInvoke(()=>Promise.reject(Error(`Error invoking remote method 'pi-health': Error: ${M}`)));
 await assert.rejects(desk.health(),error=>error.message===M);
 emit('pi-event',{type:'desk_error',message:M});
 await sleep(300);
 assert.deepEqual(errors(),['Falha solta do Pi.'],'evento que chega depois da rejeição de conexão é coberto');
 // canal que não é de conexão não engole o evento (queda no meio de um prompt)
 onInvoke(()=>Promise.reject(Error(`Error invoking remote method 'pi-prompt': Error: ${M}`)));
 await assert.rejects(desk.prompt({text:'oi'}),error=>error.message===M);
 emit('pi-event',{type:'desk_error',message:M});
 await sleep(300);
 assert.deepEqual(errors(),['Falha solta do Pi.',M],'rejeição de pi-prompt não esconde o desk_error');
});

test('partida na aba Livre já reconhece o motor da conversa ativa (regressão da #43 fase 2)',async()=>{
 /* O main passou a criar o motor do tutor por host; a hidratação da sessão
    Livre na partida precisa vir depois dele, senão o `engine` em TDZ caía no
    catch e a conversa era gravada como Pi. */
 const free=require2('../free-workspaces.cjs');
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'desk-free-boot-'));
 try{
  fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({vaultPath:runtime,courses:[]}));
  const id='0b6f2c1e-1111-4222-8333-944455556666';
  free.ensureWorkspace(runtime,{sessionId:id,title:free.defaultTitle()});
  free.setNativePath(runtime,id,path.join(runtime,'opencode-12345678-1234-1234-1234-123456789abc.json'));
  fs.writeFileSync(path.join(runtime,'desk.json'),JSON.stringify({courseId:free.freeCourseId(),free:{activeId:id,sessions:{}}}));
  const {handlers,quit}=loadMainWithMockElectron(runtime);
  try{
   const init=await handlers.get('init')({});
   assert.equal(init.courseId,free.freeCourseId());
   assert.equal(init.state.free.sessions[id].engine,'opencode','a sessão OpenCode da partida não vira Pi');
  }finally{quit();}
 }finally{fs.rmSync(runtime,{recursive:true,force:true});}
});

test('new-session com carryFrom leva o digest da sessão antiga e mantém a antiga na lista (#87)',async()=>{
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'desk-handoff-'));
 const course=path.join(runtime,'learning','Courses','A');fs.mkdirSync(course,{recursive:true});
 const old=path.join(runtime,'pi-1700000000000.jsonl');
 const oldBytes=[{type:'message',message:{role:'user',content:[{type:'text',text:'Como resolvo a lista?'}]}},{type:'message',message:{role:'assistant',content:[{type:'text',text:'Comece isolando o termo.'}]}}].map(line=>JSON.stringify(line)).join('\n')+'\n';
 fs.writeFileSync(old,oldBytes);
 fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({vaultPath:runtime,courses:[{id:'A',name:'Matéria A',path:course}]}));
 fs.writeFileSync(path.join(runtime,'desk.json'),JSON.stringify({courseId:'A',session:old,pdfs:[],study:{title:'Lista 3 · 2',xopp:''},courseStates:{A:{session:old,sessions:[{path:old,started:1700000000000}],study:{title:'Lista 3 · 2',xopp:''}}}}));
 const beforeTest=process.env.DESK_TEST,beforeOpen=process.env.LEARNING_DESK_OPENCODE;
 process.env.DESK_TEST='1';
 process.env.LEARNING_DESK_OPENCODE=path.resolve(import.meta.dirname,'fake-opencode.mjs');
 try{
  const {handlers,quit}=loadMainWithMockElectron(runtime);
  try{
   await handlers.get('init')({});
   const data=await handlers.get('new-session')({}, {engine:'opencode',carryFrom:old});
   assert.match(fs.readFileSync(old,'utf8'),/"role":"user"/,'a origem Pi continua no disco');
   assert.equal(fs.readFileSync(old,'utf8'),oldBytes,'o JSONL não é reescrito');
   assert.match(path.basename(data.session),/^opencode-[0-9a-f-]{36}\.json$/,'o destino é OpenCode');
   const record=JSON.parse(fs.readFileSync(data.session,'utf8'));
   assert.match(record.importedTranscript,/Matéria: Matéria A/);
   assert.match(record.importedTranscript,/Questão: Lista 3 · 2/);
   assert.match(record.importedTranscript,/aluno: Como resolvo a lista\?/);
   assert.deepEqual(record.origin,{session:old,engine:'pi'});
   assert.equal(record.handoff.kind,'digest');
   assert.ok(data.sessions.some(item=>item.path===old),'a conversa antiga continua na lista');
   const target=data.sessions.find(item=>item.path===data.session);
   assert.deepEqual(target.origin,{session:old,engine:'pi'},'a lista mostra de onde a sessão nova veio');
   assert.doesNotMatch(target.label,/OpenCode ·/,'o rótulo não leva prefixo de motor');
  }finally{quit();}
 }finally{
  if(beforeTest===undefined)delete process.env.DESK_TEST;else process.env.DESK_TEST=beforeTest;
  if(beforeOpen===undefined)delete process.env.LEARNING_DESK_OPENCODE;else process.env.LEARNING_DESK_OPENCODE=beforeOpen;
  fs.rmSync(runtime,{recursive:true,force:true});
 }
});

/* Caracterização da #719: antes de boot e handlers inline saírem do main.cjs
   para hosts, estes asserts prendem o payload de `init`/`get-config`, a
   sequência `switch-course` → `initialData` e a ordem relativa de registro
   dos canais que a extração move. Nada aqui muda comportamento: só registra
   o que o main de hoje devolve, para a refatoração provar que não muda. */
test('caracterização #719: payloads de init/get-config, switch-course e ordem de registro',async()=>{
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'desk-boot-payloads-'));
 try{
  const courseA=path.join(runtime,'learning','Courses','A');const courseB=path.join(runtime,'learning','Courses','B');
  fs.mkdirSync(courseA,{recursive:true});fs.mkdirSync(courseB,{recursive:true});
  const pdfA=path.join(courseA,'lista.pdf');fs.writeFileSync(pdfA,'pdf');
  const pdfB=path.join(courseB,'prova.pdf');fs.writeFileSync(pdfB,'pdf');
  fs.writeFileSync(path.join(runtime,'config.json'),JSON.stringify({vaultPath:runtime,courses:[{id:'A',name:'Matéria A',path:courseA},{id:'B',name:'Matéria B',path:courseB}]}));
  fs.writeFileSync(path.join(runtime,'desk.json'),JSON.stringify({courseId:'A',theme:'light'}));
  const {handlers,quit}=loadMainWithMockElectron(runtime);
  try{
   const init=await handlers.get('init')({});
   assert.deepEqual(Object.keys(init).sort(),[
    'bookmarks','capabilities','caps','captureAvailable','cards','config','conversationStatus','course','courseId','courses',
    'deskVersion','detectedOpenCode','detectedOpenCodeOldVersion','engine','historyIdentity','language','library',
    'messages','needsSetup','pdfDraft','pdfModel','pending','platform','preferred','releaseVersion','resume','review','session',
    'sessions','state','visibleEngines','workspace'
   ],'conjunto de chaves do payload de init (#719)');
   assert.deepEqual(init.messages,[],'sem conversa guardada as mensagens vêm vazias');
   assert.equal(typeof init.historyIdentity,'string');
   assert.equal(init.courseId,'A');
   assert.equal(init.course,'Matéria A');
   assert.deepEqual(init.courses.map(c=>[c.id,c.name,c.kind]),[
    ['mesa-free',init.courses[0].name,'free'],['A','Matéria A','course'],['B','Matéria B','course']
   ],'a aba Livre vem primeiro; matérias na ordem do config');
   assert.deepEqual(init.workspace,{kind:'course',id:'A'});
   assert.deepEqual(init.library.map(p=>p.path),[pdfA],'a biblioteca é só a da matéria ativa');
   assert.equal(init.pdfDraft,null);
   assert.equal(init.pdfModel,null);
   assert.deepEqual(init.pending,{items:[],attachments:[],pdfs:[],held:false,live:false});
   assert.equal(init.resume,null);
   assert.deepEqual(init.bookmarks,[]);
   assert.deepEqual(init.review,[]);
   assert.equal(init.config.vaultPath,runtime);
   assert.deepEqual(init.config.courses.map(c=>c.id),['A','B']);
   assert.equal(init.needsSetup,false,'com matérias no config a primeira abertura está feita');
   assert.equal(init.platform,process.platform);
   assert.equal(typeof init.captureAvailable,'boolean');
   assert.deepEqual(Object.keys(init.language).sort(),['chosen','tutor','ui'],'language do init tem só ui/tutor/chosen');
   assert.equal(init.language.tutor,'follow');
   assert.equal(init.language.chosen,false);
   assert.ok(typeof init.deskVersion==='string'&&init.deskVersion.length>0,'deskVersion chega ao renderer');
   assert.equal(typeof init.releaseVersion,'string');
   assert.match(init.session,/conversations[\\/]opencode-[^\\/]+\.json$/,'sessão nova de OpenCode no boot');
   assert.ok(init.sessions.some(s=>s.path===init.session),'a sessão ativa está na lista');
   assert.deepEqual(init.cards,[]);
   assert.equal(init.state.theme,'light');

   const cfg=await handlers.get('get-config')({});
   assert.deepEqual(Object.keys(cfg).sort(),[
    'ambitusLinked','capabilities','caps','captureAvailable','cards','config','conversationStatus','deskVersion',
    'detectedOpenCode','detectedOpenCodeOldVersion','engine','needsSetup','platform','usesSystemNode',
    'visibleCourses','visibleEngines','windowCaptureAvailable'
   ],'conjunto de chaves do payload de get-config (#719)');
   assert.deepEqual(cfg.config,init.config,'get-config devolve a mesma config normalizada do init');
   assert.deepEqual(cfg.visibleCourses,[{id:'A',name:'Matéria A',path:courseA},{id:'B',name:'Matéria B',path:courseB}],'visibleCourses são só as matérias, sem a aba Livre');
   assert.deepEqual(cfg.cards,[]);
   assert.equal(cfg.ambitusLinked,false,'sem ponte Ambitus ligada');
   assert.equal(typeof cfg.windowCaptureAvailable,'boolean');
   assert.equal(cfg.captureAvailable,cfg.windowCaptureAvailable||cfg.ambitusLinked,'captureAvailable é a soma das duas fontes');
   assert.equal(cfg.platform,process.platform);
   assert.equal(cfg.needsSetup,false);
   assert.equal(cfg.deskVersion,init.deskVersion);
   assert.equal(typeof cfg.usesSystemNode,'boolean');
   assert.equal(typeof cfg.engine,'string');

   const switched=await handlers.get('switch-course')({},'B');
   assert.equal(switched.courseId,'B','switch-course devolve o initialData da matéria nova');
   assert.equal(switched.course,'Matéria B');
   assert.deepEqual(switched.workspace,{kind:'course',id:'B'});
   assert.deepEqual(switched.library.map(p=>p.path),[pdfB]);
   assert.deepEqual(switched.state.pdfs,[],'a matéria nova não herda os PDFs da anterior');
   assert.equal(switched.needsSetup,false);
   assert.match(switched.session,/conversations[\\/]opencode-[^\\/]+\.json$/);
   assert.notEqual(switched.session,init.session,'cada matéria abre a sua sessão');
   assert.ok(switched.sessions.some(s=>s.path===switched.session));
   assert.equal(JSON.parse(fs.readFileSync(path.join(runtime,'desk.json'),'utf8')).courseId,'B','a troca persiste o desk.json antes de responder');

   await assert.rejects(async()=>handlers.get('switch-course')({},'ZZZ'),ptMatches(/Matéria não encontrada\./),'matéria desconhecida é recusada com err.course.notFound');
   await assert.rejects(async()=>handlers.get('switch-course')({},42),ptMatches(/Matéria não encontrada\./),'id que não é texto é recusado do mesmo jeito');

   const back=await handlers.get('switch-course')({},'A');
   assert.equal(back.courseId,'A');
   assert.equal(back.course,'Matéria A');
   assert.deepEqual(back.library.map(p=>p.path),[pdfA]);

   const inline=['init','test-mode','tutor-contract','desk-log','switch-course','chat-attach-pdf','get-config','pick-folder','pick-xopp','save-config','open-xournal'];
   const registered=[...handlers.keys()];
   assert.deepEqual(registered.filter(c=>inline.includes(c)),inline,'ordem relativa dos canais inline do main (#719)');
   assert.ok(registered.indexOf('switch-course')<registered.indexOf('open-pdf')&&registered.indexOf('open-pdf')<registered.indexOf('chat-attach-pdf'),'o pdf-host continua registrado entre switch-course e chat-attach-pdf');
  }finally{quit();}
 }finally{fs.rmSync(runtime,{recursive:true,force:true});}
});

/* Caracterização da #770: o aviso do config corrompido (#664/#684) mora no
   payload do `init`, uma vez só — o `get-config` não o consome (se consumisse,
   a primeira abertura perderia o aviso) e o segundo `init` volta limpo. A
   recuperação do prefixo legível é o que liga o `corruptConfigRecovered`. */
test('caracterização #770: config truncado — get-config não consome o aviso e o init o serve uma vez',async()=>{
 const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'desk-boot-corrupt-'));
 try{
  const courseA=path.join(runtime,'learning','Courses','A');
  fs.mkdirSync(courseA,{recursive:true});
  fs.writeFileSync(path.join(courseA,'lista.pdf'),'pdf');
  /* Truncado depois da primeira matéria completa, como na queda de energia
     da #684: vaultPath e a matéria A são o prefixo legível recuperado. */
  const truncado=`{"vaultPath":${JSON.stringify(runtime)},"courses":[{"id":"A","name":"Matéria A","path":${JSON.stringify(courseA)}}],`;
  fs.writeFileSync(path.join(runtime,'config.json'),truncado);
  /* O boot real só marca `recovered` fora de automação e sem LEARNING_VAULT
     (desk-boot-config.mts): o harness do agente roda com SUMMA_AGENT=1, então
     o teste limpa os sinais só durante a carga e os repõe logo depois. */
  const sinais=['LEARNING_VAULT','SUMMA_AGENT','DESK_TEST'].map(name=>[name,process.env[name]]);
  for(const [name] of sinais)delete process.env[name];
  let loaded;
  try{loaded=loadMainWithMockElectron(runtime);}finally{
   for(const [name,value] of sinais){if(value===undefined)delete process.env[name];else process.env[name]=value;}
  }
  const {handlers,quit}=loaded;
  try{
   const cfg=await handlers.get('get-config')({});
   assert.equal('corruptConfigBackup' in cfg,false,'get-config não traz o aviso de config corrompido');
   assert.equal('corruptConfigRecovered' in cfg,false,'get-config não traz o aviso de recuperação');
   const init=await handlers.get('init')({});
   assert.match(String(init.corruptConfigBackup),/^config\.json\.corrompido-/,'o init serve a cópia em quarentena');
   assert.equal(fs.readFileSync(path.join(runtime,init.corruptConfigBackup),'utf8'),truncado,'a cópia em quarentena guarda os bytes truncados');
   assert.equal(init.corruptConfigRecovered,true,'o prefixo legível do truncado foi semeado neste boot');
   assert.deepEqual(init.config.courses.map(c=>c.id),['A'],'a matéria completa do truncado volta na config');
   assert.equal(init.config.vaultPath,runtime,'o cofre legível do truncado volta sem repetir a escolha');
   const again=await handlers.get('init')({});
   assert.equal('corruptConfigBackup' in again,false,'o segundo init não repete o aviso');
   assert.equal('corruptConfigRecovered' in again,false,'o segundo init não repete a recuperação');
  }finally{quit();}
 }finally{fs.rmSync(runtime,{recursive:true,force:true});}
});
