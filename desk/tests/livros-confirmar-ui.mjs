import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {gerarLivroMarcadoresTrocados} from './fixtures/acervo-dificil.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,resizeWindow} from './helpers.mjs';

/* A confirmação de seções diz por que o índice caiu nos títulos: PDF sem
   marcadores e PDF com marcadores que não batem com as páginas (#541). */
await withArtifacts('livros-confirmar',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-confirmar'),curso=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo I',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',bounds:{width:1120,height:820}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime}});
 const page=await app.firstWindow();
 await statusOnline(page);
 await resizeWindow(app,page,1120,820);
 const semMarcadores=path.join(runtime,'Sem marcadores.pdf'),trocado=path.join(runtime,'Marcadores trocados.pdf');
 fs.writeFileSync(semMarcadores,gerarLivroPdf({paginas:4,marcadores:false}));
 fs.writeFileSync(trocado,gerarLivroMarcadoresTrocados());
 await escolherLivros(app,[semMarcadores,trocado]);
 await page.locator('#livros-tab').click();
 const adicionar=page.getByRole('button',{name:'Adicionar livro'}),montagem=page.locator('.livros-montagem');
 await adicionar.click();
 await page.getByText(/Sem marcadores no PDF\. Usar estas seções sugeridas pelos títulos\?/).waitFor({timeout:60000});
 assert.doesNotMatch(await montagem.innerText(),/Os marcadores do PDF/);
 await page.getByRole('button',{name:'Confirmar seções'}).click();
 await page.getByRole('heading',{name:'Sem marcadores'}).and(page.locator('.livros-card:not(.livros-montagem) h2')).waitFor();
 await adicionar.click();
 await page.getByText(/Os marcadores do PDF não batem com as páginas\. Usar as seções dos títulos\?/).waitFor({timeout:60000});
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
});
console.log('livros-confirmar: as duas frases de confirmação de seções');
