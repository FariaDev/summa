import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {DESK,launchDesk,newRuntime,seedCourse,setTheme,statusOnline,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

const evidence=process.env.LIVROS_EXERCICIO_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png'),animations:'disabled'});};

await withArtifacts('livros-exercicio',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-exercicio'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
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
 await expect(resolver).toHaveCount(0);
 const covered=page.locator('.livros-velo:not(.is-revealed)');
 while(await covered.count())await botao('Revelar').click();
 if(process.env.LIVROS_EXERCICIO_BASELINE){await expect(resolver).toHaveCount(0);await shot(page,'00-main');return;}
 await expect(resolver).toHaveCount(2);
 const verificarResolvedores=async()=>{
  const pills=await resolver.evaluateAll(buttons=>buttons.map(button=>{
   const pill=button.getBoundingClientRect(),block=button.previousElementSibling.getBoundingClientRect();
   const sheet=button.parentElement.getBoundingClientRect(),style=getComputedStyle(button);
   return {x:pill.x,right:pill.right,top:pill.top,bottom:pill.bottom,width:pill.width,height:pill.height,
    centerOffset:(pill.top+pill.bottom-block.top-block.bottom)/2,blockGap:pill.left-block.right,
    inset:sheet.right-pill.right,radius:parseFloat(style.borderTopLeftRadius),
    border:style.borderTopStyle,font:parseFloat(style.fontSize),color:style.color,background:style.backgroundColor};
  }));
  for(const pill of pills){
   expect(pill.blockGap).toBeGreaterThan(0);
   expect(pill.inset).toBeGreaterThanOrEqual(24);
   expect(Math.abs(pill.centerOffset)).toBeLessThan(pill.height/2);
   expect(pill.height).toBe(28);
   expect(pill.width).toBeGreaterThanOrEqual(70);
   expect(pill.font).toBeGreaterThanOrEqual(12);
   expect(pill.radius).toBeGreaterThan(pill.height/2);
   expect(pill.border).toBe('solid');
   expect(pill.color).not.toBe(pill.background);
  }
  /* #561: exercícios vizinhos dividem a mesma coluna, sem escada, e o de baixo
     desce o mínimo para os dois botões não se cruzarem. */
  expect(pills[0].x).toBe(pills[1].x);
  expect(pills[1].top).toBeGreaterThanOrEqual(pills[0].bottom);
  return pills[0];
 };
 await expect(resolver.first()).toBeVisible();
 const claro=await verificarResolvedores();
 await shot(page,'00-resolver');
 await resolver.first().click();
 const card=page.getByRole('region',{name:'Exercício 1.1'}),ver=botao('Ver a resposta do livro');
 const campo=card.getByRole('textbox',{name:'Sua resposta'}),conferir=botao('Conferir');
 await expect(card).toContainText('Find the next element.');
 await expect(card).toContainText('dica 0 / 3');
 await expect(ver).toBeDisabled();
 await expect(ver).toHaveAttribute('title','Depois da primeira tentativa');
 await expect(card).not.toContainText('Use a table.');
 await shot(page,'01-claro');
 await setTheme(page,'dark');
 await expect.poll(()=>resolver.first().evaluate(b=>getComputedStyle(b).backgroundColor),{message:'o tema escuro chega aos resolvedores'}).not.toBe(claro.background);
 const escuro=await verificarResolvedores();
 expect(escuro.color).not.toBe(claro.color);
 expect(escuro.background).not.toBe(claro.background);
 await shot(page,'02-escuro');await setTheme(page,'light');
 await botao('Pedir dica').click();
 await expect(card).toContainText('Compare as opções de organização.');
 await expect(card).not.toContainText('Use a table.');
 await shot(page,'03-dica');
 await campo.fill('Uma fila');await conferir.click();
 await expect(card).toContainText('✕ Uma fila');
 await expect(ver).toBeEnabled();
 await shot(page,'04-errada');
 await campo.fill('Uma tabela');await conferir.click();
 await expect(card).toContainText('✓ Uma tabela');
 await shot(page,'05-certa');
 await ver.click();
 await expect(card).toContainText('Use a table. · p. 3');
 await shot(page,'06-resposta');
 await botao('Outra dica').click();
 await expect(card).toContainText('dica 2 / 3');
 await botao('Outra dica').click();
 await expect(card).toContainText('dica 3 / 3');
 await expect(botao('Outra dica')).toBeDisabled();
 await shot(page,'07-tres-dicas');
 await botao('Voltar à estante').click();
 await expect(page.getByText('1 no Caderno',{exact:true})).toBeVisible();
 await page.getByRole('tab',{name:'Caderno'}).click();
 const row=page.locator('.review-row').filter({hasText:'Find the next element.'});
 await expect(row).toContainText('Algorithms in practice');
 await expect(row).toContainText('p. 2');
 await expect(page.locator('.review-note').filter({hasText:'Resposta certa'})).toContainText('Use a table.');
 await shot(page,'08-caderno');
 await page.locator('.review-ref').click();
 await expect(numero).toHaveText('p. 2 / 4');
 await resolver.first().click();
 await expect(card).toContainText('dica 3 / 3');
 await expect(card).toContainText('✕ Uma fila');
 await expect(card).toContainText('✓ Uma tabela');
 await expect(card).toContainText('Use a table.');
});
