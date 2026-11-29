import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,setTheme} from './helpers.mjs';

const evidence=process.env.LIVROS_LEITOR_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png')});};
const assentar=page=>page.locator('.livros-folha').evaluate(el=>Promise.allSettled(el.getAnimations({subtree:true}).map(a=>a.finished)));

async function medir(page,modo){
 const medido=await page.evaluate(()=>{
  const folha=document.querySelector('.livros-folha').getBoundingClientRect();
  return [...document.querySelectorAll('.livros-velo:not(.is-revealed)')].map(el=>{
   const r=el.getBoundingClientRect(),s=getComputedStyle(el);
   return {x:r.x-folha.x,y:r.y-folha.y,w:r.width,h:r.height,blur:s.backdropFilter,cor:s.backgroundColor,
    animacoes:el.getAnimations().length};
  });
 });
 assert.ok(medido.length>0,modo+': ainda há blocos cobertos');
 assert.ok(medido.every(r=>r.w>0&&r.h>0&&r.x>=0&&r.y>=0&&r.blur==='blur(5px)'&&r.cor.endsWith('0.45)')&&r.animacoes===0),
  modo+': caixas cobertas, tintura 0,45 e nenhuma transição');
 console.log('livros-leitor: cortina '+modo+' — '+medido.length+' caixas cobertas, blur(5px), alfa 0,45, sem transição');
 return medido;
}

await withArtifacts('livros-leitor',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-leitor'),curso=seedCourse(runtime,'calc');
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
 await shot(page,'01-leitor-aberto');
 await page.getByRole('button',{name:'Próxima página'}).click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 2 / 4');
 const canvas=await page.locator('.livros-folha canvas').elementHandle();
 const caixas=page.locator('.livros-velo');
 assert.equal(await page.locator('.livros-velo.is-revealed').count(),0,'a página nasce coberta');
 await page.locator('.livros-vista').focus();
 await shot(page,'revelar-00');
 await page.keyboard.press('ArrowDown');
 assert.equal(await page.locator('.livros-velo.is-revealed[data-passo="1"]').count(),2,'título e parágrafo compartilham o passo');
 if(evidence){
  await assentar(page);
  await shot(page,'revelar-01');
 }
 await page.keyboard.press('Space');
 assert.ok(await page.locator('.livros-velo.is-revealed[data-passo="2"]').count()>0);
 assert.equal(await canvas.evaluate(el=>el===document.querySelector('.livros-folha canvas')),true,'revelar mantém o canvas');
 await page.locator('.livros-passo-atual').waitFor();
 await medir(page,'clara');
 if(evidence){
  await assentar(page);
  await shot(page,'revelar-02');
 }
 await shot(page,'02-cortina-clara');
 assert.match(await page.locator('.livros-contagem').textContent(),/^2 \/ \d+$/);
 assert.equal(await page.locator('.livros-trilha .is-current').count(),1);
 assert.equal(await page.getByRole('button',{name:'Perguntar aqui'}).isDisabled(),true);
 assert.equal(await page.getByRole('button',{name:'Mais opções do livro'}).isDisabled(),true);
 await page.getByRole('button',{name:'Sumário'}).click();
 await page.locator('.livros-toc-linha[aria-current]').waitFor();
 assert.match(await page.locator('.livros-toc-linha[aria-current]').getAttribute('title'),/página 2, passo 2/);
 await shot(page,'04-sumario');
 await page.keyboard.press('Escape');
 await setTheme(page,'dark');
 await medir(page,'escura');
 await shot(page,'03-cortina-escura');
 await page.getByRole('button',{name:'Mais opções do livro'}).click();
 await page.getByRole('button',{name:'Inverter página'}).click();
 assert.equal(await canvas.evaluate(el=>getComputedStyle(el).filter),'invert(1) hue-rotate(180deg)');
 await shot(page,'05-pagina-invertida');
 await medir(page,'escura invertida');
 const grande=caixas.locator('xpath=self::*[@data-passo="4"]');
 await grande.first().click({position:{x:4,y:3}});
 assert.equal(await page.locator('.livros-velo:not(.is-revealed)').evaluateAll(els=>els.some(el=>Number(el.dataset.passo)<=4)),false);
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.locator('.livros-vista').focus();
 await page.keyboard.press('PageDown');
 assert.equal(await page.locator('.livros-velo.is-revealed').last().evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
 const id=createHash('sha256').update(pdf).digest('hex'),arquivoLeitura=path.join(runtime,'livros',id,'leitura.json');
 const lido=()=>JSON.parse(fs.readFileSync(arquivoLeitura,'utf8'));
 const passo=Number(await page.locator('.livros-velo.is-revealed').last().getAttribute('data-passo'));
 assert.ok(passo>=5,'Page Down revela pelo menos mais um passo');
 await page.getByRole('button',{name:'Página anterior'}).click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 1 / 4');
 assert.deepEqual(lido().leuAte,{pagina:2,passo});
 await page.getByRole('button',{name:'Próxima página'}).click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 2 / 4');
 await page.getByRole('button',{name:'Voltar à estante'}).click();
 await page.reload();
 await statusOnline(page);
 await setTheme(page,'dark');
 await page.locator('#livros-tab').click();
 await continuar.click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 2 / 4');
 assert.equal(await page.locator('.livros-velo.is-revealed').last().getAttribute('data-passo'),String(passo));
 assert.equal(await page.locator('.livros-folha canvas').evaluate(el=>getComputedStyle(el).filter),'invert(1) hue-rotate(180deg)');
 await shot(page,'06-retomada');
 await page.getByRole('switch',{name:'Leitura ativa'}).uncheck();
 assert.ok(await page.locator('.livros-velo').first().isHidden());
 assert.equal(await page.locator('.livros-leitor-barra').isHidden(),true);
});
console.log('livros-leitor: PASS — PDF, corte, comandos, sumário, leitura e retomada');
