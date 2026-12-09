import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {ptMatches} from './pt-text.mjs';
const require=createRequire(import.meta.url);
const {createActivityHost}=require('../activity-host.cjs');
const {createActivityStore}=require('../activity-store.cjs');
const {createDeskGuards}=require('../desk-guards-host.cjs');
const spec={title:'Sintético',objective:'Explorar',alternativeMarkdown:'Alternativa',html:'<p>teste</p>',css:'',js:''};
function fixture({measure=null,checkPiece=null,mutate,resolvePreview=null,draftFor=null}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mesa-host-activity-'));
 let scope={courseId:'mesa-free',conversationId:path.join(root,'A.jsonl'),freeSessionId:'A',generation:1};
 const store=createActivityStore({runtime:root}),events=[],remembered=[];
 const host=createActivityHost({store,runtime:{remember:(...args)=>{remembered.push(args);return true;}},captureScope:()=>({...scope}),
  scopeIsCurrent:s=>JSON.stringify(s)===JSON.stringify(scope),emit:e=>events.push(e),measure,checkPiece,mutate,resolvePreview,draftFor});
 return {host,store,events,remembered,scope:()=>({...scope}),switch:()=>{scope={...scope,conversationId:path.join(root,'B.jsonl'),freeSessionId:'B',generation:2};host.invalidate();},cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};
}
test('revisão publica sem devolver ao tutor erros causados por entradas do aluno',async()=>{
 const peca={kit:'roteiro',titulo:'Busca',arquivo:'busca.js',linguagem:'JavaScript',codigo:['busca()'],
  entradas:{alvo:{valor:'1',rotulo:'Alvo'}},roteiro:'k => k.linha(1)'};
 const f=fixture({checkPiece:async(raw,entradas)=>{
  if(raw.title==='Padrão inválido')throw Error('erro nas entradas padrão');
  if(entradas?.alvo==='entrada privada')throw Error(`alvo inválido: ${entradas.alvo}`);
  return 4;
 }});
 try{
  const first=await f.host.publish(f.scope(),{...spec,peca},{toolCallId:'piece-1'});
  await f.host.stateSave({...first,state:{values:{passo:3,entradas:{alvo:'entrada privada'}}}});
  const second=await f.host.publish(f.scope(),{...spec,peca,activityId:first.id,title:'Revisão'},{toolCallId:'piece-2'});
  assert.doesNotMatch(JSON.stringify(second),/entrada privada/);
  assert.equal(f.host.stateGet(second).state.values.passo,0);
  await assert.rejects(f.host.publish(f.scope(),{...spec,peca,activityId:first.id,title:'Padrão inválido'},{toolCallId:'piece-3'}),/erro nas entradas padrão/);
 }finally{f.cleanup();}
});
test('revisão copia o progresso salvo enquanto as entradas são regravadas',async()=>{
 const regravando=Promise.withResolvers(), retomar=Promise.withResolvers();
 const {activityMutate}=createDeskGuards({live:{courseId:'mesa-free'},FREE_ID:'mesa-free',persist:()=>{},appendLog:()=>{}});
 const peca={kit:'roteiro',titulo:'Busca',arquivo:'busca.js',linguagem:'JavaScript',codigo:['busca()'],
  entradas:{alvo:{valor:'1',rotulo:'Alvo'}},roteiro:'k => k.linha(1)'};
 const f=fixture({mutate:activityMutate,checkPiece:async(_raw,entradas)=>{
  if(entradas){regravando.resolve();await retomar.promise;}
  return 4;
 }});
 try{
  const first=await f.host.publish(f.scope(),{...spec,peca},{toolCallId:'piece-1'});
  const entradas={alvo:'2'};
  await f.host.stateSave({...first,state:{values:{passo:1,entradas}}});
  const revision=f.host.publish(f.scope(),{...spec,peca,activityId:first.id},{toolCallId:'piece-2'});
  await regravando.promise;
  const saved=f.host.stateSave({...first,state:{values:{passo:3,entradas}}});
  retomar.resolve();
  const [second]=await Promise.all([revision,saved]);
  assert.deepEqual(f.host.stateGet(second).state,{values:{passo:3,entradas}});
 }finally{f.cleanup();}
});
test('published metadata and all shell APIs are bound to original conversation scope',async()=>{
 const f=fixture();try{
  const item=await f.host.publish(f.scope(),spec,{toolCallId:'call-1'});
  assert.equal(f.events[0].conversationId,f.scope().conversationId);
  assert.equal(f.host.list().items[0].scopeRef,item.scopeRef);
  const read=f.host.read(item);assert.equal(read.item.scopeRef,item.scopeRef);assert.equal(read.spec.title,spec.title);
  await f.host.stateSave({...item,state:{attempt:'15 m'}});
  assert.deepEqual(f.host.stateGet(item).state,{attempt:'15 m'});
  /* Revisão pelo host: mesmo id, versão nova, versão anterior preservada. */
  const revision=await f.host.publish(f.scope(),{...spec,activityId:item.id,title:'Sintético v2'},{toolCallId:'call-2'});
  assert.equal(revision.id,item.id);assert.equal(revision.version,2);
  assert.equal(f.store.read({...f.scope(),id:item.id,version:1}).spec.title,spec.title);
  assert.equal(f.store.read({...f.scope(),id:item.id,version:2}).spec.title,'Sintético v2');
  f.switch();assert.throws(()=>f.host.read(item),ptMatches(/sessão mudou/));
  /* Revisão não atravessa conversa: id de outra conversa vira MISSING. */
  await assert.rejects(()=>f.host.publish(f.scope(),{...spec,activityId:item.id},{toolCallId:'call-cross'}),ptMatches(/não encontrada/));
  await assert.rejects(f.host.stateSave({...item,state:{attempt:'não deve cruzar'}}),ptMatches(/sessão mudou/));
  assert.equal(f.host.list().items.length,0);
 }finally{f.cleanup();}
});
test('stale publication and missing call identity never write or emit a document',async()=>{
 const f=fixture();try{
  const old=f.scope();f.switch();await assert.rejects(f.host.publish(old,spec,{toolCallId:'call-1'}),ptMatches(/sessão mudou/));
  await assert.rejects(f.host.publish(f.scope(),spec,{}),/err\.activity\.callerMissing/);
  assert.deepEqual(f.events,[]);assert.equal(f.store.list(f.scope()).length,0);
 }finally{f.cleanup();}
});

/* ---------- M7: a publicação não engole erro de console nem de medição ---------- */

test('M7: erro no console da medição recusa a publicação e não grava nem emite',async()=>{
 const f=fixture({measure:async()=>({heights:[[320,400]],consoleMessages:[{level:'log',text:'ok'},{level:'error',text:'TypeError: x (linha 2)'}]})});
 try{
  await assert.rejects(()=>f.host.publish(f.scope(),spec,{toolCallId:'call-1'}),ptMatches(/1 erro\(s\) no console.*TypeError: x \(linha 2\)/));
  assert.equal(f.store.list(f.scope()).length,0);
  assert.deepEqual(f.events,[]);
  assert.deepEqual(f.remembered,[]);
 }finally{f.cleanup();}
});

test('M7: falha da medição publica com aviso inequívoco no resultado',async()=>{
 const f=fixture({measure:async()=>{throw Error('janela não abriu');}});
 try{
  const item=await f.host.publish(f.scope(),spec,{toolCallId:'call-1'});
  assert.equal(item.measureFailed,true);
  assert.equal(f.store.list(f.scope()).length,1,'o quadro não some por falha de infraestrutura');
  const guide=await import('../src/extensions/mesa-activity/guide.mjs');
  assert.match(guide.publishedText(item,'atividade'),/não conseguiu medir o quadro/);
 }finally{f.cleanup();}
});

/* ---------- A3: o host resolve o rascunho da prévia ---------- */

test('A3: previaId resolve no host; id desconhecido não publica',async()=>{
 const previewed={html:'<p>da prévia</p>',css:'',js:'mesa.ready();',kind:'visualizacao'};
 const f=fixture({resolvePreview:(scope,raw)=>raw&&raw.previaId==='prv-0123456789ab'?{...raw,...previewed}:null});
 try{
  const item=await f.host.publish(f.scope(),{...spec,html:'',js:'',previaId:'prv-0123456789ab'},{toolCallId:'call-1'});
  const read=f.store.read({...f.scope(),id:item.id,version:1});
  assert.equal(read.spec.html,previewed.html);
  assert.equal(read.spec.js,previewed.js);
  assert.equal(item.view,'visualizacao','o tipo vem da prévia');
  await assert.rejects(()=>f.host.publish(f.scope(),{...spec,html:'',js:'',previaId:'prv-ffffffffffff'},{toolCallId:'call-2'}),ptMatches(/não existe mais ou é de outra conversa/));
  assert.equal(f.store.list(f.scope()).length,1);
 }finally{f.cleanup();}
});

/* #62: a prévia sem erro publica durante a própria chamada, com o id
   sintético `previa:prv-…`; a revisão (previaId ou activityId) troca o MESMO
   quadro no lugar. */
test('#62: publishPreviewResult publica a prévia limpa e não publica a com erro',async()=>{
 const draft={title:'Prévia',objective:'Objetivo',alternativeMarkdown:'Alternativa',html:'<p>prévia</p>',css:'',js:'',kind:'atividade'};
 const f=fixture({draftFor:(scope,previaId)=>previaId==='prv-0123456789ab'?draft:null,resolvePreview:(scope,raw)=>raw});
 try{
  const clean=await f.host.publishPreviewResult(f.scope(),{previaId:'prv-0123456789ab',consoleMessages:[{level:'log',text:'ok'}],width:390,theme:'claro',contentHeight:200});
  assert.equal(clean.activity.version,1);
  assert.equal(f.store.list(f.scope()).length,1,'a prévia limpa publica na própria chamada');
  assert.equal(f.store.list(f.scope())[0].toolCallId,'previa:prv-0123456789ab');
  assert.equal(f.events.length,1,'o evento hidrata o slot no ponto da chamada');
  const broken=await f.host.publishPreviewResult(f.scope(),{previaId:'prv-0123456789ab',consoleMessages:[{level:'error',text:'TypeError: x'}],width:390,theme:'claro',contentHeight:200});
  assert.equal(broken.activity,undefined,'prévia com erro não aparece para o aluno');
  assert.equal(f.store.list(f.scope()).length,1,'e não cria segunda publicação');
 }finally{f.cleanup();}
});

test('#62: previaId e activityId de prévia publicada revisam o MESMO slot',async()=>{
 const draft={title:'Prévia',objective:'Objetivo',alternativeMarkdown:'Alternativa',html:'<p>v1</p>',css:'',js:'',kind:'atividade'};
 const f=fixture({draftFor:(scope,previaId)=>previaId==='prv-0123456789ab'?draft:null,resolvePreview:(scope,raw)=>raw});
 try{
  const first=await f.host.publishPreviewResult(f.scope(),{previaId:'prv-0123456789ab',consoleMessages:[]});
  const byPreview=await f.host.publish(f.scope(),{...draft,html:'<p>v2</p>',previaId:'prv-0123456789ab'},{toolCallId:'call-create-1'});
  assert.equal(byPreview.id,first.activity.id);
  assert.equal(byPreview.version,2);
  assert.equal(byPreview.toolCallId,'previa:prv-0123456789ab','a revisão mantém o id da prévia');
  assert.equal(byPreview.previaId,'prv-0123456789ab');
  const byActivity=await f.host.publish(f.scope(),{...draft,html:'<p>v3</p>',activityId:first.activity.id},{toolCallId:'call-create-2'});
  assert.equal(byActivity.version,3);
  assert.equal(byActivity.toolCallId,'previa:prv-0123456789ab','pelo activityId, o slot continua sendo o da prévia');
  assert.equal(byActivity.previaId,'prv-0123456789ab');
  assert.equal(f.store.list(f.scope()).length,3,'uma versão por revisão, nunca um segundo quadro');
 }finally{f.cleanup();}
});

/* H4: o fim do turno publica o rascunho da prévia com id sintético
   `previa:prv-…`; o quadro não fica preso a nenhum passo do diário. */
test('H4: publishPreview grava o rascunho com id sintético e recusa id desconhecido',async()=>{
 const draft={title:'Prévia',objective:'Objetivo',alternativeMarkdown:'Alternativa',html:'<p>prévia</p>',css:'',js:'',kind:'atividade'};
 let asked='';
 const f=fixture({draftFor:(scope,previaId)=>{asked=previaId;return previaId==='prv-0123456789ab'?draft:null;},resolvePreview:(scope,raw)=>raw});
 try{
  const item=await f.host.publishPreview({scopeRef:f.host.activeScope().scopeRef,previaId:'prv-0123456789ab'});
  assert.equal(asked,'prv-0123456789ab');
  assert.equal(item.toolCallId,'previa:prv-0123456789ab');
  assert.equal(f.events.length,1,'a publicação emite o evento que hidrata o slot');
  const read=f.store.read({...f.scope(),id:item.id,version:1});
  assert.equal(read.spec.html,'<p>prévia</p>');
  assert.equal(read.spec.title,'Prévia');
  await assert.rejects(()=>f.host.publishPreview({scopeRef:f.host.activeScope().scopeRef,previaId:'prv-ffffffffffff'}),ptMatches(/não existe mais ou é de outra conversa/));
  assert.equal(f.store.list(f.scope()).length,1);
  f.switch();
  await assert.rejects(()=>f.host.publishPreview({scopeRef:'scope-de-outra-conversa',previaId:'prv-0123456789ab'}),ptMatches(/sessão mudou/i));
 }finally{f.cleanup();}
});

test('sem allowSender os canais do activity são recusados (fail-closed, #742)', () => {
 const f = fixture();
 try {
  const handlers = new Map();
  f.host.register({handle: (channel, fn) => handlers.set(channel, fn)});
  assert.throws(() => handlers.get('activity-list')({sender: 'quem quer que seja'}), ptMatches(/recusado em activity-list/));
 } finally { f.cleanup(); }
});
