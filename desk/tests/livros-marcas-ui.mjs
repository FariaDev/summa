import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,setTheme,resizeWindow} from './helpers.mjs';

/* Marcas do leitor de Livros (#346): marcar a página, guardar o passo revelado
   com nota, voltar pela lista e perguntar ao tutor pelo trecho guardado. */
const evidence=process.env.LIVROS_MARCAS_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png')});};
const numero=page=>page.locator('.livros-leitor-cab .livros-numero');

await withArtifacts('livros-marcas',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-marcas'),curso=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo I',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime}});
 const page=await app.firstWindow();
 await statusOnline(page);
 const pdf=gerarLivroPdf(),arquivo=path.join(runtime,'Algorithms in practice.pdf');
 fs.writeFileSync(arquivo,pdf);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 const continuar=page.getByRole('button',{name:'Continuar'});
 await continuar.click();
 await page.locator('.livros-folha canvas').waitFor();
 const leitor=page.locator('.livros-leitor'),marcas=leitor.getByRole('button',{name:'Marcas',exact:true});
 const pop=leitor.getByRole('region',{name:'Marcas'}),guardar=leitor.getByRole('button',{name:'Guardar trecho'});

 await page.getByRole('button',{name:'Próxima página'}).click();
 await expect(numero(page)).toHaveText('p. 2 / 4');
 await expect(guardar).toBeDisabled();
 await page.locator('.livros-vista').focus();
 await page.keyboard.press('ArrowDown');
 await expect(guardar).toBeEnabled();
 await guardar.click();
 await expect(pop).toBeVisible();
 const nota=pop.getByRole('textbox',{name:'Nota (opcional)'});
 await expect(nota).toBeFocused();
 await expect(pop.locator('q')).toContainText('Algorithms in practice');
 await nota.fill('Rever antes da lista');
 await shot(page,'01-guardar-trecho');
 await nota.press('Enter');
 const trecho=pop.locator('.livros-marcas-trecho');
 await expect(trecho).toHaveCount(1);
 await expect(trecho).toContainText('Rever antes da lista');
 await expect(trecho).toContainText('p. 2');
 const alternar=pop.getByRole('button',{name:'Marcar esta página'});
 await alternar.click();
 await expect(pop.getByRole('button',{name:'Desmarcar esta página'})).toHaveAttribute('aria-pressed','true');
 await expect(marcas).toHaveClass(/is-marked/);
 await shot(page,'02-lista');
 await page.keyboard.press('Escape');
 await expect(pop).toBeHidden();
 await expect(marcas).toBeFocused();
 console.log('livros-marcas: trecho guardado com nota, página marcada, Esc fecha e devolve o foco');

 const id=createHash('sha256').update(pdf).digest('hex');
 const gravado=JSON.parse(fs.readFileSync(path.join(runtime,'livros',id,'marcas.json'),'utf8'));
 assert.deepEqual(gravado.paginas,[{pagina:2}]);
 assert.equal(gravado.trechos[0].nota,'Rever antes da lista');
 assert.match(gravado.trechos[0].texto,/Algorithms in practice/,'o texto do trecho vem do índice');

 await page.getByRole('button',{name:'Página anterior'}).click();
 await expect(numero(page)).toHaveText('p. 1 / 4');
 await expect(marcas).not.toHaveClass(/is-marked/);
 await marcas.click();
 await pop.locator('.livros-marcas-linha:not(.livros-marcas-trecho) .livros-marcas-ir').click();
 await expect(numero(page)).toHaveText('p. 2 / 4');
 await expect(pop).toBeHidden();
 await page.getByRole('button',{name:'Página anterior'}).click();
 await expect(numero(page)).toHaveText('p. 1 / 4');
 await marcas.click();
 await pop.getByRole('button',{name:'Perguntar ao tutor sobre este trecho'}).click();
 await expect(numero(page)).toHaveText('p. 2 / 4');
 await expect(page.locator('.livros-tutor-chips')).toBeVisible();
 await expect(page.locator('.livros-tutor-chip')).toContainText('p. 2');
 console.log('livros-marcas: a lista leva à página e o trecho volta ao tutor pelo chip');

 await page.reload();
 await statusOnline(page);
 await page.locator('#livros-tab').click();
 await continuar.click();
 await expect(numero(page)).toHaveText('p. 2 / 4');
 await expect(marcas).toHaveClass(/is-marked/);
 await setTheme(page,'dark');
 await marcas.click();
 await expect(pop.locator('.livros-marcas-trecho')).toHaveCount(1);
 await shot(page,'03-lista-escura');
 await pop.getByRole('button',{name:'Remover trecho'}).click();
 await expect(pop.locator('.livros-marcas-trecho')).toHaveCount(0);
 await pop.getByRole('button',{name:'Desmarcar a página 2'}).click();
 await expect(marcas).not.toHaveClass(/is-marked/);
 await page.keyboard.press('Escape');

 await resizeWindow(app,page,900,650);
 const cab=await leitor.locator('.livros-leitor-cab').evaluate(el=>({sobra:el.scrollWidth-el.clientWidth,
  dentro:el.querySelector('.livros-marcas-btn').getBoundingClientRect().right<=el.getBoundingClientRect().right}));
 assert.deepEqual(cab,{sobra:0,dentro:true},'a 900×650 o botão Marcas cabe no cabeçalho');
 await shot(page,'04-900');
});
console.log('livros-marcas: PASS — marcar página, guardar trecho, lista, tutor e retomada');
