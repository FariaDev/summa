import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {launchDesk,newRuntime,seedCourse,statusOnline,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

/* Regressão da #534: o OpenCode real devolveu `{"label":"A","text":"…"}` e o
   quiz abria só com A–D. O fake repete essa forma para a janela inteira provar
   que o texto aparece nos botões, na resposta e no cartão do Caderno. */
const resposta={question:'O que os parágrafos desta seção descrevem?',
 options:[{label:'A',text:'Um algoritmo'},{label:'B',text:'Uma equação'},
  {label:'C',text:'Uma função trigonométrica'},{label:'D',text:'Uma matriz'}],correctAnswer:'A'};

await withArtifacts('livros-quiz-alternativas',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-quiz-alternativas'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,
  LEARNING_DESK_VISIBLE_ENGINES:'opencode',FAKE_OPENCODE_REPLY:JSON.stringify(resposta)}});
 const page=await app.firstWindow();
 await statusOnline(page);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 const marker=page.locator('.livros-leitor-cab .livros-numero');
 await expect(marker).toHaveText('p. 1 / 4');
 const reveal=page.getByRole('button',{name:'Revelar'});
 const covered=page.locator('.livros-velo:not(.is-revealed)');
 while(await covered.count())await reveal.click();
 await reveal.click();
 await expect(marker).toHaveText('p. 2 / 4');
 await expect(page.locator('.livros-quiz:not(.livros-prova) .livros-quiz-pergunta'))
  .toHaveText(resposta.question,{timeout:20000});
 while(await covered.count())await reveal.click();
 const card=page.getByRole('region',{name:'Antes de seguir'});
 await reveal.click();
 await expect(card).toBeVisible();
 const options=card.locator('.livros-quiz-opcoes button');
 await expect(options).toHaveCount(4);
 await expect(options.nth(0)).toHaveText('Um algoritmo');
 await expect(options.nth(1)).toHaveText('Uma equação');
 await expect(options.nth(2)).toHaveText('Uma função trigonométrica');
 await expect(options.nth(3)).toHaveText('Uma matriz');
 await card.getByRole('button',{name:'Uma equação'}).click();
 await expect(card.getByRole('status')).toContainText('Resposta: Um algoritmo');
 await card.getByRole('button',{name:'Próxima'}).click();
 await expect(card).toBeHidden();
 await page.getByRole('button',{name:'Voltar à estante'}).click();
 await page.getByRole('tab',{name:'Caderno'}).click();
 const row=page.locator('.review-row').filter({hasText:'O que os parágrafos desta seção descrevem?'});
 await expect(row).toContainText('Algorithms in practice');
 await expect(page.locator('.review-attempt')).toHaveText('Um algoritmo');
 await expect(page.locator('.review-note').filter({hasText:'Resposta certa'})).toContainText('Um algoritmo');
 console.log('livros-quiz-alternativas: o formato real do OpenCode (letra em label, texto em text) mostra as alternativas e guarda o cartão completo');
});
