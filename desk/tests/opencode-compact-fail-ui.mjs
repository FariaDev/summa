/* Compactação do OpenCode que falha (#599) na janela real, contra o
   `fake-opencode.mjs` no lugar do `opencode serve`: a frase fica uma vez só,
   na linha do diário, e já diz a saída (abrir uma sessão nova). O automático
   durante o turno e o `/compact` passam pelo mesmo caminho; o toast curto só
   aparece quando o cartão não está à vista. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {withArtifacts,newRuntime,seedCourse,writeDeskJson,writeConfigJson,launchDesk,sendEnabled,statusOnline,openTutorMore,fakeEngineLauncher} from './helpers.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};

const require=createRequire(import.meta.url);
const conversations=require('../src/agents/conversations.cjs');
const FAKE_OPENCODE_BIN=fakeEngineLauncher(path.resolve(import.meta.dirname,'fake-opencode.mjs'));
const PHRASE=ptBR['opencode.compact.failed'];
const EN_PHRASE=en['opencode.compact.failed'];
const SHORT=ptBR['opencode.compact.failedShort'];
const RAW='insufficient credits zzz';

assert.match(PHRASE,/sessão nova/,'a frase pt-BR diz a saída');
assert.match(EN_PHRASE,/new session/,'a frase en diz a saída');
assert.match(SHORT,/histórico/,'o aviso curto diz onde está a saída');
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
  FAKE_OPENCODE_AUTO_COMPACT:'failed',FAKE_OPENCODE_AUTO_COMPACT_AFTER:'1',FAKE_OPENCODE_AUTO_COMPACT_MESSAGE:RAW,FAKE_OPENCODE_AUTO_COMPACT_DURING:'1',
  FAKE_OPENCODE_STREAM:'long',FAKE_OPENCODE_STREAM_DELTAS:'20',FAKE_OPENCODE_STREAM_DELTA_MS:'100',
  FAKE_OPENCODE_MANUAL_COMPACT:'failed',FAKE_OPENCODE_MANUAL_COMPACT_MESSAGE:RAW,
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
 const toastHas=text=>page.evaluate(t=>window.__toastItems.some(item=>item.includes(t)),text);
 const workLines=()=>page.locator('article.work').filter({hasText:PHRASE}).count();
 const cardVisible=()=>page.evaluate(()=>{
  const card=[...document.querySelectorAll('article.work')].find(el=>el.textContent?.includes('Compactação falhou'));
  const scroller=document.querySelector('#messages');
  if(!card||!scroller)return false;
  const c=card.getBoundingClientRect(),s=scroller.getBoundingClientRect();
  return c.bottom>s.top&&c.top<s.bottom;
 });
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

 /* 1. Automático DURANTE o turno: com a conversa rolada para cima, o cartão
    do turno não abre sozinho; o aviso tem de aparecer à vista. */
 await page.locator('#prompt').fill('resposta stream longo');
 await page.locator('#send').click();
 await page.waitForFunction(()=>{const stop=document.querySelector('#stop');return stop&&!stop.hidden;},{timeout:30000});
 await page.evaluate(()=>{document.querySelector('#messages').scrollTop=0;});
 await page.waitForFunction(text=>[...document.querySelectorAll('article.work')].some(el=>el.textContent?.includes(text)),PHRASE,{timeout:30000});
 await page.waitForFunction(()=>document.querySelector('#stop')?.hidden,undefined,{timeout:30000});
 assert.equal(await cardVisible(),true,'o cartão aparece à vista mesmo com o turno vivo e a conversa rolada');
 assert.equal(await workLines(),1,'a frase aparece uma vez, na linha do histórico');
 assert.equal(await toastHas(PHRASE),false,'o toast não repete a frase do automático');
 assert.equal((await page.locator('#messages').innerText()).includes(RAW),false,'o texto cru do provedor não aparece no histórico');

 const card=await page.locator('article.work').filter({hasText:PHRASE}).innerText();
 assert.match(card,/Compactação falhou/,'o cartão se chama pelo que falhou, sem dizer que o turno caiu');
 assert.match(card,/sessão nova/,'a linha que fica diz a saída');
 assert.doesNotMatch(card,/Erro do tutor:/,'o cartão não empilha o prefixo do diário');
 assert.doesNotMatch(card,/(^|\n)Erro(\n|$)/,'o cartão não empilha o rótulo de passo "Erro"');
 /* #623 item 9: o nome acessível do passo é a própria falha, não o "Erro"
    genérico — a cabeça já diz "Compactação falhou". */
 assert.equal(await page.locator('article.work').filter({hasText:PHRASE}).first().locator('.step-toggle').getAttribute('aria-label'),PHRASE,'o nome acessível do passo de compactação é a frase da falha');

 /* 2. Manual (/compact): o fake aceita o POST e falha no evento. */
 await send('/compact');
 await page.waitForFunction(text=>[...document.querySelectorAll('article.work')].filter(el=>el.textContent?.includes(text)).length>=2,PHRASE,{timeout:30000});
 assert.equal(await workLines(),2,'o /compact deixa a mesma linha do histórico');
 assert.match(await page.locator('article.work').filter({hasText:PHRASE}).last().innerText(),/sessão nova/,'a linha do /compact também diz a saída');
 assert.equal(await toastHas(PHRASE),false,'o toast não repete a frase do /compact');
 assert.equal((await page.locator('#messages').innerText()).includes(RAW),false,'o texto cru do provedor não aparece no /compact');

 /* 3. Tutor recolhido: o cartão não está à vista; o aviso curto diz onde está
    a saída, sem repetir a frase longa. */
 await openTutorMore(page);
 await page.locator('#chat-collapse').click();
 await page.waitForFunction(()=>document.body.classList.contains('chat-collapsed'));
 await page.evaluate(async()=>{const mod=await import('./src/chat/chat.mjs');await mod.doCompact('/compact');});
 await page.waitForFunction(text=>window.__toastItems.some(item=>item.includes(text)),SHORT,{timeout:30000});
 assert.equal(await toastHas(PHRASE),false,'o aviso curto não repete a frase longa');
 assert.equal(await cardVisible(),false,'com o tutor recolhido o cartão não está à vista');
 assert.deepEqual(errors,[],'sem erro de página');
});
console.log('ok opencode-compact-fail-ui');
