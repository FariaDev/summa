// node tests/tutor-header-ui.mjs — cabeçalho do tutor (ticket #13): uma linha com
// título da sessão, chat lateral, sessão nova e mais opções; testado na janela.
// Cobre cada critério de aceitação e grava capturas (claro/escuro, 1440×900 e
// 900×650, com a lista, o menu de sessão nova e Mais opções abertos).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
 withArtifacts,newRuntime,seedCourse,seedNativeSession,writeConfigJson,writeDeskJson,launchDesk,statusOnline,tinyPdf,PLOT_PNG,
 reviewShot,screenshotDirectory,setTheme,freezeMotion,toastWait,sendEnabled,
 sessionTitle,currentSession,currentEngine,openSessionList,closeSessionList,sessionRows,openSessionById,
 openSessionLibrary,openNewSessionMenu,newSession,openTutorMore,tutorMore,visibleChars,resizeWindow,DESK
} from './helpers.mjs';
import {layoutStable,nextFrames,pollUntil} from './waits.mjs';

const out=screenshotDirectory('tutor-header');
const CLAUDE_FIXTURE=path.join(DESK,'tests','fixtures','claude-sdk-fake.mjs');

/* Claude pronto, como no switch-engine-ui: sem o SDK simulado o Claude fica
   visível mas não pronto, e a passagem com contexto (#87) recusa o destino. */
function claudeTrap(runtime){
 const file=path.join(runtime,'claude-fake.sh');
 fs.writeFileSync(file,['#!/bin/sh',
  'case "$1" in',
  '  --version) echo "2.1.296 (Claude Code)";;',
  '  auth) echo \'{"loggedIn":true,"authMethod":"oauth","apiProvider":"firstParty"}\';;',
  '  *) exit 1;;',
  'esac',''].join('\n'));
 fs.chmodSync(file,0o755);
 return file;
}
const size=(app,page,width,height)=>resizeWindow(app,page,width,height);
const rect=(page,selector)=>page.evaluate(sel=>{const el=document.querySelector(sel);if(!el)return null;const b=el.getBoundingClientRect();return {top:b.top,bottom:b.bottom,left:b.left,right:b.right,width:b.width,height:b.height};},selector);
const inside=(box,width,height,note)=>{
 assert.ok(box,`${note}: medido`);
 assert.ok(box.left>=-0.5&&box.top>=-0.5&&box.right<=width+0.5&&box.bottom<=height+0.5,`${note}: dentro da janela ${width}×${height} (${JSON.stringify(box)})`);
};

await withArtifacts('conversas-troca-materia',async ctx=>{
 const runtime=ctx.runtime=newRuntime('conversas-troca-materia');
 const courses=[['calc','Cálculo','Limites fundamentais'],['geo','Geometria','Ângulos de um triângulo']].map(([id,name,preview])=>{
  const coursePath=seedCourse(runtime,id);
  const started=Date.now()-86400000;
  const session=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:preview}]}],{courseId:id,started,preview});
  return {id,name,path:coursePath,session,started};
 });
 const [calc,geo]=courses;
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:courses.map(({id,name,path})=>({id,name,path}))});
 writeDeskJson(runtime,{courseId:calc.id,session:calc.session,courseStates:Object.fromEntries(courses.map(({id,session,started})=>[id,{session,sessions:[{path:session,started}]}]))});
 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 await size(app,page,1440,900);
 await statusOnline(page);
 await freezeMotion(page);
 await app.evaluate(({ipcMain})=>{
  const channel='conversation-list';
  const read=ipcMain._invokeHandlers.get(channel);
  ipcMain.removeHandler(channel);
  ipcMain.handle(channel,async (...args)=>{
   const rows=await read(...args);
   if(!globalThis.releaseConversationList&&!globalThis.conversationListReleased){
    await new Promise(resolve=>{globalThis.releaseConversationList=resolve;});
   }
   return rows;
  });
 });
 await page.locator('#session-title').click();
 await pollUntil(()=>app.evaluate(()=>typeof globalThis.releaseConversationList==='function'),Boolean,
  {timeout:15000,what:'a resposta da lista de Cálculo ficar retida'});
 await page.locator('#course-tabs button[data-id="geo"]').click();
 await page.waitForFunction(async session=>{
  const {S}=await import('./src/state.mjs');
  return S.currentCourseId==='geo'&&S.currentSession===session&&S.connected&&!S.switching&&!S.connecting;
 },geo.session,{timeout:30000});
 await app.evaluate(()=>{
  globalThis.conversationListReleased=true;
  globalThis.releaseConversationList();
 });
 await page.locator('#conversations-pop').waitFor({state:'visible'});
 const shots=screenshotDirectory('conversas-troca-materia');
 await reviewShot(page,shots,'conversas.png');
 if(process.env.MESA_REVIEW_SHOTS)console.log('captura:',shots);
 const rows=page.locator('#conv-list .conv-row');
 assert.deepEqual(await rows.evaluateAll(items=>items.map(item=>item.dataset.id)),[geo.session],
  'a lista aberta após a troca só oferece conversas da matéria atual');
 assert.equal(await rows.first().evaluate(item=>item.classList.contains('current')),true);
});

await withArtifacts('tutor-header',async ctx=>{
 const runtime=ctx.runtime=newRuntime('tutorhead');
 const course=seedCourse(runtime,'calc');
 const pdf=path.join(course,'Limites.pdf');fs.writeFileSync(pdf,tinyPdf('Limites e derivadas'));
 const older=Date.now()-3*86400000,recent=Date.now()-86400000;
 const sessionA=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:'Quero estudar limites fundamentais e as suas propriedades algébricas com calma'}]}],{courseId:'calc',started:older,preview:'Quero estudar limites fundamentais e as suas propriedades algébricas com calma'});
 const sessionB=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:'Uma dúvida sobre derivadas'}]}],{courseId:'calc',started:recent,preview:'Uma dúvida sobre derivadas',model:'opencode/gpt-5.5'});
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}]});
 writeDeskJson(runtime,{courseId:'calc',session:sessionA,courseStates:{calc:{session:sessionA,sessions:[{path:sessionA,started:older},{path:sessionB,started:recent}],pdfs:[{path:pdf,page:1}],study:{title:'Limites',xopp:''}}}});
 // O fake do OpenCode segura o turno por pouco tempo no modo fila.
 const app=ctx.app=await launchDesk({runtime,env:{FAKE_OPENCODE_QUEUE_LOG:path.join(runtime,'queue.log'),FAKE_OPENCODE_QUEUE_HOLD_MS:'150',
  LEARNING_DESK_CLAUDE:claudeTrap(runtime),LEARNING_DESK_CLAUDE_SDK_FACTORY:CLAUDE_FIXTURE}});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await size(app,page,1440,900);
 await statusOnline(page);
 await freezeMotion(page);

 /* ---------- uma linha, título da sessão, nada de seletores fixos ---------- */
 for(const gone of ['#session-select','#new-session-engine','#pi-label','#conversations-toggle','.chat-head #export-chat','.chat-head #chat-collapse','.chat-head h2']){
  assert.equal(await page.locator(gone).count(),0,`${gone} saiu do cabeçalho`);
 }
 const bar=Number.parseFloat(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bar')));
 assert.equal(bar,40,'a barra do painel é o token --bar de 40px');
 const head=await rect(page,'.chat-head');
 /* Título e botões numa linha da altura de --bar, como as barras dos leitores;
    com a linha de contexto dentro, o cabeçalho tinha 57px e a borda de baixo
    ficava 17px abaixo da do Enunciado. */
 assert.ok(Math.abs(head.height-bar)<=1,`o cabeçalho tem a altura das barras (altura ${head.height})`);
 const readerBar=await rect(page,'.pdf-panel>.pdf-title');
 assert.ok(Math.abs(head.bottom-readerBar.bottom)<=0.5,`a borda do tutor alinha com a do leitor (${head.bottom} × ${readerBar.bottom})`);
 const parts={};
 for(const id of ['#session-title','#sidechat-toggle','#new-session','#chat-more'])parts[id]=await rect(page,id);
 /* #42: o indicador de modelo saiu do cabeçalho (mora na fileira da caixa de mensagem). */
 assert.equal(await page.locator('.chat-head #model-indicator').count(),0,'o indicador de modelo não está no cabeçalho');
 assert.equal(await page.locator('#composer-foot > #model-indicator').count(),1,'o indicador mora embaixo da caixa, na linha do Vai junto (Campo)');
 assert.ok(parts['#session-title'].left<parts['#sidechat-toggle'].left&&parts['#sidechat-toggle'].left<parts['#new-session'].left&&parts['#new-session'].left<parts['#chat-more'].left,'título, chat lateral, sessão nova e mais opções, da esquerda para a direita');
 const contextBox=await rect(page,'#context-line');
 for(const [id,box] of Object.entries(parts))assert.ok(box.top>=head.top-0.5&&box.bottom<=head.bottom+0.5,`${id} fica dentro do cabeçalho`);
 inside(contextBox,1440,900,'o Vai junto cabe na janela');
 const actionsBox=await rect(page,'.chat-head-actions');
 const titleCenter=(parts['#session-title'].top+parts['#session-title'].bottom)/2;
 const actionsCenter=(actionsBox.top+actionsBox.bottom)/2;
 assert.ok(Math.abs(titleCenter-actionsCenter)<=2,`os botões centram no título (${actionsCenter} × ${titleCenter})`);
 /* Mesa afinada: o Vai junto mora logo abaixo da caixa de mensagem, na borda
    dela, com o rótulo, o resumo e "Editar". */
 const boxBox=await rect(page,'#composer-box');
 assert.ok(contextBox.top>=boxBox.bottom-0.5&&contextBox.top-boxBox.bottom<=8,`o Vai junto fica logo abaixo da caixa (${contextBox.top} × ${boxBox.bottom})`);
 assert.ok(Math.abs(contextBox.left-boxBox.left)<=1,`o Vai junto começa na borda da caixa (${contextBox.left} × ${boxBox.left})`);
 assert.deepEqual(await page.locator('#context-line > span').evaluateAll(list=>list.map(el=>el.className||el.id)),['goes-line-lead','context-summary','goes-line-edit'],'rótulo, resumo e Editar, nessa ordem');
 assert.equal((await page.locator('#context-line .goes-line-lead').textContent()).trim(),'Vai junto');
 assert.equal((await page.locator('#context-line .goes-line-edit').textContent()).trim(),'Editar');
 const lineLook=await page.locator('#context-line').evaluate(el=>{const cs=getComputedStyle(el);const probe=document.createElement('span');probe.style.color='var(--muted)';el.parentElement.append(probe);const muted=getComputedStyle(probe).color;probe.remove();return {size:cs.fontSize,color:cs.color,muted,decoration:cs.textDecorationLine};});
 assert.equal(lineLook.size,'12px','a linha usa o degrau pequeno (--fs-sm)');
 assert.equal(lineLook.color,lineLook.muted,'a linha usa --muted');
 assert.equal(lineLook.decoration,'none','a linha não tem sublinhado em repouso');
 assert.match(await sessionTitle(page),/limites fundamentais/i,'o título é o da sessão atual');
 assert.doesNotMatch(await sessionTitle(page),/Claude Code|Pi|OpenCode/,'o título não leva o nome do motor');
 assert.equal(await currentSession(page),sessionA,'o título guarda a sessão aberta');
 /* O cabeçalho mostra o começo do título, nunca a data (#23): a data fica na lista. */
 const DATE=/\d{2}\/\d{2},\s\d{2}:\d{2}/;
 assert.doesNotMatch(await sessionTitle(page),DATE,'o título do cabeçalho não leva a data');
 assert.match(await sessionTitle(page),/^Quero estudar limites/,'o título começa pelo assunto da sessão');
 assert.ok(await visibleChars(page,'#session-title .session-title-text')>=12,'o cabeçalho mostra o começo do título, não só reticências');
 assert.equal(await page.locator('#study-pop #end-day').count(),0,'Encerrar por hoje saiu do menu Estudar');

 /* r2: a segunda linha do cabeçalho diz só o que vai com a mensagem (o PDF e a
    página, mais a questão ativa). Matéria e "N referências" saíram. */
 const contextLine=page.locator('#context-line');
 assert.equal(await contextLine.isVisible(),true,'a linha de contexto aparece quando há PDF');
 const contextText=(await page.locator('#context-summary').textContent()).trim();
 assert.match(contextText,/Limites\.pdf, p\. 1/,'a linha mostra o PDF e a página');
 assert.doesNotMatch(contextText,/Cálculo|referência/,'a matéria e a contagem de referências saíram da linha');
 assert.equal(await contextLine.getAttribute('aria-controls'),'context-dock','a linha aponta para o painel Contexto');
 assert.equal(await contextLine.getAttribute('aria-expanded'),'false','a linha nasce fechada');
 /* Clicar no Vai junto abre o painel no fluxo, sob o cabeçalho, sem sombra nem cantos. */
 await contextLine.click();
 await page.waitForSelector('#context-dock:not([hidden])');
 assert.equal(await contextLine.getAttribute('aria-expanded'),'true','a linha marca o painel aberto');
 assert.equal(await contextLine.evaluate(el=>getComputedStyle(el).textDecorationLine),'none','a linha não fica sublinhada com o painel aberto (nem sob o cursor)');
 const dockBox=await rect(page,'#context-dock'),headBox=await rect(page,'.chat-head'),columnBox=await rect(page,'#chat');
 assert.ok(dockBox.top>=headBox.bottom-1,`o painel encaixa sob o cabeçalho (${dockBox.top} × ${headBox.bottom})`);
 assert.ok(Math.abs(dockBox.width-columnBox.width)<=1,`o painel tem a largura da coluna (${dockBox.width} × ${columnBox.width})`);
 const dockSkin=await page.locator('#context-dock').evaluate(el=>{const cs=getComputedStyle(el);return {shadow:cs.boxShadow,radius:cs.borderTopLeftRadius,borderBottom:cs.borderBottomWidth};});
 assert.equal(dockSkin.shadow,'none','o painel encaixado não tem sombra');
 assert.equal(dockSkin.radius,'0px','o painel encaixado não tem cantos');
 assert.equal(dockSkin.borderBottom,'1px','só o fio de baixo separa o painel');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.querySelector('#context-dock').hidden);
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'context-line','Esc fecha o painel e devolve o foco à linha');

 /* ---------- mensagens da coluna (#27 B2) ---------- */
 const bubble=await page.evaluate(()=>{
  const body=document.querySelector('#messages .message.user .body');
  if(!body)return null;
  const cs=getComputedStyle(body),column=document.querySelector('#messages').getBoundingClientRect(),box=body.getBoundingClientRect();
  const role=body.closest('.message').querySelector('.role');
  const rb=role?role.getBoundingClientRect():null;
  return {size:cs.fontSize,line:cs.lineHeight,radius:cs.borderRadius,widthShare:box.width/column.width,rightGap:column.right-box.right,
   role:role?{text:role.textContent.trim(),w:rb.width,h:rb.height}:null};
 });
 assert.ok(bubble,'há uma mensagem do usuário para medir');
 assert.equal(bubble.size,'15px','o balão do usuário é 15px como a resposta');
 assert.equal(Number.parseFloat(bubble.line),24,'com altura de linha 1.6 (24px)');
 assert.equal(bubble.radius,'4px','o balão usa o raio de mensagem (4px)');
 assert.ok(bubble.widthShare<=0.851,`o balão ocupa no máximo 85% da coluna (${bubble.widthShare})`);
 assert.ok(bubble.rightGap<=24,`o balão fica à direita (${bubble.rightGap}px da borda)`);
 assert.ok(bubble.role&&bubble.role.text.length>0&&bubble.role.w<=1&&bubble.role.h<=1,`o rótulo de quem fala não aparece, mas segue no DOM (${JSON.stringify(bubble.role)})`);
 const reply=await page.evaluate(()=>{const el=document.querySelector('#messages .message:not(.user) .body, #messages .message:not(.user)');if(!el)return null;const cs=getComputedStyle(el);return {size:cs.fontSize,line:cs.lineHeight};});
 if(reply){assert.equal(reply.size,'15px','a resposta do tutor é 15px');assert.equal(Number.parseFloat(reply.line),24,'com altura de linha 1.6 (24px)');}

 /* ---------- lista de sessões; troca mantém rascunho e anexos ---------- */
 await page.locator('#prompt').fill('rascunho da sessão A');
 await page.locator('#attach-input').setInputFiles({name:'plot.png',mimeType:'image/png',buffer:Buffer.from(PLOT_PNG,'base64')});
 await page.waitForSelector('#attachments:not([hidden]) .attachment');
 const rows=await sessionRows(page);
 assert.deepEqual(rows.map(row=>row.id).sort(),[sessionA,sessionB].sort(),'a lista traz as sessões da matéria');
 assert.equal(rows.filter(row=>row.current).length,1,'uma sessão marcada como atual');
 assert.equal(rows.find(row=>row.current).id,sessionA);
 assert.ok(rows.every(row=>!/Claude Code/.test(row.title)&&!/\bPi\b/.test(row.meta)),'a lista não mostra Pi nem prefixo de motor nas sessões do motor padrão');
 /* Data e título não se repetem em linhas diferentes (#23): a data só na linha de
    meta, o título sem data, e a prévia só quando acrescenta algo. */
 for(const row of rows){
  /* #27 item 6: sem assunto, o nome é "Sessão de <data>" (duas sessões sem assunto
     não podem ser ambas "Sessão"); a data então fica no título e sai da meta. */
  const dated=/^Sessão de /.test(row.title);
  if(dated){
   assert.match(row.title,DATE,`a sessão sem assunto leva a data no nome (${row.title})`);
   assert.doesNotMatch(row.meta,DATE,'a data aparece uma vez, no nome');
  }else{
   assert.doesNotMatch(row.title,DATE,`o título da linha não repete a data (${row.title})`);
   assert.match(row.meta,DATE,'a data aparece uma vez, na linha de meta');
  }
  assert.ok(!row.preview||!row.preview.startsWith(row.title.replace(/…$/,'')),`a prévia não repete o título (${row.title} × ${row.preview})`);
 }
 /* Rodada 4: a linha diz o modelo escolhido naquela sessão, pelo nome do
    catálogo; sem escolha (automático), nada. */
 assert.match(rows.find(row=>row.id===sessionB).meta,/ · GPT 5\.5$/,'a sessão com modelo escolhido mostra o nome dele');
 assert.doesNotMatch(rows.find(row=>row.id===sessionA).meta,/GPT|Pickle|DeepSeek/,'sem escolha, nenhum modelo');
 await reviewShot(page,out,'lista-aberta-1440.png');
 await openSessionById(page,sessionB);
 await page.waitForFunction(id=>document.querySelector('#session-title').dataset.session===id,sessionB,{timeout:30000});
 await statusOnline(page);
 assert.match(await sessionTitle(page),/derivadas/i,'o título acompanha a sessão aberta');
 assert.equal(await page.locator('#conversations-pop').isHidden(),true,'escolher uma sessão fecha a lista');
 assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'','a outra sessão não herda o rascunho');
 await page.locator('#prompt').fill('rascunho da sessão B');
 await openSessionById(page,sessionA);
 await page.waitForFunction(id=>document.querySelector('#session-title').dataset.session===id,sessionA,{timeout:30000});
 await statusOnline(page);
 assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'rascunho da sessão A','o rascunho volta com a sessão');
 assert.equal(await page.locator('#attachments .attachment').count(),1,'o anexo volta com a sessão');

 /* ---------- a biblioteca de sessões continua alcançável ---------- */
 await openSessionLibrary(page);
 await page.waitForSelector('#chat-library-dialog[open]');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#chat-library-dialog').open);

  /* ---------- sessão nova: motores prontos, atual primeiro (#87); Esc fecha só o menu ---------- */
  await openNewSessionMenu(page);
  assert.deepEqual(await page.locator('#new-session-pop button').allTextContents().then(list=>list.map(text=>text.trim())),['OpenCode (atual)','Claude (experimental)']);
  assert.equal((await page.locator('#new-session-pop .conv-head strong').textContent()).trim(),'Nova sessão','o menu aberto mostra que nasce uma sessão nova');
  assert.equal(await page.locator('#new-session-pop .conv-head').getAttribute('aria-hidden'),'true','o cabeçalho repete o nome do grupo, então é decorativo');
  assert.equal(await page.locator('#new-session-pop').getAttribute('aria-label'),'Nova sessão','o menu diz que nasce uma sessão nova');
 assert.equal(await page.locator('#new-session').getAttribute('aria-expanded'),'true');
 const newSessionItemSize=await page.locator('#new-session-pop button[role="menuitem"]').first().evaluate(el=>getComputedStyle(el).fontSize);
 await reviewShot(page,out,'sessao-nova-1440.png');
 await page.keyboard.press('Escape');
 await page.locator('#new-session-pop').waitFor({state:'hidden'});
 assert.equal(await page.locator('#new-session').getAttribute('aria-expanded'),'false');
 const before=await currentSession(page);
 await newSession(page);
 await page.waitForFunction(id=>document.querySelector('#session-title').dataset.session!==id,before,{timeout:30000});
 await statusOnline(page,{timeout:60000});
 assert.equal(await currentEngine(page),'opencode','a sessão nova nasce no motor padrão');
 assert.equal((await sessionRows(page)).length,3,'a sessão nova entra na lista');
 await closeSessionList(page);
 assert.equal(await page.locator('#composer-field').evaluate(el=>el.value),'','a sessão nova começa sem rascunho');

 /* ---------- Mais opções ---------- */
 await openTutorMore(page);
 const labels=await page.locator('#chat-more-pop > *').evaluateAll(list=>list.map(el=>el.id||el.className));
 assert.deepEqual(labels,['more-context','menu-sep','chat-full','chat-mini-menu','end-day','export-chat','chat-collapse'],'itens de Mais opções, na ordem, com o fio (tela inteira e Modo mini logo depois do fio desde a rodada 4)');
 assert.equal(await page.locator('#more-context').getAttribute('aria-haspopup'),null,'a sanfona de Contexto saiu');
 const moreItemLook=await page.locator('#more-context').evaluate(el=>({size:getComputedStyle(el).fontSize,icon:el.querySelector('svg')?.innerHTML||''}));
 assert.equal(moreItemLook.size,newSessionItemSize,'Mais opções usa o mesmo corpo do menu de sessão nova');
 assert.match(moreItemLook.icon,/m12 3 9 5/i,'o Contexto usa o ícone de camadas');
 const headBottom=(await rect(page,'#chat .chat-head')).bottom;
 assert.ok((await rect(page,'#chat-more-pop')).top>=headBottom-0.5,'Mais opções nasce abaixo do cabeçalho, sem cobrir a linha de contexto');
 await reviewShot(page,out,'mais-opcoes-1440.png');
 await page.keyboard.press('Escape');
 await page.locator('#chat-more-pop').waitFor({state:'hidden'});

 // exportar
 await tutorMore(page,'#export-chat').click();
 await toastWait(page,'exportada',{timeout:15000});
 assert.equal(await page.locator('#chat-more-pop').isHidden(),true,'escolher uma ação fecha o menu');
 assert.equal(fs.readdirSync(path.join(runtime,'Summa')).filter(name=>name.endsWith('.md')).length,1,'a sessão foi exportada em Markdown');

 // Encerrar por hoje
 await tutorMore(page,'#end-day').click();
 await page.waitForSelector('#end-day-dialog[open]');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#end-day-dialog').open);

 // Contexto: o item do menu abre o painel encaixado (o menu fecha)
 await page.evaluate(async()=>{const state=await import('./src/state.mjs');await state.refreshMeter();});
 await openTutorMore(page);
 await page.locator('#more-context').click();
 await page.waitForSelector('#context-dock:not([hidden])');
 assert.equal(await page.locator('#chat-more-pop').isHidden(),true,'escolher Contexto fecha o menu');
 assert.equal(await page.locator('#context-dock #ctx-meter').count(),1,'o medidor vivo mora no pé do painel Contexto');
 assert.equal(await page.locator('#context-summarize').isVisible(),true,'o Resumir agora continua disponível no pé do painel');
 assert.equal(await page.locator('#context-dock #exercise-title').isVisible(),true,'a questão ativa está no painel');
 assert.equal(await page.locator('#context-dock #pick-xopp').isVisible(),true,'o rascunho .xopp está no painel');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.querySelector('#context-dock').hidden);

 // recolher e reabrir: item, botão de restaurar e atalho
 await tutorMore(page,'#chat-collapse').click();
 await page.waitForFunction(()=>document.body.classList.contains('chat-collapsed'));
 await page.locator('#chat-restore').click();
 await page.waitForFunction(()=>!document.body.classList.contains('chat-collapsed'));
 await page.waitForTimeout(250);// espera fixa: o atalho tem trava de 150 ms contra repique
 await openTutorMore(page); // menu aberto + atalho: o menu não pode ficar órfão no tutor recolhido
 await page.keyboard.press('ControlOrMeta+\\');
 await page.waitForFunction(()=>document.body.classList.contains('chat-collapsed'));
 assert.equal(await page.locator('#chat-more-pop').isHidden(),true,'recolher pelo atalho fecha o menu aberto');
 await page.waitForTimeout(250);// espera fixa: o atalho tem trava de 150 ms contra repique
 await page.keyboard.press('ControlOrMeta+\\');
 await page.waitForFunction(()=>!document.body.classList.contains('chat-collapsed'));
 await openTutorMore(page);
 assert.equal(await page.locator('#chat-collapse').getAttribute('title'),process.platform==='darwin'?'Recolher o tutor (⌘\\)':'Recolher o tutor (Ctrl+\\)','o item volta a oferecer recolher');
 await page.keyboard.press('Escape');

 /* ---------- chat lateral: o mesmo estado nos dois cabeçalhos ---------- */
 const toggle=page.locator('#sidechat-toggle');
 assert.equal(await toggle.getAttribute('aria-pressed'),'false');
 await toggle.click();
 await page.waitForSelector('#sidechat:not([hidden])');
 assert.equal(await toggle.getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#sidechat').isVisible(),true,'o chat lateral abre ao lado do leitor');
 await toggle.click();
 await page.waitForFunction(()=>document.querySelector('#sidechat-toggle').getAttribute('aria-pressed')==='false');
 assert.equal(await page.locator('#sidechat').isHidden(),true);
 await toggle.click();
 await page.waitForFunction(()=>document.querySelector('#sidechat-toggle').getAttribute('aria-pressed')==='true');
 await page.locator('#sidechat-close').click();
 await page.waitForFunction(()=>document.querySelector('#sidechat-toggle').getAttribute('aria-pressed')==='false');

 /* ---------- Claude (experimental) no menu ---------- */
 const piSession=await currentSession(page);
 await newSession(page,{claude:true});
 await page.waitForFunction(id=>document.querySelector('#session-title').dataset.session!==id&&document.querySelector('#session-title').dataset.engine==='claude',piSession,{timeout:30000}).catch(async error=>{
  console.log('DIAG',JSON.stringify(await page.evaluate(()=>({title:{...document.querySelector('#session-title').dataset},toast:document.querySelector('#toast')?.textContent,status:document.querySelector('#status-dot').className,activity:document.querySelector('#activity')?.textContent,newDisabled:document.querySelector('#new-session').disabled,pop:document.querySelector('#new-session-pop').hidden}))));
  throw error;
 });
 assert.doesNotMatch(await sessionTitle(page),/^Claude( Code)? ·/,'o título não repete o prefixo do motor');
 const claudeRows=await sessionRows(page);
 const claudeRow=claudeRows.find(row=>row.current);
 assert.match(claudeRow.meta,/Claude \(experimental\)/,'a lista diz o motor só da sessão Claude Code');
 assert.equal(claudeRows.filter(row=>/Claude \(experimental\)/.test(row.meta)).length,1);
 await closeSessionList(page);
 /* A sessão nova vazia não deixa arquivo ao sair (nada a guardar): volta-se à A. */
 await openSessionById(page,sessionA);
 await page.waitForFunction(id=>document.querySelector('#session-title').dataset.session===id,sessionA,{timeout:30000});
 await statusOnline(page,{timeout:60000});
 assert.equal(await currentEngine(page),'opencode','a sessão atual nunca trocou de motor');

 /* ---------- janela baixa: nada estoura e o cabeçalho fica à vista ---------- */
 for(const text of ['primeira pergunta','segunda pergunta','terceira pergunta','quarta pergunta']){
  await page.locator('#prompt').fill(text);
  await sendEnabled(page);
  await page.locator('#send').click();
  await page.waitForFunction(count=>document.querySelectorAll('#messages .message.assistant').length>=count,['primeira pergunta','segunda pergunta','terceira pergunta','quarta pergunta'].indexOf(text)+1,{timeout:30000});
  await sendEnabled(page,{timeout:30000});
 }
 for(const [theme,width,height] of [['light',1440,900],['dark',1440,900],['light',900,650],['dark',900,650]]){
  await setTheme(page,theme);
  await size(app,page,width,height);
  await layoutStable(page,'.chat-head');
  const tag=`${theme}-${width}x${height}`;
  const viewport=await page.evaluate(()=>({w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight}));
  assert.ok(viewport.sw<=viewport.w+1,`${tag}: sem rolagem horizontal da página`);
  /* O painel Ajustes não ocupa mais a coluna: modelo e esforço moram no indicador
     da caixa de mensagem (tickets #14 e #42) e um ponto só aparece nele. */
  assert.equal(await page.locator('#pi-settings-panel, #settings-toggle, .side-foot').count(),0,`${tag}: nada de painel Ajustes nem rodapé de estado na coluna`);
  assert.equal(await page.locator('#status-dot').count(),1,`${tag}: um ponto só`);
  /* Ligado, o logo do modelo fica no lugar do ponto (2026-10-21). */
  assert.equal(await page.locator('#model-indicator #status-dot, #model-indicator[data-logo] .mi-logo').evaluateAll(list=>list.some(el=>el.getBoundingClientRect().width>0)),true,`${tag}: o ponto ou o logo do modelo segue à vista, no indicador`);
  assert.equal(await page.locator('#model-indicator').isVisible(),true,`${tag}: o indicador de modelo está na caixa de mensagem`);
  inside(await rect(page,'#model-indicator'),viewport.w,viewport.h,`${tag} indicador`);
  await page.evaluate(()=>{const chat=document.querySelector('#chat');chat.scrollTop=chat.scrollHeight;document.querySelector('#messages').scrollTop=document.querySelector('#messages').scrollHeight;});
  await nextFrames(page,3);
  const headBox=await rect(page,'.chat-head'),chatBox=await rect(page,'#chat');
  assert.ok(headBox.top>=chatBox.top-0.5&&headBox.top<=chatBox.top+1,`${tag}: o cabeçalho fica no topo da coluna mesmo rolada (${headBox.top} × ${chatBox.top})`);
  assert.ok(headBox.height<=bar+24,`${tag}: o cabeçalho continua com duas linhas`);
  for(const id of ['#session-title','#sidechat-toggle','#new-session','#chat-more'])inside(await rect(page,id),viewport.w,viewport.h,`${tag} ${id}`);
  const headOverflow=await page.evaluate(()=>{const el=document.querySelector('.chat-head');return el.scrollWidth-el.clientWidth;});
  assert.ok(headOverflow<=1,`${tag}: nada vaza do cabeçalho`);

  assert.doesNotMatch(await sessionTitle(page),DATE,`${tag}: o título não começa pela data`);
  assert.ok(await visibleChars(page,'#session-title .session-title-text')>=12,`${tag}: o cabeçalho mostra o começo do título (${await visibleChars(page,'#session-title .session-title-text')} caracteres)`);
  await openSessionList(page);
  inside(await rect(page,'#conversations-pop'),viewport.w,viewport.h,`${tag} lista de sessões`);
  {
   const pop=await rect(page,'#conversations-pop'),link=await rect(page,'#conv-library');
   assert.ok(link.top>=pop.top-0.5&&link.bottom<=pop.bottom+0.5,`${tag}: o link do pé da lista fica dentro da lista, sem rolar para achar`);
   const cut=await page.evaluate(()=>{const el=document.querySelector('#conv-library');return el.scrollWidth-el.clientWidth;});
   assert.ok(cut<=0,`${tag}: o link "Organizar sessões…" aparece inteiro`);
  }
  await reviewShot(page,out,`${tag}-lista.png`);
  await closeSessionList(page);
  await openNewSessionMenu(page);
  inside(await rect(page,'#new-session-pop'),viewport.w,viewport.h,`${tag} menu de sessão nova`);
  await reviewShot(page,out,`${tag}-sessao-nova.png`);
  await page.keyboard.press('Escape');
  await openTutorMore(page);
  inside(await rect(page,'#chat-more-pop'),viewport.w,viewport.h,`${tag} Mais opções`);
  await reviewShot(page,out,`${tag}-mais-opcoes.png`);
  await page.keyboard.press('Escape');
 }
 assert.deepEqual(errors,[],'nenhum erro de página');
 console.log('PASS tutor-header-ui — capturas em',out);
});

/* ---------- flag endDay:false ---------- */
await withArtifacts('tutor-header-endday',async ctx=>{
 const runtime=ctx.runtime=newRuntime('tutorhead-endday');
 const course=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo',path:course}],desk:{endDay:false}});
 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 await statusOnline(page);
 await openTutorMore(page);
 assert.equal(await page.locator('#chat-more-pop #end-day').isVisible(),false,'endDay:false esconde Encerrar por hoje');
 assert.equal(await page.locator('#chat-more-pop #end-day').count(),1,'o item continua no menu, só escondido');
 assert.ok(await page.locator('#chat-more-pop #export-chat').isVisible(),'o resto de Mais opções continua');
 assert.equal(await page.locator('#study-pop #end-day').count(),0);
 console.log('PASS tutor-header-ui — endDay:false');
});
