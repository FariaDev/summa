/* Barra a 900 px na aba Livre (#618) e selects do diálogo "Adicionar PDF a
   uma matéria" (#617), na janela real. As capturas só saem com
   MESA_REVIEW_SHOTS apontado; sem ele o teste mede sem gravar imagem. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {launchDesk,seedCourse,writeConfigJson,writeDeskJson,tinyPdf,withArtifacts,freeMenuClick,resizeWindow,setTheme,freezeMotion,reviewShot,screenshotDirectory} from './helpers.mjs';
import {layoutStable} from './waits.mjs';
import {settle} from './layout-measure.mjs';

const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'livre-barra-dialogo-ui-'));
const course=seedCourse(runtime,'Mesa');
const pdfPath=path.join(course,'sessao-sintetica.pdf');
fs.writeFileSync(pdfPath,tinyPdf('Sessao livre sintetica'));
const panels=[{label:'Enunciado',prefer:[],toggle:''},{label:'Formulário',prefer:[],toggle:'Formulário'}];
writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'Mesa',name:'Mesa',path:course}],desk:{title:'Mesa teste',panels}});
writeDeskJson(runtime,{courseId:'Mesa'});
const SHOT_DIR=screenshotDirectory('livre-617-618');

/* Quantos "Livre" visíveis a barra mostra: o rótulo do seletor único
   (`#course-menu`, só na janela estreita) e a aba (`data-id=mesa-free`). */
async function livresNaBarra(page){
 return page.evaluate(()=>{
  const header=document.querySelector('header');
  const shown=el=>{if(!el)return false;const cs=getComputedStyle(el),r=el.getBoundingClientRect();return r.width>0&&r.height>0&&cs.display!=='none'&&cs.visibility!=='hidden';};
  const alvos=[header.querySelector('#course-menu .nav-trigger'),header.querySelector('#course-tabs [data-id="mesa-free"]')].filter(shown);
  return {
   compact:header.classList.contains('tabs-compact'),
   texts:alvos.map(el=>(el.textContent||'').trim().replace(/\s+/g,' ')),
   count:alvos.filter(el=>(el.textContent||'').trim()==='Livre').length,
  };
 });
}

async function campoDeFormulario(page){
 return page.evaluate(()=>{
  const form=document.querySelector('#free-add-form');
  const campo=el=>{
   const cs=getComputedStyle(el),r=el.getBoundingClientRect();
   return {width:r.width,height:r.height,borderTopWidth:cs.borderTopWidth,borderTopStyle:cs.borderTopStyle,backgroundColor:cs.backgroundColor,backgroundImage:cs.backgroundImage};
  };
  return {
   formWidth:form.getBoundingClientRect().width,
   pdf:campo(document.querySelector('#free-add-pdf')),
   course:campo(document.querySelector('#free-add-course')),
   /* Referência: o select de outro diálogo (Origem do Montar PDF), que segue
      a regra geral `dialog select` dos diálogos da Mesa. */
   referencia:campo(document.querySelector('#free-pdf-source')),
  };
 });
}

await withArtifacts('livre-barra-dialogo-ui',async ctx=>{
 ctx.runtime=runtime;
 const app=await launchDesk({runtime});
 ctx.app=app;
 const page=await app.firstWindow();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.waitForSelector('.pdf-panel');
 await layoutStable(page,'.pdf-panel');
 await freezeMotion(page);

 /* Payload sintético da sessão livre: o mesmo caminho de loadCourse que o
    free-study-ui usa (nenhuma emissão manual substitui a integração). */
 await page.evaluate(()=>{
  window.__freePayload=(over={})=>({
   state:{...(over.state||{})},
   config:over.config,
   library:over.library||[],
   course:over.course||'Livre',
   courseId:over.courseId||'mesa-free',
   courses:over.courses||[{id:'Mesa',name:'Mesa'},{id:'mesa-free',name:'Livre'}],
   preferred:[],pending:over.pending||{items:[]},resume:null,bookmarks:[],review:[],messages:[],
   workspace:{kind:'free',id:'mesa-free',title:'Sessão sintética',materials:[],...(over.workspace||{})},
   session:over.session||'pi-livre-1.jsonl',
   sessions:over.sessions||[{label:'Livre 1',path:'pi-livre-1.jsonl'}],
   captureAvailable:false,detectedPi:'',platform:'darwin',deskVersion:'0.0.0-test',
   engine:over.engine||'pi',
  });
  window.__applyWorkspace=async data=>{
   const state=await import('./src/state.mjs');
   await state.loadCourse(data);
  };
  window.__freeData=async(over={})=>{
   const info=await window.desk.getConfig();
   return window.__freePayload({config:info.config,...over});
  };
 });

 /* Na matéria a 900 px o seletor diz "Mesa" e a aba diz "Livre": um só. */
 await resizeWindow(app,page,900,650);
 await settle(page);
 await page.waitForFunction(()=>document.querySelector('header')?.classList.contains('tabs-compact'));
 const naMateria=await livresNaBarra(page);
 assert.equal(naMateria.count,1,`na matéria a 900 px um "Livre" só na barra (${naMateria.texts})`);

 /* Entra na Livre e captura a barra nos dois tamanhos e temas. */
 await page.evaluate(async()=>window.__applyWorkspace(await window.__freeData({})));
 await page.waitForFunction(()=>!document.querySelector('#free-bar').hidden,undefined,{timeout:20000});
 await settle(page);
 await setTheme(page,'light');
 await resizeWindow(app,page,900,650);await settle(page);
 await page.mouse.move(2,2);await reviewShot(page,SHOT_DIR,'livre-900-claro.png');
 await setTheme(page,'dark');
 await page.mouse.move(2,2);await reviewShot(page,SHOT_DIR,'livre-900-escuro.png');
 await resizeWindow(app,page,1440,900);await settle(page);
 await page.mouse.move(2,2);await reviewShot(page,SHOT_DIR,'livre-1400-escuro.png');
 await setTheme(page,'light');
 await page.mouse.move(2,2);await reviewShot(page,SHOT_DIR,'livre-1400-claro.png');

 /* Com um PDF na sessão, o diálogo Adicionar PDF abre e é capturado. */
 await page.evaluate(async pdf=>{
  const data=await window.__freeData({
   library:[{path:pdf,name:'sessao-sintetica.pdf'}],
   state:{pdfs:[{path:pdf,page:1,zoom:1}]},
   workspace:{materials:[{id:'m1',name:'sessao-sintetica.pdf',path:pdf,kind:'pdf'}]},
  });
  await window.__applyWorkspace(data);
 },pdfPath);
 await page.waitForFunction(()=>!document.querySelector('#free-bar').hidden,undefined,{timeout:20000});
 await resizeWindow(app,page,900,650);await settle(page);
 await setTheme(page,'light');
 await freeMenuClick(page,'#free-add-material');
 await page.waitForSelector('#free-add-dialog[open]');
 assert.ok(await page.locator('#free-add-pdf option').count()>=1,'origem tem o PDF da sessão');
 await page.mouse.move(2,2);await reviewShot(page,SHOT_DIR,'dialogo-adicionar-pdf-900-claro.png');
 await setTheme(page,'dark');
 await page.mouse.move(2,2);await reviewShot(page,SHOT_DIR,'dialogo-adicionar-pdf-900-escuro.png');
 await setTheme(page,'light');
 const campo=await campoDeFormulario(page);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#free-add-dialog').open);

 /* #617: largura cheia de campo de formulário, como nos outros diálogos
    (`#layout-presets-dialog select`, `#dialog-fields select`): sem isto o
    select encolhe ao texto da opção e a seta cola no nome. Borda, fundo e
    seta são a regra geral `dialog select`, a do select de referência. */
 assert.ok(campo.pdf.width>=campo.formWidth-1,`#617: select do PDF em largura cheia (${campo.pdf.width}px de ${campo.formWidth}px)`);
 assert.ok(campo.course.width>=campo.formWidth-1,`#617: select de destino em largura cheia (${campo.course.width}px de ${campo.formWidth}px)`);
 for(const [nome,atual] of [['PDF',campo.pdf],['destino',campo.course]]){
  assert.equal(atual.borderTopWidth,campo.referencia.borderTopWidth,`#617: borda do select de ${nome} igual à dos outros diálogos`);
  assert.equal(atual.borderTopStyle,campo.referencia.borderTopStyle,`#617: estilo de borda do select de ${nome} igual ao dos outros diálogos`);
  assert.equal(atual.backgroundColor,campo.referencia.backgroundColor,`#617: fundo do select de ${nome} igual ao dos outros diálogos`);
  assert.ok(atual.backgroundImage.includes('data:image/svg'),`#617: select de ${nome} com a seta dos outros diálogos`);
 }

 /* #618: na Livre a 900 px o nome não se repete; a 1400 px sobra a aba. */
 await resizeWindow(app,page,900,650);await settle(page);
 const naLivre900=await livresNaBarra(page);
 assert.equal(naLivre900.count,1,`#618: na Livre a 900 px um "Livre" só na barra (${naLivre900.texts})`);
 await resizeWindow(app,page,1440,900);await settle(page);
 const naLivre1400=await livresNaBarra(page);
 assert.equal(naLivre1400.count,1,`na Livre a 1400 px um "Livre" só na barra (${naLivre1400.texts})`);
 assert.deepEqual(errors,[],`sem erro de página (${errors})`);
});
