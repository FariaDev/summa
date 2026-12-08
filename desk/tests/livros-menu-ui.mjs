import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,setTheme} from './helpers.mjs';

/* Menu de opções do leitor de Livros (#527): escolher uma vista fecha o menu e
   devolve o foco ao ⋯ que o abriu, como nos menus da barra. */
const evidence=process.env.LIVROS_MENU_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png')});};

await withArtifacts('livros-menu',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-menu'),curso=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo I',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime}});
 const page=await app.firstWindow();
 await statusOnline(page);
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 fs.writeFileSync(arquivo,gerarLivroPdf());
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 await page.locator('.livros-folha canvas').waitFor();

 const opcoes=page.getByRole('button',{name:'Mais opções do livro'});
 const menu=page.getByRole('region',{name:'Mais opções do livro'});
 const escolha=async(nome)=>{
  await opcoes.click();
  await expect(menu).toBeVisible();
  await menu.getByRole('button',{name:nome}).click();
  await expect(menu).toBeHidden();
  await expect(opcoes).toBeFocused();
 };

 await escolha('Ler como texto');
 await expect(page.locator('.livros-texto')).toBeVisible();
 await shot(page,'01-modo-texto');
 await escolha('Ler como texto');
 await page.locator('.livros-folha canvas').waitFor();
 assert.equal(await page.locator('.livros-leitor').evaluate(el=>el.classList.contains('modo-texto')),false);

 await escolha('Ajustar à largura');
 assert.equal(await page.locator('.livros-leitor').evaluate(el=>el.classList.contains('pagina-larga')),true);
 await shot(page,'02-ajustar-largura');

 await setTheme(page,'dark');
 await escolha('Inverter página');
 assert.equal(await page.locator('.livros-leitor').evaluate(el=>el.classList.contains('pagina-invertida')),true);
 await shot(page,'03-inverter-escuro');
 console.log('livros-menu: Ler como texto, Ajustar à largura e Inverter página fecham o menu e devolvem o foco ao ⋯');
});
console.log('livros-menu: PASS — as três opções do ⋯ fecham o menu com o foco de volta');
