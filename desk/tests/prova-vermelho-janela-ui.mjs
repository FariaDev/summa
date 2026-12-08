/* Prova descartável do run real do check #544: um teste de janela novo que
   passa com a produção da main (não há conserto nesta PR), então o check deve
   dizer REPROVADO e sair 1. Não faz parte da PR #602. */
import assert from 'node:assert/strict';
import {withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,statusOnline} from './helpers.mjs';

await withArtifacts('prova-vermelho-janela',async ctx=>{
 const runtime=ctx.runtime=newRuntime('prova-vermelho-janela');
 const course=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(runtime,{courseId:'calc'});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();
 await statusOnline(page);
 assert.equal(await page.locator('body').isVisible(),true);
 console.log('prova-vermelho-janela-ui: PASS');
});
