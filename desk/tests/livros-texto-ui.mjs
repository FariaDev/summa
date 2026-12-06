import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,setTheme} from './helpers.mjs';
import {traceTestEnd,traceTestTeardown} from './teardown-trace.mjs';

traceTestTeardown();

/* Modo texto do leitor (protótipo da rodada 4): a mesma página vira texto em
   STIX, com a cortina por passo, o zoom como tamanho da letra, figura como
   recorte da página, e a escolha fica salva. Capturas em LIVROS_LEITOR_EVIDENCE. */
const evidence=process.env.LIVROS_LEITOR_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png')});};

await withArtifacts('livros-texto',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-texto'),curso=seedCourse(runtime,'calc');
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
 const continuar=page.getByRole('button',{name:/^(Continuar|Começar)$/});
 await continuar.click();
 await page.locator('.livros-folha canvas').waitFor();
 await page.getByRole('button',{name:'Próxima página'}).click();
 const numero=page.locator('.livros-leitor-cab .livros-numero');
 await expect(numero).toHaveText('p. 2 / 4');
 const lido=()=>JSON.parse(fs.readFileSync(path.join(runtime,'livros',createHash('sha256').update(pdf).digest('hex'),'leitura.json'),'utf8'));
 const opcoes=page.getByRole('button',{name:'Mais opções do livro'});

 await opcoes.click();
 const comoTexto=page.getByRole('button',{name:'Ler como texto'});
 await expect(comoTexto).toHaveAttribute('aria-pressed','false');
 await comoTexto.click();
 const texto=page.locator('.livros-texto');
 await texto.waitFor();
 assert.equal(await page.locator('.livros-vista canvas').count(),0,'no modo texto a página não é desenhada');
 await expect(texto.locator('h2').first()).toHaveText('Algorithms in practice');
 await expect(texto.locator('pre code').first()).toContainText('for i in range(4):');
 assert.equal(await texto.evaluate(el=>getComputedStyle(el).fontFamily.startsWith('"STIX Two Text"')),true,'o texto corre em STIX');
 const figura=texto.locator('.livros-texto-figura img').first();
 await expect.poll(()=>figura.evaluate(el=>/** @type {HTMLImageElement} */ (el).src.startsWith('data:image/'))).toBe(true);
 await expect.poll(()=>lido().texto).toBe(true);

 /* A cortina continua: o passo seguinte está borrado e Revelar o mostra. */
 const ocultos=()=>texto.locator('.livros-oculto').count();
 const antes=await ocultos();
 assert.ok(antes>0,'a página 2 começa com passos cobertos');
 await page.getByRole('button',{name:'Revelar'}).click();
 await expect.poll(ocultos).toBeLessThan(antes);
 await texto.evaluate(el=>Promise.allSettled(el.getAnimations({subtree:true}).map(a=>a.finished)));
 assert.equal(await texto.locator('.livros-texto-atual').count()>0,true,'o passo atual tem a marca');
 await shot(page,'09-modo-texto-claro');

 /* O menu esconde o que só vale para a página. */
 await opcoes.click();
 assert.equal(await page.getByRole('button',{name:'Ajustar à largura'}).isHidden(),true);
 assert.equal(await page.locator('.livros-ver-blocos').isHidden(),true);
 await page.keyboard.press('Escape');

 /* Zoom é o tamanho da letra. */
 const corpo=()=>texto.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
 assert.equal(await corpo(),18);
 await page.getByRole('button',{name:'Aumentar o zoom'}).click();
 await expect.poll(corpo).toBe(22.5);
 await page.locator('.livros-vista').focus();
 await page.keyboard.press('0');
 await expect.poll(corpo).toBe(18);

 await setTheme(page,'dark');
 await opcoes.click();
 assert.equal(await page.getByRole('button',{name:'Inverter página'}).isHidden(),true,'no modo texto o tema já é o da Summa');
 await page.keyboard.press('Escape');
 await page.locator('.livros-vista').focus();
 await shot(page,'10-modo-texto-escuro');

 /* Reabrir volta no modo texto; desligar devolve a página. */
 await page.reload();
 await statusOnline(page);
 await page.locator('#livros-tab').click();
 await continuar.click();
 await page.locator('.livros-texto').waitFor();
 await expect(numero).toHaveText('p. 2 / 4');
 await opcoes.click();
 await expect(comoTexto).toHaveAttribute('aria-pressed','true');
 await comoTexto.click();
 await page.locator('.livros-folha canvas').waitFor();
 await expect.poll(()=>lido().texto).toBe(false);
});
console.log('livros-texto: PASS — texto em STIX, cortina, zoom como letra, tema e retomada');
traceTestEnd();
