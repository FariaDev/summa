import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {launchDesk,newRuntime,seedCourse,setTheme,statusOnline,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

/* Regressão da #534/#581: o modelo devolve uma alternativa sem texto. O cartão
   não abre vazio; o aluno vê a frase curta de formato, o retry mantém o painel
   aberto (sem o resolver por cima) e, quando a pergunta vem boa, o foco cai na
   primeira alternativa. Formato é saída do modelo: repetir pode dar certo. O
   detalhe técnico fica no desk.log, nunca no painel. */
const invalida={question:'O que a seção descreve?',
 options:[{label:'A',text:''},{label:'B',text:'Uma equação'}],correctAnswer:'A'};
const valida={question:'O que a seção descreve?',
 options:[{label:'A',text:'Um algoritmo'},{label:'B',text:'Uma equação'}],correctAnswer:'A'};
const evidence=process.env.LIVROS_QUIZ_FORMATO_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png'),animations:'disabled'});};

await withArtifacts('livros-quiz-formato',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-quiz-formato'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
 const opencodeLog=path.join(runtime,'opencode.jsonl');
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,
  LEARNING_DESK_VISIBLE_ENGINES:'opencode',FAKE_OPENCODE_REPLIES:JSON.stringify([invalida,valida].map(item=>JSON.stringify(item))),FAKE_OPENCODE_QUEUE_HOLD_MS:'1200',FAKE_OPENCODE_LOG:opencodeLog}});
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
 while(await covered.count())await reveal.click();
 await reveal.click();
 await expect(marker).toHaveText('p. 2 / 4');
 const card=page.getByRole('region',{name:'Antes de seguir'});
 await expect(page.locator('.livros-quiz:not(.livros-prova) .livros-quiz-feedback'))
  .toHaveText('O modelo devolveu uma pergunta incompleta.',{timeout:20000});
 while(await covered.count())await reveal.click();
 await reveal.click();
 await expect(card).toBeVisible();
 await expect(card.getByRole('status')).toHaveText('O modelo devolveu uma pergunta incompleta.');
 await expect(card.getByRole('status')).not.toContainText('options[');
 await expect(card.locator('.livros-quiz-opcoes')).toHaveCount(0);
 await expect(page.locator('.livros-resolver:visible')).toHaveCount(0);
 await expect(card.getByRole('button',{name:'Tentar de novo'})).toHaveClass(/primary/);
 await expect(card.getByRole('button',{name:'Próxima'})).not.toHaveClass(/primary/);
 // espera fixa: termina a abertura do painel antes da captura
 await page.waitForTimeout(250);
 await shot(page,'00-formato-claro');
 await setTheme(page,'dark');
 // espera fixa: a transição de tema termina antes da captura
 await page.waitForTimeout(300);
 await shot(page,'01-formato-escuro');
 await setTheme(page,'light');
 // espera fixa: volta ao tema claro antes do retry
 await page.waitForTimeout(250);
 const antes=prompts();
 /* O clique é síncrono de propósito: a classe que esconde o resolver precisa
    valer já no "Preparando", antes de o modelo responder. */
 const abertoNoClique=await card.getByRole('button',{name:'Tentar de novo'}).evaluate(botao=>{
  const leitor=botao.closest('.livros-leitor');
  botao.click();
  return leitor?.classList.contains('livros-quiz-aberto')===true;
 });
 expect(abertoNoClique).toBe(true);
 await expect(card.getByRole('status')).toHaveText('Preparando a pergunta…');
 await expect(page.locator('.livros-resolver:visible')).toHaveCount(0);
 await expect.poll(prompts,{timeout:20000}).toBeGreaterThan(antes);
 await expect(card.getByRole('button',{name:'Um algoritmo'})).toBeVisible();
 await expect(page.locator('.livros-resolver:visible')).toHaveCount(0);
 await expect(card.getByRole('button',{name:'Um algoritmo'})).toBeFocused();
 await card.getByRole('button',{name:'Uma equação'}).click();
 await expect(card.getByRole('status')).toContainText('Resposta: Um algoritmo');
 await card.getByRole('button',{name:'Próxima'}).click();
 await expect(card).toBeHidden();
 await expect(marker).toHaveText('p. 3 / 4');
 console.log('livros-quiz-formato: retry vira pergunta válida, foca a primeira alternativa e libera a leitura');
});
