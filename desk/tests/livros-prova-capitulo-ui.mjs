import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {launchDesk,newRuntime,seedCourse,setTheme,statusOnline,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

const evidence=process.env.LIVROS_PROVA_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png'),animations:'disabled'});};

await withArtifacts('livros-prova-capitulo',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-prova-capitulo'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
 /* Mesmo formato real do #534: a letra em label e o texto em text. A prova
    precisa mostrar o texto nos botões e na resposta certa. */
 const resposta={question:'O que os parágrafos desta seção descrevem?',
  options:[{label:'A',text:'Um algoritmo'},{label:'B',text:'Uma equação'},
   {label:'C',text:'Uma função trigonométrica'},{label:'D',text:'Uma matriz'}],correctAnswer:'A'};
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
 const maisOpcoes=page.getByRole('button',{name:'Mais opções do livro'});
 const itemProva=page.getByRole('button',{name:'Prova do capítulo'});
 const quiz=page.getByRole('region',{name:'Antes de seguir'});
 const prova=page.getByRole('region',{name:'Prova do capítulo'});
 const reveal=page.getByRole('button',{name:'Revelar'});
 const covered=page.locator('.livros-velo:not(.is-revealed)');

 const ler=async(ate,completo=true)=>{
  for(let volta=0;volta<600;volta++){
   if((await marker.textContent()).startsWith(ate)&&!(completo&&await covered.count()))return;
   /* Pular grava a resposta antes de seguir: até o quiz sair, o botão fica
      desabilitado e é repintado. Um segundo clique no meio disso esperava
      30s por um botão que não volta (CI do Windows, mais lento). */
   if(await quiz.isVisible()){
    const pular=quiz.getByRole('button',{name:'Pular'});
    if(await pular.isEnabled())await pular.click();
    await expect(quiz).toBeHidden().catch(()=>{});
    continue;
   }
   if(await reveal.isEnabled())await reveal.click();else await Promise.race([expect(reveal).toBeEnabled(),expect(quiz).toBeVisible()]).catch(()=>{});
  }
 };
 await maisOpcoes.click();
 await expect(itemProva).toBeHidden();
 await maisOpcoes.click();
 await ler('p. 2',false);
 await expect(marker).toHaveText('p. 2 / 4');
 await maisOpcoes.click();
 await expect(itemProva).toBeDisabled();
 await shot(page,'00-menu-antes-de-ler');
 await maisOpcoes.click();
 await ler('p. 2');
 await expect(marker).toHaveText('p. 2 / 4');
 await maisOpcoes.click();
 await expect(itemProva).toBeEnabled();
 await shot(page,'01-menu-depois-de-ler');
 await itemProva.click();
 await expect(prova).toBeVisible();
 await expect(prova.locator('.livros-quiz-pergunta')).toBeVisible();
 await expect(page.locator('.livros-resolver:visible')).toHaveCount(0);
 await shot(page,'02-primeira-pergunta');
 const total=Number((await prova.locator('.livros-quiz-fracao').textContent()).split('/')[1]);
 expect(total).toBeGreaterThan(1);
 /* #660: trocar o idioma com a prova aberta recarrega no idioma novo e retoma
    da primeira pergunta (o host devolve o progresso). */
 const provaPorClasse=page.locator('.livros-prova');
 await page.evaluate(async()=>{const {setUiLanguage}=await import('./src/ui-text.mjs');await setUiLanguage('en');});
 await expect(provaPorClasse).toBeVisible();
 await expect(provaPorClasse.locator('.livros-quiz-pergunta')).toBeVisible({timeout:20000});
 await expect(provaPorClasse.locator('.livros-quiz-fracao')).toHaveText(`1 / ${total}`);
 await expect(provaPorClasse.locator('strong').first()).toHaveText('Chapter test',{timeout:20000});
 await shot(page,'02b-pergunta-ingles');
 await page.evaluate(async()=>{const {setUiLanguage}=await import('./src/ui-text.mjs');await setUiLanguage('pt-BR');});
 await expect(prova.locator('.livros-quiz-pergunta')).toBeVisible({timeout:20000});
 await expect(prova.getByRole('button',{name:'Revelar'})).toHaveCount(0);
 await expect(reveal).toBeDisabled();
 for(let i=1;i<=total;i++){
  await expect(prova.locator('.livros-quiz-fracao')).toHaveText(`${i} / ${total}`);
  if(i===1){
   await prova.getByRole('button',{name:'Uma equação'}).click();
   await expect(prova.getByRole('status')).toContainText('Um algoritmo');
   await shot(page,'03-resposta-errada');
  }else await prova.getByRole('button',{name:'Pular'}).click();
  await prova.getByRole('button',{name:i===total?'Ver resultado':'Próxima'}).click();
 }
 await expect(prova.getByRole('status')).toHaveText(`Você acertou 0 de ${total}.`);
 await shot(page,'04-resultado');
 await setTheme(page,'dark');
 await shot(page,'05-resultado-escuro');
 await setTheme(page,'light');
 await prova.getByRole('button',{name:'Fechar'}).click();
 await expect(prova).toBeHidden();
 await page.getByRole('button',{name:'Voltar à estante'}).click();
 await page.getByRole('tab',{name:'Caderno'}).click();
 await expect(page.locator('.review-row').filter({hasText:'Algorithms in practice'}).first()).toBeVisible();
 console.log('livros-prova-capitulo: menu travado até o fim do capítulo, prova opcional, resultado e Caderno no Electron');
});
