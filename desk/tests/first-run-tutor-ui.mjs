/* Regressão da #576: "Chamar o tutor" na primeira abertura precisa mostrar o
   estado (chamando → ligado) e a subida do `opencode serve` não pode ser
   descartada quando a matéria é criada no meio dela. O OpenCode é o falso dos
   testes, com a subida segurada por tempo; a matéria nasce com o tutor ligado
   e o log do serve diz que a subida foi mantida para a conversa nova. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,writeConfigJson,launchDesk,tinyPdf,freezeMotion,statusOnline} from './helpers.mjs';

const clickNext=page=>page.locator('#setup-next').click();

async function walkTo(page,step){
 for(let guard=0;guard<12;guard++){
  if(await page.locator('#setup-card').getAttribute('data-step')===step)return;
  await clickNext(page);
 }
 throw new Error(`não chegou ao passo "${step}"`);
}

async function openTutorStep(page,app,runtime){
 await walkTo(page,'name');
 await page.locator('#first-run-name').fill('Cálculo de Limites');
 await walkTo(page,'folder');
 const pdfs=path.join(runtime,'pdfs','Calculo');
 fs.mkdirSync(pdfs,{recursive:true});
 fs.writeFileSync(path.join(pdfs,'Limites.pdf'),tinyPdf('Limites',2));
 await app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:paths});},[pdfs]);
 await page.locator('#first-run-pick').click();
 await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
 await clickNext(page);
 await page.waitForSelector('#setup-card[data-step="tutor"]');
 await page.waitForSelector('#setup-pi[data-pi="found"]');
}

const tutorState=page=>page.evaluate(()=>({
 pi:document.querySelector('#setup-pi')?.dataset.pi??'',
 text:document.querySelector('#setup-pi')?.textContent.trim()??'',
 connectDisabled:document.querySelector('#setup-tutor-actions #connect')?.disabled??null,
 offHidden:document.querySelector('#setup-tutor-off')?.hidden??null,
 title:document.querySelector('#setup-tutor-title')?.textContent.trim()??'',
 next:document.querySelector('#setup-next')?.textContent.trim()??'',
 /* A linha das Notas (#584) fica fora: o índice 2 continua sendo o tutor. */
 summary:[...document.querySelectorAll('#setup-summary dd')].filter(dd=>dd.id!=='setup-data').map(dd=>dd.textContent.trim()),
}));

function scenario(runtime,delay){
 const vault=path.join(runtime,'vault');
 fs.mkdirSync(vault,{recursive:true});
 writeConfigJson(runtime,{runtimePath:runtime,courses:[]});
 return {
  vault,
  starts:path.join(runtime,'starts.txt'),
  env:{LEARNING_VAULT:vault,LEARNING_DESK_VISIBLE_ENGINES:'opencode',FAKE_OPENCODE_START_DELAY_MS:String(delay),FAKE_OPENCODE_STARTS:path.join(runtime,'starts.txt')},
 };
}

const waitStarts=async(page,file)=>{
 const deadline=Date.now()+15000;
 /* espera fixa: o serve falso escreve o próprio pid ao nascer; o laço para assim que o arquivo existe. */
 while(!fs.existsSync(file)&&Date.now()<deadline)await page.waitForTimeout(50);
 assert.equal(fs.existsSync(file),true,'o serve falso nasceu antes da criação');
};

await withArtifacts('primeira-abertura-tutor',async ctx=>{
 const runtime=ctx.runtime=newRuntime('first-run-tutor-create');
 const s=scenario(runtime,8000);
 const app=ctx.app=await launchDesk({runtime,env:s.env});
 const page=await app.firstWindow();
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 await freezeMotion(page);
 await openTutorStep(page,app,runtime);

 await page.locator('#setup-tutor-actions #connect').click();
 await page.waitForFunction(()=>document.querySelector('#setup-pi')?.dataset.pi==='connecting',undefined,{timeout:10000});
 let f=await tutorState(page);
 assert.equal(f.text,'Chamando o tutor','o clique mostra o estado em voo (#576)');
 assert.equal(f.connectDisabled,true,'o botão não abre um segundo pedido enquanto chama');

 /* O Pronto tem de dizer o estado real, não "Desligado", com a subida em voo. */
 await clickNext(page);
 await clickNext(page);
 await page.waitForFunction(()=>document.querySelector('#setup-card')?.dataset.step==='ready');
 f=await tutorState(page);
 assert.equal(f.summary[2],'Chamando','o resumo reflete a chamada em voo (#576)');

 await waitStarts(page,s.starts);
 await clickNext(page);
 await page.waitForFunction(()=>!document.body.dataset.firstRun,undefined,{timeout:30000});
 await statusOnline(page,{timeout:60000});
 const log=fs.readFileSync(path.join(runtime,'desk.log'),'utf8');
 assert.match(log,/subida em voo mantida para a próxima conversa/,'a criação reaproveita a subida do serve (#576)');
 assert.doesNotMatch(log,/subida do servidor abortada/,'a criação não derruba a subida do serve (#576)');
 assert.match(log,/Ponte do tutor parada: configuração salva/,'a ponte antiga sai; o serve continua');
});

await withArtifacts('primeira-abertura-tutor-estado',async ctx=>{
 const runtime=ctx.runtime=newRuntime('first-run-tutor-state');
 const s=scenario(runtime,6000);
 const app=ctx.app=await launchDesk({runtime,env:s.env});
 const page=await app.firstWindow();
 await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});
 await freezeMotion(page);
 await openTutorStep(page,app,runtime);

 await page.locator('#setup-tutor-actions #connect').click();
 await page.waitForFunction(()=>document.querySelector('#setup-pi')?.dataset.pi==='connecting',undefined,{timeout:10000});
 await page.waitForFunction(()=>document.querySelector('#setup-pi')?.textContent.trim()==='Tutor ligado',undefined,{timeout:30000});
 const f=await tutorState(page);
 assert.equal(f.pi,'found','ligado: o ponto verde do estado');
 assert.equal(f.title,'O tutor está ligado.','o passo diz o estado final');
 assert.equal(f.next,'Continuar','o pé passa a Continuar');
 assert.equal(f.offHidden,false,'ligado e sem conta, o bloco do tutor continua visível para o painel de contas');
 assert.equal(await page.locator('#setup-tutor-actions #connect').count(),0,'o botão de chamar sai quando o tutor está ligado');
});
console.log('first-run-tutor-ui: ok');
