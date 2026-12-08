// #560: a mensagem e as ações do chat lateral são as MESMAS do chat principal
// (`core/talkview.bend`): bolha sem o rótulo "Você" visível, ações em ícone no
// `.message-actions`, Copiar sem borda/texto, e o rodapé sem a frase que o
// "Só aqui" já diz. Roda com `npm run ui -- sidechat`.
import assert from 'node:assert/strict';
import {withArtifacts,newRuntime,seedCourse,writeConfigJson,launchDesk,statusOnline,freezeMotion,resizeWindow} from './helpers.mjs';

const REPLY='A derivada mede a taxa de variação instantânea de uma função.';

await withArtifacts('lateral-componente',async ctx=>{
 const runtime=ctx.runtime=newRuntime('lateral-componente');
 const course=seedCourse(runtime,'Test');
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Cálculo I',path:course}],desk:{pinnedExtensions:false}});
 const app=ctx.app=await launchDesk({runtime,env:{FAKE_OPENCODE_REPLY:REPLY}});
 const page=await app.firstWindow();
 await statusOnline(page);
 await resizeWindow(app,page,1400,900);
 await freezeMotion(page);

 await page.locator('#prompt').fill('Explique derivadas, por favor');
 await page.locator('#prompt').press('Enter');
 await page.waitForFunction(()=>[...document.querySelectorAll('#messages .message.assistant .body')].some(el=>(el.textContent||'').includes('derivada')),undefined,{timeout:40000});
 await page.locator('#sidechat-toggle').click();
 await page.waitForFunction(()=>{const prompt=document.querySelector('#sidechat-prompt');return !!prompt&&!prompt.disabled;},undefined,{timeout:20000});
 await page.locator('#sidechat-prompt').fill('Explique derivadas, por favor');
 await page.locator('#sidechat-prompt').press('Enter');
 await page.waitForFunction(()=>[...document.querySelectorAll('#sidechat-messages .sidechat-msg.assistant .sidechat-body')].some(el=>(el.textContent||'').includes('derivada')),undefined,{timeout:40000});

 const facts=await page.evaluate(()=>{
  const mainUser=document.querySelector('#messages .message.user');
  const sideUser=document.querySelector('#sidechat-messages .message.user');
  const mainAnswer=document.querySelector('#messages .message.assistant');
  const sideAnswer=document.querySelector('#sidechat-messages .message.assistant');
  const styleOf=(el,props)=>Object.fromEntries(props.map(prop=>[prop,getComputedStyle(el)[prop]]));
  const probe=document.createElement('i');probe.style.background='var(--user)';document.querySelector('#sidechat').append(probe);
  const sideUserToken=getComputedStyle(probe).backgroundColor;probe.remove();
  const roleBox=sideUser?.querySelector(':scope > .role')?.getBoundingClientRect();
  const copy=sideUser?.querySelector(':scope > .message-actions .msg-copy');
  const mainCopy=mainUser?.querySelector(':scope > .message-actions .msg-copy');
  const answerCopy=sideAnswer?.querySelector(':scope > .message-actions .msg-copy');
  const answerToMain=sideAnswer?.querySelector(':scope > .message-actions .sidechat-to-main');
  return {
   mainUserClasses:[...mainUser.classList],
   sideUserClasses:[...sideUser.classList],
   mainAnswerClasses:[...mainAnswer.classList],
   sideAnswerClasses:[...sideAnswer.classList],
   mainStructure:[...mainUser.children].map(child=>({tag:child.tagName,classes:[...child.classList]})),
   sideStructure:[...sideUser.children].map(child=>({tag:child.tagName,classes:[...child.classList]})),
   mainBody:styleOf(mainUser.querySelector(':scope > .body'),['backgroundColor','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopLeftRadius']),
   sideBody:styleOf(sideUser.querySelector(':scope > .body'),['backgroundColor','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopLeftRadius']),
   sideUserToken,
   roleText:(sideUser.querySelector(':scope > .role')?.textContent||'').trim(),
   roleVisible:!!roleBox&&roleBox.width>1&&roleBox.height>1,
   copyClass:copy?.className||'',
   mainCopyClass:mainCopy?.className||'',
   copyText:(copy?.textContent||'').trim(),
   copyBorder:copy?getComputedStyle(copy).borderTopWidth:'',
   copyIcon:!!copy?.querySelector('svg.icon'),
   answerCopy:!!answerCopy,
   answerToMain:{label:answerToMain?.getAttribute('aria-label')||'',title:answerToMain?.getAttribute('title')||'',text:(answerToMain?.textContent||'').trim(),icon:!!answerToMain?.querySelector('svg.icon')},
   scopeText:(document.querySelector('#sidechat-scope-text')?.textContent||'').trim(),
   scopeNote:(document.querySelector('#sidechat-scope-note')?.textContent||'').trim(),
   refresh:(document.querySelector('#sidechat-refresh span')?.textContent||'').trim(),
   footer:(document.querySelector('#sidechat-composer')?.textContent||'').replace(/\s+/g,' ').trim(),
  };
 });

 assert.ok(facts.mainUserClasses.includes('message')&&facts.mainUserClasses.includes('user'),'o principal tem o cartão de referência');
 for(const name of facts.mainUserClasses)assert.ok(facts.sideUserClasses.includes(name),`a pergunta do lateral usa a classe "${name}" do principal (tem ${facts.sideUserClasses.join(' ')})`);
 for(const name of facts.mainAnswerClasses)assert.ok(facts.sideAnswerClasses.includes(name),`a resposta do lateral usa a classe "${name}" do principal (tem ${facts.sideAnswerClasses.join(' ')})`);
 assert.deepEqual(facts.sideStructure.map(item=>item.tag),facts.mainStructure.map(item=>item.tag),`a estrutura dos filhos é a do principal (${JSON.stringify(facts.sideStructure)})`);
 for(const [index,child] of facts.mainStructure.entries()){
  for(const name of child.classes)assert.ok(facts.sideStructure[index].classes.includes(name),`o filho ${child.tag} do lateral mantém a classe "${name}" (tem ${facts.sideStructure[index].classes.join(' ')})`);
 }
 const shape=body=>({paddingTop:body.paddingTop,paddingRight:body.paddingRight,paddingBottom:body.paddingBottom,paddingLeft:body.paddingLeft,borderTopLeftRadius:body.borderTopLeftRadius});
 assert.deepEqual(shape(facts.sideBody),shape(facts.mainBody),`o balão do aluno usa a forma do corpo do principal (${JSON.stringify(facts.sideBody)})`);
 assert.equal(facts.sideBody.backgroundColor,facts.sideUserToken,`o balão usa o --user do próprio painel (${facts.sideBody.backgroundColor} × ${facts.sideUserToken})`);
 assert.equal(facts.roleText,'Você','o rótulo do falante segue no DOM para o leitor de tela');
 assert.equal(facts.roleVisible,false,'o rótulo "Você" não aparece na tela, como no principal');
 assert.equal(facts.copyClass,facts.mainCopyClass,`o Copiar é o mesmo botão do principal ("${facts.copyClass}" × "${facts.mainCopyClass}")`);
 assert.equal(facts.copyText,'','o Copiar é só ícone, sem o texto "Copiar"');
 assert.equal(facts.copyBorder,'0px','o Copiar não tem borda de chip');
 assert.equal(facts.copyIcon,true,'o Copiar mantém o ícone');
 assert.equal(facts.answerCopy,true,'a resposta do lateral oferece Copiar no grupo de ações do principal');
 assert.equal(facts.answerToMain.text,'','Levar ao tutor também é só ícone');
 assert.equal(facts.answerToMain.icon,true,'Levar ao tutor mantém o ícone');
 assert.equal(facts.answerToMain.label,'Levar ao tutor','a ação só de ícone mantém o nome acessível');
 assert.equal(facts.answerToMain.title,'Põe esta resposta no rascunho do tutor, como citação, sem enviar','a ação só de ícone mantém a dica completa');
 assert.equal(facts.scopeText,'','sem material aberto, o rodapé não repete o que o cadeado já diz (ficou "'+facts.scopeText+'")');
 assert.equal(facts.scopeNote,'Só aqui','o cadeado "Só aqui" continua');
 assert.equal(facts.refresh,'Atualizar contexto','o "Atualizar contexto" continua');
 assert.equal(facts.footer.includes('Sem material aberto'),false,`o rodapé perdeu a frase redundante (ficou "${facts.footer}")`);

 await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__560Copied=text;}}});});
 const card=page.locator('#sidechat-messages .sidechat-msg.assistant').last();
 await card.hover();
 await card.locator('.message-actions .msg-copy').click();
 await page.waitForFunction(()=>/copiado/i.test(document.querySelector('#sidechat-messages .sidechat-msg.assistant .message-actions .msg-copy')?.getAttribute('aria-label')||''),undefined,{timeout:5000});
 const copied=await page.evaluate(()=>String(window.__560Copied||''));
 assert.match(copied,/derivada/i,'o Copiar do componente escreve a resposta no clipboard');

 console.log('PASS: chat lateral usa o mesmo cartão e as mesmas ações do principal (#560)');
});
