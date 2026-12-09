import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {DESK,launchDesk,newRuntime,seedCourse,statusOnline,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

const evidence=process.env.LIVROS_BORDAS_EVIDENCE;
const shot=async(page,alvo,nome)=>{
 if(!evidence)return;
 await alvo.scrollIntoViewIfNeeded();
 await page.screenshot({path:path.join(evidence,nome+'.png'),animations:'disabled'});
};

await withArtifacts('livros-exercicio-bordas',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-exercicio-bordas'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf({bordas:true}));
 const app=ctx.app=await launchDesk({runtime,opencode:false,env:{LEARNING_VAULT:runtime,
  LEARNING_DESK_CLAUDE_SDK_FACTORY:path.join(DESK,'tests/fixtures/claude-sdk-fake.mjs')}});
 const page=await app.firstWindow(),botao=name=>page.getByRole('button',{name,exact:true});
 await statusOnline(page);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await botao('Adicionar livro').click();
 await botao(/^(Continuar|Começar)$/).click();
 const numero=page.locator('.livros-leitor-cab .livros-numero'),resolver=botao('Resolver');
 await expect(numero).toHaveText('p. 1 / 4');
 await botao('Próxima página').click();
 await expect(numero).toHaveText('p. 2 / 4');
 const covered=page.locator('.livros-velo:not(.is-revealed)');
 while(await covered.count())await botao('Revelar').click();
 await expect(resolver).toHaveCount(12);
 await expect(resolver.first()).toBeVisible();
 if(evidence)await page.locator('.livros-vista').evaluate(v=>{v.scrollTop=0;});
 await shot(page,page.locator('.livros-folha').first(),'00-bordas-topo');
 await shot(page,resolver.last(),'01-bordas-fundo');
 /* #687: exercício colado no topo/fundo também tem o Resolver inteiro dentro
    da folha (1px de tolerância para subpixel), sem sobrepor o vizinho. */
 const pills=await resolver.evaluateAll(buttons=>buttons.map(button=>{
  const pill=button.getBoundingClientRect(),sheet=button.parentElement.getBoundingClientRect();
  return {top:pill.top,bottom:pill.bottom,sheetTop:sheet.top,sheetBottom:sheet.bottom};
 }));
 for(const pill of pills){
  expect(pill.top).toBeGreaterThanOrEqual(pill.sheetTop-1);
  expect(pill.bottom).toBeLessThanOrEqual(pill.sheetBottom+1);
 }
 const ordenados=[...pills].sort((a,b)=>a.top-b.top);
 for(let i=1;i<ordenados.length;i++)expect(ordenados[i].top).toBeGreaterThanOrEqual(ordenados[i-1].bottom);
});
