import assert from 'node:assert/strict';
import {withArtifacts,launchDesk,newRuntime,seedCourse,seedNativeSession,writeConfigJson,writeDeskJson,statusOnline,resizeWindow,screenshotDirectory,reviewShot,syntheticFigurePng} from './helpers.mjs';

const image={name:'grafico.png',mimeType:'image/png',buffer:Buffer.from(syntheticFigurePng(),'base64')};

async function checkTray(page,{trayId,inputId,promptId},shots,{label=trayId,verifyCopy=false}={}){
 const tray=page.locator('#'+trayId);
 const thumbnail=tray.locator('img');
 const preview=tray.getByRole('button',{name:/^Abrir prévia.*grafico\.png/});
 const dialog=page.locator('#image-dialog');
 await page.locator('#'+inputId).setInputFiles(image);
 await thumbnail.waitFor();
 const source=await thumbnail.getAttribute('src');

 await page.locator('#'+promptId).focus();
 await page.keyboard.press('Shift+Tab');
 assert.equal(await tray.locator('.attachment-remove:focus').count(),1,trayId+': Remover vem antes do campo');
 await page.keyboard.press('Shift+Tab');
 await reviewShot(page,shots,label+'-foco.png');
 const focused=await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')||document.activeElement?.id||document.activeElement?.tagName);
 assert.equal(await preview.and(page.locator(':focus-visible')).count(),1,label+': o teclado chega à prévia antes de Remover (foco: '+focused+')');
 await page.keyboard.press('Shift+Tab');
 await page.keyboard.press('Tab');
 assert.equal(await preview.and(page.locator(':focus-visible')).count(),1,label+': Tab chega à prévia');

 await page.keyboard.press('Enter');
 await dialog.waitFor({state:'visible',timeout:5000});
 assert.equal(await page.getByRole('dialog',{name:'Imagem',exact:true}).count(),1);
 assert.equal(await dialog.locator('#image-preview').getAttribute('src'),source);
 await dialog.locator('#image-preview').evaluate(img=>img.decode());
 await reviewShot(page,shots,label+'-dialogo.png');
 await page.keyboard.press('Escape');
 await dialog.waitFor({state:'hidden',timeout:5000});
 assert.equal(await preview.and(page.locator(':focus')).count(),1,trayId+': Esc devolve o foco à miniatura');

 await thumbnail.click();
 await dialog.waitFor({state:'visible',timeout:5000});
 /* Girar (pedido de 2026-12-04): um quarto de volta troca largura e altura,
    a prévia e a miniatura da bandeja ficam com a mesma imagem, e o foco fica
    no botão. */
 const size=()=>dialog.locator('#image-preview').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight];});
 const [w,h]=await size();
 const right=dialog.getByRole('button',{name:'Girar para a direita'});
 await right.click();
 await dialog.getByRole('status').filter({hasText:'Imagem girada'}).waitFor({timeout:5000});
 assert.deepEqual(await size(),[h,w],label+': girada, a imagem troca largura e altura');
 assert.equal(await thumbnail.getAttribute('src'),await dialog.locator('#image-preview').getAttribute('src'),label+': a bandeja leva a imagem girada');
 assert.equal(await right.evaluate(el=>el===el.ownerDocument.activeElement),true,label+': o foco fica no botão');
 await reviewShot(page,shots,label+'-girada.png');
 await dialog.getByRole('button',{name:'Girar para a esquerda'}).click();
 await page.waitForFunction(([selector,width])=>{const img=document.querySelector(selector);return img?.naturalWidth===width;},['#image-dialog #image-preview',w]);
 /* Recortar (2026-12-05): a moldura entra pelo teclado, Esc desiste sem
    fechar a prévia, Shift+setas encolhem e Enter recorta. */
 const crop=dialog.getByRole('button',{name:'Recortar a imagem'});
 await crop.click();
 const area=dialog.getByRole('group',{name:'Área do recorte'});
 assert.equal(await area.evaluate(el=>el===el.ownerDocument.activeElement),true,label+': a moldura recebe o foco');
 assert.equal(await dialog.getByRole('button',{name:'Copiar'}).count(),0,label+': no recorte a fileira só tem Cancelar e Recortar');
 await reviewShot(page,shots,label+'-recorte.png');
 await page.keyboard.press('Escape');
 assert.equal(await dialog.isVisible(),true,label+': Esc no recorte não fecha a prévia');
 assert.equal(await area.count(),0,label+': Esc desiste do recorte');
 assert.equal(await crop.evaluate(el=>el===el.ownerDocument.activeElement),true,label+': o foco volta a Recortar');
 await crop.click();
 for(let i=0;i<19;i++)await page.keyboard.press('Shift+ArrowLeft');
 await page.keyboard.press('Enter');
 await dialog.getByRole('status').filter({hasText:'Imagem recortada'}).waitFor({timeout:5000});
 const [cw,ch]=await size();
 assert.ok(Math.abs(cw-w*0.5)<=2&&Math.abs(ch-h*0.88)<=2,label+`: recorte de metade da largura (${cw}×${ch} de ${w}×${h})`);
 assert.equal(await thumbnail.getAttribute('src'),await dialog.locator('#image-preview').getAttribute('src'),label+': a bandeja leva a imagem recortada');
 /* Realçar liga e desliga; Voltar à original desfaz tudo. */
 const enhance=dialog.getByRole('button',{name:'Realçar a escrita'});
 await enhance.click();
 await dialog.getByRole('status').filter({hasText:'Escrita realçada'}).waitFor({timeout:5000});
 assert.equal(await enhance.getAttribute('aria-pressed'),'true',label+': realce ligado');
 await reviewShot(page,shots,label+'-realcada.png');
 await dialog.getByRole('button',{name:'Voltar à original'}).click();
 await dialog.getByRole('status').filter({hasText:'De volta à imagem original'}).waitFor({timeout:5000});
 assert.deepEqual(await size(),[w,h],label+': a original volta inteira');
 assert.equal(await enhance.getAttribute('aria-pressed'),'false',label+': realce desligado com a original');
 assert.equal(await dialog.getByRole('button',{name:'Voltar à original'}).count(),0,label+': sem ajuste, nada a desfazer');
 if(verifyCopy){
  await dialog.getByRole('button',{name:'Copiar'}).click();
  await dialog.getByRole('status').filter({hasText:'Imagem copiada.'}).waitFor({timeout:5000});
  await reviewShot(page,shots,label+'-copiada.png');
 }
 await dialog.getByRole('button',{name:'Fechar a imagem'}).click();
 await dialog.waitFor({state:'hidden',timeout:5000});
 await page.keyboard.press('Tab');
 assert.equal(await tray.locator('.attachment-remove:focus').count(),1,trayId+': Tab chega a Remover separadamente');
 await page.keyboard.press('Enter');
 await tray.waitFor({state:'hidden',timeout:5000});
 assert.equal(await thumbnail.count(),0);
 assert.equal(await dialog.isVisible(),false,trayId+': Remover não abre a prévia');
}

/* Zoom (rodada 4): a prévia abre cabendo; clicar na imagem amplia a 100% e a
   200% do tamanho real e volta a caber, arrastar anda pela imagem, + − 0 pelo
   teclado, e recortar parte da imagem inteira. Numa imagem que já cabe maior
   que 100%, o 100% é pulado. */
async function checkZoom(page,shots){
 const dialog=page.locator('#image-dialog'),img=dialog.locator('#image-preview');
 const button=dialog.locator('.image-zoom');
 const zoom=()=>dialog.evaluate(el=>el.dataset.zoom||'');
 const big={name:'quadro.png',mimeType:'image/png',buffer:Buffer.from(syntheticFigurePng(2400,1350),'base64')};
 await page.locator('#attach-input').setInputFiles(big);
 await page.locator('#attachments img').click();
 await dialog.waitFor({state:'visible',timeout:5000});
 await img.evaluate(el=>el.decode());
 assert.equal(await button.getAttribute('aria-label'),'Ampliar a imagem');
 assert.equal(await img.evaluate(el=>getComputedStyle(el).cursor),'zoom-in','cabendo, a imagem convida ao clique');
 const box=await img.boundingBox();
 await img.click({position:{x:box.width*0.8,y:box.height*0.2}});
 assert.equal(await zoom(),'1','o clique leva a 100%');
 assert.equal(Math.round((await img.boundingBox()).width),2400,'100% é o tamanho real');
 const frame=dialog.locator('.image-frame');
 const left=await frame.evaluate(el=>el.scrollLeft);
 assert.ok(left>800,'o ponto clicado (à direita) fica à vista: scrollLeft '+left);
 await reviewShot(page,shots,'zoom-100.png');
 const f=await frame.boundingBox();
 await page.mouse.move(f.x+f.width/2,f.y+f.height/2);
 await page.mouse.down();
 await page.mouse.move(f.x+f.width/2+200,f.y+f.height/2+60,{steps:5});
 await page.mouse.up();
 assert.ok(Math.abs(await frame.evaluate(el=>el.scrollLeft)-(left-200))<=2,'arrastar anda pela imagem');
 assert.equal(await zoom(),'1','soltar o arraste não muda o zoom');
 await page.keyboard.press('+');
 assert.equal(await zoom(),'2','+ amplia a 200%');
 assert.equal(await button.textContent(),'200%');
 await page.keyboard.press('-');
 assert.equal(await zoom(),'1','− volta a 100%');
 await page.keyboard.press('0');
 assert.equal(await zoom(),'','0 volta a caber');
 for(const expected of ['100%','200%','Zoom']){await button.click();assert.equal(await button.textContent(),expected,'o botão percorre os níveis');}
 await button.click();
 await dialog.getByRole('button',{name:'Recortar a imagem'}).click();
 assert.equal(await zoom(),'','recortar parte da imagem inteira');
 await page.keyboard.press('Escape');
 await page.keyboard.press('Escape');
 await dialog.waitFor({state:'hidden',timeout:5000});
 await page.locator('#attachments .attachment-remove').click();
 /* Imagem que já cabe acima de 100%: o primeiro clique vai direto a 200%. */
 await page.locator('#attach-input').setInputFiles(image);
 await page.locator('#attachments img').click();
 await dialog.waitFor({state:'visible',timeout:5000});
 await img.evaluate(el=>el.decode());
 await img.click();
 assert.equal(await zoom(),'2','100% seria encolher: pula para 200%');
 await img.click();
 assert.equal(await zoom(),'','o clique seguinte volta a caber');
 await page.keyboard.press('Escape');
 await dialog.waitFor({state:'hidden',timeout:5000});
 await page.locator('#attachments .attachment-remove').click();
 console.log('attachment-preview: zoom a 100% e 200%, arraste, + − 0 e recorte com a imagem inteira');
}

async function checkCropCorners(page){
 const dialog=page.locator('#image-dialog'),img=dialog.locator('#image-preview');
 const tray=page.locator('#attachments');
 const size=()=>img.evaluate(async el=>{await el.decode();return [el.naturalWidth,el.naturalHeight];});
 await page.locator('#attach-input').setInputFiles(image);
 await tray.locator('img').click();
 assert.deepEqual(await size(),[640,360]);
 const results={};
 for(const [corner,right,bottom] of [['se',true,true],['ne',true,false],['sw',false,true],['nw',false,false],['arraste',false,false]]){
  await dialog.getByRole('button',{name:'Recortar a imagem'}).click();
  const {x,y,width,height}=await dialog.locator('.image-crop').boundingBox();
  const startX=right?Math.floor(x+width-1):Math.ceil(x+1);
  const startY=bottom?Math.floor(y+height-1):Math.ceil(y+1);
  if(corner==='arraste'){
   await page.mouse.move(startX,startY);
   await page.mouse.down();
   await page.mouse.move(startX+width/2,startY+height/2,{steps:4});
   await page.mouse.up();
  }else await page.mouse.click(startX,startY);
  await dialog.getByRole('button',{name:'Recortar',exact:true}).click();
  await dialog.getByRole('status').filter({hasText:'Imagem recortada'}).waitFor({timeout:5000});
  results[corner]=await size();
  await dialog.getByRole('button',{name:'Voltar à original'}).click();
  await dialog.getByRole('status').filter({hasText:'De volta à imagem original'}).waitFor({timeout:5000});
  assert.deepEqual(await size(),[640,360]);
 }
 const {arraste:[w,h],...clicks}=results;
 assert.ok(Math.abs(w-320)<=2&&Math.abs(h-180)<=2,`arrastar recorta metade de cada dimensão (${w}×${h})`);
 assert.deepEqual(clicks,{se:[32,18],ne:[32,18],sw:[32,18],nw:[32,18]},'clique sem arrastar em cada canto preserva o recorte mínimo de 5%');
 await dialog.getByRole('button',{name:'Fechar a imagem'}).click();
 await tray.locator('.attachment-remove').click();
}

await withArtifacts('attachment-preview',async ctx=>{
 const runtime=ctx.runtime=newRuntime('attachment-preview');
 const course=seedCourse(runtime,'Test');
 const current=seedNativeSession(runtime,[],{courseId:'Test'});
 writeDeskJson(runtime,{session:current,courseId:'Test',courseStates:{Test:{session:current,pdfs:[],sessions:[]}}});
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Test',name:'Teste',path:course}],desk:{pinnedExtensions:false}});
 ctx.app=await launchDesk({runtime});
 const page=await ctx.app.firstWindow();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await resizeWindow(ctx.app,page,1280,850);
 await statusOnline(page);
 const shots=screenshotDirectory('attachment-preview');

 await checkTray(page,{trayId:'attachments',inputId:'attach-input',promptId:'prompt'},shots);
 await checkCropCorners(page);
 await checkZoom(page,shots);
 await page.locator('#sidechat-toggle').click();
 await page.waitForSelector('#sidechat-prompt:enabled');
 const side={trayId:'sidechat-attachments',inputId:'sidechat-attach-input',promptId:'sidechat-prompt'};
 await checkTray(page,side,shots);

 const opened=ctx.app.waitForEvent('window',{timeout:10000});
 await page.locator('#sidechat-more').click();
 await page.locator('#sidechat-detach').click();
 const detached=await opened;
 detached.on('pageerror',error=>errors.push(error.message));
 await detached.waitForSelector('#sidechat-prompt:enabled');
 await checkTray(detached,side,shots,{label:'lateral-solto',verifyCopy:true});
 assert.equal(await page.locator('#image-dialog').isVisible(),false,'a prévia do lateral solto fica na janela dele');
 assert.equal(await page.locator('#toast').getByText('Imagem copiada.').count(),0,'a confirmação não aparece na janela principal');
 assert.deepEqual(errors,[]);
 console.log('Prévias no tutor e no lateral (acoplado e solto): foco pelo teclado, Enter, Esc, clique e Remover separado. O lateral solto confirma a cópia na própria janela.');
});
