// node tests/tutor-boot-switch-ui.mjs — a troca de matéria no boot não pode
// derrubar a primeira subida do `opencode serve` (#538). A abertura é na aba
// Livre lembrada, escondida e com duas matérias: o `applyTabChoice` escolhe a
// primeira. Com o `serve` falso lento, o teste troca de matéria durante a
// subida e exige o tutor online sem clicar em "Chamar de novo".
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,statusOnline} from './helpers.mjs';

await withArtifacts('tutor-boot-switch',async ctx=>{
 const runtime=ctx.runtime=newRuntime('tutor-boot-switch');
 const calc=seedCourse(runtime,'calc');
 const algebra=seedCourse(runtime,'algebra');
 const logFile=path.join(runtime,'desk.log');
 const startsFile=path.join(runtime,'fake-opencode-starts.txt');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},desk:{freeTab:false},
  courses:[{id:'calc',name:'Cálculo',path:calc},{id:'algebra',name:'Álgebra',path:algebra}]});
 writeDeskJson(runtime,{courseId:'mesa-free',theme:'light',free:{activeId:'',sessions:{}},courseStates:{}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_DESK_VISIBLE_ENGINES:'opencode',FAKE_OPENCODE_START_DELAY_MS:'20000',FAKE_OPENCODE_STARTS:startsFile}});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 /* A primeira subida está em voo; a troca (como a do boot) pede a matéria
    seguinte. O `waitIdle` do renderer desiste após 12 s e a troca segue — é a
    corrida da #538. */
 await page.waitForSelector('#status-dot.connecting',{timeout:20000});
 await page.evaluate(()=>import('./src/state.mjs').then(state=>{void state.switchCourse('algebra');}));
 await statusOnline(page,{timeout:60000});
 const view=await page.evaluate(()=>({
  course:document.querySelector('#course-tabs button.active')?.dataset.id,
  state:document.querySelector('#tutor-state')?.dataset.state,
  connect:!!document.querySelector('#connect')
 }));
 assert.equal(view.course,'algebra','a troca chegou na matéria escolhida');
 assert.equal(view.state,'none','a coluna não ficou no erro');
 assert.equal(view.connect,false,'sem "Chamar de novo" depois da troca no boot');
 const lines=fs.readFileSync(logFile,'utf8').split('\n').filter(Boolean).map(line=>{try{return JSON.parse(line);}catch{return null;}}).filter(Boolean);
 const messages=lines.map(line=>String(line.msg||''));
 const starts=fs.readFileSync(startsFile,'utf8').split('\n').filter(Boolean);
 assert.equal(starts.length,1,'a troca reaproveitou a subida: um só processo serve');
 assert.ok(messages.includes('Ponte do tutor parada: troca de matéria para algebra'),'o motivo da parada fica no log');
 assert.ok(messages.includes('subida em voo mantida para a próxima conversa'),'a subida da primeira matéria foi aproveitada');
 assert.equal(messages.filter(message=>/^servidor da Mesa em /.test(message)).length,1,'um serve só para as duas conversas');
 assert.deepEqual(errors,[],`erros de página: ${JSON.stringify(errors)}`);
 if(process.env.SUMMA_SWITCH_LOG)fs.copyFileSync(logFile,process.env.SUMMA_SWITCH_LOG);
});
console.log('tutor-boot-switch-ui: ok');
