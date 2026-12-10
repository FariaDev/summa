import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,resizeWindow} from './helpers.mjs';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';

/* Regressão #878 na janela real: a listagem que falha mostra o alerta e a
   reabertura com listagem boa apaga o alerta, sem importar nada. A falha é
   forjada no host trocando a pasta `livros/` do runtime por um arquivo —
   `listarLivros` rejeita no `readdir` e o canal devolve a rejeição; a
   recuperação apaga o arquivo e recria a pasta vazia. */

await withArtifacts('livros-estante-falha',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-estante-falha'),curso=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},
  courses:[{id:'calc',name:'Cálculo I',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',bounds:{width:1400,height:900}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime}});
 const page=await app.firstWindow();
 await statusOnline(page);
 const pastaLivros=path.join(runtime,'livros');
 fs.writeFileSync(pastaLivros,'bloqueio da listagem');
 const erro=page.locator('.livros-erro');
 await page.locator('#livros-tab').click();
 await erro.waitFor();
 assert.equal((await erro.textContent()).trim(),'Não foi possível abrir a estante.','a listagem que falha mostra o alerta');
 fs.rmSync(pastaLivros);
 fs.mkdirSync(pastaLivros);
 await page.locator('#review-tab').click();
 await page.locator('#livros-tab').click();
 await page.locator('.livros-vazio').waitFor();
 assert.equal(await erro.count(),0,'a reabertura com listagem boa apaga o alerta (#878)');
});
console.log('livros-estante-falha-ui: PASS — falha ao listar mostra o alerta e a listagem boa seguinte o apaga');

/* Rodada 4 (auditoria UI/UX, letra K): a falha ao abrir um livro corrompido
   mostrava uma linha vermelha solta sob o cartão, fora da vista a 900 px.
   Agora o aviso mora dentro do cartão do livro, na coluna da estante, com o
   texto que diz o que fazer — e uma só vez, nunca duplicado na grade. */
await withArtifacts('livros-estante-abrir-falha',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-estante-abrir-falha'),curso=seedCourse(runtime,'calc');
 const livroPdf=path.join(runtime,'Algorithms.pdf');
 fs.writeFileSync(livroPdf,gerarLivroPdf({paginas:6}));
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},
  courses:[{id:'calc',name:'Cálculo I',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',bounds:{width:1400,height:900}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime}});
 const page=await app.firstWindow();
 await statusOnline(page);
 await page.locator('#livros-tab').click();
 const adicionar=page.getByRole('button',{name:'Adicionar livro'});
 await adicionar.waitFor({state:'visible',timeout:15000});
 await escolherLivros(app,[livroPdf]);
 await adicionar.click();
 const cartao=page.locator('.livros-card:not(.livros-montagem)').filter({
  has:page.getByRole('heading',{name:'Algorithms',exact:true})});
 await cartao.waitFor({state:'visible',timeout:60000});
 /* A cópia que o leitor abre (`livros/<id>/livro.pdf`) corrompida: a carga
    falha e o `erro` do leitor volta para a estante com o aviso. */
 const walker=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
  const p=path.join(dir,e.name);
  return e.isDirectory()?walker(p):(e.name.endsWith('.pdf')?[p]:[]);
 });
 for(const f of walker(path.join(runtime,'livros')))fs.writeFileSync(f,Buffer.from('nao e um pdf valido %%%%\n'));
 await cartao.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 const erro=page.locator('.livros-erro');
 await erro.first().waitFor({state:'visible',timeout:30000});
 assert.equal(await erro.count(),1,'um só aviso: dentro do cartão, nunca duplicado na grade');
 assert.equal((await erro.textContent()).trim(),'Não consegui abrir este livro. Adicione de novo ou escolha outro.','o aviso diz o que fazer, sem código cru');
 assert.equal(await page.locator('.livros-card .livros-erro').count(),1,'o aviso mora no cartão do livro');
 const [caixaCartao,caixaErro]=await Promise.all([cartao.boundingBox(),erro.boundingBox()]);
 assert.ok(caixaCartao&&caixaErro,'cartão e aviso têm caixa');
 assert.ok(caixaErro.x>=caixaCartao.x&&caixaErro.x+caixaErro.width<=caixaCartao.x+caixaCartao.width,'o aviso fica na coluna do cartão');
 /* A 900 px o aviso segue à vista sem rolar a longa estante. */
 await resizeWindow(app,page,900,650);
 await page.waitForFunction(()=>{
  const el=document.querySelector('.livros-erro');if(!el)return false;
  const r=el.getBoundingClientRect();return r.y>=0&&r.bottom<=innerHeight;
 },undefined,{timeout:10000});
 const caixa900=await erro.boundingBox();
 assert.ok(caixa900&&caixa900.y>=0&&caixa900.y+caixa900.height<=650,`a 900 px o aviso está na tela (y=${caixa900?.y}, altura=${caixa900?.height})`);
});
console.log('livros-estante-falha-ui: PASS — falha ao abrir mostra o aviso dentro do cartão, visível a 900 px');
