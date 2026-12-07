import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarArtigoDuasColunas} from './fixtures/acervo-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {DESK,withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline} from './helpers.mjs';

/* Artigo em duas colunas, sem marcadores, com listas numeradas (#517–#520): o
   caso que o livro sintético comportado nunca exercitou. Tudo na janela real. */
const evidence=process.env.LIVROS_ARTIGO_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png'),animations:'disabled'});};
await withArtifacts('livros-artigo',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-artigo'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'howtoread.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarArtigoDuasColunas());
 const app=ctx.app=await launchDesk({runtime,opencode:false,env:{LEARNING_VAULT:runtime,
  LEARNING_DESK_CLAUDE_SDK_FACTORY:path.join(DESK,'tests/fixtures/claude-sdk-fake.mjs')}});
 const page=await app.firstWindow();
 await statusOnline(page);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:'Confirmar seções'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 await expect(page.locator('.livros-numero').first()).toHaveText('p. 1 / 2');
 const contagem=page.locator('.livros-contagem');

 /* #520: antes do primeiro passo o progresso é 0 e a faixa está vazia. */
 await expect(contagem).toHaveText(/^0 \/ \d+$/);
 const preenchido=()=>page.locator('.livros-trilha i').evaluateAll(els=>els.map(el=>parseFloat(el.style.width)||0));
 assert.ok((await preenchido()).every(p=>p===0),'faixa vazia antes do primeiro passo');

 /* #517: o seletor traz as seções reais, não os itens "1. Look carefully…". */
 await page.getByRole('button',{name:'Sumário'}).click();
 const linhas=page.locator('.livros-toc-linha');
 await expect(linhas.first()).toBeVisible();
 const titulos=(await linhas.allTextContents()).map(texto=>texto.replace(/\s+/g,' ').trim());
 console.log('livros-artigo: sumário',JSON.stringify(titulos));
 for(const esperado of ['Abstract','1. Introduction','2. The three-pass approach','2.1 The first pass','2.2 The second pass','2.3 The third pass','3. Doing a literature survey','References']){
  assert.ok(titulos.some(titulo=>titulo.includes(esperado)),'sumário traz '+esperado+': '+titulos.join(' | '));
 }
 for(const falso of ['Glance','Look carefully','Remember to mark','Carefully read']){
  assert.ok(!titulos.some(titulo=>titulo.includes(falso)),'item de lista não é seção: '+falso);
 }
 await shot(page,'01-sumario');
 await page.keyboard.press('Escape');

 /* #520: progresso nunca passa de 0 antes do primeiro passo, nem ao voltar de outra página. */
 await page.getByRole('button',{name:'Próxima página'}).click();
 await expect(page.locator('.livros-numero').first()).toHaveText('p. 2 / 2');
 await page.getByRole('button',{name:'Página anterior'}).click();
 await expect(page.locator('.livros-numero').first()).toHaveText('p. 1 / 2');
 const [vistos,total]=(await contagem.textContent()).split('/').map(n=>Number(n.trim()));
 assert.equal(vistos,0,'progresso 0 ao voltar à p. 1 sem ter lido: '+vistos+'/'+total);

 /* #518: leitura ativa como texto — lista vira texto, hífen de fim de linha some. */
 await page.getByRole('button',{name:'Mais opções do livro'}).click();
 await page.getByRole('button',{name:'Como texto'}).click();
 const texto=page.locator('.livros-texto');
 await expect(texto).toBeVisible();
 const titulosTexto=await texto.locator('h2').allTextContents();
 assert.ok(!titulosTexto.some(t=>/Look carefully|Remember to mark|Glance/.test(t)),'lista não vira título: '+titulosTexto.join(' | '));
 for(const t of titulosTexto)assert.ok(!/-$/.test(t.trim()),'título sem hífen de fim de linha: '+t);
 const corpo=await texto.textContent();
 assert.match(corpo,/illustrations in the paper/);
 assert.doesNotMatch(corpo,/illus-\s*trations|fur-\s*ther|sig-\s*nificant/);
 await shot(page,'02-como-texto');
});
