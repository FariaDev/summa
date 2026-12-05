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
