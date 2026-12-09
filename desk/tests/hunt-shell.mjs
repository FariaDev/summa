/* Caça a bugs da Mesa (onda de views do Bend). Roda com o mesmo boot do
   ui-smoke (Playwright + fake Pi + runtime temporário), mas em vez de parar no
   primeiro assert, registra cada falha com screenshot e mantém o runtime para
   evidência. Uso: node tests/hunt-shell.mjs [filtro]

   NUNCA roda o app real: só helpers.mjs (LEARNING_DESK_RUNTIME temporário). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {artifactDir,pickTheme,launchDesk,newRuntime,seedCourse,seedSession,writeDeskJson,writeConfigJson,tinyPdf,toastWait,sendEnabled,statusOnline,moreClick,fillStudyTitle,insideHidden,fakeEngineLauncher,resizeWindow} from './helpers.mjs';
import {pollUntil} from './waits.mjs';
const readDesk=runtime=>{try{return JSON.parse(fs.readFileSync(path.join(runtime,'desk.json'),'utf8'));}catch{return null;}};

const STAMP=new Date().toISOString().replace(/[:.]/g,'-').replace(/Z$/,'');
const ART=artifactDir(`hunt-shell-${STAMP}`);
fs.mkdirSync(ART,{recursive:true});
const slice=(s,n=60)=>String(s??'').replace(/\s+/g,' ').trim().slice(0,n);
const slug=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,50);

const all=[];
/* PDF de N páginas (uma linha por página) para o bloco do Encerrar/Retomar
   provar a volta da página: o `tinyPdf` dos helpers tem sempre uma só. */
function pagesPdf(count){
 const objs=['<</Type/Catalog/Pages 2 0 R>>',`<</Type/Pages/Kids[${Array.from({length:count},(_,i)=>`${4+i} 0 R`).join(' ')}]/Count ${count}>>`,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
 for(let i=0;i<count;i++)objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R>>>>/Contents ${4+count+i} 0 R>>`);
 for(let i=0;i<count;i++){const c=`BT /F1 16 Tf 72 720 Td (pagina ${i+1}) Tj ET`;objs.push(`<</Length ${c.length}>>\nstream\n${c}\nendstream`);}
 let out='%PDF-1.4\n';const offs=[];
 objs.forEach((obj,i)=>{offs.push(out.length);out+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
 const start=out.length;
 out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${offs.map(off=>`${String(off).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<</Size ${objs.length+1}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF\n`;
 return Buffer.from(out,'latin1');
}
class Scenario{
 constructor(title,{saveOnPass=false}={}){
  this.title=title;this.saveOnPass=saveOnPass;this.steps=0;this.failures=[];this.notes=[];
  this.runtime=newRuntime(slug(title)||'hunt');
  this.app=null;this.page=null;this.errors=[];this.consoleErrors=[];
 }
 async launch(opts={}){
  this.app=await launchDesk({runtime:this.runtime,...opts});
  this.page=await this.app.firstWindow();
  this.page.on('pageerror',e=>this.errors.push(String(e.message||e)));
  this.page.on('console',m=>{if(m.type()==='error')this.consoleErrors.push(m.text());});
  /* #578/#597: na janela padrão a grade recolhe o segundo leitor sozinho
     (aria-pressed=false de saída) e estes cenários pressupõem os dois à
     vista — o comportamento estreito mora no leitor-estreito-ui. Alarga
     como hunt-nav e ui-smoke, que a #597 adaptou e este hunt não. */
  await resizeWindow(this.app,this.page,1440,900);
  return this.page;
 }
 async step(name,fn){
  this.steps++;
  try{
   await fn();
   console.log(`  ok   ${name}`);
  }catch(e){
   const msg=String(e?.message||e);
   this.failures.push({name,error:msg});
   console.log(`  FAIL ${name}\n       ${slice(msg,220)}`);
   try{await this.page?.screenshot({path:path.join(ART,`${slug(this.title)}-${String(this.failures.length).padStart(2,'0')}-${slug(name)}.png`)});}catch{}
   try{await this.clean();}catch{}
  }
 }
 /* Devolve a UI ao neutro depois de uma falha (diálogos/menus abertos via Esc). */
 async clean(){
  if(!this.page)return;
  await this.page.keyboard.press('Escape').catch(()=>{});
  await this.page.keyboard.press('Escape').catch(()=>{});
  await this.page.mouse.move(5,400).catch(()=>{});
 }
 note(text){this.notes.push(text);console.log(`  note ${text}`);}
 async close(){
  for(const err of this.errors)this.consoleErrors.push('pageerror: '+err);
  try{if(this.app)await this.app.close();}catch{}
 }
 finish(){
  const ok=this.failures.length===0;
  if(ok&&!this.saveOnPass){try{fs.rmSync(this.runtime,{recursive:true,force:true});}catch{}}
  else{
   const dir=path.join(ART,slug(this.title));
   fs.mkdirSync(dir,{recursive:true});
   try{
    for(const name of fs.readdirSync(this.runtime)){
     const full=path.join(this.runtime,name);
     try{if(fs.statSync(full).isFile())fs.copyFileSync(full,path.join(dir,name));}catch{}
    }
    const log=this.page&&fs.existsSync(path.join(this.runtime,'desk.log'))?fs.readFileSync(path.join(this.runtime,'desk.log'),'utf8'):'';
    if(log)fs.writeFileSync(path.join(dir,'desk.log.txt'),log);
    if(this.consoleErrors.length)fs.writeFileSync(path.join(dir,'console.log'),this.consoleErrors.join('\n'));
   }catch{}
  }
  const entry={title:this.title,steps:this.steps,failures:this.failures,consoleErrors:this.consoleErrors,notes:this.notes,ok};
  all.push(entry);
  console.log(`\n${ok?'PASSED':'FALHOU'} ${this.title} (${this.steps} passos, ${this.failures.length} falha(s))`);
  if(this.consoleErrors.length)console.log('  console:',this.consoleErrors.map(e=>slice(e,160)).join(' | '));
  for(const n of this.notes)console.log('  ·',n);
  return entry;
 }
}

const filter=process.argv[2]||'';
const only=title=>!filter||title.toLowerCase().includes(filter.toLowerCase());

/* O Encerrar por hoje saiu do composer e é item do menu Estudar (núcleo
   `core/tabsview.bend`): abre o menu quando preciso e clica no item. */
async function openEndDay(page){
 /* `[hidden]`, e não `isHidden()`: na saída animada (#63) o popover ainda
    "aparece" para o Playwright por --t-fast, e o helper antigo pulava o clique
    no gatilho e ia clicar num item que sumia no meio. */
 const pop=page.locator('#chat-more-pop');
 if(await insideHidden(pop))await page.locator('#chat-more').click();
 await pop.waitFor({state:'visible',timeout:5000});
 await page.locator('#chat-more-pop #end-day').click();
}

/* ------------------------------------------------------------------ */
/* H1: menus (#study-menu / #settings-menu)                                */
/* ------------------------------------------------------------------ */
if(only('menus')){
 const s=new Scenario('menus abertura foco e itens');
 try{
  seedCourse(s.runtime,'A');seedCourse(s.runtime,'B');
  writeDeskJson(s.runtime,{courseId:'A'});
  writeConfigJson(s.runtime,{vaultPath:s.runtime,courses:[{id:'A',name:'Matéria A',path:path.join(s.runtime,'learning','Courses','A')},{id:'B',name:'Matéria B',path:path.join(s.runtime,'learning','Courses','B')}]});
  await s.launch();
  const page=s.page;
  await page.waitForSelector('.pdf-panel',{timeout:30000});
  await statusOnline(page);

  await s.step('abre pelo clique, marca open/aria-expanded',async()=>{
   await page.locator('#settings-menu .nav-trigger').click();
   const st=await page.evaluate(()=>({cls:document.querySelector('#settings-menu').className,exp:document.querySelector('#settings-menu .nav-trigger').getAttribute('aria-expanded'),popDisplay:getComputedStyle(document.querySelector('#settings-pop')).display}));
   assert.equal(st.exp,'true');
   assert.ok(st.cls.includes('open'));
   assert.notEqual(st.popDisplay,'none');
  });

  await s.step('Esc fecha, aria-expanded volta e foco não fica preso',async()=>{
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#settings-menu').classList.contains('open'));
   const st=await page.evaluate(()=>({exp:document.querySelector('#settings-menu .nav-trigger').getAttribute('aria-expanded'),active:document.activeElement?.id||document.activeElement?.tagName,closing:document.querySelector('#settings-menu').classList.contains('closing')}));
   assert.equal(st.exp,'false');
   assert.notEqual(st.active,'help');
  });

  await s.step('clique fora fecha sem animação pendente',async()=>{
   await page.locator('#study-menu .nav-trigger').click();
   assert.ok(await page.evaluate(()=>document.querySelector('#study-menu').classList.contains('open')));
   await page.mouse.click(5,400);
   const st=await page.evaluate(()=>({open:document.querySelector('#study-menu').classList.contains('open'),closing:document.querySelector('#study-menu').classList.contains('closing'),exp:document.querySelector('#study-menu .nav-trigger').getAttribute('aria-expanded')}));
   assert.equal(st.open,false);assert.equal(st.exp,'false');
  });

  await s.step('itens do menu Mesa e do Estudar têm ids/handlers',async()=>{
   const ids=await page.locator('#study-pop button[role="menuitem"]').evaluateAll(es=>es.map(e=>e.id));
   assert.deepEqual(ids,['study-search-open','study-review-today','study-notes-open','study-stats-open','study-backup-open','study-share-open','study-tutor-pdf','xournal','reference-toggle']);
   await page.locator('#study-menu .nav-trigger').click();
   const pressed=await page.locator('#reference-toggle').getAttribute('aria-pressed');
   assert.equal(pressed,'true');
   await page.locator('#reference-toggle').click();
   assert.equal(await page.locator('.pdf-panel').nth(1).isVisible(),false);
   assert.equal(await page.locator('#reference-toggle').getAttribute('aria-pressed'),'false');
   await page.locator('#reference-toggle').click();
   await page.keyboard.press('Escape');
  });

  await s.step('item do menu abre diálogo e o menu não fica preso atrás',async()=>{
   await page.locator('#settings-menu .nav-trigger').click();
   await page.locator('#help').click();
   await page.waitForSelector('#help-dialog[open]');
   await page.locator('#help-dialog .dialog-close').click();
   await page.waitForFunction(()=>!document.querySelector('#help-dialog').open);
   const st=await page.evaluate(()=>({open:document.querySelector('#settings-menu').classList.contains('open'),exp:document.querySelector('#settings-menu .nav-trigger').getAttribute('aria-expanded')}));
   if(st.open||st.exp==='true')s.note(`menu Mesa continua ${st.open?'open':'fechado'} com aria-expanded=${st.exp} depois de abrir/fechar um diálogo por ele`);
   assert.equal(st.exp,st.open?'true':'false');
  });

  await s.step('re-render dos menus (tema) mantém o aberto e os handlers',async()=>{
   await page.locator('#settings-menu .nav-trigger').click();
   await page.evaluate(()=>window.dispatchEvent(new Event('desk-chrome')));
   const open=await page.evaluate(()=>document.querySelector('#settings-menu').classList.contains('open'));
   assert.equal(open,true,'re-render não deve fechar o menu aberto');
   assert.deepEqual(await page.locator('#settings-pop button[role="menuitem"]').evaluateAll(es=>es.map(e=>e.id)),['settings','help','shortcuts','release-notes','report-problem','about'],'itens re-renderizados');
   await page.keyboard.press('Escape');
   await pickTheme(page,'light');
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');
   await pickTheme(page,'dark');
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
  });

  await s.step('Enter no gatilho abre e fecha (sem click duplicado)',async()=>{
   await page.locator('#settings-menu .nav-trigger').focus();
   await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.querySelector('#settings-menu').classList.contains('open'));
   /* #67: abrir pelo teclado leva o foco ao primeiro item; o Enter seguinte no
      gatilho (não no item, que o ativaria) fecha. */
   assert.equal(await page.evaluate(()=>document.querySelector('#settings-pop').contains(document.activeElement)),true,'o foco entra no menu');
   await page.locator('#settings-menu .nav-trigger').focus();
   await page.keyboard.press('Enter');
   await page.waitForFunction(()=>!document.querySelector('#settings-menu').classList.contains('open'));
   assert.equal(await page.locator('#settings-menu .nav-trigger').getAttribute('aria-expanded'),'false');
  });

  await s.step('foco dentro do menu: Esc fecha e devolve o foco ao gatilho (#67)',async()=>{
   await page.locator('#settings-menu .nav-trigger').click();
   await page.locator('#help').focus();
   assert.equal(await page.evaluate(()=>document.activeElement?.id),'help');
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#settings-menu').classList.contains('open'));
   assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('#settings-menu .nav-trigger')),true,'Esc devolve o foco ao gatilho');
  });

  await s.step('Salvar não quebra o ciclo de tema nem o menu',async()=>{
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   await page.locator('#settings-save').click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open,undefined,{timeout:15000});
   await page.waitForFunction(()=>document.querySelector('#settings-trigger')?.getAttribute('aria-label')==='Configurações');
   const before=await page.evaluate(()=>document.documentElement.dataset.theme||'auto');
   const next={auto:'light',light:'dark',dark:'auto'}[before];
   await pickTheme(page,next);
   const after=await page.evaluate(()=>document.documentElement.dataset.theme||'auto');
   assert.equal(after,next,'o tema troca pela busca depois do re-render do Salvar');
   await page.locator('#settings-menu .nav-trigger').click();
   assert.equal(await page.evaluate(()=>document.querySelector('#settings-menu').classList.contains('open')),true,'o menu abre depois do Salvar');
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#settings-menu').classList.contains('open'));
  });

  /* #326: a Livre foi para o fim da barra, então ⌘1 é a primeira matéria. */
  await s.step('⌘2 troca para a segunda matéria',async()=>{
   await page.keyboard.press('ControlOrMeta+2');
   await page.waitForFunction(()=>document.querySelector('#course-tabs button[data-id="B"]')?.classList.contains('active'),undefined,{timeout:30000});
   assert.match(await page.title(),/B/);
   await page.keyboard.press('ControlOrMeta+1');
   await page.waitForFunction(()=>document.querySelector('#course-tabs button[data-id="A"]')?.classList.contains('active'),undefined,{timeout:30000});
  });
 }finally{await s.close();}
 s.finish();
}

/* ------------------------------------------------------------------ */
/* H2: dicas (tooltip.mjs)                                             */
/* ------------------------------------------------------------------ */
if(only('tooltip')){
 const s=new Scenario('tooltip hover foco bordas dialog');
 try{
  seedCourse(s.runtime,'A');
  writeDeskJson(s.runtime,{courseId:'A'});
  writeConfigJson(s.runtime,{vaultPath:s.runtime,courses:[{id:'A',name:'Matéria A',path:path.join(s.runtime,'learning','Courses','A')}]});
  await s.launch();
  const page=s.page;
  await page.waitForSelector('.pdf-panel',{timeout:30000});

  await s.step('hover troca title → data-tip e volta ao sair',async()=>{
   await page.locator('#new-tab').hover();
   await page.waitForSelector('.tip:not([hidden])',{timeout:5000});
   assert.equal((await page.locator('.tip').textContent()).trim(),'Nova matéria (abre as Configurações)');
   assert.equal(await page.locator('#new-tab').getAttribute('title'),null);
   assert.equal(await page.locator('#new-tab').getAttribute('data-tip'),'Nova matéria (abre as Configurações)');
   await page.mouse.move(5,400);
   await page.waitForFunction(()=>document.querySelector('#new-tab').hasAttribute('title'),undefined,{timeout:5000});
   assert.equal(await page.evaluate(()=>document.querySelector('#new-tab').dataset.tip),undefined);
  });

  await s.step('foco por teclado mostra o balão do mesmo alvo',async()=>{
   await page.locator('#chat-more').focus();
   await page.waitForSelector('.tip:not([hidden])',{timeout:5000});
   assert.equal((await page.locator('.tip').textContent()).trim(),'Mais opções');
   await page.locator('#prompt').focus();
   await page.waitForFunction(()=>document.querySelector('.tip')?.hidden===true,undefined,{timeout:5000});
   assert.ok(await page.locator('#chat-more').getAttribute('title'),'title volta ao sair do foco');
  });

  await s.step('alvo colado na borda direita: balão clampado',async()=>{
   await page.locator('#chat-more').hover();
   await page.waitForSelector('.tip:not([hidden])',{timeout:5000});
   const geo=await page.evaluate(()=>{const b=document.querySelector('.tip').getBoundingClientRect();return {left:b.left,right:b.right,w:innerWidth,h:innerHeight,top:b.top,bottom:b.bottom};});
   assert.ok(geo.left>=8-0.5,`left=${geo.left}`);
   assert.ok(geo.right<=geo.w-8+0.5,`right=${geo.right} w=${geo.w}`);
   await page.mouse.move(5,400);
  });

  await s.step('alvo no topo abre para baixo; no rodapé abre para cima',async()=>{
   await page.locator('#new-tab').hover();
   await page.waitForSelector('.tip:not([hidden])',{timeout:5000});
   const top=await page.evaluate(()=>{const tip=document.querySelector('.tip'),t=document.querySelector('#new-tab').getBoundingClientRect(),b=tip.getBoundingClientRect();return {below:tip.classList.contains('below'),gap:b.top-t.bottom};});
   assert.equal(top.below,true,'alvo no topo flipa o balão para baixo');
   assert.ok(top.gap>=7,'balão abaixo com respiro');
   await page.mouse.move(5,400);
   await page.locator('#attach').hover();
   await page.waitForSelector('.tip:not([hidden])',{timeout:5000});
   const bottom=await page.evaluate(()=>{const tip=document.querySelector('.tip'),t=document.querySelector('#attach').getBoundingClientRect(),b=tip.getBoundingClientRect();return {below:tip.classList.contains('below'),gap:t.top-b.bottom};});
   assert.equal(bottom.below,false,'alvo no rodapé abre para cima');
   assert.ok(bottom.gap>=7,'balão acima com respiro');
   await page.mouse.move(5,400);
  });

  await s.step('dentro de dialog em top-layer o balão vive no dialog',async()=>{
   await page.locator('#settings-menu .nav-trigger').click();
   await page.locator('#help').click();
   await page.waitForSelector('#help-dialog[open]');
   // o markup do diálogo não traz title; dá um ao botão para exercitar o host()
   await page.evaluate(()=>{document.querySelector('#keys-customize').title='Personalizar atalhos';});
   await page.locator('#keys-customize').hover();
   await page.waitForSelector('.tip:not([hidden])',{timeout:5000});
   const st=await page.evaluate(()=>({parent:document.querySelector('.tip').parentElement.id,text:document.querySelector('.tip').textContent}));
   assert.equal(st.parent,'help-dialog');
   assert.equal(st.text,'Personalizar atalhos');
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#help-dialog').open);
   await page.mouse.move(5,400);
   await page.evaluate(()=>{document.querySelector('#keys-customize')?.removeAttribute('title');});
  });

  await s.step('Esc esconde o balão e o title só volta ao sair do alvo',async()=>{
   await page.locator('#new-tab').hover();
   await page.waitForSelector('.tip:not([hidden])',{timeout:5000});
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>document.querySelector('.tip')?.hidden===true,undefined,{timeout:5000});
   assert.equal(await page.locator('#new-tab').getAttribute('data-tip'),'Nova matéria (abre as Configurações)');
   await page.mouse.move(5,400);
   await page.waitForFunction(()=>document.querySelector('#new-tab').hasAttribute('title'),undefined,{timeout:5000});
  });

  await s.step('alvo removido no meio do hover não vaza balão nem erro',async()=>{
   await page.locator('#study-menu .nav-trigger').click();
   /* O #xournal fica `hidden` quando a flag do Xournal++ está desligada (o
      padrão do harness); o alvo é o primeiro item visível do menu Estudar. */
   const alvo='#'+await page.evaluate(()=>{const item=[...document.querySelectorAll('#study-pop [role="menuitem"]')].find(el=>el.id&&!el.hidden);item.title='Item de teste';return item.id;});
   await page.locator(alvo).hover();
   await page.waitForSelector('.tip:not([hidden])',{timeout:5000});
   // re-render dos menus no meio do hover, sem mexer o ponteiro: o item do menu é recriado
   await page.evaluate(()=>window.dispatchEvent(new Event('desk-chrome')));
   await page.mouse.move(5,400);
   await page.waitForTimeout(300);// espera fixa: "nada acontece em 0,3 s" — o balão não pode ficar visível com o alvo recriado
   const st=await page.evaluate((sel)=>({hidden:document.querySelector('.tip')?.hidden,text:document.querySelector('.tip')?.textContent,stale:document.querySelector(sel)?.dataset.tip}),alvo);
   if(st.hidden===false)s.note(`balão ficou visível com alvo removido (texto ${JSON.stringify(st.text)})`);
   assert.notEqual(st.hidden,false,'balão precisa sumir quando o alvo sai do DOM');
   assert.equal(st.stale,undefined,'nó novo não herda data-tip do antigo');
   await page.keyboard.press('Escape');
  });

  await s.step('sem erros de página no ciclo',async()=>{
   assert.deepEqual(s.errors,[]);
  });
 }finally{await s.close();}
 s.finish();
}

/* ------------------------------------------------------------------ */
/* H3: densidade e avisos                                              */
/* ------------------------------------------------------------------ */
if(only('density')){
 const s=new Scenario('densidade avisos re-render foco');
 try{
  seedCourse(s.runtime,'A');
  writeDeskJson(s.runtime,{courseId:'A'});
  writeConfigJson(s.runtime,{vaultPath:s.runtime,courses:[{id:'A',name:'Matéria A',path:path.join(s.runtime,'learning','Courses','A')}]});
  await s.launch();
  const page=s.page;
  await page.waitForSelector('.pdf-panel',{timeout:30000});
  await page.locator('#settings-menu .nav-trigger').click();
  await page.locator('#settings').click();
  await page.waitForSelector('#settings-dialog[open]');
  await page.locator('#settings-tab-avisos').click();

  await s.step('opções e marca do modo padrão',async()=>{
   assert.deepEqual(await page.locator('#density-mode [data-level]').evaluateAll(es=>es.map(o=>o.dataset.level)),['padrao','compacta']);
   assert.equal(await page.locator('#density-mode [aria-checked="true"]').getAttribute('data-level'),'padrao');
   assert.equal(await page.evaluate(()=>document.body.classList.contains('dense')),false);
  });

  await s.step('selecionar compacta mantém o foco no botão re-renderizado',async()=>{
   await page.locator('#density-mode [data-level="padrao"]').focus();
   await page.locator('#density-mode [data-level="compacta"]').click();
   await page.waitForFunction(()=>document.body.classList.contains('dense'));
   assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.level),'compacta','foco precisa sobreviver ao render do núcleo');
   assert.equal(await page.locator('#density-mode [aria-checked=\"true\"]').getAttribute('data-level'),'compacta');
   assert.equal(await page.evaluate(()=>localStorage.getItem('mesa.density')),'compacta');
  });

  await s.step('check de aviso mantém foco e marcação no re-render',async()=>{
   await page.locator('#notify-focused').click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('mesa.notify')||'{}').focused===true);
   assert.equal(await page.evaluate(()=>document.activeElement?.id),'notify-focused','foco precisa sobreviver ao render dos avisos');
   assert.equal(await page.locator('#notify-focused').isChecked(),true);
   const rows=await page.locator('#notify-mode .set-check').count();
   assert.equal(rows,3);
   const legend=await page.locator('#notify-mode > .set-group-label').textContent();
   assert.equal(legend,'Avisos de conclusão');
   await page.locator('#notify-focused').click();
  });

  await s.step('fechar e reabrir Configurações preserva modo e marcações',async()=>{
   await page.keyboard.press('Escape'); /* #624: seção ao vivo sem Cancelar */
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
   assert.equal(await page.evaluate(()=>document.body.classList.contains('dense')),true);
   await page.locator('#settings-menu .nav-trigger').click();
   await page.locator('#settings').click();
   await page.waitForSelector('#settings-dialog[open]');
   assert.equal(await page.locator('#density-mode [aria-checked="true"]').getAttribute('data-level'),'compacta');
   assert.deepEqual(await page.locator('#notify-mode input').evaluateAll(es=>es.map(e=>[e.id,e.checked])),[['notify-sound',true],['notify-desktop',true],['notify-focused',false]]);
   await page.locator('#settings-dialog button[value="cancel"]').last().click();
  });

  await s.step('densidade não perde seleção com o diálogo reaberto pelo tema/atalho',async()=>{
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   assert.equal(await page.locator('#density-mode [aria-checked=\"true\"]').getAttribute('data-level'),'compacta');
   await page.locator('#settings-dialog button[value="cancel"]').last().click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
  });

  await s.step('sem erros de página',async()=>{
   assert.deepEqual(s.errors,[]);
  });
 }finally{await s.close();}
 s.finish();
}

/* ------------------------------------------------------------------ */
/* H4: Configurações, ajuda, sobre, Encerrar                           */
/* ------------------------------------------------------------------ */
if(only('dialogs')){
 const s=new Scenario('dialogos settings ajuda sobre encerrar');
 try{
  seedCourse(s.runtime,'A');
  writeDeskJson(s.runtime,{courseId:'A'});
  writeConfigJson(s.runtime,{vaultPath:s.runtime,courses:[{id:'A',name:'Matéria A',path:path.join(s.runtime,'learning','Courses','A')}]});
  await s.launch();
  const page=s.page;
  await page.waitForSelector('.pdf-panel',{timeout:30000});
  await statusOnline(page);

  await s.step('Configurações abre com título/lead e linhas',async()=>{
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   assert.equal(await page.locator('#settings-title').textContent(),'Configurações');
   const rows=await page.locator('#cfg-courses .cfg-course').count();
   assert.ok(rows>=1);
   const first=page.locator('#cfg-courses .cfg-course').first();
   assert.ok((await first.locator('.cfg-name').inputValue()).length>0);
   assert.ok((await first.locator('.cfg-path').inputValue()).length>0);
  });

  await s.step('Adicionar/Remover linha e Cancelar não salva',async()=>{
   const before=await page.locator('#cfg-courses .cfg-course').count();
   await page.locator('#cfg-add-course').click();
   await page.locator('#cfg-courses .cfg-course').last().locator('.cfg-name').fill('Fantasma');
   assert.equal(await page.locator('#cfg-courses .cfg-course').count(),before+1);
   await page.locator('#settings-dialog button[value="cancel"]').last().click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   assert.equal(await page.locator('#cfg-courses .cfg-course').count(),before,'Cancelar não pode salvar a linha nova');
   const names=await page.locator('#cfg-courses .cfg-name').evaluateAll(es=>es.map(e=>e.value));
   assert.ok(!names.includes('Fantasma'));
  });

  await s.step('Salvar uma matéria nova atualiza abas e renderiza sem erro',async()=>{
   const dirB=seedCourse(s.runtime,'B2');
   await page.locator('#cfg-add-course').click();
   const row=page.locator('#cfg-courses .cfg-course').last();
   await row.locator('.cfg-name').fill('Matéria B2');
   await row.locator('.cfg-path').fill(dirB);
   await page.locator('#settings-save').click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open,undefined,{timeout:10000});
   await page.waitForFunction(()=>[...document.querySelectorAll('#course-tabs button[role="tab"]:not(#review-tab)')].some(b=>b.textContent.includes('Matéria B2')),undefined,{timeout:10000});
   // em modo de teste o config.json não é persistido (persistConfig=!LEARNING_DESK_RUNTIME);
   // a fonte da verdade é o retorno do saveConfig, refletido na UI
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   assert.equal(await page.locator('#cfg-courses .cfg-course').count(),2,'a linha nova precisa reaparecer no formulário');
   await page.locator('#cfg-courses .cfg-course').nth(1).locator('.cfg-remove').click();
   await page.locator('#settings-save').click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open,undefined,{timeout:10000});
   await page.waitForFunction(()=>[...document.querySelectorAll('#course-tabs button[role="tab"]:not(#review-tab)')].every(b=>!b.textContent.includes('Matéria B2')),undefined,{timeout:10000});
  });

  await s.step('renomear a matéria atualiza aba e título',async()=>{
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   await page.locator('#cfg-courses .cfg-course').first().locator('.cfg-name').fill('Cálculo I');
   await page.locator('#settings-save').click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open,undefined,{timeout:15000});
   await page.waitForFunction(()=>[...document.querySelectorAll('#course-tabs button[role="tab"]:not(#review-tab)')].some(b=>b.textContent.includes('Cálculo I')),undefined,{timeout:15000});
   await page.waitForFunction(()=>document.title.includes('Cálculo I'),undefined,{timeout:15000});
   assert.equal(await page.locator('#context-line').isHidden(),true,'sem material nem questão a linha some; a matéria não entra no cabeçalho');
  });

  await s.step('Enter num campo salva: matéria sem pasta vira erro ao lado do campo e Esc descarta',async()=>{
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   const before=await page.locator('#cfg-courses .cfg-course').count();
   await page.locator('#cfg-add-course').click();
   const row=page.locator('#cfg-courses .cfg-course').last();
   await row.locator('.cfg-name').fill('Não salva');
   await row.locator('.cfg-name').press('Enter');
   await page.locator('#cfg-courses .cfg-error').waitFor({timeout:5000});
   assert.equal(await page.evaluate(()=>document.querySelector('#settings-dialog').open),true,'sem pasta o Enter não fecha: o erro fica visível');
   assert.equal(await row.locator('.cfg-path').getAttribute('aria-invalid'),'true');
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   assert.equal(await page.locator('#cfg-courses .cfg-course').count(),before,'Esc descarta a linha nova');
   assert.equal(await page.locator('#cfg-courses .cfg-error').count(),0,'o aviso não sobrevive ao fechar');
   await page.locator('#settings-dialog button[value="cancel"]').last().click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
  });

  await s.step('Ajuda: versão, itens de flag e editor de atalhos',async()=>{
   await page.locator('#settings-menu .nav-trigger').click();
   await page.locator('#help').click();
   await page.waitForSelector('#help-dialog[open]');
   assert.match(await page.locator('#help-version').textContent(),/^Summa \d/);
   for(const sel of ['#help-study-li','#help-endday-li','#help-refs-li'])assert.equal(await page.locator(sel).evaluate(el=>el.hidden),false,'com flags padrão o item fica visível (a seção do guia pode não ser a aberta)');
   assert.equal(await page.locator('#keys-customize').isVisible(),true);
   await page.locator('#help-dialog .dialog-close').click();
   await page.waitForFunction(()=>!document.querySelector('#help-dialog').open);
  });

  await s.step('Sobre: lead com versão',async()=>{
   await page.locator('#settings-menu .nav-trigger').click();
   await page.locator('#about').click();
   await page.waitForSelector('#about-dialog[open]');
   assert.match(await page.locator('#about-lead').textContent(),/^Versão \d.*licença GPL-3\.0$/);
   await page.locator('#about-dialog .dialog-close').click();
   await page.waitForFunction(()=>!document.querySelector('#about-dialog').open);
  });

  await s.step('Encerrar: cancelar preserva o texto; salvar limpa e grava JSONL',async()=>{
   await openEndDay(page);
   await page.waitForSelector('#end-day-dialog[open]');
   await page.locator('#end-where').fill('rascunho descartado');
   await page.locator('#end-day-dialog button[value="cancel"]').click();
   await page.waitForFunction(()=>!document.querySelector('#end-day-dialog').open);
   await openEndDay(page);
   await page.waitForSelector('#end-day-dialog[open]');
   assert.equal(await page.locator('#end-where').inputValue(),'rascunho descartado','cancelar mantém o texto (como no app antigo)');
   await page.locator('#end-where').fill('terminei X');
   await page.locator('#end-next').fill('começar Y');
   await page.locator('#end-day-save').click();
   await page.waitForFunction(()=>document.querySelector('#messages').textContent.includes('terminei X'),undefined,{timeout:10000});
   await sendEnabled(page);
   const files=fs.readdirSync(s.runtime).filter(n=>n.endsWith('.jsonl')).map(n=>path.join(s.runtime,n));
   const conversations=path.join(s.runtime,'conversations');
   if(fs.existsSync(conversations))files.push(...fs.readdirSync(conversations).filter(n=>n.endsWith('.json')).map(n=>path.join(conversations,n)));
   const saved=files.map(file=>fs.readFileSync(file,'utf8')).join('\n');
   assert.match(saved,/Onde parei: terminei X/);
   assert.match(saved,/Próximo passo: começar Y/);
   await openEndDay(page);
   await page.waitForSelector('#end-day-dialog[open]');
   assert.equal(await page.locator('#end-where').inputValue(),'','salvar precisa limpar o texto para a próxima');
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#end-day-dialog').open);
  });

  await s.step('sem erros de página',async()=>{
   assert.deepEqual(s.errors,[]);
  });
 }finally{await s.close();}
 s.finish();
}

/* ------------------------------------------------------------------ */
/* H4b: Encerrar por hoje à prova de falha (sem tutor)                 */
/* ------------------------------------------------------------------ */
if(only('encerrar')){
 const s=new Scenario('encerrar sem tutor cartao de retomada');
 try{
  seedCourse(s.runtime,'A');
  const course=path.join(s.runtime,'learning','Courses','A');
  const pdf=path.join(course,'lista.pdf');fs.writeFileSync(pdf,pagesPdf(3));
  const xopp=path.join(s.runtime,'rascunho.xopp');fs.writeFileSync(xopp,'');
  writeConfigJson(s.runtime,{vaultPath:s.runtime,courses:[{id:'A',name:'Matéria A',path:course}]});
  writeDeskJson(s.runtime,{courseId:'A',pdfs:[{path:pdf,page:2}],study:{title:'Lista 2 · 7b',xopp}});
  /* Sem tutor: um binário que existe e morre na hora. O registro local é o que
     precisa segurar o dia sozinho. */
  const badTutor=path.join(s.runtime,'opencode-quebrado.mjs');
  fs.writeFileSync(badTutor,'#!/usr/bin/env node\nprocess.exit(1);\n');
  const env={LEARNING_DESK_OPENCODE:fakeEngineLauncher(badTutor)};
  await s.launch({env});
  const page=s.page;
  await page.waitForSelector('.pdf-panel',{timeout:30000});
  await page.waitForFunction(()=>document.querySelectorAll('.page-number')[0]?.value==='2',undefined,{timeout:30000});
  const resumeFile=path.join(s.runtime,'resume.json');
  const stored=()=>{try{return JSON.parse(fs.readFileSync(resumeFile,'utf8'));}catch{return {};}};

  await s.step('salvar sem tutor grava o registro local primeiro e avisa',async()=>{
   await openEndDay(page);
   await page.waitForSelector('#end-day-dialog[open]');
   await page.locator('#end-where').fill('travei na 3');
   await page.locator('#end-next').fill('seguir para a 4');
   await page.locator('#end-day-save').click();
   await page.waitForFunction(()=>!document.querySelector('#end-day-dialog').open,undefined,{timeout:10000});
   await toastWait(page,'guardado localmente',{timeout:20000});
   const reg=stored();
   assert.deepEqual(Object.keys(reg),['A'],'o registro é da matéria ativa');
   assert.deepEqual(reg.A,{
    stopped:'travei na 3',next:'seguir para a 4',exercise:'Lista 2 · 7b',xopp,pages:[{path:pdf,page:2}]
   },'onde parei, próximo passo, questão, .xopp e a página aberta');
   /* O tutor quebrado é "sem resposta": o estado da coluna diz o motivo e o
      registro fica no disco para a próxima abertura com o tutor de pé. */
   await page.waitForFunction(()=>document.querySelector('#tutor-state')?.dataset.state==='error',undefined,{timeout:20000});
   assert.equal(await page.locator('#tutor-state .ts-lead').textContent(),'O tutor não atendeu.');
   assert.equal(await page.locator('.message.user').count(),0,'o envio falhou: nada foi para o histórico');
  });

  await s.step('reabrir com o tutor de pé: "onde parei" volta do disco e Retomar restaura questão, .xopp, página e composer',async()=>{
   await s.close();
   s.errors=[];
   await s.launch();
   const p2=s.page;
   await p2.waitForSelector('#tutor-state[data-state="resume"]',{timeout:30000});
   assert.equal(await p2.locator('#tutor-state .ts-lead').textContent(),'Da última vez você parou em Lista 2 · 7b: travei na 3');
   assert.equal(await p2.locator('#tutor-state .ts-fine').textContent(),'Próximo passo: seguir para a 4');
   assert.equal(await p2.locator('#composer-field').evaluate(el=>el.value),'','o registro não escreve nada sozinho no composer');
   /* Sai da página 2 antes de retomar: é o Retomar que tem de voltar com ela.
      O campo de página só aparece no pager (#90); abre pelo "1 / 3". */
   await p2.locator('.pdf-panel').first().locator('.pager-current').click();
   await p2.locator('.pdf-panel').first().locator('.page-number').fill('1');
   await p2.locator('.pdf-panel').first().locator('.page-number').press('Enter');
   await p2.waitForFunction(()=>document.querySelector('.page-number')?.value==='1');
   await fillStudyTitle(p2,'outra questão');
   await p2.locator('#resume-go').click();
   await p2.waitForFunction(()=>document.querySelector('#tutor-state')?.dataset.state==='none',undefined,{timeout:10000});
   assert.equal(await p2.locator('#exercise-title').inputValue(),'Lista 2 · 7b','a questão volta');
   assert.equal(await p2.locator('#pick-xopp').getAttribute('data-path'),xopp,'o rascunho .xopp volta');
   await p2.waitForFunction(()=>document.querySelector('.page-number')?.value==='2',undefined,{timeout:30000});
   assert.equal(await p2.locator('#composer-field').evaluate(el=>el.value),'Continuar de onde parei.\n\nOnde parei: travei na 3\n\nPróximo passo: seguir para a 4','a mensagem fica pronta no composer');
   assert.equal(await p2.locator('.message.user').count(),0,'Retomar não envia nada');
   assert.deepEqual(Object.keys(stored()),[],'Retomar limpa o registro');
   const desk=await pollUntil(()=>readDesk(s.runtime),state=>(state?.courseStates?.A?.study||state?.study)?.title==='Lista 2 · 7b'&&state?.courseStates?.A?.pdfs?.[0]?.page===2,{what:'desk.json com o contexto retomado (Lista 2 · 7b, página 2)'});
   const study=desk.courseStates?.A?.study||desk.study;
   assert.equal(study.title,'Lista 2 · 7b','o contexto retomado fica no estado');
   assert.equal(study.xopp,xopp);
   assert.equal(desk.courseStates.A.pdfs[0].page,2);
  });

  await s.step('Encerrar de novo substitui o registro; Esquecer apaga',async()=>{
   const p2=s.page;
   await openEndDay(p2);
   await p2.waitForSelector('#end-day-dialog[open]');
   await p2.locator('#end-where').fill('agora foi a 5');
   await p2.locator('#end-next').fill('revisar a 6');
   await p2.locator('#end-day-save').click();
   await p2.waitForFunction(()=>!document.querySelector('#end-day-dialog').open,undefined,{timeout:10000});
   await p2.waitForFunction(()=>document.querySelector('#tutor-state .ts-lead')?.textContent==='Da última vez você parou em Lista 2 · 7b: agora foi a 5',undefined,{timeout:10000});
   assert.equal(stored().A.next,'revisar a 6','o registro novo é o que fica');
   await p2.locator('#resume-forget').click();
   await p2.waitForFunction(()=>document.querySelector('#tutor-state')?.dataset.state==='none',undefined,{timeout:10000});
   assert.deepEqual(Object.keys(stored()),[],'Esquecer apaga o registro');
   assert.equal(await p2.locator('#exercise-title').inputValue(),'Lista 2 · 7b','Esquecer não mexe no contexto');
  });

  await s.step('sem erros de página',async()=>{
   assert.deepEqual(s.errors,[]);
  });
 }finally{await s.close();}
 s.finish();
}

/* ------------------------------------------------------------------ */
/* H5: editor de atalhos                                               */
/* ------------------------------------------------------------------ */
if(only('keys')){
 const s=new Scenario('atalhos gravar resetar persistir');
 try{
  seedCourse(s.runtime,'A');
  writeDeskJson(s.runtime,{courseId:'A'});
  writeConfigJson(s.runtime,{vaultPath:s.runtime,courses:[{id:'A',name:'Matéria A',path:path.join(s.runtime,'learning','Courses','A')}]});
  await s.launch();
  const page=s.page;
  await page.waitForSelector('.pdf-panel',{timeout:30000});
  await statusOnline(page);

  await s.step('editor abre pela Ajuda com seções e linhas do contrato',async()=>{
   await page.locator('#settings-menu .nav-trigger').click();
   await page.locator('#help').click();
   await page.waitForSelector('#help-dialog[open]');
   await page.locator('#keys-customize').click();
   await page.waitForSelector('#keys-dialog[open]');
   assert.deepEqual(await page.locator('#keys-dialog .keys-group > h3').evaluateAll(es=>es.map(e=>e.textContent)),['Estudar','Visualização','Ajuda','Arquivo','Tutor']);
   assert.equal(await page.locator('#keys-reset-all').isDisabled(),true);
   assert.equal(await page.evaluate(()=>document.activeElement?.className.includes('keys-rec')),true,'o primeiro Gravar recebe o foco');
  });

  await s.step('Esc cancela a gravação sem fechar o diálogo',async()=>{
   await page.locator('#keys-dialog .keys-row[data-action="pdf-find"] .keys-rec').click();
   await page.waitForFunction(()=>document.querySelector('#keys-dialog .keys-row[data-action="pdf-find"]').classList.contains('recording'));
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#keys-dialog .keys-row[data-action="pdf-find"]').classList.contains('recording'));
   assert.equal(await page.locator('#keys-status').textContent(),'Gravação cancelada.');
   assert.equal(await page.evaluate(()=>document.querySelector('#keys-dialog').open),true,'Esc da captura não fecha o diálogo');
  });

  await s.step('conflito com o padrão de outra ação não grava',async()=>{
   await page.locator('#keys-dialog .keys-row[data-action="ggb-check"] .keys-rec').click();
   await page.waitForFunction(()=>document.querySelector('#keys-dialog .keys-row[data-action="ggb-check"]').classList.contains('recording'));
   await page.keyboard.press('ControlOrMeta+Shift+c');
   await page.waitForFunction(()=>document.querySelector('#keys-status').getAttribute('data-kind')==='error');
   assert.match(await page.locator('#keys-status').textContent(),/Conflito/);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mesa.keys')||'{}').overrides?.['ggb-check']??null),null);
   await page.keyboard.press('Escape');
  });

  await s.step('combo reservado do app não grava',async()=>{
   await page.locator('#keys-dialog .keys-row[data-action="ggb-check"] .keys-rec').click();
   await page.waitForFunction(()=>document.querySelector('#keys-dialog .keys-row[data-action="ggb-check"]').classList.contains('recording'));
   await page.keyboard.press('ControlOrMeta+q');
   await page.waitForFunction(()=>document.querySelector('#keys-status').getAttribute('data-kind')==='error');
   assert.match(await page.locator('#keys-status').textContent(),/reservado/);
   await page.keyboard.press('Escape');
  });

  await s.step('grava Mod+J em Buscar no PDF, persiste e o remap funciona',async()=>{
   await page.locator('#keys-dialog .keys-row[data-action="pdf-find"] .keys-rec').click();
   await page.waitForFunction(()=>document.querySelector('#keys-dialog .keys-row[data-action="pdf-find"]').classList.contains('recording'));
   await page.keyboard.press('ControlOrMeta+j');
   await page.waitForFunction(()=>!document.querySelector('#keys-dialog .keys-row[data-action="pdf-find"]').classList.contains('recording'));
   assert.match(await page.locator('#keys-status').textContent(),/agora é/);
   assert.equal(await page.locator('#keys-dialog .keys-row[data-action="pdf-find"] .keys-kbd').textContent(),await page.evaluate(()=>window.mesaKeys.format('Mod+J')));
  });

  await s.step('o remap vale de verdade: ⌘J abre a busca e ⌘F fica engolido',async()=>{
   await page.locator('#keys-done').click();
   await page.waitForFunction(()=>!document.querySelector('#keys-dialog').open);
   await page.locator('#help-dialog .dialog-close').click();
   await page.waitForFunction(()=>!document.querySelector('#help-dialog').open);
   await page.keyboard.press('ControlOrMeta+j');
   await page.waitForFunction(()=>{const form=document.querySelector('.pdf-panel .pdf-find');return form&&!form.hidden&&document.activeElement===form.querySelector('input');},undefined,{timeout:5000});
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>document.querySelector('.pdf-panel .pdf-find')?.hidden===true,undefined,{timeout:5000});
   await page.keyboard.press('ControlOrMeta+f');
   await page.waitForTimeout(300);// espera fixa: "nada acontece em 0,3 s" — o combo antigo continua engolido depois do remap
   assert.equal(await page.evaluate(()=>document.querySelector('.pdf-panel .pdf-find')?.hidden),true,'o combo antigo precisa ficar engolido depois do remap');
   await page.locator('#settings-menu .nav-trigger').click();
   await page.locator('#help').click();
   await page.waitForSelector('#help-dialog[open]');
   await page.locator('#keys-customize').click();
   await page.waitForSelector('#keys-dialog[open]');
  });

  await s.step('persistência local e reset individual',async()=>{
   const over=await page.evaluate(()=>JSON.parse(localStorage.getItem('mesa.keys')||'{}'));
   assert.equal(over.overrides?.['pdf-find'],'Mod+j');
   assert.equal(await page.locator('#keys-reset-all').isDisabled(),false);
   assert.equal(await page.locator('#keys-dialog .keys-row[data-action="pdf-find"] .keys-kbd').textContent(),await page.evaluate(()=>window.mesaKeys.format('Mod+J')));
   await page.locator('#keys-dialog .keys-row[data-action="pdf-find"] .keys-reset').click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('mesa.keys')||'{}').overrides?.['pdf-find']===undefined);
   assert.equal(await page.locator('#keys-dialog .keys-row[data-action="pdf-find"] .keys-kbd').textContent(),await page.evaluate(()=>window.mesaKeys.format('Mod+F')));
  });

  await s.step('fechar e reabrir o editor mostra o mesmo estado',async()=>{
   await page.locator('#keys-done').click();
   await page.waitForFunction(()=>!document.querySelector('#keys-dialog').open);
   await page.locator('#keys-customize').click();
   await page.waitForSelector('#keys-dialog[open]');
   assert.equal(await page.locator('#keys-reset-all').isDisabled(),true);
   assert.equal(await page.locator('#keys-status').textContent(),'');
   await page.locator('#keys-done').click();
   await page.locator('#help-dialog .dialog-close').click();
   await page.waitForFunction(()=>!document.querySelector('#help-dialog').open);
  });

  await s.step('sem erros de página',async()=>{
   assert.deepEqual(s.errors,[]);
  });
 }finally{await s.close();}
 s.finish();
}

/* ------------------------------------------------------------------ */
/* H6: abas, GeoGebra, título e persistência entre reinícios           */
/* ------------------------------------------------------------------ */
if(only('tabs')){
 const s=new Scenario('abas geogebra reinicio');
 let sessionFile;
 try{
  seedCourse(s.runtime,'A');seedCourse(s.runtime,'B');
  fs.writeFileSync(path.join(s.runtime,'learning','Courses','A','Integral.pdf'),tinyPdf('Integral da troca',2));
  sessionFile=seedSession(s.runtime,[{type:'message',message:{role:'user',content:[{type:'text',text:'sessão da A'}]}}]);
  writeDeskJson(s.runtime,{session:sessionFile,courseId:'A'});
  writeConfigJson(s.runtime,{vaultPath:s.runtime,courses:[{id:'A',name:'Matéria A',path:path.join(s.runtime,'learning','Courses','A')},{id:'B',name:'Matéria B',path:path.join(s.runtime,'learning','Courses','B')}]});
  await s.launch({env:{LEARNING_VAULT:s.runtime,FAKE_OPENCODE_MCP_CALL:JSON.stringify({name:'quiz',input:{question:'Quiz da troca',options:[{label:'A'},{label:'B'}],correctAnswer:'A'}})}});
  const page=s.page;
  await page.waitForSelector('.pdf-panel',{timeout:30000});
  await page.waitForFunction(()=>['mesa-free','A','B'].every(id=>document.querySelector(`#course-tabs button[data-id="${id}"]`)?.disabled===false),undefined,{timeout:30000});
  await statusOnline(page);

  await s.step('troca de matéria com conversa aberta conecta e titula',async()=>{
   await page.locator('#course-tabs button[data-id="B"]').click();
   await page.waitForFunction(()=>document.querySelector('#course-tabs button[data-id="B"]')?.classList.contains('active'),undefined,{timeout:30000});
   await statusOnline(page,{timeout:30000});
   await page.waitForFunction(()=>document.title.includes('Matéria B'),undefined,{timeout:15000});
   assert.equal(await page.evaluate(()=>document.querySelector('#course-tabs button[data-id="B"]').getAttribute('aria-selected')),'true');
  });

  await s.step('⌘1 volta e o título/página acompanham',async()=>{
   await page.keyboard.press('ControlOrMeta+1');
   await page.waitForFunction(()=>document.querySelector('#course-tabs button[data-id="A"]')?.classList.contains('active'),undefined,{timeout:30000});
   await statusOnline(page,{timeout:30000});
   await page.waitForFunction(()=>document.title.includes('Matéria A'),undefined,{timeout:15000});
   await page.waitForFunction(()=>/p\. 1/.test(document.title),undefined,{timeout:15000}).catch(()=>{});
   assert.match(await page.title(),/p\. 1/,'título leva a página do 1º leitor');
  });

  await s.step('cartão pendente não bloqueia a troca e não vaza para a outra matéria',async()=>{
   await page.locator('#prompt').fill('quiz durante a troca');
   await page.locator('#send').click();
   await page.waitForSelector('.message.quiz .quiz-option',{timeout:15000});
   await sendEnabled(page,{timeout:15000});
   /* O cartão é da conversa, não do turno: o aluno pode trocar de matéria com
      ele aberto; a matéria nova não herda o cartão da anterior. */
   await page.keyboard.press('ControlOrMeta+2');
   await page.waitForFunction(()=>document.querySelector('#course-tabs button[data-id="B"]')?.classList.contains('active'),undefined,{timeout:60000});
   await statusOnline(page,{timeout:30000});
   await page.waitForFunction(()=>document.title.includes('Matéria B'),undefined,{timeout:15000}).catch(()=>{});
   assert.match(await page.title(),/Matéria B/);
   assert.equal(await page.locator('.message.quiz').count(),0,'a matéria nova nasce sem o card da anterior');
  });

  await s.step('volta para A e o histórico da conversa reaparece',async()=>{
   await page.locator('#course-tabs button[data-id="A"]').click();
   await page.waitForFunction(()=>document.querySelector('#course-tabs button[data-id="A"]')?.classList.contains('active'),undefined,{timeout:30000});
   await statusOnline(page,{timeout:30000});
   await page.waitForFunction(()=>document.querySelector('#messages').textContent.includes('sessão da A')||document.querySelector('#messages').textContent.includes('quiz durante a troca'),undefined,{timeout:20000});
  });

  await s.step('⌘Tab percorre B, GeoGebra, Livros, Livre e volta para A',async()=>{
   const enabled=()=>page.waitForFunction(()=>[...document.querySelectorAll('#course-tabs button[role="tab"]:not(#review-tab)')].every(b=>!b.disabled),undefined,{timeout:30000});
   await page.keyboard.press('ControlOrMeta+Tab');
   await page.waitForFunction(()=>document.querySelector('#course-tabs button[data-id="B"]')?.classList.contains('active'),undefined,{timeout:60000});
   await enabled();
   await page.keyboard.press('ControlOrMeta+Tab');
   await page.waitForFunction(()=>document.querySelector('#references').classList.contains('ggb'),undefined,{timeout:30000});
   assert.equal(await page.locator('#course-tabs button[data-id="geogebra"]').getAttribute('aria-selected'),'true');
   await enabled();
   await page.keyboard.press('ControlOrMeta+Tab');
   await page.waitForFunction(()=>document.querySelector('#livros-tab')?.getAttribute('aria-selected')==='true',undefined,{timeout:30000});
   assert.equal(await page.evaluate(()=>document.querySelector('#references').classList.contains('ggb')),false,'em Livros o GeoGebra já saiu');
   await enabled();
   await page.keyboard.press('ControlOrMeta+Tab');
   await page.waitForFunction(()=>document.querySelector('#course-tabs button[data-id="mesa-free"]')?.classList.contains('active'),undefined,{timeout:30000});
   assert.equal(await page.evaluate(()=>document.querySelector('#references').classList.contains('ggb')),false,'da Livre o GeoGebra já saiu');
   await enabled();
   await page.keyboard.press('ControlOrMeta+Tab');
   await page.waitForFunction(()=>document.querySelector('#course-tabs button[data-id="A"]')?.classList.contains('active'),undefined,{timeout:30000});
   assert.equal(await page.evaluate(()=>document.querySelector('#references').classList.contains('ggb')),false);
   await statusOnline(page,{timeout:30000});
  });

  await s.step('GeoGebra liga/desliga sem sujar o título e preserva o PDF ao voltar',async()=>{
   await page.locator('#course-tabs button[data-id="geogebra"]').click();
   await page.waitForFunction(()=>document.querySelector('#references').classList.contains('ggb'),undefined,{timeout:30000});
   assert.equal(await page.locator('#course-tabs button[data-id="geogebra"]').getAttribute('aria-selected'),'true');
   assert.equal(await page.locator('#course-tabs button[data-id="A"]').getAttribute('aria-selected'),'false');
   await page.locator('#course-tabs button[data-id="A"]').click();
   await page.waitForFunction(()=>!document.querySelector('#references').classList.contains('ggb'),undefined,{timeout:15000});
   assert.equal(await page.locator('#course-tabs button[data-id="A"]').getAttribute('aria-selected'),'true');
   await statusOnline(page,{timeout:30000});
  });

  await s.step('estado para o reinício: tema, painel escondido, rascunho',async()=>{
   await pickTheme(page,'light');
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');
   await page.locator('#study-menu .nav-trigger').click();
   await page.locator('#reference-toggle').click();
   assert.equal(await page.locator('.pdf-panel').nth(1).isHidden(),true);
   await page.keyboard.press('Escape');
   await fillStudyTitle(page,'Lista 3 · questão 1');
   await page.locator('#prompt').fill('rascunho para voltar');
   // densidade e override de atalho (localStorage) para o reinício
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   await page.locator('#settings-tab-avisos').click();
   await page.locator('#density-mode [data-level="compacta"]').click();
   await page.waitForFunction(()=>document.body.classList.contains('dense'));
   await page.keyboard.press('Escape'); /* #624: seção ao vivo sem Cancelar */
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
   await page.evaluate(()=>localStorage.setItem('mesa.keys',JSON.stringify({v:1,overrides:{'pdf-find':'Mod+j'}})));
   await page.evaluate(()=>localStorage.setItem('mesa.notify','both'));
   // minimiza o 1º leitor e inverte as cores: layout por documento
   await moreClick(page.locator('.pdf-panel').first(),'.invert');
   await page.waitForFunction(()=>document.querySelector('.pdf-panel .pdf-viewport')?.classList.contains('inverted'));
   await moreClick(page.locator('.pdf-panel').first(),'.collapse');
   await page.waitForFunction(()=>document.querySelector('.pdf-panel').classList.contains('minimized'));
   const desk=await pollUntil(()=>readDesk(s.runtime),state=>{
    const course=state?.courseStates?.A||{};
    return state?.theme==='light'&&course.pdfs?.[0]?.minimized===true&&course.pdfs?.[0]?.invert===true&&course.study?.title==='Lista 3 · questão 1'&&(course.draft||state.draft)==='rascunho para voltar';
   },{what:'desk.json com tema, leitor minimizado/invertido, título de estudo e rascunho'});
   assert.equal(desk.theme,'light');
   const st=desk.courseStates?.A||{};
   assert.equal(st.referenceVisible===false||desk.referenceVisible===false,true,'referenceVisible=false precisa persistir');
   assert.equal(st.draft||desk.draft,'rascunho para voltar');
   assert.equal(st.study?.title,'Lista 3 · questão 1','o título de estudo precisa persistir');
   assert.equal(st.pdfs?.[0]?.minimized,true,'minimized precisa persistir');
   assert.equal(st.pdfs?.[0]?.invert,true,'invert precisa persistir');
  });

  await s.step('reinício: aba, tema, painel e rascunho voltam iguais',async()=>{
   await s.close();
   s.errors=[];
   await s.launch({env:{LEARNING_VAULT:s.runtime,FAKE_OPENCODE_MCP_CALL:JSON.stringify({name:'quiz',input:{question:'Quiz da troca',options:[{label:'A'},{label:'B'}],correctAnswer:'A'}})}});
   const p2=s.page;
   await p2.waitForSelector('.pdf-panel',{timeout:30000});
   await p2.waitForFunction(()=>document.querySelector('#course-tabs button[data-id="A"]')?.classList.contains('active'),undefined,{timeout:30000});
   assert.equal(await p2.evaluate(()=>document.documentElement.dataset.theme),'light');
   assert.equal(await p2.locator('#composer-field').evaluate(el=>el.value),'rascunho para voltar');
   assert.equal(await p2.locator('.pdf-panel').nth(1).isHidden(),true);
   assert.equal(await p2.locator('#reference-toggle').getAttribute('aria-pressed'),'false');
   assert.equal(await p2.locator('#exercise-title').inputValue(),'Lista 3 · questão 1');
   assert.equal(await p2.locator('.pdf-panel').first().evaluate(el=>el.classList.contains('minimized')),true,'o leitor volta minimizado');
   assert.equal(await p2.locator('.pdf-panel').first().locator('.invert').getAttribute('aria-pressed'),'true');
   assert.match(await p2.title(),/Matéria A/);
   await statusOnline(p2,{timeout:30000});
  });

  await s.step('reinício: densidade e atalho remapeado continuam valendo',async()=>{
   const p2=s.page;
   assert.equal(await p2.evaluate(()=>document.body.classList.contains('dense')),true,'body.dense volta do localStorage');
   assert.equal(await p2.evaluate(()=>window.mesaKeys.effective('pdf-find')),'Mod+j','override volta do localStorage');
   await p2.keyboard.press('ControlOrMeta+,');
   await p2.waitForSelector('#settings-dialog[open]');
   assert.deepEqual(await p2.locator('#notify-mode input').evaluateAll(es=>es.map(e=>[e.id,e.checked])),[['notify-sound',true],['notify-desktop',true],['notify-focused',false]],'o modo legado "both" volta migrado');
   await p2.locator('#settings-dialog button[value="cancel"]').last().click();
   await p2.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
   await moreClick(p2.locator('.pdf-panel').first(),'.collapse');
   await p2.waitForFunction(()=>!document.querySelector('.pdf-panel').classList.contains('minimized'));
   await p2.keyboard.press('ControlOrMeta+j');
   await p2.waitForFunction(()=>{const form=document.querySelector('.pdf-panel .pdf-find');return form&&!form.hidden&&document.activeElement===form.querySelector('input');},undefined,{timeout:5000});
   await p2.keyboard.press('Escape');
   await p2.waitForFunction(()=>document.querySelector('.pdf-panel .pdf-find')?.hidden===true,undefined,{timeout:5000});
  });

  await s.step('sem erros de página nos dois boots',async()=>{
   assert.deepEqual(s.errors,[]);
  });
 }finally{await s.close();}
 s.finish();
}

/* ------------------------------------------------------------------ */
/* H7: flags do desk                                                   */
/* ------------------------------------------------------------------ */
if(only('flags')){
 const s=new Scenario('flags combinacoes e salvar');
 try{
  seedCourse(s.runtime,'Flags');
  fs.writeFileSync(path.join(s.runtime,'learning','Courses','Flags','Limites.pdf'),tinyPdf('Limites',2));
  fs.writeFileSync(path.join(s.runtime,'learning','Courses','Flags','Formul.pdf'),tinyPdf('Formulário',2));
  writeDeskJson(s.runtime,{courseId:'Flags'});
  writeConfigJson(s.runtime,{vaultPath:s.runtime,courses:[{id:'Flags',name:'Matéria de teste',path:path.join(s.runtime,'learning','Courses','Flags')}],desk:{refsToggle:false,endDay:false,studyContext:false,calculator:false,conferir:false,xournal:false,title:'Mesa da Flags'}});
  await s.launch({env:{LEARNING_VAULT:s.runtime,FAKE_OPENCODE_MCP_CALL:JSON.stringify({name:'quiz',input:{question:'Quiz da troca',options:[{label:'A'},{label:'B'}],correctAnswer:'A'}})}});
  const page=s.page;
  await page.waitForSelector('.pdf-panel',{timeout:30000});

  await s.step('título do desk vira título da janela, sem marca no cabeçalho',async()=>{
   assert.equal(await page.locator('header .brand').count(),0,'a marca saiu do cabeçalho (v1.0.2)');
   assert.match(await page.title(),/^Mesa da Flags/);
  });

  await s.step('todos os controles das flags ficam escondidos',async()=>{
   for(const sel of ['#include-refs','#calculator','#calc-divider','#check'])assert.equal(await page.locator(sel).isHidden(),true,`${sel} devia sumir`);
   assert.equal(await page.locator('#study-context').evaluate(el=>el.hidden),true,'#study-context devia sumir');
   await page.locator('#study-menu .nav-trigger').click();
   assert.equal(await page.locator('#xournal').isHidden(),true);
   assert.equal(await page.locator('#end-day').getAttribute('hidden'),'','a flag endDay esconde o item do menu');
   await page.keyboard.press('Escape');
  });

  await s.step('sem botão de referências o contexto envia os dois painéis',async()=>{
   await page.waitForFunction(()=>document.querySelector('.pdf-panel .pdf-document')?.children.length>0,undefined,{timeout:30000});
   const summary=await page.locator('#context-summary').textContent();
   assert.equal(await page.locator('#include-refs').getAttribute('aria-pressed'),'true');
   assert.match(summary,/Limites\.pdf p\.\s?1, \S+\.pdf p\.\s?1/,'com a flag desligada as referências dos dois painéis continuam no contexto (os dois nomeados, #789)');
   assert.doesNotMatch(summary,/Enunciado|Lista/,'sem studyContext o título de estudo não entra');
  });

  await s.step('Salvar nas Configurações preserva as flags',async()=>{
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   await page.locator('#settings-save').click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open,undefined,{timeout:15000});
   await page.waitForTimeout(800);// espera fixa: "nada reaparece em 0,8 s" — depois de Salvar os controles escondidos continuam escondidos
   for(const sel of ['#include-refs','#calculator','#check'])assert.equal(await page.locator(sel).isHidden(),true,`${sel} devia continuar escondido depois de Salvar`);
   assert.equal(await page.locator('#study-context').evaluate(el=>el.hidden),true,'#study-context devia continuar escondido depois de Salvar');
   await page.locator('#study-menu .nav-trigger').click();
   assert.equal(await page.locator('#xournal').isHidden(),true);
   assert.equal(await page.locator('#end-day').getAttribute('hidden'),'','a flag endDay segue escondendo o item do menu');
   await page.keyboard.press('Escape');
   const cfg=JSON.parse(fs.readFileSync(path.join(s.runtime,'config.json'),'utf8'));
   assert.equal(cfg.desk.refsToggle,false);assert.equal(cfg.desk.endDay,false);assert.equal(cfg.desk.studyContext,false);assert.equal(cfg.desk.calculator,false);assert.equal(cfg.desk.conferir,false);assert.equal(cfg.desk.xournal,false);
  });

  await s.step('sem erros de página',async()=>{
   assert.deepEqual(s.errors,[]);
  });
 }finally{await s.close();}
 s.finish();
}

/* ------------------------------------------------------------------ */
/* H8: painéis (1 vs 2), needsSetup e nomes                               */
/* ------------------------------------------------------------------ */
if(only('config')){
 const s=new Scenario('config paineis e needs-setup');
 try{
  seedCourse(s.runtime,'A');
  writeDeskJson(s.runtime,{courseId:'A'});
  writeConfigJson(s.runtime,{vaultPath:s.runtime,courses:[{id:'A',name:'A & B <c>',path:path.join(s.runtime,'learning','Courses','A')}],desk:{panels:[{label:'Lista'},{label:'Tabela de apoio',toggle:'Tabela'}]}});
  fs.writeFileSync(path.join(s.runtime,'learning','Courses','A','Lista.pdf'),tinyPdf('Lista',2));
  fs.writeFileSync(path.join(s.runtime,'learning','Courses','A','Tabela.pdf'),tinyPdf('Tabela',2));
  await s.launch();
  const page=s.page;
  await page.waitForSelector('.pdf-panel',{timeout:30000});

  await s.step('dois painéis com rótulos e toggle customizados',async()=>{
   assert.equal(await page.locator('.pdf-panel').count(),2);
   assert.deepEqual(await page.locator('.pdf-panel > .pdf-title > strong').allTextContents(),['Lista','Tabela de apoio']);
   await page.waitForFunction(()=>document.querySelector('#reference-toggle')?.textContent.trim()==='Tabela');
   await page.locator('#study-menu .nav-trigger').click();
   assert.equal((await page.locator('#reference-toggle').textContent()).trim(),'Tabela');
   assert.equal(await page.locator('#reference-toggle').isHidden(),false);
   await page.keyboard.press('Escape');
  });

  await s.step('nome de matéria com & e < vira texto, não markup',async()=>{
   // a aba da matéria, por id: a primeira aba da barra é a Livre, não a matéria A
   const html=await page.evaluate(()=>{const tab=document.querySelector('#course-tabs button[role="tab"][data-id="A"]');return {text:tab.textContent,childElements:tab.children.length,inner:tab.innerHTML};});
   assert.equal(html.text,'A & B <c>');
   assert.equal(html.childElements,0,'a aba é texto puro');
   assert.ok(html.inner.includes('&amp;'),'o markup escapa o &');
  });

  await s.step('sem erros de página',async()=>{
   assert.deepEqual(s.errors,[]);
  });
 }finally{await s.close();}
 s.finish();

 const s2=new Scenario('config um painel e setup inicial');
 try{
  const pdfs=path.join(s2.runtime,'apostilas');
  fs.mkdirSync(pdfs,{recursive:true});
  fs.writeFileSync(path.join(pdfs,'Apostila.pdf'),tinyPdf('Apostila'));
  writeDeskJson(s2.runtime,{courseId:'U'});
  writeConfigJson(s2.runtime,{vaultPath:'',courses:[],desk:{panels:[{label:'Apostila',prefer:['apostila']}]}});
  await s2.launch();
  const page=s2.page;
  await page.waitForSelector('body[data-first-run="true"]',{timeout:30000});

  await s2.step('setup inicial cai direto na tela de passos, sem diálogo',async()=>{
   assert.equal(await page.locator('dialog[open]').count(),0,'a primeira abertura não abre diálogo');
   assert.equal(await page.locator('#setup-card').getAttribute('data-step'),'welcome');
   assert.equal(await page.evaluate(()=>document.activeElement?.id),'setup-next');
  });

  await s2.step('as Configurações abrem com o título normal e uma linha de matéria em branco',async()=>{
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]',{timeout:5000});
   assert.equal(await page.locator('#settings-title').textContent(),'Configurações');
   assert.equal(await page.locator('#cfg-courses .cfg-course').count(),1,'lista vazia vira uma linha em branco');
   assert.equal(await page.locator('#cfg-courses .cfg-name').inputValue(),'');
   await page.locator('#settings-dialog button[value="cancel"]').last().click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
   assert.equal(await page.evaluate(()=>document.body.dataset.firstRun),'true','cancelar não tira da primeira abertura');
  });

  await s2.step('um painel: nome + pasta + Criar a matéria, o toggle do 2º leitor some e o grid fica single',async()=>{
   await s2.app.evaluate(({dialog},folder)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]});},pdfs);
   await page.locator('#first-run-help').click();
   await page.locator('#setup-skip-tour').click();
   await page.locator('#first-run-name').fill('Apostila de teste');
   await page.locator('#setup-next').click();
   await page.locator('#first-run-pick').click();
   await page.waitForFunction(()=>!document.querySelector('#setup-next').disabled);
   await page.locator('#setup-next').click();
   await page.locator('#setup-next').click();
   assert.equal(await page.locator('#setup-card').getAttribute('data-step'),'tools','#326: o passo Abas vem antes do Pronto');
   await page.locator('#setup-next').click();
   assert.equal(await page.locator('#setup-card').getAttribute('data-step'),'ready');
   await page.locator('#setup-next').click();
   await page.waitForFunction(()=>!document.body.dataset.firstRun,undefined,{timeout:30000});
   await page.waitForSelector('.pdf-panel',{timeout:30000});
   assert.equal(await page.locator('.pdf-panel').count(),1);
   await page.locator('#study-menu .nav-trigger').click();
   assert.equal(await page.locator('#reference-toggle').isHidden(),true);
   await page.keyboard.press('Escape');
   assert.equal(await page.locator('#pdf-grid').getAttribute('class'),'single');
  });

  await s2.step('reabrir Configurações volta ao título normal',async()=>{
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   assert.equal(await page.locator('#settings-title').textContent(),'Configurações');
   await page.locator('#settings-dialog button[value="cancel"]').last().click();
  });

  await s2.step('sem erros de página',async()=>{
   assert.deepEqual(s2.errors,[]);
  });
 }finally{await s2.close();}
 s2.finish();
}

/* ------------------------------------------------------------------ */
/* H9: turno preso (stall) — Encerrar e abas durante o busy             */
/* ------------------------------------------------------------------ */
if(only('busy')){
 const s=new Scenario('busy encerrar e abas');
 try{
  seedCourse(s.runtime,'A');seedCourse(s.runtime,'B');
  writeDeskJson(s.runtime,{courseId:'A'});
  writeConfigJson(s.runtime,{vaultPath:s.runtime,courses:[{id:'A',name:'Matéria A',path:path.join(s.runtime,'learning','Courses','A')},{id:'B',name:'Matéria B',path:path.join(s.runtime,'learning','Courses','B')}]});
  await s.launch({env:{LEARNING_VAULT:s.runtime,FAKE_OPENCODE_CHAOS:'stall'}});
  const page=s.page;
  await page.waitForSelector('.pdf-panel',{timeout:30000});
  await statusOnline(page);

  await s.step('Encerrar por hoje recusa durante o turno',async()=>{
   await page.locator('#prompt').fill('responda e trave');
   await page.locator('#send').click();
   await page.waitForFunction(()=>document.querySelector('#send').disabled,undefined,{timeout:10000});
   assert.equal(await page.locator('#stop').isHidden(),false,'Parar aparece no turno');
   /* #42: as outras matérias travam (com a dica); a atual fica livre — voltar a ela não troca contexto. */
   /* Caderno e Livros não trocam de matéria, então ficam livres no turno (core/tabsview.bend, courseTabs.tools). */
   const locks=await page.evaluate(()=>[...document.querySelectorAll('#course-tabs button[role="tab"]:not(#review-tab):not(#livros-tab)')].map(b=>({id:b.dataset.id,active:b.classList.contains('active'),disabled:b.disabled,title:b.getAttribute('title')||b.dataset.tip||''})));
   assert.equal(locks.filter(b=>!b.active).every(b=>b.disabled),true,`as outras abas travam no turno (${JSON.stringify(locks)})`);
   assert.equal(locks.find(b=>b.active)?.disabled,false,'a aba da matéria atual fica livre no turno');
   assert.equal(locks.filter(b=>!b.active&&b.id!=='geogebra').every(b=>b.title==='Espere a resposta terminar para trocar de matéria'),true,'as travadas dizem por quê');
   await openEndDay(page);
   await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('Pare a resposta'),undefined,{timeout:5000});
   assert.equal(await page.evaluate(()=>document.querySelector('#end-day-dialog').open),false,'o diálogo não abre no meio do turno');
  });

  await s.step('atalhos de aba durante o turno travado (documenta o herdado)',async()=>{
   // atalho não respeita o disabled das abas (herdado): ⌘3 liga o GeoGebra no meio do turno (#326: A, B, GeoGebra, Livros, Livre)
   await page.keyboard.press('ControlOrMeta+3');
   await page.waitForFunction(()=>document.querySelector('#references').classList.contains('ggb'),undefined,{timeout:10000});
   s.note('⌘3 liga o GeoGebra mesmo com as abas desabilitadas (atalho ignora o disabled; herdado do Electron)');
   await page.keyboard.press('ControlOrMeta+1');
   await page.waitForFunction(()=>!document.querySelector('#references').classList.contains('ggb'),undefined,{timeout:10000});
   // ⌘2 tenta trocar de matéria, mas o turno continua aberto.
   await page.keyboard.press('ControlOrMeta+2');
   await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('Pare a resposta antes de trocar'),undefined,{timeout:25000});
   assert.equal(await page.evaluate(()=>[...document.querySelectorAll('#course-tabs button[role="tab"]:not(#review-tab)')].find(b=>b.classList.contains('active'))?.dataset.id),'A');
   assert.equal(await page.locator('#send').isDisabled(),true,'o turno continua preso (o stop é do usuário)');
   const tabStates=await page.evaluate(()=>[...document.querySelectorAll('#course-tabs button[role="tab"]:not(#review-tab)')].map(b=>[b.dataset.id||b.id,b.disabled]));
   s.note(`depois da recusa as abas ficam ${JSON.stringify(tabStates)} com o turno preso (estado herdado)`);
  });

  await s.step('Salvar Configurações durante o turno espera o fim da resposta',async()=>{
   /* #42: sem mudança, Salvar só fecha; com mudança, o rodapé explica e o Salvar fica desligado. */
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   await page.locator('#settings-save').click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open,undefined,{timeout:5000});
   await page.keyboard.press('ControlOrMeta+,');
   await page.waitForSelector('#settings-dialog[open]');
   await page.locator('#settings-tab-mesa').click();
   await page.locator('#cfg-title').fill('Mesa durante o turno');
   await page.waitForFunction(()=>document.querySelector('#settings-save').disabled&&document.querySelector('#settings-hint').textContent.includes('O tutor está respondendo'),undefined,{timeout:5000});
   assert.equal(await page.evaluate(()=>document.querySelector('#settings-dialog').open),true,'o diálogo fica aberto para o usuário salvar depois');
   await page.locator('#settings-dialog button[value="cancel"]').last().click();
   await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
  });

  await s.step('Esc com diálogo aberto não aborta o turno',async()=>{
   await page.keyboard.press('ControlOrMeta+/');
   await page.waitForSelector('#help-dialog[open]');
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('#help-dialog').open);
   assert.equal(await page.locator('#send').isDisabled(),true,'o turno segue preso: Esc fechou só o diálogo');
   assert.equal(await page.locator('#stop').isHidden(),false,'Parar continua disponível');
  });

  await s.step('sem erros de página',async()=>{
   assert.deepEqual(s.errors,[]);
  });
 }finally{await s.close();}
 s.finish();
}

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
const failed=all.filter(e=>!e.ok);
console.log(`\n==== hunt-shell: ${all.length} cenários, ${all.filter(e=>e.ok).length} ok, ${failed.length} com falha ====`);
for(const entry of failed){
 console.log(`- ${entry.title}: ${entry.failures.map(f=>f.name).join(' | ')}`);
}
console.log(`artefatos: ${ART}`);
if(failed.length)process.exitCode=1;
