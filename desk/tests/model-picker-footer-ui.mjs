// node tests/model-picker-footer-ui.mjs — #567: com o seletor de modelo aberto e
// a janela limitando a altura do popover, o rodapé ("Esforço" e "Começar as
// sessões novas com este modelo") fica fora da lista que rola. Nenhum retângulo
// do rodapé cruza uma opção visível, e a opção marcada do esforço e a caixa do
// padrão recebem o clique em vez da linha que passava por cima. Mede em
// 1400×900 e 900×650, que é onde a varredura da #549 achou o defeito.
import assert from 'node:assert/strict';
import {
 withArtifacts,newRuntime,seedCourse,seedNativeSession,writeConfigJson,writeDeskJson,launchDesk,statusOnline,
 freezeMotion,resizeWindow,openModelPop
} from './helpers.mjs';
import {nextFrames} from './waits.mjs';

/* O rodapé e a parte visível de cada opção, com o recorte da lista: uma linha
   que continua abaixo do scrollport não conta como visível, mesmo que o
   `getBoundingClientRect` dela atravesse o pai (o `overflow-y:auto` corta). */
const measure=page=>page.evaluate(()=>{
 const rect=el=>{const box=el.getBoundingClientRect();return {x:box.x,y:box.y,w:box.width,h:box.height,bottom:box.bottom,right:box.right};};
 const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y));
 const clip=(box,within)=>({x:Math.max(box.x,within.x),y:Math.max(box.y,within.y),right:Math.min(box.right,within.right),bottom:Math.min(box.bottom,within.bottom)});
 const pop=document.querySelector('#model-pop'),list=document.querySelector('#model-list');
 const listBox=rect(list);
 const footers=[...pop.querySelectorAll('.effort-field:not([hidden]),.model-default-field:not([hidden])')]
  .map(el=>({className:el.className,box:rect(el)}));
 const rows=[...list.querySelectorAll('.model-row')].map(el=>({name:el.querySelector('.model-row-name')?.textContent||'',box:rect(el)}))
  .map(row=>({...row,visibleBox:clip(row.box,listBox)})).filter(row=>row.visibleBox.right>row.visibleBox.x&&row.visibleBox.bottom>row.visibleBox.y);
 const crossings=[];
 for(const footer of footers)for(const row of rows)if(overlap(footer.box,row.visibleBox)>0)crossings.push(`${footer.className} × ${row.name}`);
 /* A alternativa é pintar por cima: ponto no meio do rodapé tem de cair nele,
    nunca numa linha. O retângulo vazio da #567 era o botão do esforço aparecendo
    por baixo da linha selecionada. */
 const covered=[];
 for(const footer of footers){
  const el=pop.querySelector(`.${footer.className.split(' ')[0]}`);
  for(const fx of [0.1,0.5,0.9])for(const fy of [0.25,0.5,0.75]){
   const hit=document.elementFromPoint(footer.box.x+footer.box.w*fx,footer.box.y+footer.box.h*fy);
   if(!el.contains(hit))covered.push(`${footer.className} em ${fx}/${fy}: ${hit?.className?.baseVal??hit?.className??hit?.tagName}`);
  }
 }
 const option=document.querySelector('#effort-strip .effort-option[aria-checked="true"]');
 const optionBox=rect(option),optionHit=document.elementFromPoint(optionBox.x+optionBox.w/2,optionBox.y+optionBox.h/2);
 const defaultField=document.querySelector('#model-default-field'),defaultBox=rect(defaultField);
 const defaultHit=document.elementFromPoint(defaultBox.x+defaultBox.w*0.6,defaultBox.y+defaultBox.h/2);
 return {pop:rect(pop),list:{...listBox,scrollHeight:list.scrollHeight,clientHeight:list.clientHeight},
  headerBottom:document.querySelector('#chat .chat-head').getBoundingClientRect().bottom,
  crossings,covered,
  optionHit:optionHit?.closest?.('.effort-option')===option,
  defaultHit:defaultField.contains(defaultHit),
  footerCount:footers.length,rowCount:rows.length};
});

const expectFooterSafe=async(page,{theme,width,height})=>{
 await nextFrames(page);
 const got=await measure(page);
 assert.ok(got.footerCount>=2,`${theme} ${width}×${height}: o esforço e a caixa do padrão aparecem (${got.footerCount})`);
 assert.ok(got.rowCount>0,`${theme} ${width}×${height}: há opções à vista (${got.rowCount})`);
 assert.ok(got.list.scrollHeight>got.list.clientHeight+1,`${theme} ${width}×${height}: quem rola é a lista (${got.list.scrollHeight} > ${got.list.clientHeight})`);
 assert.deepEqual(got.crossings,[],`${theme} ${width}×${height}: o rodapé não cruza opção visível`);
 assert.deepEqual(got.covered,[],`${theme} ${width}×${height}: o rodapé recebe o clique, sem linha por cima`);
 assert.equal(got.optionHit,true,`${theme} ${width}×${height}: o nível de esforço marcado fica clicável`);
 assert.equal(got.defaultHit,true,`${theme} ${width}×${height}: a caixa das sessões novas fica clicável`);
 assert.ok(got.pop.y>=got.headerBottom-1,`${theme} ${width}×${height}: o popover não sobe por cima do cabeçalho (${got.pop.y} × ${got.headerBottom})`);
 return got;
};

await withArtifacts('model-picker-footer',async ctx=>{
 const runtime=ctx.runtime=newRuntime('modelpickerfooter');
 const course=seedCourse(runtime,'calc');
 const session=seedNativeSession(runtime,[
  {role:'user',content:[{type:'text',text:'Como resolvo a lista 3, questão 2?'}]},
  {role:'assistant',content:[{type:'text',text:'O limite fundamental sai quando dividimos numerador e denominador por x.'}]}
 ],{courseId:'calc',model:'opencode/deepseek-v4.1-flash-free',preview:'Como resolvo a lista 3'});
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(runtime,{courseId:'calc',session});
 /* Catálogo grande: a lista passa do teto do popover e precisa rolar, que é o
    estado em que o rodapé era atropelado. */
 const app=ctx.app=await launchDesk({runtime,env:{FAKE_OPENCODE_MANY_MODELS:'30'}});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await statusOnline(page);
 await freezeMotion(page);
 await page.waitForFunction(()=>document.querySelector('#messages')?.textContent.includes('limite fundamental'),undefined,{timeout:60000});

 await resizeWindow(app,page,1400,900);
 await openModelPop(page);
 await page.waitForSelector('#model-list [role="option"][data-key]',{timeout:30000});
 await expectFooterSafe(page,{theme:'claro',width:1400,height:900});

 await resizeWindow(app,page,900,650);
 await expectFooterSafe(page,{theme:'claro',width:900,height:650});

 assert.deepEqual(errors,[],'nenhum erro de página');
 console.log('MODEL PICKER FOOTER PASSED: o rodapé fica fora da lista que rola em 1400×900 e 900×650 (#567).');
});
