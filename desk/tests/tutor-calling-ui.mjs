// node tests/tutor-calling-ui.mjs — "Chamando o tutor" uma vez só (#627):
// com o tutor ligando, o texto mora no chip do rodapé (#model-indicator,
// ponto âmbar + rótulo, o padrão do chat); o corpo fica só com os pontos e o
// Cancelar. Conta os textos visíveis com a frase na janela inteira, nos dois
// temas, em 1440×900 e 900×650. Capturas para olho humano em
// TUTOR_CALLING_SHOTS (ou no diretório de artefatos).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
 withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,tinyPdf,statusOnline,
 screenshotDirectory,setTheme,freezeMotion,resizeWindow,FAKE_OPENCODE,fakeEngineLauncher
} from './helpers.mjs';
import {nextFrames} from './waits.mjs';

const out=process.env.TUTOR_CALLING_SHOTS||screenshotDirectory('tutor-calling-627');
fs.mkdirSync(out,{recursive:true});
const size=(app,page,width,height)=>resizeWindow(app,page,width,height,{content:true});

/* Mesmo portão de `tutor-states-ui`: o motor espera o arquivo aparecer, então
   a janela "ligando" fica aberta o tempo que o teste quiser. */
function writeGatePi(runtime){
 const wrapper=path.join(runtime,'opencode-gate.mjs');
 fs.writeFileSync(wrapper,`#!/usr/bin/env node
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const gate=path.join(here,'opencode-gate.open');
const timer=setInterval(()=>{
 if(!fs.existsSync(gate))return;
 clearInterval(timer);
 const child=spawn(process.execPath,[${JSON.stringify(FAKE_OPENCODE)},...process.argv.slice(2)],{stdio:'inherit'});
 child.on('exit',code=>process.exit(code??0));
},50);
`);
 fs.chmodSync(wrapper,0o755);
 return {launcher:fakeEngineLauncher(wrapper),gate:path.join(runtime,'opencode-gate.open')};
}

await withArtifacts('tutor-calling',async ctx=>{
 const runtime=ctx.runtime=newRuntime('tutorcalling');
 const course=seedCourse(runtime,'calc');
 fs.writeFileSync(path.join(course,'Limites.pdf'),tinyPdf('Limites e derivadas'));
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}]});
 writeDeskJson(runtime,{courseId:'calc'});
 const gate=writeGatePi(runtime);
 ctx.app=await launchDesk({runtime,env:{LEARNING_DESK_OPENCODE:gate.launcher}});
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await size(ctx.app,page,1440,900);
 await page.waitForSelector('.pdf-panel',{timeout:30000});
 await freezeMotion(page);
 await page.waitForSelector('#tutor-state[data-state="connecting"]',{timeout:20000});

 /* Textos visíveis com a frase, por nó de texto: o chip é uma fonte só. */
 const calling=()=>page.evaluate(()=>{
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  const hits=[];
  for(let node=walker.nextNode();node;node=walker.nextNode()){
   if(!node.textContent.includes('Chamando o tutor'))continue;
   const parent=node.parentElement;
   if(!parent||!parent.offsetParent||parent.closest('.visually-hidden'))continue;
   hits.push({where:parent.closest('#tutor-state')?'corpo':parent.closest('#model-indicator')?'chip':'outro',text:parent.textContent.trim()});
  }
  return hits;
 });
 const shot=async name=>{await nextFrames(page);await page.screenshot({path:path.join(out,name)});};

 /* Quatro combos fotografados antes da conferência (evidência do antes). */
 const seen=[];
 for(const [width,height] of [[1440,900],[900,650]]){
  await size(ctx.app,page,width,height);
  for(const theme of ['light','dark']){
   await setTheme(page,theme);
   const tag=`${theme}-${width}x${height}`;
   await shot(`chamando-${tag}.png`);
   seen.push({tag,hits:await calling(),cancel:await page.locator('#connect-cancel').isVisible(),chip:(await page.locator('#model-indicator').textContent()).trim(),live:await page.locator('#tutor-state').textContent()});
  }
 }
 for(const combo of seen){
  assert.equal(combo.hits.length,1,`${combo.tag}: "Chamando o tutor" aparece uma vez só (${JSON.stringify(combo.hits)})`);
  assert.equal(combo.hits[0].where,'chip',`${combo.tag}: a fonte única é o chip do rodapé`);
  assert.match(combo.chip,/Chamando o tutor/,`${combo.tag}: o chip diz "Chamando o tutor"`);
  assert.equal(combo.cancel,true,`${combo.tag}: o Cancelar segue acessível no corpo`);
  assert.match(combo.live,/Chamando o tutor/,`${combo.tag}: a região viva anuncia a frase ao leitor de tela (revisão #627)`);
  assert.notEqual(combo.live.trim(),'Cancelar',`${combo.tag}: a região viva não anuncia só "Cancelar"`);
 }
 /* Abre o portão antes de fechar: com o invólucro do motor ainda preso no
    portão, o fechamento do app trava no Windows até o prazo de 600 s (o PASS
    saía, o processo não morria). */
 fs.writeFileSync(gate.gate,'');
 await statusOnline(page,{timeout:30000});
 assert.deepEqual(errors,[],'nenhum erro de página');
});

console.log('tutor-calling-ui: PASS — "Chamando o tutor" só no chip, Cancelar no corpo, nos dois temas e tamanhos.');
console.log('capturas em',out);
