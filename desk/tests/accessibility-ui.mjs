import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,tinyPdf,resizeWindow,screenshotDirectory,setTheme} from './helpers.mjs';
import {layoutStable,pollUntil} from './waits.mjs';

/* Acessibilidade (Aparência e avisos): reduzir movimento, tamanho da interface,
   mais contraste e sublinhar links. Prova os padrões de hoje, que cada escolha
   vale na hora e no app inteiro, os contrastes do "mais contraste" (texto
   secundário ≥ 7:1, borda ≥ 3:1, nos dois temas), que o desk.json guarda e o
   config.json não, e que tudo volta ao reabrir. PDF sintético. */

const SHOT_DIR=screenshotDirectory('acessibilidade');

async function boot(runtime,errors){
 const app=await launchDesk({runtime,pi:false});
 const page=await app.firstWindow();
 page.on('pageerror',error=>errors.push(error.message));
 await page.waitForSelector('.pdf-panel canvas',{timeout:30000});
 await resizeWindow(app,page,1440,900);
 await layoutStable(page,'main');
 return {app,page};
}

async function openAppearance(page){
 await page.keyboard.press('ControlOrMeta+,');
 await page.waitForSelector('#settings-dialog[open]');
 await page.locator('#settings-tab-avisos').click();
 await page.locator('#a11y-mode').scrollIntoViewIfNeeded();
}

const savedA11y=runtime=>{try{return JSON.parse(fs.readFileSync(path.join(runtime,'desk.json'),'utf8')).a11y;}catch{return null;}};

/* Cores resolvidas e contraste (WCAG) de --muted, --faint e --border sobre --surface. */
const palette=page=>page.evaluate(()=>{
 const resolve=value=>{const probe=document.createElement('i');probe.style.color=value;document.body.append(probe);const color=getComputedStyle(probe).color;probe.remove();return color;};
 const rgb=text=>(/rgba?\(([^)]+)\)/.exec(text)?.[1]||'0,0,0').split(/[,\s/]+/).filter(Boolean).slice(0,3).map(Number);
 const lum=([r,g,b])=>{const f=c=>{c/=255;return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4;};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
 const ratio=(a,b)=>{const [x,y]=[lum(rgb(a)),lum(rgb(b))].sort((p,q)=>q-p);return (x+0.05)/(y+0.05);};
 const surface=resolve('var(--surface)');
 return {muted:ratio(resolve('var(--muted)'),surface),faint:ratio(resolve('var(--faint)'),surface),border:ratio(resolve('var(--border)'),surface),mutedColor:resolve('var(--muted)')};
});

await withArtifacts('acessibilidade',async ctx=>{
 const runtime=ctx.runtime=newRuntime('accessibility');
 const course=seedCourse(runtime,'Test');
 fs.writeFileSync(path.join(course,'Leitura.pdf'),tinyPdf('texto sintetico'));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Cálculo I',path:course}],desk:{panels:[{label:'Lista',prefer:['Leitura']}],pinnedExtensions:false}});
 writeDeskJson(runtime,{courseId:'Test'});
 const errors=[];
 let {app,page}=await boot(runtime,errors);
 ctx.app=app;

 /* 1. Padrões: nada muda para quem não mexe. */
 const before=await page.evaluate(()=>({
  data:{...document.documentElement.dataset},
  slow:getComputedStyle(document.documentElement).getPropertyValue('--t-slow').trim(),
  width:window.innerWidth,
 }));
 assert.equal(before.data.motion,undefined);
 assert.equal(before.data.contrast,undefined);
 assert.equal(before.data.underlineLinks,undefined);
 const plain=await palette(page);

 await openAppearance(page);
 const group=await page.evaluate(()=>({
  label:document.querySelector('#a11y-label')?.textContent.trim(),
  labels:['motion','scale','contrast','underline'].map(k=>document.querySelector(`#a11y-mode span[data-i18n="settings.a11y.${k}"]`)?.textContent.trim()),
  note:document.querySelector('#a11y-motion-note')?.textContent.trim(),
  scales:[...document.querySelectorAll('#a11y-scale [role="radio"]')].map(o=>o.textContent),
  scale:document.querySelector('#a11y-scale [aria-checked="true"]')?.dataset.level,
  checked:['#a11y-motion','#a11y-contrast','#a11y-underline'].map(s=>document.querySelector(s).checked),
  beforeNotify:!!(document.querySelector('#a11y-mode').compareDocumentPosition(document.querySelector('#notify-mode'))&Node.DOCUMENT_POSITION_FOLLOWING),
 }));
 assert.equal(group.label,'Acessibilidade');
 assert.equal(group.labels[0],'Reduzir movimento');
 assert.equal(group.labels[1],'Tamanho da interface');
 assert.deepEqual(group.labels.slice(2),['Mais contraste','Sublinhar links']);
 assert.equal(group.note,'Desligado, a Summa segue o sistema.');
 assert.deepEqual(group.scales,['90%','100%','110%','125%','150%']);
 assert.equal(group.scale,'1');
 assert.deepEqual(group.checked,[false,false,false]);
 assert.equal(group.beforeNotify,true);
 await page.locator('#a11y-mode').screenshot({path:path.join(SHOT_DIR,'grupo-claro.png')});

 /* 2. Cada escolha vale na hora. */
 await page.locator('#a11y-motion').check();
 assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--t-slow').trim()),'0s','reduzir movimento zera as animações longas');
 await page.locator('#a11y-contrast').check();
 for(const [mode,tag] of [['light','claro'],['dark','escuro']]){
  await setTheme(page,mode);
  const more=await palette(page);
  assert.ok(more.muted>=7,`${tag}: texto secundário com ${more.muted.toFixed(2)}:1 (esperado ≥ 7)`);
  assert.ok(more.faint>=4.5,`${tag}: texto fraco com ${more.faint.toFixed(2)}:1 (esperado ≥ 4,5)`);
  assert.ok(more.border>=3,`${tag}: borda com ${more.border.toFixed(2)}:1 (esperado ≥ 3)`);
  await page.locator('#settings-dialog').screenshot({path:path.join(SHOT_DIR,`contraste-${tag}.png`)});
 }
 await setTheme(page,'light');
 assert.notEqual((await palette(page)).mutedColor,plain.mutedColor,'mais contraste muda o texto secundário');
 await page.locator('#a11y-underline').check();
 /* Um link de verdade e um botão com cara de link (sondas no diálogo). */
 const underline=await page.evaluate(()=>{
  const host=document.querySelector('#settings-sec-avisos');
  const link=Object.assign(document.createElement('a'),{href:'#sonda',textContent:'link'});
  const button=Object.assign(document.createElement('button'),{type:'button',className:'set-link',textContent:'botão'});
  host.append(link,button);
  const lines=[link,button].map(el=>getComputedStyle(el).textDecorationLine);
  link.remove();button.remove();
  return lines;
 });
 assert.deepEqual(underline,['underline','underline'],'links e botões com cara de link ficam sublinhados');
 await page.locator('#a11y-scale [data-level="1.25"]').click();
 await pollUntil(()=>page.evaluate(()=>window.innerWidth),width=>Math.abs(width-before.width/1.25)<=2,{timeout:5000,interval:100,what:'o zoom de 125%'});
 await page.screenshot({path:path.join(SHOT_DIR,'interface-125.png')});

 /* 3. desk.json guarda; config.json não. */
 await pollUntil(()=>savedA11y(runtime),value=>value?.uiScale===1.25&&value.reduceMotion&&value.moreContrast&&value.underlineLinks,{timeout:8000,interval:100,what:'a acessibilidade no desk.json'});
 assert.doesNotMatch(fs.readFileSync(path.join(runtime,'config.json'),'utf8'),/a11y|uiScale|moreContrast/);

 /* 4. Volta ao reabrir. */
 await app.close();
 ({app,page}=await boot(runtime,errors));
 ctx.app=app;
 const reopened=await page.evaluate(()=>({...document.documentElement.dataset}));
 assert.equal(reopened.motion,'reduce');
 assert.equal(reopened.contrast,'more');
 assert.equal(reopened.underlineLinks,'true');
 await pollUntil(()=>page.evaluate(()=>window.innerWidth),width=>Math.abs(width-1440/1.25)<=2,{timeout:5000,interval:100,what:'o zoom volta ao reabrir'});
 await openAppearance(page);
 assert.equal(await page.locator('#a11y-scale [aria-checked=\"true\"]').getAttribute('data-level'),'1.25');
 assert.equal(await page.locator('#a11y-contrast').isChecked(),true);

 /* 5. Desfazer volta ao padrão. */
 await page.locator('#a11y-scale [data-level="1"]').click();
 for(const id of ['#a11y-motion','#a11y-contrast','#a11y-underline'])await page.locator(id).uncheck();
 await pollUntil(()=>page.evaluate(()=>window.innerWidth),width=>Math.abs(width-1440)<=2,{timeout:5000,interval:100,what:'o zoom volta a 100%'});
 assert.deepEqual(await page.evaluate(()=>['motion','contrast','underlineLinks'].map(k=>document.documentElement.dataset[k]??null)),[null,null,null]);
 assert.deepEqual(errors,[]);
});
