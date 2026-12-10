/* Auditoria de acessibilidade nas telas que a passada principal (#826) não
   exercitou ao vivo (#819, A12): Caderno com itens devidos, cartão de livro
   na Estante e abas do Quadro com peça. Massa sintética em
   fixtures/a11y-mass.mjs; por tela, ao vivo: todo controle visível com nome
   acessível, anel de foco computado e contraste AA dos textos nos fundos. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,seedCourse,seedSession,writeConfigJson,writeDeskJson,tinyPdf,resizeWindow} from './helpers.mjs';
import {layoutStable,pollUntil} from './waits.mjs';
import {seedDueNotebookItems,seedShelfBook,openPieceOnBoard} from './fixtures/a11y-mass.mjs';

const semNome=page=>page.evaluate(()=>{
 const vis=el=>!!el.getClientRects().length;
 const nameOf=el=>el.getAttribute('aria-label')||el.getAttribute('aria-labelledby')||el.labels?.length&&[...el.labels].map(l=>l.textContent).join(' ')||(el.innerText||el.textContent||'').trim()||(el.tagName==='INPUT'&&el.value)||'';
 return[...document.querySelectorAll('button,a[href],input,select,textarea')].filter(vis).filter(el=>!String(nameOf(el)).trim()).map(el=>el.id||el.className);
});
const contraste=page=>page.evaluate(()=>{
 const resolve=v=>{const p=document.createElement('i');p.style.color=v;document.body.append(p);const c=getComputedStyle(p).color;p.remove();return c;};
 const rgb=t=>(/rgba?\(([^)]+)\)/.exec(t)?.[1]||'0,0,0').split(/[,\s/]+/).filter(Boolean).slice(0,3).map(Number);
 const lum=([r,g,b])=>{const f=c=>{c/=255;return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4;};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
 const ratio=(a,b)=>{const[x,y]=[lum(rgb(a)),lum(rgb(b))].sort((p,q)=>q-p);return(x+0.05)/(y+0.05);};
 const out={};
 for(const bg of['surface','raised','stage','code'])for(const tx of['danger-text','muted','faint','success-text'])out[`${tx}/${bg}`]=ratio(resolve(`var(--${tx})`),resolve(`var(--${bg})`));
 out['ring/surface']=ratio(resolve('var(--ring)'),resolve('var(--surface)'));
 return out;
});

/** Por tela ao vivo: nomes acessíveis, contraste AA medido e anel de foco. */
async function auditar(page,tela,seletorFoco){
 const unnamed=await semNome(page);
 assert.deepEqual(unnamed,[],`${tela}: controles visíveis sem nome acessível: ${unnamed.join(', ')}`);
 for(const[pair,value]of Object.entries(await contraste(page))){
  const floor=pair.startsWith('ring/')?3:4.5;
  assert.ok(value>=floor,`${tela}: ${pair} com ${value.toFixed(2)}:1 (esperado ≥ ${floor})`);
 }
 /* Tab antes do foco: o anel é de :focus-visible, que o foco de mouse não acende. */
 await page.keyboard.press('Tab');
 await page.locator(seletorFoco).first().focus();
 await pollUntil(()=>page.evaluate(sel=>{const el=document.querySelector(sel);if(!el||document.activeElement!==el)return null;const cs=getComputedStyle(el);return`${cs.outlineStyle} ${cs.outlineWidth}`;},seletorFoco),value=>value==='solid 2px',{timeout:8000,interval:100,what:`o anel de foco em ${tela}`});
 console.log(`a11y-telas: ${tela} — nomes, contraste e foco conferidos ao vivo`);
}

await withArtifacts('a11y-telas',async ctx=>{
 const runtime=ctx.runtime=newRuntime('a11y-telas');
 const course=seedCourse(runtime,'A');
 const pdf=path.join(course,'Limites.pdf');
 fs.writeFileSync(pdf,tinyPdf('Limites1'));
 const session=seedSession(runtime,[
  {type:'message',message:{role:'user',content:[{type:'text',text:'tentei fatorar'}]}},
  {type:'message',message:{role:'assistant',content:[{type:'text',text:'Fatore o numerador e simplifique.'}]}}
 ]);
 seedDueNotebookItems(runtime,'A',pdf);
 const book=seedShelfBook(runtime);
 writeDeskJson(runtime,{session,courseId:'A',courseStates:{A:{session,pdfs:[{path:pdf,page:1,zoom:1,scrollX:0,scrollY:0}],sessions:[{path:session,started:Date.now(),preview:'sessão da revisão'}]}}});
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'A',name:'Matéria A',path:course}]});
 const errors=[];
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();
 page.on('pageerror',e=>errors.push(e.message));
 await resizeWindow(ctx.app,page,1400,900);
 await page.waitForSelector('#review-tab',{timeout:30000});
 await layoutStable(page,'main');

 /* Caderno: fila do dia com cartão devendo e botões de grade. */
 await page.locator('#review-tab').click();
 await page.waitForFunction(()=>{const v=document.querySelector('#review-view');return v&&!v.hidden&&v.textContent.includes('Limite pela direita');},{timeout:15000});
 await auditar(page,'Caderno','.review-grades button');

 /* Estante: cartão do livro sintético com capa, progresso e ação primária. */
 await page.locator('#livros-tab').click();
 await page.getByRole('heading',{name:book.titulo}).waitFor({timeout:15000});
 await auditar(page,'Estante','.livros-card button.primary');
 assert.deepEqual(errors,[],`erros de página na fase 1: ${errors.join(' | ')}`);
 await ctx.app.close();

 /* Quadro: peça publicada na conversa da matéria, aberta na Livre. A sessão
    Pi da fase 1 sai do desk.json para o envio pelo motor falso criar a
    conversa na qual a peça é publicada. */
 writeDeskJson(runtime,{courseId:'A'});
 ctx.app=await launchDesk({runtime});
 const board=await ctx.app.firstWindow();
 board.on('pageerror',e=>errors.push(e.message));
 await resizeWindow(ctx.app,board,1400,900);
 await board.evaluate(async()=>{await(await import('./src/state.mjs')).connect();});
 await board.locator('#prompt').fill('Mostre a inserção na árvore de busca.');
 await board.locator('#send').click();
 await board.waitForFunction(async()=>!!(await window.desk.activityScope()).conversationId);
 const {conversationId}=await board.evaluate(()=>window.desk.activityScope());
 await pollUntil(()=>JSON.parse(fs.readFileSync(conversationId,'utf8')),
  record=>record.delivery?.status==='settled'&&record.messages?.some(message=>message.role==='assistant'),
  {what:'gravar a resposta do tutor na conversa da matéria'});
 await board.waitForFunction(async()=>!(await import('./src/state.mjs')).S.busy);
 const {titulo}=await openPieceOnBoard(board,runtime,conversationId);
 assert.equal(await board.getByRole('tab',{name:titulo}).getAttribute('aria-selected'),'true','Quadro abre com a aba da peça selecionada');
 await auditar(board,'Quadro','#quadro-tabs [role="tab"]');
 assert.deepEqual(errors,[],`erros de página: ${errors.join(' | ')}`);
 console.log('a11y-telas-ui: PASS — Caderno, Estante e Quadro conferidos ao vivo.');
});
