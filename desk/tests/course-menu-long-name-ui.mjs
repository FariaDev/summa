// node tests/course-menu-long-name-ui.mjs — nome longo de matéria no seletor compacto.
// Em 900×650 o seletor substitui as abas; a opção de nome longo passava da borda
// do menu (318px de largura, 683px de texto) e cobria o PDF e o tutor. Agora corta
// com reticências dentro do menu, com ou sem o check da ativa, e o nome inteiro fica
// na dica (`title`).
import assert from 'node:assert/strict';
import {withArtifacts,newRuntime,seedCourse,writeConfigJson,launchDesk,statusOnline,freezeMotion,resizeWindow} from './helpers.mjs';

const LONG='Introduction to Mathematical Methods for Engineering and Applied Physics with Computational Modeling and Simulation';

async function openCourseMenu(page){
 await page.locator('#course-menu .nav-trigger').click();
 await page.waitForSelector('#course-menu.open .nav-pop');
 return page.evaluate(()=>{
  const pop=document.querySelector('#course-pop'),edge=pop.getBoundingClientRect().right;
  return [...pop.querySelectorAll('button[data-id]')].map(item=>({
   id:item.dataset.id,title:item.title,
   spills:item.scrollWidth>item.clientWidth||[...item.children].some(child=>child.getBoundingClientRect().right>edge),
  }));
 });
}

await withArtifacts('course-menu-long-name',async ctx=>{
 const runtime=ctx.runtime=newRuntime('course-menu-long-name');
 const calculo=seedCourse(runtime,'Calculo'),longo=seedCourse(runtime,'Longo');
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Calculo',name:'Cálculo I',path:calculo},{id:'Longo',name:LONG,path:longo}],desk:{pinnedExtensions:false}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();
 await resizeWindow(ctx.app,page,900,650,{content:true});
 await statusOnline(page);
 await freezeMotion(page);
 await page.waitForSelector('header.tabs-compact #course-menu .nav-trigger');
 const inactive=await openCourseMenu(page);
 assert.deepEqual(inactive.map(item=>item.spills),[false,false],`nenhuma opção passa da borda do menu: ${JSON.stringify(inactive)}`);
 assert.deepEqual(inactive.map(item=>item.title),['Cálculo I',LONG],'a dica traz o nome inteiro de cada matéria');
 await page.locator('#course-pop button[data-id=Longo]').click();
 await page.waitForFunction(name=>document.querySelector('#course-menu-label')?.textContent===name,LONG,{timeout:15000});
 const active=await openCourseMenu(page);
 assert.equal(active.find(item=>item.id==='Longo')?.spills,false,`a ativa, com o check, também cabe no menu: ${JSON.stringify(active)}`);
 assert.equal(active.find(item=>item.id==='Longo')?.title,LONG,'a ativa mantém o nome inteiro na dica');
});
console.log('course-menu-long-name-ui: ok');
