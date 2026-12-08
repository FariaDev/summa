import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,resizeWindow,setTheme} from './helpers.mjs';

/* Título do leitor de Livros (#526): na largura mínima da Mesa ele trunca no
   fim, com reticências, e o começo continua à vista; a dica guarda o nome
   inteiro. Largo, cabe inteiro. */
const evidence=process.env.LIVROS_TITULO_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png')});};

async function medir(page){
 return page.locator('.livros-titulo-livro').evaluate(el=>{
  const faixa=document.createRange();
  faixa.setStart(el.firstChild,0);
  faixa.setEnd(el.firstChild,1);
  const primeiro=faixa.getBoundingClientRect(),caixa=el.getBoundingClientRect(),estilo=getComputedStyle(el);
  return {texto:el.textContent,title:el.title,
   inicioTexto:primeiro.left,inicioUtil:caixa.left+parseFloat(estilo.paddingLeft),
   scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,textOverflow:estilo.textOverflow,whiteSpace:estilo.whiteSpace};
 });
}

await withArtifacts('livros-titulo',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-titulo'),curso=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo I',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime}});
 const page=await app.firstWindow();
 await statusOnline(page);
 const arquivo=path.join(runtime,'Attention Is All You Need.pdf');
 fs.writeFileSync(arquivo,gerarLivroPdf());
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 await page.locator('.livros-folha canvas').waitFor();

 await resizeWindow(app,page,900,650);
 await expect.poll(()=>page.locator('.livros-titulo-livro').evaluate(el=>el.textContent)).toBe('Attention Is All You Need');
 const estreito=await medir(page);
 assert.equal(estreito.title,'Attention Is All You Need','a dica guarda o nome completo');
 assert.ok(estreito.inicioTexto>=estreito.inicioUtil-0.5,`a 900 o começo do título fica à vista (texto em ${estreito.inicioTexto}, útil em ${estreito.inicioUtil})`);
 assert.ok(estreito.scrollWidth>estreito.clientWidth,'a 900 o título não cabe e precisa truncar');
 assert.equal(estreito.textOverflow,'ellipsis','a 900 o título termina com reticências');
 assert.equal(estreito.whiteSpace,'nowrap');
 await shot(page,'526-titulo-900-claro');

 await setTheme(page,'dark');
 await shot(page,'526-titulo-900-escuro');
 await setTheme(page,'light');

 await resizeWindow(app,page,1400,900);
 const largo=await medir(page);
 assert.equal(largo.texto,'Attention Is All You Need');
 assert.ok(largo.inicioTexto>=largo.inicioUtil-0.5,`a 1400 o começo do título fica à vista (texto em ${largo.inicioTexto}, útil em ${largo.inicioUtil})`);
 assert.ok(largo.scrollWidth<=largo.clientWidth+1,'a 1400 o título cabe inteiro, sem reticências');
 await shot(page,'526-titulo-1400-claro');
 await setTheme(page,'dark');
 await shot(page,'526-titulo-1400-escuro');
 console.log('livros-titulo: 900 trunca no fim com o começo à vista; 1400 mostra o nome inteiro');
});
console.log('livros-titulo: PASS — título do leitor trunca no fim e mantém a dica completa');
