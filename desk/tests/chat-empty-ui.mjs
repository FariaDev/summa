// node tests/chat-empty-ui.mjs — chat principal vazio (#784): com o tutor
// ligado e a sessão sem mensagens, a coluna mostra o convite centrado (o
// mesmo padrão do lateral); à primeira mensagem ele some sem repintura.
import assert from 'node:assert/strict';
import {launchDesk,newRuntime,seedCourse,statusOnline,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

await withArtifacts('chat-vazio',async ctx=>{
 const runtime=ctx.runtime=newRuntime('chat-vazio');
 const course=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}]});
 writeDeskJson(runtime,{courseId:'calc'});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();
 await statusOnline(page);
 const invite=page.locator('.chat-empty');
 await invite.waitFor({state:'visible',timeout:15000});
 assert.equal((await invite.textContent()).trim(),'Pergunte aqui.','a sessão vazia mostra o convite centrado no chat principal');
 const geo=await page.evaluate(()=>{
  const el=document.querySelector('.chat-empty').getBoundingClientRect();
  const chat=document.querySelector('#chat').getBoundingClientRect();
  const top=document.querySelector('#chat .chat-top').getBoundingClientRect();
  const box=document.querySelector('#composer-box').getBoundingClientRect();
  return {
   centerX:el.left+el.width/2,chatX:chat.left+chat.width/2,
   centerY:el.top+el.height/2,areaMid:(top.bottom+box.top)/2,area:(box.top-top.bottom),
  };
 });
 assert.ok(Math.abs(geo.centerX-geo.chatX)<=4,`o convite fica centrado na coluna (${geo.centerX} × ${geo.chatX})`);
 assert.ok(Math.abs(geo.centerY-geo.areaMid)<=geo.area*0.15,`o convite fica no meio da área vazia (${geo.centerY} × ${geo.areaMid})`);
 await page.locator('#prompt').fill('o que é limite?');
 await page.locator('#send').click();
 await page.waitForSelector('#messages .message.user',{timeout:15000});
 assert.equal(await invite.isHidden(),true,'à primeira mensagem o convite some');
 console.log('CHAT EMPTY PASS: convite centrado no chat principal vazio e some à primeira mensagem');
});
