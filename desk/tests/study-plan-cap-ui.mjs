import assert from 'node:assert/strict';
import {launchDesk,newRuntime,seedCourse,statusOnline,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

await withArtifacts('plano-limite',async ctx=>{
 const runtime=ctx.runtime=newRuntime('plano-limite');
 const course=seedCourse(runtime,'calc');
 const tasks=Array.from({length:199},(_,i)=>({id:`t${i+1}`,text:`Questão ${i+1}`}));
 const courseState={studyPlan:{tasks}};
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}]});
 writeDeskJson(runtime,{courseId:'calc',...courseState,courseStates:{calc:courseState}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();
 await statusOnline(page);
 await page.locator('.study-plan-trigger').click();
 const pop=page.locator('#study-plan-pop');
 const add=pop.getByRole('button',{name:'Nova tarefa'});
 const fields=pop.locator('.study-plan-text');
 const last=fields.last();
 const notice=pop.getByText('Limite de 200 tarefas atingido.',{exact:false});

 assert.equal(await add.isEnabled(),true,'Nova tarefa disponível abaixo do teto');
 /* #786: o mesmo tratamento do "+ Adicionar…" das Configurações — a classe
    .cfg-layout-prefer-add, o "+" do ::before e a cor/peso daquela classe. */
 assert.equal(await add.getAttribute('class'),'study-plan-add cfg-layout-prefer-add','Nova tarefa usa a classe do + Adicionar das Configurações');
 const treatment=await add.evaluate(el=>{const s=getComputedStyle(el),before=getComputedStyle(el,'::before');return {color:s.color,weight:s.fontWeight,plus:before.content};});
 const examAdd=pop.locator('[data-action="exam-add"]');
 const examTreatment=await examAdd.evaluate(el=>{const s=getComputedStyle(el),before=getComputedStyle(el,'::before');return {color:s.color,weight:s.fontWeight,plus:before.content,icons:el.querySelectorAll(':scope > svg').length};});
 assert.ok(treatment.plus.includes('+'),`o "+" vem do ::before da classe compartilhada (${treatment.plus})`);
 assert.equal(treatment.weight,'500','Nova tarefa com o peso do + Adicionar das Configurações');
 /* O "Adicionar prova" do mesmo popover usa a mesma classe e o mesmo
    tratamento — cor, peso, recuo e "+" do ::before, sem ícone manual. */
 assert.equal(await examAdd.getAttribute('class'),'study-plan-add cfg-layout-prefer-add','Adicionar prova usa a mesma classe do + Adicionar das Configurações');
 assert.equal(examTreatment.color,treatment.color,'Adicionar prova no mesmo acento de Nova tarefa');
 assert.equal(examTreatment.weight,'500','Adicionar prova com o mesmo peso de Nova tarefa');
 assert.ok(examTreatment.plus.includes('+'),`o "+" do Adicionar prova vem do ::before (${examTreatment.plus})`);
 assert.equal(examTreatment.icons,0,'Adicionar prova sem ícone manual de mais');
 const edges=await page.evaluate(()=>{const left=s=>document.querySelector(s).getBoundingClientRect().left;return {task:left('[data-action="add"]'),exam:left('[data-action="exam-add"]')};});
 assert.ok(Math.abs(edges.exam-edges.task)<=1,`os dois botões de adicionar começam na mesma borda esquerda (${edges.task} × ${edges.exam})`);
 await last.press('Enter');
 assert.equal(await fields.count(),200,'Enter ainda cria a tarefa 200');
 await last.fill('Questão 200');
 await last.press('Enter');
 assert.deepEqual({
  count:await pop.locator('.study-plan-count').textContent(),
  focus:await page.evaluate(()=>document.activeElement?.tagName),
  sameField:await last.evaluate(field=>field===document.activeElement),
  newTaskDisabled:await add.isDisabled(),
  limitVisible:await notice.isVisible(),
 },{
  count:'0 de 200',focus:'TEXTAREA',sameField:true,newTaskDisabled:true,limitVisible:true,
 },'no teto, Enter mantém o foco e Nova tarefa explica por que está desabilitada');

 await last.fill('');
 await last.press('Backspace');
 assert.equal(await fields.count(),199);
 assert.equal(await add.isEnabled(),true,'apagar uma tarefa libera Nova tarefa');
 assert.equal(await notice.isVisible(),false,'o aviso some abaixo do teto');
 console.log('PASS: Study Plan disables and explains New task at 200, preserves focus on Enter, and re-enables adding after deletion');
});
