import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {normalizeQuiz} from '../src/cards/input.mjs';
import {launchDesk,newRuntime,seedCourse,seedNativeSession,statusOnline,tutorMore,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

const {createCard}=createRequire(import.meta.url)('../card-store.cjs');
await withArtifacts('passivity-quiz',async ctx=>{
 const runtime=ctx.runtime=newRuntime('passivity-quiz');
 const course=seedCourse(runtime,'calc');
 const session=seedNativeSession(runtime,[{role:'assistant',content:[{type:'text',text:'Vamos estudar limites.'}]}],{courseId:'calc'});
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}]});
 writeDeskJson(runtime,{courseId:'calc',session});
 const card=question=>createCard(runtime,session,normalizeQuiz({question,options:[{label:'0'},{label:'1'}],correctAnswer:'1'}));
 const selected=card('Qual é o limite de x quando x tende a 1?');
 const skipped=card('Qual é o limite de x quando x tende a 0?');
 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 await statusOnline(page);
 await tutorMore(page,'#more-context').click();
 await page.locator('#exercise-title').fill('Limites');
 const notice=page.locator('#context-notice');
 let turns=0;
 await page.evaluate(()=>{window.passivityTestTurns=0;window.addEventListener('desk-idle',()=>window.passivityTestTurns++);});
 const settled=()=>page.waitForFunction(expected=>window.passivityTestTurns===expected,++turns);
 const threePassive=async()=>{
  for(let n=0;n<3;n++){
   await page.locator('#prompt').fill('e agora?');
   await page.locator('#prompt').press('Enter');
   await settled();
   assert.equal(await notice.isHidden(),true,'a sequência ainda não chegou a quatro');
  }
 };
 async function conclude(id,choice){
  const quiz=page.locator(`[data-tool="${id}"]`);
  await quiz.locator(choice).first().click();
  await quiz.locator('.quiz-conclude').click();
  await quiz.locator('.quiz-sent').waitFor();
  await settled();
 }
 await threePassive();
 await conclude(selected.id,'.quiz-option');
 assert.equal(await notice.isHidden(),true,'mesmo uma opção errada conta como tentativa');
 await threePassive();
 await conclude(skipped.id,'.quiz-dontknow');
 assert.equal(await notice.isVisible(),true,'não sei sem escolher opção é a quarta resposta sem tentativa');
});
