/* Compactação do OpenCode que falha (#599) na janela real, contra o
   `fake-opencode.mjs` no lugar do `opencode serve`: a frase fica uma vez só,
   na linha do diário, e já diz a saída (abrir uma sessão nova). O automático e
   o `/compact` passam pelo mesmo caminho; o toast não repete a frase. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {withArtifacts,newRuntime,seedCourse,writeDeskJson,writeConfigJson,launchDesk,sendEnabled,statusOnline,fakeEngineLauncher} from './helpers.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};

const require=createRequire(import.meta.url);
const conversations=require('../src/agents/conversations.cjs');
const FAKE_OPENCODE_BIN=fakeEngineLauncher(path.resolve(import.meta.dirname,'fake-opencode.mjs'));
const PHRASE=ptBR['opencode.compact.failed'];
const EN_PHRASE=en['opencode.compact.failed'];

assert.match(PHRASE,/sessão nova/,'a frase pt-BR diz a saída');
assert.match(EN_PHRASE,/new session/,'a frase en diz a saída');
assert.equal(ptBR['work.head.compactionFailed'],'Compactação falhou');
assert.equal(en['work.head.compactionFailed'],'Compaction failed');

await withArtifacts('opencode-compact-fail',async ctx=>{
 const runtime=ctx.runtime=newRuntime('opencode-compact-fail'),folder=seedCourse(runtime,'Calculo');
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Calculo',name:'Cálculo',path:folder}]});
 const first=conversations.createClaudeConversation({runtime,courseId:'Calculo',engine:'opencode'});
 writeDeskJson(runtime,{courseId:'Calculo',session:first,courseStates:{Calculo:{session:first,sessions:[{path:first}]}}});
 fs.chmodSync(FAKE_OPENCODE_BIN,0o755);
 const app=ctx.app=await launchDesk({runtime,opencode:false,env:{
  LEARNING_DESK_OPENCODE:FAKE_OPENCODE_BIN,
  FAKE_OPENCODE_AUTO_COMPACT:'failed',FAKE_OPENCODE_AUTO_COMPACT_AFTER:'1',FAKE_OPENCODE_AUTO_COMPACT_MESSAGE:'insufficient credits zzz',
  FAKE_OPENCODE_MANUAL_COMPACT:'failed',FAKE_OPENCODE_MANUAL_COMPACT_MESSAGE:'insufficient credits zzz',
 }});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await statusOnline(page,{timeout:60000});
 /* Observa o #toast: cada item novo conta, mesmo que o aviso saia da tela. */
 await page.evaluate(()=>{
  window.__toastItems=[];
  new MutationObserver(records=>{
   for(const record of records)for(const node of record.addedNodes){
    if(node.nodeType===1&&node.classList?.contains('toast-item'))window.__toastItems.push(node.textContent||'');
   }
  }).observe(document.querySelector('#toast'),{childList:true});
 });
 const toastHasPhrase=()=>page.evaluate(text=>window.__toastItems.some(item=>item.includes(text)),PHRASE);
 const workLines=()=>page.locator('article.work').filter({hasText:PHRASE}).count();
 const send=async text=>{
  const manual=text.startsWith('/compact');
  const assistantBefore=await page.locator('.message.assistant').count();
  const workBefore=manual?await page.locator('article.work').count():0;
  await page.locator('#prompt').fill(text);
  await page.locator('#send').click();
  if(manual)await page.waitForFunction(n=>document.querySelectorAll('article.work').length>n,workBefore,{timeout:30000});
  else await page.waitForFunction(n=>document.querySelectorAll('.message.assistant').length>n,assistantBefore,{timeout:30000});
  await sendEnabled(page,{timeout:30000});
 };

 /* 1. Automático: o fake compacta sozinho depois do turno e falha. */
 await send('primeira pergunta');
 await page.waitForFunction(text=>[...document.querySelectorAll('article.work')].some(el=>el.textContent?.includes(text)),PHRASE,{timeout:30000});
 await page.waitForFunction(()=>document.querySelector('#stop')?.hidden,undefined,{timeout:30000});
 assert.equal(await workLines(),1,'a frase aparece uma vez, na linha do histórico');
 const card=await page.locator('article.work').filter({hasText:PHRASE}).innerText();
 assert.match(card,/Compactação falhou/,'o cartão se chama pelo que falhou, sem dizer que o turno caiu');
 assert.match(card,/sessão nova/,'a linha que fica diz a saída');
 assert.equal(await toastHasPhrase(),false,'o toast não repete a frase do automático');
 assert.equal((await page.locator('#activity').innerText()).includes('Erro do tutor'),false,'a faixa não repete a linha');

 /* 2. Manual (/compact): o fake aceita o POST e falha no evento. */
 await send('/compact');
 await page.waitForFunction(text=>[...document.querySelectorAll('article.work')].filter(el=>el.textContent?.includes(text)).length>=2,PHRASE,{timeout:30000});
 assert.equal(await workLines(),2,'o /compact deixa a mesma linha do histórico');
 assert.match(await page.locator('article.work').filter({hasText:PHRASE}).last().innerText(),/sessão nova/,'a linha do /compact também diz a saída');
 assert.equal(await toastHasPhrase(),false,'o toast não repete a frase do /compact');
 assert.deepEqual(errors,[],'sem erro de página');
});
console.log('ok opencode-compact-fail-ui');
