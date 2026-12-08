import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {launchDesk,newRuntime,seedCourse,setTheme,statusOnline,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

/* Regressão da #534: a prova também oferece "Tentar de novo" no caminho de
   falha; o retry chama livros-prova-abrir de novo. O "Fechar" fica secundário. */
const invalida={question:'O que a seção descreve?',
 options:[{label:'A',text:''},{label:'B',text:'Uma equação'}],correctAnswer:'A'};
const evidence=process.env.LIVROS_PROVA_FORMATO_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png'),animations:'disabled'});};

await withArtifacts('livros-prova-formato',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-prova-formato'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
 const opencodeLog=path.join(runtime,'opencode.jsonl');
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,
  LEARNING_DESK_VISIBLE_ENGINES:'opencode',FAKE_OPENCODE_REPLY:JSON.stringify(invalida),FAKE_OPENCODE_LOG:opencodeLog}});
 const prompts=()=>fs.existsSync(opencodeLog)?fs.readFileSync(opencodeLog,'utf8').split('\n').filter(line=>line.includes('/prompt')).length:0;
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
 const quiz=page.getByRole('region',{name:'Antes de seguir'});
 const ler=async ate=>{
  for(let volta=0;volta<600;volta++){
   if((await marker.textContent()).startsWith(ate)&&!await covered.count())return;
   if(await quiz.isVisible()){
    const proxima=quiz.getByRole('button',{name:'Próxima'});
    if(await proxima.isEnabled().catch(()=>false)){// espera fixa: o clique de Próxima repinta o painel
     await proxima.click();await page.waitForTimeout(200);continue;}
    // espera fixa: aguarda a próxima pergunta/falha aparecer
    await page.waitForTimeout(200);continue;
   }
   // espera fixa: aguarda a próxima pergunta/falha aparecer
   if(await reveal.isEnabled())await reveal.click();else await page.waitForTimeout(200);
  }
 };
 await ler('p. 2');
 await page.getByRole('button',{name:'Mais opções do livro'}).click();
 const item=page.getByRole('button',{name:'Prova do capítulo'});
 await expect(item).toBeEnabled({timeout:30000});
 await item.click();
 const prova=page.getByRole('region',{name:'Prova do capítulo'});
 await expect(prova).toBeVisible();
 await expect(prova.getByRole('status')).toHaveText('O modelo devolveu uma pergunta incompleta; tente de novo.');
 await expect(prova.getByRole('button',{name:'Tentar de novo'})).toHaveClass(/primary/);
 await expect(prova.getByRole('button',{name:'Fechar'})).not.toHaveClass(/primary/);
 // espera fixa: termina a abertura do painel antes da captura
 await page.waitForTimeout(250);
 await shot(page,'00-prova-falha-claro');
 await setTheme(page,'dark');
 // espera fixa: a transição de tema termina antes da captura
 await page.waitForTimeout(300);
 await shot(page,'01-prova-falha-escuro');
 await setTheme(page,'light');
 // espera fixa: volta ao tema claro antes do retry
 await page.waitForTimeout(250);
 const antes=prompts();
 await prova.getByRole('button',{name:'Tentar de novo'}).click();
 await expect.poll(prompts,{timeout:30000}).toBeGreaterThan(antes);
 await expect(prova.getByRole('status')).toHaveText('O modelo devolveu uma pergunta incompleta; tente de novo.');
 await prova.getByRole('button',{name:'Fechar'}).click();
 await expect(prova).toBeHidden();
 console.log('livros-prova-formato: retry da prova chama o host de novo e o Fechar é secundário');
});
