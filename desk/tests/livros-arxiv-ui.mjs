import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,resizeWindow,screenshotDirectory,reviewShot} from './helpers.mjs';

/* Paper do arXiv por link (rodada 4). Um servidor local faz o papel do
   arXiv: /pdf/<id> devolve o PDF e /api/query o título. */
const pdf=gerarLivroPdf({paginas:4});
const pedidos=[];
const servidor=http.createServer((req,res)=>{
 pedidos.push(req.url);
 if(req.url==='/pdf/2401.01234v2'){res.writeHead(200,{'content-type':'application/pdf'});res.end(pdf);return;}
 if(req.url?.startsWith('/api/query?id_list=2401.01234v2')){
  res.writeHead(200,{'content-type':'application/atom+xml'});
  res.end('<feed><title>ArXiv Query</title><entry><title>Synthetic Paper on\n  Arrays &amp; Lists</title></entry></feed>');
  return;
 }
 res.writeHead(404);res.end('not found');
});
await new Promise(ok=>servidor.listen(0,'127.0.0.1',ok));
const base='http://127.0.0.1:'+servidor.address().port;

try{
 await withArtifacts('livros-arxiv',async ctx=>{
  const runtime=ctx.runtime=newRuntime('livros-arxiv'),curso=seedCourse(runtime,'calc');
  writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo I',path:curso}]});
  writeDeskJson(runtime,{courseId:'calc',theme:'light'});
  const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,DESK_ARXIV_BASE:base}});
  const page=await app.firstWindow();
  await statusOnline(page);
  await resizeWindow(app,page,1200,820);
  const shots=screenshotDirectory('livros-arxiv');
  await page.locator('#livros-tab').click();
  const campo=page.getByLabel('Paper do arXiv'),baixar=page.getByRole('button',{name:'Baixar',exact:true});
  await campo.waitFor();
  await reviewShot(page,shots,'estante-arxiv.png');

  await campo.fill('https://example.com/abs/2401.01234');
  await campo.press('Enter');
  const alerta=page.getByRole('alert');
  await alerta.waitFor();
  assert.match(await alerta.textContent(),/Não é um link do arXiv/);
  assert.equal(await campo.evaluate(el=>el===document.activeElement),true,'o foco volta ao campo para corrigir');
  assert.equal(pedidos.length,0,'link de outro site não sai do computador');

  await campo.fill('https://arxiv.org/abs/2401.01234v2');
  await baixar.click();
  await page.locator('.livros-card:not(.livros-montagem) h2',{hasText:'Synthetic Paper on Arrays & Lists'}).waitFor({timeout:45000});
  assert.equal(await campo.inputValue(),'','baixado, o campo esvazia');
  assert.equal(await alerta.count(),0);
  assert.deepEqual(pedidos.sort(),['/api/query?id_list=2401.01234v2','/pdf/2401.01234v2']);
  const id=createHash('sha256').update(pdf).digest('hex');
  assert.deepEqual(fs.readFileSync(path.join(runtime,'livros',id,'livro.pdf')),pdf,'o PDF baixado é guardado byte a byte');
  await reviewShot(page,shots,'paper-baixado.png');

  await campo.fill('2401.09999');
  await campo.press('Enter');
  await alerta.waitFor();
  assert.match(await alerta.textContent(),/Não deu para baixar o paper/);
  assert.equal(await campo.inputValue(),'2401.09999','na falha o texto fica para tentar de novo');
  assert.equal(await page.locator('.livros-card:not(.livros-montagem)').count(),1);
  console.log('livros-arxiv: link inválido não baixa, link do arXiv vira livro com o título da API, falha avisa e guarda o texto');
 });
}finally{servidor.close();}
