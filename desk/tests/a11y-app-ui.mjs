import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,tinyPdf,resizeWindow,setTheme,statusOnline} from './helpers.mjs';
import {layoutStable,pollUntil} from './waits.mjs';

/* Acessibilidade do app: teclado e foco nos popovers/menus, retorno de foco
   no Esc, Home/End nas abas, indicador de foco dos campos de busca, nomes
   acessíveis e contraste AA medido (rosa do erro incluso). Cada seção é a
   regressão de um achado da auditoria (A2–A7, A11). Com A11Y_CAPTURE_DIR, salva
   as capturas do estado focado (antes/depois do anel) nesse diretório. */

const wait=ms=>new Promise(r=>setTimeout(r,ms)); // espera fixa: pausa entre a tecla e a leitura do foco
const activeId=page=>page.evaluate(()=>document.activeElement?.id||document.activeElement?.tagName||'');

await withArtifacts('a11y-app',async ctx=>{
 const runtime=ctx.runtime=newRuntime('a11y-app');
 const course=seedCourse(runtime,'Test');
 fs.writeFileSync(path.join(course,'Leitura.pdf'),tinyPdf('texto sintetico para auditoria'));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Cálculo I',path:course}],desk:{panels:[{label:'Lista',prefer:['Leitura']}],pinnedExtensions:false}});
 writeDeskJson(runtime,{courseId:'Test'});
 const app=ctx.app=await launchDesk({runtime,env:{FAKE_OPENCODE_STREAM:'long',FAKE_OPENCODE_STREAM_DELTAS:'60',FAKE_OPENCODE_STREAM_DELTA_MS:'60'}});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await resizeWindow(app,page,1400,900);
 await statusOnline(page);
 await page.waitForSelector('.pdf-panel canvas',{timeout:30000});
 await layoutStable(page,'main');

 /* Capturas do estado focado (antes/depois): popover do modelo com a busca
    focada e busca do PDF focada, nos dois temas. */
 const capDir=process.env.A11Y_CAPTURE_DIR||'';
 const capture=async()=>{
  if(!capDir)return;
  fs.mkdirSync(capDir,{recursive:true});
  for(const[mode,tag]of[['light','claro'],['dark','escuro']]){
   await setTheme(page,mode);await wait(300);
   await page.locator('#model-indicator').focus();
   await page.keyboard.press('Enter');await wait(600);
   await page.screenshot({path:path.join(capDir,`modelo-foco-${tag}.png`)});
   await page.keyboard.press('Escape');await wait(400);
   await page.locator('.pdf-panel').first().click();
   await page.keyboard.press('ControlOrMeta+f');await wait(500);
   await page.screenshot({path:path.join(capDir,`busca-pdf-${tag}.png`)});
   await page.keyboard.press('Escape');await wait(400);
  }
  await setTheme(page,'light');await wait(300);
 };
 await capture();

 /* A11 (#819): link de salto — invisível sem foco, primeiro Tab o mostra e o
    Enter leva o foco à conversa. */
 await page.evaluate(()=>document.activeElement?.blur());
 const skip=await page.evaluate(()=>{
  const el=document.querySelector('.skip-link'),target=el?document.querySelector(el.getAttribute('href')):null,r=el?.getBoundingClientRect();
  return{texto:el?.textContent.trim()||'',alvo:target?.id||'',tabindex:target?.getAttribute('tabindex')||'',foraDaVista:!r||r.bottom<=0};
 });
 assert.equal(skip.texto,'Pular para o tutor','link de salto com nome acessível');
 assert.equal(skip.alvo,'chat','link de salto aponta para a conversa');
 assert.equal(skip.tabindex,'-1','alvo do salto recebe foco programático');
 assert.equal(skip.foraDaVista,true,'link de salto fora da vista sem foco');
 await page.keyboard.press('Tab');
 await pollUntil(()=>page.evaluate(()=>document.activeElement?.classList.contains('skip-link')||''),value=>value===true,{timeout:8000,interval:100,what:'o link de salto focado no primeiro Tab'});
 const skipVisivel=await page.evaluate(()=>{const r=document.querySelector('.skip-link').getBoundingClientRect();return r.top>=0&&r.height>0;});
 assert.equal(skipVisivel,true,'link de salto visível no foco');
 await page.keyboard.press('Enter');await wait(400);
 assert.equal(await page.evaluate(()=>document.activeElement?.id||''),'chat','Enter no link de salto leva o foco à conversa');
 /* Limpa o hash e o foco na seção: o resto da auditoria parte do estado normal. */
 await page.evaluate(()=>{history.replaceState(null,'',location.pathname);});
 await page.locator('#prompt').focus();

 /* A3: Mais opções do tutor — teclado entra no menu; Esc volta ao gatilho. */
 await page.locator('#chat-more').focus();
 await page.keyboard.press('Enter');await wait(600);
 assert.equal(await page.evaluate(()=>document.activeElement?.closest?.('#chat-more-pop')?.id||''),'chat-more-pop','Enter no Mais opções foca o primeiro item do menu');
 await page.keyboard.press('Escape');await wait(500);
 assert.equal(await activeId(page),'chat-more','Esc no menu devolve o foco ao gatilho');

 /* A4: popover de sessões é não-modal (contrato do sidechat-ui): o foco sai
    para o composer sem armadilha e o popover continua aberto; o Esc fecha. */
 await page.locator('#session-title').focus();
 await page.keyboard.press('Enter');await wait(600);
 assert.equal(await activeId(page),'conv-search','abrir as sessões foca a busca');
 await page.locator('#prompt').fill('rascunho enquanto a lista está aberta');
 await wait(300);
 assert.equal(await page.evaluate(()=>document.querySelector('#conversations-pop')?.hidden),false,'popover segue aberto com o foco no composer');
 await page.keyboard.press('Escape');await wait(500);
 assert.equal(await page.evaluate(()=>document.querySelector('#conversations-pop')?.hidden),true,'Esc fecha o popover mesmo com o foco fora');
 await page.locator('#session-title').focus();
 await page.keyboard.press('Enter');await wait(600);
 await page.keyboard.press('Escape');await wait(500);
 assert.equal(await activeId(page),'session-title','Esc de dentro devolve o foco ao título');

 /* A5: Plano — abre com o foco no gatilho (contrato do study-plan-exams);
    Tab entra no primeiro controle e o Esc devolve o foco ao gatilho. */
 await page.locator('.study-plan-trigger').focus();
 await page.keyboard.press('Enter');await wait(600);
 assert.equal(await page.evaluate(()=>document.activeElement?.classList.contains('study-plan-trigger')),true,'Enter no Plano mantém o foco no gatilho');
 await page.keyboard.press('Tab');await wait(200);
 assert.equal(await page.evaluate(()=>document.activeElement?.closest?.('#study-plan-pop')?.id||''),'study-plan-pop','Tab entra no primeiro controle do Plano');
 await page.keyboard.press('Escape');await wait(500);
 assert.equal(await page.evaluate(()=>document.activeElement?.classList.contains('study-plan-trigger')),true,'Esc no Plano devolve o foco ao gatilho');

 /* A6: abas de matéria — Home/End focam e ativam as pontas. */
 await page.locator('#course-tabs button[role="tab"].active').focus();
 const edge=async key=>{await page.keyboard.press(key);await wait(400);return page.evaluate(()=>({focus:document.activeElement?.dataset?.id||'',selected:document.querySelector('#course-tabs button[aria-selected="true"]')?.dataset?.id||''}));};
 const tabs=await page.evaluate(()=>[...document.querySelectorAll('#course-tabs button[role="tab"]:not([disabled])')].map(b=>b.dataset.id));
 const atEnd=await edge('End');
 assert.equal(atEnd.focus,tabs.at(-1),'End foca a última aba');
 assert.equal(atEnd.selected,tabs.at(-1),'End ativa a última aba');
 const atHome=await edge('Home');
 assert.equal(atHome.focus,tabs[0],'Home foca a primeira aba');
 assert.equal(atHome.selected,tabs[0],'Home ativa a primeira aba');
 await page.locator('#course-tabs button[data-id="Test"]').click();
 await wait(600);

 /* A7: anel de foco nos campos de busca (modelo e PDF), medido computado. */
 await pollUntil(()=>page.evaluate(()=>!document.querySelector('#model-indicator')?.disabled),value=>value===true,{timeout:15000,interval:100,what:'o indicador habilitado depois das trocas de aba'});
 await page.locator('#model-indicator').focus();
 await page.keyboard.press('Enter');
 /* Espera o estado, não um prazo: em runner carregado o popover abre depois
    dos 600 ms e a leitura única via o campo ainda sem foco (flake no Windows). */
 const anelDaBusca=()=>page.evaluate(()=>{const el=document.querySelector('#model-search');if(!el||document.activeElement!==el)return null;const cs=getComputedStyle(el);return`${cs.outlineStyle} ${cs.outlineWidth}`;});
 try{
  await pollUntil(anelDaBusca,value=>value==='solid 2px',{timeout:8000,interval:100,what:'o anel de foco da busca do modelo'});
 }catch{
  /* Sob carga (duas janelas por vez no Windows) o Enter pode se perder: se o
     popover fechou, abre de novo; se abriu sem focar a busca, foca direto. */
  const fechado=await page.evaluate(()=>document.querySelector('#model-pop')?.hidden!==false);
  if(fechado){await page.locator('#model-indicator').focus();await page.keyboard.press('Enter');await wait(300);}
  else await page.locator('#model-search').focus();
  await pollUntil(anelDaBusca,value=>value==='solid 2px',{timeout:8000,interval:100,what:'o anel de foco da busca do modelo (segunda tentativa)'});
 }
 await page.keyboard.press('Escape');await wait(400);
 await page.locator('.pdf-panel').first().click();
 await page.keyboard.press('ControlOrMeta+f');
 await pollUntil(()=>page.evaluate(()=>{const el=document.querySelector('.pdf-find input');if(!el||document.activeElement!==el)return null;const cs=getComputedStyle(el);return`${cs.outlineStyle} ${cs.outlineWidth}`;}),value=>value==='solid 2px',{timeout:8000,interval:100,what:'o anel de foco da busca do PDF'});
 await page.keyboard.press('Escape');await wait(400);

 /* [hidden] de verdade: fechado, o popover sai da vista já — sem esperar a
    transição discreta de display terminar (com a janela sem produzir
    quadros ela trava renderizada, e o `waitFor hidden` do fumaça estoura). */
 await page.locator('#model-indicator').focus();
 await page.keyboard.press('Enter');
 await pollUntil(()=>page.evaluate(()=>document.activeElement?.id||''),id=>id==='model-search',{timeout:8000,interval:100,what:'a busca do modelo focada para o teste do [hidden]'});
 await page.keyboard.press('Escape');await wait(60);
 const closedPop=await page.evaluate(()=>{const el=document.querySelector('#model-pop');return{attr:el.hidden,visibility:getComputedStyle(el).visibility};});
 assert.equal(closedPop.attr,true,'Esc põe o [hidden] no popover do modelo');
 assert.equal(closedPop.visibility,'hidden','popover fechado está invisível já, sem esperar a transição de saída');
 assert.equal(await page.locator('#model-pop').isVisible(),false,'o popover fechado conta como oculto de imediato');

 /* Guarda: nenhum controle visível sem nome acessível; contraste AA do rosa
    do erro e dos textos nos fundos que flutuam, nos dois temas (medido). */
 const unnamed=await page.evaluate(()=>{
  const vis=el=>!!el.getClientRects().length;
  const nameOf=el=>el.getAttribute('aria-label')||el.getAttribute('aria-labelledby')||el.labels?.length&&[...el.labels].map(l=>l.textContent).join(' ')||(el.innerText||el.textContent||'').trim()||(el.tagName==='INPUT'&&el.value)||'';
  return[...document.querySelectorAll('button,a[href],input,select,textarea')].filter(vis).filter(el=>!String(nameOf(el)).trim()).map(el=>el.id||el.className);
 });
 assert.deepEqual(unnamed,[],`controles visíveis sem nome acessível: ${unnamed.join(', ')}`);
 const ratios=await page.evaluate(()=>{
  const resolve=v=>{const p=document.createElement('i');p.style.color=v;document.body.append(p);const c=getComputedStyle(p).color;p.remove();return c;};
  const rgb=t=>(/rgba?\(([^)]+)\)/.exec(t)?.[1]||'0,0,0').split(/[,\s/]+/).filter(Boolean).slice(0,3).map(Number);
  const lum=([r,g,b])=>{const f=c=>{c/=255;return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4;};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
  const ratio=(a,b)=>{const[x,y]=[lum(rgb(a)),lum(rgb(b))].sort((p,q)=>q-p);return(x+0.05)/(y+0.05);};
  const out={};
  for(const bg of['surface','raised','stage','code'])for(const tx of['danger-text','muted','faint'])out[`${tx}/${bg}`]=ratio(resolve(`var(--${tx})`),resolve(`var(--${bg})`));
  out['ring/surface']=ratio(resolve('var(--ring)'),resolve('var(--surface)'));
  return out;
 });
 for(const[pair,value]of Object.entries(ratios)){
  const floor=pair.startsWith('ring/')?3:4.5;
  assert.ok(value>=floor,`${pair} com ${value.toFixed(2)}:1 (esperado ≥ ${floor})`);
 }

 /* A8: divisores focáveis anunciam orientação, limites e valor; a seta
    sincroniza o valor anunciado. */
 const sepAttrs=await page.evaluate(()=>['#divider','#calc-divider','#composer-grip'].map(s=>{const el=document.querySelector(s);return{sel:s,orient:el.getAttribute('aria-orientation'),min:el.getAttribute('aria-valuemin'),max:el.getAttribute('aria-valuemax'),now:el.getAttribute('aria-valuenow')};}));
 assert.equal(sepAttrs[0].orient,'vertical','divisor do tutor é vertical');
 for(const a of sepAttrs)assert.ok(a.min&&a.max&&a.now,`${a.sel} com min/max/now (${a.min}/${a.max}/${a.now})`);
 await page.locator('#divider').focus();
 const chatBefore=Number(await page.evaluate(()=>document.querySelector('#divider').getAttribute('aria-valuenow')));
 await page.keyboard.press('ArrowLeft');await wait(200);
 assert.equal(Number(await page.evaluate(()=>document.querySelector('#divider').getAttribute('aria-valuenow'))),chatBefore+20,'seta no divisor sincroniza o aria-valuenow');
 await page.locator('#composer-grip').focus();
 const gripBefore=Number(await page.evaluate(()=>document.querySelector('#composer-grip').getAttribute('aria-valuenow')));
 await page.keyboard.press('ArrowUp');await wait(200);
 assert.ok(Number(await page.evaluate(()=>document.querySelector('#composer-grip').getAttribute('aria-valuenow')))>gripBefore,'seta para cima na alça aumenta o valor anunciado');

 /* A1: streaming — a bolha fica muda durante a resposta e o container
    anuncia a resposta completa uma vez, ao terminar. */
 await page.locator('#prompt').fill('stream longo, por favor');
 await page.waitForFunction(()=>!document.querySelector('#send')?.disabled,null,{timeout:10000});
 await page.locator('#send').click();
 const liveSamples=[];
 for(let i=0;i<80;i++){
  await wait(200);
  const s=await page.evaluate(()=>{
   const b=[...document.querySelectorAll('#messages .message.assistant')].at(-1);
   const stop=document.querySelector('#stop');
   return{attr:b?.getAttribute('aria-live')??null,len:b?.querySelector('.body')?.textContent.length||0,streaming:!!(stop&&!stop.hidden)};
  });
  if(s.streaming&&s.len>0)liveSamples.push(s);
  if(!s.streaming&&s.len>0&&i>2)break;
 }
 assert.ok(liveSamples.length>=2,`streaming observado por ${liveSamples.length} amostras (esperado ≥ 2)`);
 const finalBubble=await page.evaluate(()=>{const b=[...document.querySelectorAll('#messages .message.assistant')].at(-1);return{attr:b?.getAttribute('aria-live')??null,len:b?.querySelector('.body')?.textContent.length||0};});
 /* Amostra com o texto já final pode cair entre soltar o atributo e esconder
    o Parar; o mudo vale para enquanto o texto ainda cresce. */
 assert.ok(liveSamples.filter(s=>s.len<finalBubble.len).every(s=>s.attr==='off'),'bolha muda (aria-live=off) durante todo o stream');
 assert.equal(finalBubble.attr,null,'ao terminar, a bolha volta a herdar o polite do container');
 assert.ok(finalBubble.len>40,`resposta final completa (${finalBubble.len} caracteres)`);

 /* A1 (lateral): o cartão vivo nasce mudo; o final é um nó novo, anunciado
    uma vez pelo container polite. */
 await page.locator('#sidechat-toggle').click();
 await page.waitForFunction(()=>{const el=document.querySelector('#sidechat');const p=document.querySelector('#sidechat-prompt');return !!el&&!el.hidden&&!!p&&!p.disabled&&!document.querySelector('#sidechat-messages .sidechat-msg.system');},undefined,{timeout:20000});
 await page.locator('#sidechat-prompt').fill('stream longo no lateral');
 await page.locator('#sidechat-prompt').press('Enter');
 const sideLive=[];
 for(let i=0;i<60;i++){
  await wait(200);
  const s=await page.evaluate(()=>{
   const live=document.querySelector('#sidechat-messages .sidechat-msg.live');
   const done=[...document.querySelectorAll('#sidechat-messages .sidechat-msg.assistant')].some(el=>el.querySelector('.sidechat-body')?.textContent.trim().length>0);
   return{attr:live?.getAttribute('aria-live')??null,present:!!live,done};
  });
  if(s.present)sideLive.push(s.attr);
  if(s.done&&!s.present)break;
 }
 assert.ok(sideLive.length>=1,'cartão vivo do lateral observado durante o stream');
 assert.ok(sideLive.every(a=>a==='off'),'cartão vivo do lateral mudo (aria-live=off)');

 /* A2: sessão nova pelo teclado termina com o foco no campo de mensagem. */
 await statusOnline(page).catch(()=>{});
 await page.locator('#new-session').focus();
 await page.keyboard.press('Enter');
 await pollUntil(()=>page.evaluate(()=>document.activeElement?.id||''),id=>id==='prompt',{timeout:30000,interval:200,what:'o foco no campo após a sessão nova'});
 assert.deepEqual(errors,[],`erros de página: ${errors.join(' | ')}`);
});
