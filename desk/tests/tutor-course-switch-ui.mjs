// node tests/tutor-course-switch-ui.mjs — trocar de matéria não derruba nem
// reconecta a ponte do tutor a cada troca (#641): a ponte OpenCode ociosa
// estaciona pela conversa e volta quente, então o MCP `mesa` conecta uma vez
// por matéria (primeira visita) e nenhuma troca registra parada. Sem o
// conserto, cada ida e volta paga parada + reconexão do MCP.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,seedCourse,seedNativeSession,writeConfigJson,writeDeskJson,launchDesk,statusOnline,resizeWindow} from './helpers.mjs';

await withArtifacts('tutor-course-switch',async ctx=>{
 const runtime=ctx.runtime=newRuntime('tutor-course-switch');
 const calc=seedCourse(runtime,'calc');
 const algebra=seedCourse(runtime,'algebra');
 const calcSession=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:'pergunta de calculo'}],timestamp:1700000001000}],{courseId:'calc',preview:'pergunta de calculo'});
 const algSession=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:'pergunta de algebra'}],timestamp:1700000001000}],{courseId:'algebra',preview:'pergunta de algebra'});
 const logFile=path.join(runtime,'desk.log');
 const startsFile=path.join(runtime,'fake-opencode-starts.txt');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},desk:{freeTab:false},
  courses:[{id:'calc',name:'Cálculo',path:calc},{id:'algebra',name:'Álgebra',path:algebra}]});
 writeDeskJson(runtime,{courseId:'calc',session:calcSession,courseStates:{
  calc:{session:calcSession,pdfs:[],sessions:[{path:calcSession,started:1700000001000,preview:'pergunta de calculo'}]},
  algebra:{session:algSession,pdfs:[],sessions:[{path:algSession,started:1700000001000,preview:'pergunta de algebra'}]}}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_DESK_VISIBLE_ENGINES:'opencode',FAKE_OPENCODE_STARTS:startsFile}});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await statusOnline(page,{timeout:60000});
 /* Janela larga: na janela estreita do Windows a aba seguinte estoura o
    #course-tabs (overflow-x) e sai da vista — a captura da fatia 4 mostra só
    a primeira matéria. Larga + rolagem garantem a aba clicável de verdade. */
 await resizeWindow(app,page,1400,900);
 const swapTo=async(id)=>{
  const tab=page.locator(`#course-tabs button[data-id="${id}"]`);
  await tab.scrollIntoViewIfNeeded();
  await tab.waitFor({state:'visible',timeout:30000});
  await tab.click({timeout:30000});
  await statusOnline(page,{timeout:60000});
  const active=await page.evaluate(()=>document.querySelector('#course-tabs button.active')?.dataset.id);
  assert.equal(active,id,`a troca assentou na matéria ${id}`);
 };
 await swapTo('algebra');
 await swapTo('calc');
 await swapTo('algebra');
 await swapTo('calc');
 const messages=fs.readFileSync(logFile,'utf8').split('\n').filter(Boolean).map(line=>{try{return JSON.parse(line);}catch{return null;}}).filter(Boolean).map(line=>String(line.msg||''));
 const starts=fs.readFileSync(startsFile,'utf8').split('\n').filter(Boolean);
 assert.equal(starts.length,1,'um serve só para as duas matérias');
 assert.equal(messages.filter(message=>/^MCP mesa conectado em \d+ ms$/.test(message)).length,2,'o MCP conecta uma vez por matéria, na primeira visita (#641)');
 assert.equal(messages.filter(message=>message.startsWith('Ponte do tutor parada: troca de matéria')).length,0,'nenhuma troca derruba a ponte (#641)');
 assert.equal(messages.filter(message=>message.startsWith('Ponte do tutor estacionada: troca de matéria')).length,4,'cada troca estaciona a ponte da conversa que sai (#641)');
 assert.deepEqual(errors,[],`erros de página: ${JSON.stringify(errors)}`);
});
console.log('tutor-course-switch-ui: ok');
