import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,tinyPdf,statusOnline} from './helpers.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};

/* Chat lateral — corridas do frontend (finding R2 1–5) com bridge CONTROLADO:
   nada de IPC real aqui; o `setSidechatBridge` do módulo recebe um fake que
   cronometra ACK e eventos. Cobre:
   - aceite tardio com eventos antes do ACK (ordem user→assistant, sem duplicar);
   - rascunho B digitado durante o aceite preservado e persistido (A não
     ressuscita) + reload/hide/show não repõe A;
   - duplo clique não envia duas vezes;
   - recusa comprovada devolve o texto BRUTO sem duplicar bolha;
   - entrega incerta mantém a bolha e marca `uncertain`;
   - `streaming:true` espera o evento terminal (e `streaming:false` com
     terminado antes do ACK libera na hora, sem timer);
   - `toolResult`/papel desconhecido filtrados (não viram resposta do tutor);
   - escopo congelado: troca de conversa/matéria não cruza rascunho nem evento
     atrasado, e `Novo` (fresh) começa vazio mesmo com espelho local antigo. */

async function installFakeBridge(page){
 await page.evaluate(async()=>{
  const mod=await import('./src/sidechat/sidechat.mjs');
  const stateOf=async()=>(await import('./src/state.mjs')).S;
  const fake={id:'',n:0,opens:[],prompts:[],saves:[],aborts:0,contexts:[],responds:[],listeners:[],messages:[],drafts:{},sessionOf:{},idBySession:{},pending:null};
  const payload=async()=>{
   const S=await stateOf();
   const session=String(S.currentSession||'');
   return {id:fake.id,engine:'pi',messages:fake.messages.map(message=>JSON.parse(JSON.stringify(message))),draft:fake.drafts[session]||'',busy:false,uncertain:false,context:{mainSession:session,refs:[],study:{},at:1700000000000}};
  };
  const bridge={
   sidechatOpen:async(input)=>{
    const S=await stateOf();
    fake.opens.push(JSON.parse(JSON.stringify(input||{})));
    const session=String(S.currentSession||'');
    /* Mesmo id ao reabrir a mesma sessão (como o índice do host real): sem
       isso o rascunho espelhado da origem nunca casa com o payload. */
    if(input?.fresh||!fake.idBySession[session])fake.idBySession[session]='sc-'+(++fake.n);
    fake.id=fake.idBySession[session];
    fake.sessionOf[fake.id]=session;
    if(input?.fresh){fake.drafts[session]='';fake.messages=[];}
    return payload();
   },
   sidechatRead:async()=>payload(),
   sidechatPrompt:(input)=>{fake.prompts.push({id:input.id,text:input.text});return new Promise((resolve,reject)=>{fake.pending={resolve,reject};});},
   sidechatAbort:async()=>{fake.aborts++;return {aborted:true};},
   sidechatSave:async(input)=>{
    const session=fake.sessionOf[input.id];
    fake.saves.push({id:input.id,session,draft:input.draft});
    if(session!==undefined)fake.drafts[session]=input.draft;
    return {ok:true,draft:input.draft};
   },
   sidechatContext:async(input)=>{fake.contexts.push(JSON.parse(JSON.stringify(input)));return payload();},
   sidechatRespond:async(input)=>{fake.responds.push(input);return {ok:true};},
   onSidechatEvent:(callback)=>{fake.listeners.push(callback);},
   conversations:async()=>[]
  };
  window.__sc=fake;
  window.__sc.payloadNow=payload;
  window.__sc.resolve=(result)=>{const pending=fake.pending;fake.pending=null;pending.resolve(result);};
  window.__sc.reject=(message)=>{const pending=fake.pending;fake.pending=null;pending.reject(new Error(message));};
  window.__sc.emit=(event,id)=>{for(const callback of fake.listeners)callback({id:id||fake.id,engine:'pi',event});};
  window.__sc.state=async()=>{
   const sidechat=await import('./src/sidechat/sidechat.mjs');
   const current=sidechat.sidechatState();
   return {id:current.id,busy:current.busy,sending:current.sending,draft:current.draft,uncertain:current.uncertain,scope:current.scope,messages:current.messages.map(message=>({role:message.role,text:message.text}))};
  };
  mod.setSidechatBridge(bridge);
 });
}

async function openSidechatTab(page){
 await page.locator('#sidechat-toggle').click();
 await page.waitForFunction(()=>{const sc=document.querySelector('#sidechat');return sc&&!sc.hidden;},{timeout:10000});
 await page.waitForFunction(()=>{const fake=window.__sc;return fake&&fake.opens.length>0&&!document.querySelector('#sidechat-prompt').disabled;},undefined,{timeout:10000});
}

await withArtifacts('lateral-corridas',async ctx=>{
 const runtime=ctx.runtime=newRuntime('lateral-corridas'),course=seedCourse(runtime,'Test');
 fs.writeFileSync(path.join(course,'Limites.pdf'),tinyPdf('Race'));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Teste',path:course}],desk:{pinnedExtensions:false}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:25000});
 /* O fake entra ANTES de qualquer abertura: nenhum chat real chega a abrir. */
 await installFakeBridge(page);
 await openSidechatTab(page);

 /* ---- 1. Aceite tardio: user antes do assistant, B preservado, A não volta ---- */
 await page.locator('#sidechat-prompt').fill('A');
 await page.locator('#sidechat-send').click();
 await page.waitForFunction(()=>[...document.querySelectorAll('#sidechat-messages .sidechat-msg.user')].some(el=>el.textContent.includes('A')));
 let live=await page.evaluate(()=>window.__sc.state());
 assert.equal(live.sending,true,'o envio está em voo antes do aceite');
 assert.equal(live.busy,false,'ainda não há turno até o aceite/evento');
 /* B digitado enquanto o ACK de A está pendente. */
 await page.locator('#sidechat-prompt').fill('B');
 await page.evaluate(()=>{
  window.__sc.emit({type:'agent_start'});
  window.__sc.emit({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'Par'}});
  window.__sc.emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'Resposta do tutor'}]}});
  window.__sc.emit({type:'agent_settled'});
 });
 const orderDuringAck=await page.evaluate(()=>[...document.querySelectorAll('#sidechat-messages .sidechat-msg')].map(el=>el.classList.contains('user')?'user':'assistant'));
 assert.deepEqual(orderDuringAck,['user','assistant'],'com o ACK pendente a ordem é user antes de assistant');
 await page.evaluate(()=>window.__sc.resolve({sent:true,id:window.__sc.id,engine:'pi',streaming:false}));
 await page.waitForFunction(()=>window.__sc.state().then(s=>!s.sending));
 live=await page.evaluate(()=>window.__sc.state());
 assert.equal(live.busy,false,'terminal antes do ACK libera o turno na hora (sem timer de 2,5s)');
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'B','o rascunho B digitado durante o aceite é preservado');
 assert.equal(live.draft,'B','o estado do rascunho é B, não vazio');
 await page.waitForTimeout(650); // espera fixa: debounce de 500 ms do rascunho — conta os saves depois que ele dispara
 const saves=await page.evaluate(()=>window.__sc.saves.map(save=>save.draft));
 /* O debounce de 500 ms pode gravar o A antes do clique (máquina lenta); o
    contrato é o clique gravar o vazio e o A não voltar depois do B. */
 assert.ok(saves.includes(''),'o clique limpou o rascunho A no backend');
 assert.equal(saves.at(-1),'B','o rascunho B foi persistido (A não ressuscita)');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg.user').count(),1,'a fala A aparece uma única vez');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg.assistant').count(),1,'a resposta aparece uma única vez');
 /* Esconder/mostrar não repõe A. */
 await page.locator('#sidechat-close').click();
 await page.locator('#sidechat-toggle').click();
 await page.waitForTimeout(150); // espera fixa: "nada acontece em 0,15 s" — esconder/mostrar não repõe o rascunho A
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'B','hide/show preserva o rascunho B');

 /* ---- 2. Duplo clique: um envio só ---- */
 const promptsBefore=await page.evaluate(()=>window.__sc.prompts.length);
 await page.locator('#sidechat-prompt').fill('A2');
 await page.locator('#sidechat-send').click();
 assert.equal(await page.locator('#sidechat-send').isDisabled(),true,'o primeiro clique esvazia o campo e desliga o Enviar');
 await page.evaluate(()=>document.querySelector('#sidechat-send').click());
 await page.waitForTimeout(80); // espera fixa: "nada acontece em 80 ms" — o segundo clique em enviar não gera outro prompt
 const promptsAfter=await page.evaluate(()=>window.__sc.prompts.length);
 assert.equal(promptsAfter-promptsBefore,1,'o segundo clique não envia de novo');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg.user').count(),2,'A2 aparece uma vez');
 await page.evaluate(()=>window.__sc.resolve({sent:true,id:window.__sc.id,engine:'pi',streaming:false}));
 await page.waitForFunction(()=>window.__sc.state().then(s=>s.busy===true&&!s.sending),undefined,{timeout:5000});
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'','A2 aceito limpou o campo');
 await page.evaluate(()=>window.__sc.emit({type:'agent_settled'}));
 await page.waitForFunction(()=>window.__sc.state().then(s=>!s.sending&&!s.busy));

 /* ---- 3. Recusa comprovada: texto BRUTO volta, sem bolha ---- */
 const usersBefore=await page.locator('#sidechat-messages .sidechat-msg.user').count();
 await page.locator('#sidechat-prompt').fill('  C  ');
 await page.locator('#sidechat-send').click();
 await page.evaluate(()=>window.__sc.resolve({sent:false,retryable:true,error:'recusado pelo teste'}));
 await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('recusado pelo teste'));
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'  C  ','a recusa devolve o texto bruto (com os espaços)');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg.user').count(),usersBefore,'a recusa não deixa bolha duplicada');
 /* Com um B já digitado, a recusa não sobrescreve B. */
 await page.locator('#sidechat-prompt').fill('D');
 await page.locator('#sidechat-send').click();
 await page.locator('#sidechat-prompt').fill('E');
 await page.evaluate(()=>window.__sc.resolve({sent:false,retryable:true,error:'recusado de novo'}));
 await page.waitForFunction(()=>window.__sc.state().then(s=>!s.sending));
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'E','a recusa não sobrescreve o texto novo do usuário');
 /* Recusa sem `error` (#688): o aviso é a frase do catálogo, não um literal. */
 await page.locator('#sidechat-prompt').fill('G');
 await page.locator('#sidechat-send').click();
 await page.evaluate(()=>window.__sc.resolve({sent:false,retryable:true}));
 await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('recusou a mensagem'));
 const toastText=(await page.locator('#toast').textContent()).replace(/\s+/g,' ').trim();
 assert.equal(toastText,ptBR['sidechat.err.refused'],'sem error, o toast é a frase do catálogo');
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'G','a recusa sem erro devolve o texto ao campo');

 /* ---- 4. Entrega incerta: bolha fica, o estado marca uncertain e só o Novo sai ---- */
 await page.locator('#sidechat-prompt').fill('F');
 await page.locator('#sidechat-send').click();
 await page.evaluate(()=>window.__sc.resolve({sent:false,retryable:false,uncertain:true,error:'entrega incerta no teste'}));
 await page.waitForFunction(()=>window.__sc.state().then(s=>s.uncertain===true));
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg.user').filter({hasText:'F'}).count(),1,'a bolha incerta permanece (pode ter chegado)');
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'','entrega incerta não devolve o texto (evita reenvio)');
 /* No incerto o Enviar desliga e o Enter não pinta outra bolha (§5 da
    auditoria de máquinas de estado); a saída é o "Novo", com confirmação. */
 assert.equal(await page.locator('#sidechat-send').isDisabled(),true,'no incerto o Enviar fica desligado');
 await page.locator('#sidechat-prompt').fill('F2');
 await page.locator('#sidechat-prompt').press('Enter');
 assert.equal(await page.evaluate(()=>window.__sc.pending),null,'Enter no incerto não envia');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg.user').filter({hasText:'F2'}).count(),0,'Enter no incerto não pinta bolha');
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#sidechat-new').click();
 await page.waitForFunction(()=>window.__sc.state().then(s=>s.uncertain===false&&!!s.id));

 /* ---- 5. streaming:true espera o evento terminal ---- */
 await page.locator('#sidechat-prompt').fill('G');
 await page.locator('#sidechat-send').click();
 await page.evaluate(()=>window.__sc.resolve({sent:true,id:window.__sc.id,engine:'pi',streaming:true}));
 await page.waitForFunction(()=>window.__sc.state().then(s=>s.busy===true));
 assert.equal(await page.locator('#sidechat-stop').isVisible(),true,'com streaming o Parar fica visível');
 assert.equal(await page.locator('#sidechat-send').isDisabled(),true,'com streaming o Enviar fica bloqueado');
 await page.evaluate(()=>window.__sc.emit({type:'agent_settled'}));
 await page.waitForFunction(()=>window.__sc.state().then(s=>s.busy===false&&!s.sending));
 assert.equal(await page.locator('#sidechat-send').isDisabled(),true,'o terminal libera o turno; com o campo vazio o Enviar fica desligado');
 await page.locator('#sidechat-prompt').fill('H');
 assert.equal(await page.locator('#sidechat-send').isDisabled(),false,'com texto o Enviar volta a aceitar');
 await page.locator('#sidechat-prompt').fill('');

 /* ---- 6. toolResult não vira resposta do tutor ---- */
 const assistantsBefore=await page.locator('#sidechat-messages .sidechat-msg.assistant').count();
 await page.evaluate(()=>{
  window.__sc.emit({type:'message_end',message:{role:'toolResult',toolCallId:'t1',content:[{type:'text',text:'saida-da-ferramenta'}]}});
  window.__sc.emit({type:'message_end',message:{role:'assistant',content:[{type:'toolResult',toolCallId:'t2'}]}});
  window.__sc.emit({type:'message_end',message:{role:'tool',text:'outra-ferramenta'}});
 });
 await page.waitForTimeout(200); // espera fixa: "nada acontece em 0,2 s" — toolResult não aparece como resposta
 assert.equal(await page.locator('#sidechat-messages').textContent().then(text=>text.includes('saida-da-ferramenta')),false,'toolResult não aparece como resposta');
 assert.equal(await page.locator('#sidechat-messages').textContent().then(text=>text.includes('outra-ferramenta')),false,'papel tool não aparece como resposta');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg.assistant').count(),assistantsBefore,'nenhum card vazio de ferramenta foi criado');

 /* ---- 7. Evento de id obsoleto é ignorado ---- */
 await page.evaluate(()=>window.__sc.emit({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'NAO-DEVE-APARECER'}},'sc-antigo'));
 await page.waitForTimeout(200); // espera fixa: "nada acontece em 0,2 s" — evento de id obsoleto é ignorado
 assert.equal(await page.locator('#sidechat-messages').textContent().then(text=>text.includes('NAO-DEVE-APARECER')),false,'evento de id obsoleto é ignorado');

 /* ---- 8. Escopo congelado: troca de conversa não cruza draft/evento ---- */
 const oldSession=await page.evaluate(async()=>{const state=await import('./src/state.mjs');return state.S.currentSession;});
 await page.locator('#sidechat-prompt').fill('rascunho antigo');
 await page.waitForTimeout(600); // espera fixa: debounce de 500 ms do rascunho — o espelho local precisa ter sido gravado
 const oldKey='mesa.sidechat.draft.Test.'+encodeURIComponent(oldSession);
 await page.evaluate(async()=>{const state=await import('./src/state.mjs');state.S.currentSession='pi-outra.jsonl';window.dispatchEvent(new Event('desk-conversation-changed'));});
 await page.waitForFunction(async()=>{const state=await window.__sc.state();return !!state.id;});
 let scoped=await page.evaluate(()=>window.__sc.state());
 assert.equal(scoped.draft,'','a conversa nova começa sem o rascunho da antiga');
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'','o campo nasce vazio na troca de conversa');
 const kept=await page.evaluate(key=>localStorage.getItem(key),oldKey);
 assert.equal(kept,'rascunho antigo','o espelho local do escopo antigo fica preservado na chave antiga');
 const newKey='mesa.sidechat.draft.Test.'+encodeURIComponent('pi-outra.jsonl');
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),newKey),null,'nada do rascunho antigo é gravado na chave nova');
 /* ACK atrasado do escopo antigo não muda o novo nem destrava envio errado. */
 await page.locator('#sidechat-prompt').fill('H');
 await page.locator('#sidechat-send').click();
 await page.evaluate(async()=>{const state=await import('./src/state.mjs');state.S.currentSession='pi-terceira.jsonl';window.dispatchEvent(new Event('desk-conversation-changed'));});
 await page.waitForTimeout(150); // espera fixa: ordem dos eventos: a troca de conversa precisa ser processada antes do ACK atrasado
 await page.evaluate(()=>window.__sc.resolve({sent:true,id:'sc-antigo',engine:'pi',streaming:false}));
 await page.waitForTimeout(200); // espera fixa: "nada acontece em 0,2 s" — o ACK antigo não cruza o escopo novo
 scoped=await page.evaluate(()=>window.__sc.state());
 assert.equal(scoped.messages.length,0,'o aceite atrasado do escopo antigo não pinta bolha no novo');
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'','o campo do escopo novo segue vazio');

 /* ---- 9. Novo (fresh) começa vazio mesmo com espelho local ---- */
 await page.locator('#sidechat-prompt').fill('novo rascunho');
 await page.waitForTimeout(600); // espera fixa: debounce de 500 ms do rascunho — o espelho local precisa ter sido gravado
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#sidechat-new').click();
 await page.waitForFunction(()=>window.__sc.state().then(s=>s.draft===''&&s.messages.length===0));
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'','fresh não ressuscita o rascunho antigo do mesmo escopo');
 const freshOpens=await page.evaluate(()=>window.__sc.opens.filter(open=>open.fresh===true).length);
 assert.ok(freshOpens>=1,'o fresh foi pedido ao backend');
 /* E um reopen comum (hide/show) também não ressuscita. */
 await page.locator('#sidechat-close').click();
 await page.locator('#sidechat-toggle').click();
 await page.waitForFunction(()=>window.__sc.state().then(s=>s.draft===''&&s.messages.length===0));
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'','reabrir depois do fresh segue vazio');

 /* ---- 10. #686: troca de conversa no meio do envio não perde a pergunta ---- */
 /* 10a. A troca cai DURANTE o `attach.forSend()` (caderno sem miniatura cheia:
    a montagem aguarda o IPC real `readNotebookPage`). O envio desiste antes de
    empurrar a bolha e antes de chamar o prompt para o id antigo; a pergunta
    continua no rascunho do escopo de origem e reaparece ao voltar para ele. */
 const originSessionA=await page.evaluate(async()=>{const state=await import('./src/state.mjs');return state.S.currentSession;});
 const originKeyA='mesa.sidechat.draft.Test.'+encodeURIComponent(originSessionA);
 const addedNotebook=await page.evaluate(async()=>{
  const loader=await import('./src/sidechat/sidechat-loader.mjs');
  return loader.attachSidechatNotebook({caminho:'/caderno-que-nao-existe.xopp',pagina:1,nome:'Caderno do teste'});
 });
 assert.equal(addedNotebook,true,'o cartão do caderno entrou na bandeja do lateral');
 await page.waitForSelector('#sidechat-attachments .notebook-card',{timeout:10000});
 await page.locator('#sidechat-prompt').fill('PERGUNTA-QUE-SOME');
 const promptsBeforeA=await page.evaluate(()=>window.__sc.prompts.length);
 const originIdA=await page.evaluate(()=>window.__sc.id);
 assert.equal(await page.evaluate(()=>document.querySelector('#sidechat-send').disabled),false,'o Enviar está habilitado antes do clique que abre o forSend');
 await page.evaluate(async()=>{
  const state=await import('./src/state.mjs');
  document.querySelector('#sidechat-send').click();
  state.S.currentSession='pi-quarta.jsonl';
  window.dispatchEvent(new Event('desk-conversation-changed'));
 });
 await page.waitForFunction(oldId=>window.__sc.state().then(s=>s.id&&s.id!==oldId),originIdA,{timeout:10000});
 await page.waitForTimeout(1000); // espera fixa: o IPC da página precisa voltar para o envio desistir ou atravessar
 fs.mkdirSync('/tmp/sidechat686-evidence',{recursive:true});
 await page.screenshot({path:'/tmp/sidechat686-evidence/antes.png'}); /* evidência visual da PR (#686): estado logo após a troca */
 const promptsAfterA=await page.evaluate(()=>window.__sc.prompts);
 assert.equal(promptsAfterA.length,promptsBeforeA,'nenhum prompt sai para o id antigo depois da troca durante o forSend (#686)');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg').count(),0,'nenhuma bolha nasce na conversa nova');
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'','o campo da conversa nova nasce vazio');
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),originKeyA),'PERGUNTA-QUE-SOME','a pergunta volta ao rascunho do escopo de origem');
 const newKeyA='mesa.sidechat.draft.Test.'+encodeURIComponent('pi-quarta.jsonl');
 assert.notEqual(await page.evaluate(key=>localStorage.getItem(key),newKeyA),'PERGUNTA-QUE-SOME','nada da pergunta é despejado no escopo novo');
 /* Se um prompt ficou pendente no bridge (comportamento antigo), liquida para a suíte seguir. */
 await page.evaluate(()=>{if(window.__sc.pending)window.__sc.resolve({sent:true,id:window.__sc.id,engine:'pi',streaming:false});});
 await page.waitForTimeout(200); // espera fixa: o desfecho tardio precisa assentar antes de voltar à origem
 await page.evaluate(async(session)=>{
  const state=await import('./src/state.mjs');
  state.S.currentSession=session;
  window.dispatchEvent(new Event('desk-conversation-changed'));
 },originSessionA);
 await page.waitForFunction(()=>window.__sc.state().then(s=>!!s.id),undefined,{timeout:10000});
 await page.waitForTimeout(300); // espera fixa: a abertura da origem restaura o rascunho guardado
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'PERGUNTA-QUE-SOME','ao voltar à origem, a pergunta está de volta no campo como rascunho (#686)');
 await page.screenshot({path:'/tmp/sidechat686-evidence/depois.png'}); /* evidência visual da PR (#686): pergunta recuperada na origem */
 await page.locator('#sidechat-prompt').fill('');

 /* 10b. A troca cai DURANTE o aceite (bolha já no ar, campo já limpo): a recusa
    tardia devolve o texto bruto ao rascunho da ORIGEM, com o aviso existente —
    nunca ao campo da conversa nova. */
 const originSessionB=await page.evaluate(async()=>{const state=await import('./src/state.mjs');return state.S.currentSession;});
 const originKeyB='mesa.sidechat.draft.Test.'+encodeURIComponent(originSessionB);
 await page.locator('#sidechat-prompt').fill('PERGUNTA-RECUSADA-LONGE');
 await page.locator('#sidechat-send').click();
 await page.waitForFunction(()=>[...document.querySelectorAll('#sidechat-messages .sidechat-msg.user')].some(el=>el.textContent.includes('PERGUNTA-RECUSADA-LONGE')));
 const originIdB=await page.evaluate(()=>window.__sc.id);
 await page.evaluate(async()=>{
  const state=await import('./src/state.mjs');
  state.S.currentSession='pi-quinta.jsonl';
  window.dispatchEvent(new Event('desk-conversation-changed'));
 });
 await page.waitForFunction(oldId=>window.__sc.state().then(s=>s.id&&s.id!==oldId),originIdB,{timeout:10000});
 await page.evaluate(()=>window.__sc.resolve({sent:false,retryable:true,error:'recusado depois da troca'}));
 await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('recusado depois da troca'),undefined,{timeout:10000});
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),originKeyB),'PERGUNTA-RECUSADA-LONGE','a recusa tardia devolve o texto ao rascunho da origem (#686)');
 const newKeyB='mesa.sidechat.draft.Test.'+encodeURIComponent('pi-quinta.jsonl');
 assert.notEqual(await page.evaluate(key=>localStorage.getItem(key),newKeyB),'PERGUNTA-RECUSADA-LONGE','a recusa tardia não despeja o texto na conversa nova');
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'','o campo da conversa nova segue vazio depois da recusa tardia');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg').count(),0,'nenhuma bolha atravessa a troca');
 scoped=await page.evaluate(()=>window.__sc.state());
 assert.equal(scoped.messages.length,0,'o estado da conversa nova segue sem mensagens');

 /* ---- 11. Revisão da #693: interrompido ANTES do anexo volta como rascunho ---- */
 /* 11a. A troca cai com o envio em voo e o host devolve `uncertain` com
    `appended:false` (o suspend cortou antes de a fala entrar no descritor —
    o caminho do #685). Sem bolha na origem, a pergunta tem de voltar ao
    rascunho dela: ao retornar, o campo a mostra de novo. */
 const originSessionC=await page.evaluate(async()=>{const state=await import('./src/state.mjs');return state.S.currentSession;});
 const originKeyC='mesa.sidechat.draft.Test.'+encodeURIComponent(originSessionC);
 await page.locator('#sidechat-prompt').fill('PERGUNTA-SEM-ANEXO');
 await page.locator('#sidechat-send').click();
 await page.waitForFunction(()=>[...document.querySelectorAll('#sidechat-messages .sidechat-msg.user')].some(el=>el.textContent.includes('PERGUNTA-SEM-ANEXO')));
 const originIdC=await page.evaluate(()=>window.__sc.id);
 await page.evaluate(async()=>{
  const state=await import('./src/state.mjs');
  state.S.currentSession='pi-sexta.jsonl';
  window.dispatchEvent(new Event('desk-conversation-changed'));
 });
 await page.waitForFunction(oldId=>window.__sc.state().then(s=>s.id&&s.id!==oldId),originIdC,{timeout:10000});
 await page.evaluate(()=>window.__sc.resolve({sent:false,retryable:false,uncertain:true,appended:false,error:'interrompido antes do anexo'}));
 await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('interrompido antes do anexo'),undefined,{timeout:10000});
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),originKeyC),'PERGUNTA-SEM-ANEXO','não-anexado interrompido devolve o texto ao rascunho da origem (revisão #693)');
 const newKeyC='mesa.sidechat.draft.Test.'+encodeURIComponent('pi-sexta.jsonl');
 assert.notEqual(await page.evaluate(key=>localStorage.getItem(key),newKeyC),'PERGUNTA-SEM-ANEXO','nada é despejado na conversa nova');
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'','o campo da conversa nova segue vazio');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg').count(),0,'sem bolha na conversa nova');
 await page.evaluate(async(session)=>{
  const state=await import('./src/state.mjs');
  state.S.currentSession=session;
  window.dispatchEvent(new Event('desk-conversation-changed'));
 },originSessionC);
 await page.waitForFunction(oldId=>window.__sc.state().then(s=>s.id===oldId),originIdC,{timeout:10000});
 await page.waitForTimeout(300); // espera fixa: a abertura da origem restaura o rascunho guardado
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'PERGUNTA-SEM-ANEXO','ao voltar à origem, a pergunta não-anexada está de volta como rascunho');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg').count(),0,'e não virou bolha em lugar nenhum');
 scoped=await page.evaluate(()=>window.__sc.state());
 assert.equal(scoped.messages.length,0,'o histórico da origem segue sem a bolha que nunca foi anexada');
 await page.locator('#sidechat-prompt').fill('');

 /* 11b. Variante A→B→A: a troca vai e volta ANTES do desfecho. O `id` final é
    o mesmo da origem, mas o `sendGen` não — o envio está velho e o texto tem
    de voltar ao campo (sem marcar `uncertain`, sem bolha órfã). */
 const originSessionD=await page.evaluate(async()=>{const state=await import('./src/state.mjs');return state.S.currentSession;});
 await page.locator('#sidechat-prompt').fill('PERGUNTA-ABA');
 await page.locator('#sidechat-send').click();
 await page.waitForFunction(()=>[...document.querySelectorAll('#sidechat-messages .sidechat-msg.user')].some(el=>el.textContent.includes('PERGUNTA-ABA')));
 const originIdD=await page.evaluate(()=>window.__sc.id);
 await page.evaluate(async()=>{
  const state=await import('./src/state.mjs');
  state.S.currentSession='pi-setima.jsonl';
  window.dispatchEvent(new Event('desk-conversation-changed'));
 });
 await page.waitForFunction(oldId=>window.__sc.state().then(s=>s.id&&s.id!==oldId),originIdD,{timeout:10000});
 await page.evaluate(async(session)=>{
  const state=await import('./src/state.mjs');
  state.S.currentSession=session;
  window.dispatchEvent(new Event('desk-conversation-changed'));
 },originSessionD);
 await page.waitForFunction(oldId=>window.__sc.state().then(s=>s.id===oldId),originIdD,{timeout:10000});
 await page.evaluate(()=>window.__sc.resolve({sent:false,retryable:false,uncertain:true,appended:false,error:'interrompido antes do anexo'}));
 await page.waitForFunction(()=>window.__sc.state().then(s=>!s.sending),undefined,{timeout:10000});
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'PERGUNTA-ABA','no A→B→A o texto volta ao campo da origem, não some com a bolha órfã');
 scoped=await page.evaluate(()=>window.__sc.state());
 assert.equal(scoped.uncertain,false,'não-anexado não marca o estado incerto (nada foi entregue)');
 assert.equal(scoped.messages.length,0,'sem bolha órfã no estado readotado');
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg').count(),0,'sem bolha na tela');
 await page.locator('#sidechat-prompt').fill('');

 /* 11c. O caso oposto continua sem duplicar: `appended:true` mantém a bolha,
    marca `uncertain` e NÃO devolve o texto ao campo. */
 await page.locator('#sidechat-prompt').fill('PERGUNTA-ANEXADA');
 await page.locator('#sidechat-send').click();
 await page.waitForFunction(()=>[...document.querySelectorAll('#sidechat-messages .sidechat-msg.user')].some(el=>el.textContent.includes('PERGUNTA-ANEXADA')));
 await page.evaluate(()=>window.__sc.resolve({sent:false,retryable:false,uncertain:true,appended:true,error:'entrega incerta anexada'}));
 await page.waitForFunction(()=>window.__sc.state().then(s=>s.uncertain===true),undefined,{timeout:10000});
 assert.equal(await page.locator('#sidechat-messages .sidechat-msg.user').filter({hasText:'PERGUNTA-ANEXADA'}).count(),1,'anexado e incerto mantém a bolha uma única vez');
 assert.equal(await page.locator('#sidechat-prompt').inputValue(),'','anexado não volta como rascunho (não duplica)');

 assert.deepEqual(errors,[]);
 console.log('PASS: corridas do chat lateral (ACK tardio, duplo clique, recusa/incerteza, streaming, toolResult, escopo e fresh)');
});
