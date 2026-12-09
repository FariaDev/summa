import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {launchDesk,newRuntime,seedCourse,setTheme,statusOnline,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';

/* O cartão que o OpenCode simulado devolve no rascunho do quiz (#519). */
const quizCard={question:'O que os parágrafos desta seção descrevem?',
 options:[{label:'Um algoritmo'},{label:'Uma equação'},{label:'Uma função trigonométrica'}],correctAnswer:'Um algoritmo'};
const evidence=process.env.LIVROS_QUIZ_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png'),animations:'disabled'});};

await withArtifacts('livros-secao-quiz',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-secao-quiz'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,
  FAKE_OPENCODE_REPLY:JSON.stringify(quizCard)}});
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
 await expect(card).toBeHidden();
 /* A pergunta é pré-carregada ao entrar na seção; espera o cartão ficar pronto
    (escondido) para o portão abrir em vez de a leitura passar sem quiz. */
 await expect(page.locator('.livros-quiz:not(.livros-prova) .livros-quiz-pergunta'))
  .toHaveText('O que os parágrafos desta seção descrevem?',{timeout:20000});
 while(await covered.count())await reveal.click();
 await shot(page,'00-ultimo-passo');
 await reveal.click();
 await expect(card).toBeVisible();
 await expect(marker).toHaveText('p. 2 / 4');
 await expect(reveal).toBeDisabled();
 await expect(card.locator('.livros-quiz-fracao')).toHaveText('1 / 1');
 await expect(card.getByRole('button',{name:'Pular'})).toBeVisible();
 await shot(page,'01-cartao-claro');
 await setTheme(page,'dark');
 await shot(page,'02-cartao-escuro');
 await setTheme(page,'light');
 /* #660: trocar o idioma no meio da pergunta não fecha o painel — regenera
    no idioma novo com ele aberto. */
 const quizPorClasse=page.locator('.livros-quiz:not(.livros-prova)');
 await page.evaluate(async()=>{const {setUiLanguage}=await import('./src/ui-text.mjs');await setUiLanguage('en');});
 await expect(quizPorClasse).toBeVisible();
 await expect(quizPorClasse.locator('.livros-quiz-pergunta')).toBeVisible({timeout:20000});
 await shot(page,'02b-cartao-ingles');
 await page.evaluate(async()=>{const {setUiLanguage}=await import('./src/ui-text.mjs');await setUiLanguage('pt-BR');});
 await expect(card.locator('.livros-quiz-pergunta')).toBeVisible({timeout:20000});
 await card.getByRole('button',{name:'Uma equação'}).click();
 await expect(card.getByRole('status')).toContainText('Um algoritmo');
 await shot(page,'03-resposta-errada');
 await card.getByRole('button',{name:'Próxima'}).click();
 await expect(card).toBeHidden();
 await expect(marker).toHaveText('p. 3 / 4');
 await shot(page,'04-cortina-liberada');
 await page.getByRole('button',{name:'Voltar à estante'}).click();
 await expect(page.getByText('1 no Caderno',{exact:true})).toBeVisible();
 await shot(page,'05-estante-caderno');
 await page.getByRole('tab',{name:'Caderno'}).click();
 const row=page.locator('.review-row').filter({hasText:'O que os parágrafos desta seção descrevem?'});
 await expect(row).toContainText('Algorithms in practice');
 await expect(row).toContainText('p. 2');
 await expect(page.locator('.review-count')).toHaveText('1 para hoje · 1 no Caderno');
 await expect(page.locator('.review-note').filter({hasText:'Resposta certa'})).toContainText('Um algoritmo');
 await shot(page,'06-caderno');
 await page.locator('.review-redo').click();
 await expect.poll(()=>page.locator('#composer-field').evaluate(el=>el.value)).toMatch(/O que eu tentei: Uma equação/);
 await expect.poll(()=>page.locator('#composer-field').evaluate(el=>el.value)).not.toMatch(/Um algoritmo/);
 await page.locator('.review-ref').click();
 await expect(marker).toHaveText('p. 2 / 4');
 await page.getByRole('tab',{name:'Caderno'}).click();
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('.review-remove').click();
 await expect(row).toHaveCount(0);
 await page.locator('.undo-notice-undo').click();
 await expect(row).toContainText('Algorithms in practice');
 await page.locator('.review-edit').click();
 const dialog=page.locator('#review-dialog');
 await expect(dialog.locator('#review-attempt')).toHaveValue('Uma equação');
 await expect(dialog.getByLabel('Resposta certa')).toHaveValue('Um algoritmo');
 await dialog.locator('#review-question').fill('O que a seção descreve?');
 await dialog.getByLabel('Resposta certa').fill('   ');
 await dialog.locator('#review-save').click();
 await expect(dialog).toBeVisible();
 await expect(dialog.getByLabel('Resposta certa')).toHaveJSProperty('validationMessage','Escreva a resposta certa do item para guardar.');
 await dialog.getByLabel('Resposta certa').fill('Um procedimento');
 await dialog.locator('#review-save').click();
 await expect(page.locator('.review-row')).toContainText('O que a seção descreve?');
 await expect(page.locator('.review-note').filter({hasText:'Resposta certa'})).toContainText('Um procedimento');
 console.log('livros-secao-quiz: portão, resposta errada, referência e contagens de livro no Electron');
});

/* #519: quando o motor não responde, o quiz diz o motivo em vez de abrir um
   painel vazio que prende o leitor. A falha de rede é do OpenCode simulado. */
await withArtifacts('livros-secao-quiz-erro',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-secao-quiz-erro'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,FAKE_OPENCODE_FAIL:'network'}});
 const page=await app.firstWindow();
 await statusOnline(page);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 const marker=page.locator('.livros-leitor-cab .livros-numero');
 await expect(marker).toHaveText('p. 1 / 4');
 const reveal=page.getByRole('button',{name:'Revelar'}),covered=page.locator('.livros-velo:not(.is-revealed)');
 while(await covered.count())await reveal.click();
 await reveal.click();
 await expect(marker).toHaveText('p. 2 / 4');
 /* O rascunho falha em segundo plano ao entrar na seção; o texto fica pronto
    no painel escondido, então espera a causa chegar antes de fechar a seção. */
 const quiz=page.locator('.livros-quiz:not(.livros-prova)');
 await expect(quiz.locator('.livros-quiz-feedback')).toContainText('Sem conexão para alcançar o modelo.');
 await expect(quiz.locator('.livros-quiz-feedback')).not.toContainText('sua mensagem continua');
 while(await covered.count())await reveal.click();
 await reveal.click();
 /* No antes, o clique só avançava e a causa ficava invisível (#519). */
 await shot(page,'10-falha-motor-claro');
 const card=page.getByRole('region',{name:'Antes de seguir'});
 await expect(card).toBeVisible();
 await expect(card.getByRole('status')).toContainText('Sem conexão para alcançar o modelo.');
 await expect(card.getByRole('status')).not.toContainText('sua mensagem continua');
 await expect(card.getByRole('button',{name:'Tentar de novo'})).toHaveClass(/primary/);
 await setTheme(page,'dark');
 await shot(page,'11-falha-motor-escuro');
 await setTheme(page,'light');
 await card.getByRole('button',{name:'Próxima'}).click();
 await expect(card).toBeHidden();
 await expect(marker).toHaveText('p. 3 / 4');
 await expect(reveal).toBeEnabled();
 await shot(page,'12-depois-de-proxima');
 console.log('livros-secao-quiz: falha do motor mostra o motivo e libera a leitura');
});

/* Enquanto o worker ainda prepara a pergunta, o portão segura a fronteira com
   um aviso discreto e só libera quando a pergunta (ou a falha) chega (#519). */
await withArtifacts('livros-secao-quiz-preparando',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-secao-quiz-preparando'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,
  FAKE_OPENCODE_REPLY:JSON.stringify(quizCard),FAKE_OPENCODE_QUEUE_HOLD_MS:'5000'}});
 const page=await app.firstWindow();
 await statusOnline(page);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 const marker=page.locator('.livros-leitor-cab .livros-numero');
 await expect(marker).toHaveText('p. 1 / 4');
 const reveal=page.getByRole('button',{name:'Revelar'}),covered=page.locator('.livros-velo:not(.is-revealed)');
 while(await covered.count())await reveal.click();
 await reveal.click();
 await expect(marker).toHaveText('p. 2 / 4');
 while(await covered.count())await reveal.click();
 await reveal.click();
 const card=page.getByRole('region',{name:'Antes de seguir'});
 await expect(card).toBeVisible();
 await expect(card.getByRole('status')).toHaveText('Preparando a pergunta…');
 await expect(marker).toHaveText('p. 2 / 4');
 await shot(page,'12-preparando');
 await expect(page.locator('.livros-quiz:not(.livros-prova) .livros-quiz-pergunta'))
  .toHaveText(quizCard.question,{timeout:20000});
 await expect(card.getByRole('status')).toHaveCount(0);
 await card.getByRole('button',{name:'Pular'}).click();
 await expect(card).toBeHidden();
 await expect(marker).toHaveText('p. 3 / 4');
 console.log('livros-secao-quiz-preparando: o portão exibe Preparando e espera a pergunta');
});

/* O IPC pode rejeitar antes de o host devolver `falha`: um quiz-secoes.json
   corrompido precisa virar a frase segura, não um painel vazio (#519). */
await withArtifacts('livros-secao-quiz-arquivo',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-secao-quiz-arquivo'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
 const id=createHash('sha256').update(fs.readFileSync(arquivo)).digest('hex');
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,
  FAKE_OPENCODE_REPLY:JSON.stringify(quizCard)}});
 const page=await app.firstWindow();
 await statusOnline(page);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 /* Depois de entrar no leitor, o arquivo de quizzes já pode ser corrompido:
    a próxima seção pede o quiz e o IPC rejeita antes de gerar (#519). */
 fs.mkdirSync(path.join(runtime,'livros',id),{recursive:true});
 fs.writeFileSync(path.join(runtime,'livros',id,'quiz-secoes.json'),'{');
 const marker=page.locator('.livros-leitor-cab .livros-numero');
 await expect(marker).toHaveText('p. 1 / 4');
 const reveal=page.getByRole('button',{name:'Revelar'}),covered=page.locator('.livros-velo:not(.is-revealed)');
 while(await covered.count())await reveal.click();
 await reveal.click();
 await expect(marker).toHaveText('p. 2 / 4');
 while(await covered.count())await reveal.click();
 await reveal.click();
 await expect(page.locator('#toast')).toContainText('O estado dos quizzes estava corrompido');
 assert.ok(fs.existsSync(path.join(runtime,'livros',id,'quiz-secoes.json.bak')),'o arquivo antigo vira .bak');
 const card=page.getByRole('region',{name:'Antes de seguir'});
 await expect(card).toBeVisible();
 await expect(card.locator('.livros-quiz-pergunta')).toHaveText(quizCard.question);
 await shot(page,'13-recuperado');
 await card.getByRole('button',{name:'Pular'}).click();
 await expect(card).toBeHidden();
 await expect(marker).toHaveText('p. 3 / 4');
 console.log('livros-secao-quiz-arquivo: corrupção vira .bak, aviso curto e quiz recuperado');
});
