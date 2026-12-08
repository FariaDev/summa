import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {expect} from '@playwright/test';
import conversas from '../src/agents/conversations.cjs';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,resizeWindow,setTheme} from './helpers.mjs';

/* Tutor do livro inteiro no OpenCode simulado (#521): abrir um livro, ver o
   modelo padrão, trocar modelo e esforço, perguntar e ver a resposta, o erro do
   turno no painel e a escolha voltando ao reabrir. Nenhum SDK do Claude entra
   aqui; o `fake-opencode.mjs` faz o `serve` e o MCP de verdade. */
const evidence=process.env.LIVROS_TUTOR_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png'),animations:'disabled'});};
await withArtifacts('livros-tutor',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-tutor'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 const requestLog=path.join(runtime,'requests.jsonl');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820},
  modelDefault:{provider:'opencode',id:'deepseek-v4.1-flash-free',effort:'high'}});
 fs.writeFileSync(arquivo,gerarLivroPdf({paginas:9}));
 const prompts=()=>{
  if(!fs.existsSync(requestLog))return [];
  return fs.readFileSync(requestLog,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line))
   .filter(entry=>entry.method==='POST'&&/\/api\/session\/[^/]+\/prompt$/.test(entry.url))
   .map(entry=>String(entry.body?.text||''));
 };
 const lastPrompt=()=>prompts().at(-1)||'';
 const launch=()=>launchDesk({runtime,env:{LEARNING_VAULT:runtime,
  FAKE_OPENCODE_LOG:requestLog,FAKE_OPENCODE_REPLY:'Resposta do livro na página 6.'}});
 const app=ctx.app=await launch(),page=await app.firstWindow();
 await statusOnline(page);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 const continuar=page.getByRole('button',{name:/^(Continuar|Começar)$/});
 await continuar.click();
 await expect(page.locator('.livros-numero').first()).toHaveText('p. 1 / 9');
 for(let n=2;n<=6;n++){
  await page.getByRole('button',{name:'Próxima página'}).click();
  await expect(page.locator('.livros-numero').first()).toHaveText('p. '+n+' / 9');
 }
 const perguntar=page.getByRole('button',{name:'Perguntar aqui'});
 await expect(perguntar).toBeDisabled();
 await page.getByRole('button',{name:'Revelar',exact:true}).click();
 await shot(page,'00-antes-de-anexar');
 await perguntar.click();
 const chip=page.getByRole('button',{name:'p. 6 · passo 1',exact:true});
 await expect(chip).toBeVisible();
 await expect(chip.locator('img:first-child')).toBeVisible();
 assert.doesNotMatch(lastPrompt(),/O que acontece na página 6\?/,'o chip não chama o motor');
 await shot(page,'01-chip-composer');
 await chip.click();
 const pop=page.locator('.livros-tutor-pop');
 await expect(pop).toContainText('Vai com a mensagem');
 for(const label of ['Livro','Onde','Trecho','Recorte','Leu até'])await expect(pop.getByText(label,{exact:true})).toBeVisible();
 await shot(page,'02-vai-com-a-mensagem');
 await page.keyboard.press('Escape');
 await expect(pop).toBeHidden();
 const tutor=page.getByRole('complementary',{name:'Tutor do livro'}),campo=tutor.getByRole('textbox');
 await expect(chip).toBeFocused();
 /* A conversa nova nasce com o padrão do tutor principal (#521): o modelo
    marcado em `desk.json` e o esforço dele. */
 const modelo=tutor.getByLabel('Modelo'),esforco=tutor.getByLabel('Esforço');
 await expect(modelo).toHaveValue('["opencode","deepseek-v4.1-flash-free"]');
 await expect(modelo.locator('option:checked')).toHaveText('DeepSeek V4.1 Flash Free · grátis');
 await expect(esforco).toHaveValue('high');
 await expect(esforco.locator('option:checked')).toHaveText('Alto');
 await shot(page,'03-modelo-padrao');
 /* #521: os rótulos visíveis saíram; o seletor mora no rodapé do campo e os
    dois selects cabem na janela de 900 px, em claro e escuro. */
 await resizeWindow(ctx.app,page,900,820,{content:true});
 await shot(page,'03b-seletor-900-claro');
 await expect(tutor.locator('.livros-tutor-rodape .livros-tutor-escolha')).toBeVisible();
 await expect(modelo).toBeVisible();
 await expect(esforco).toBeVisible();
 for(const rotulo of ['Modelo','Esforço'])await expect(tutor.getByText(rotulo,{exact:true})).toHaveCount(0);
 await expect(tutor.locator('.livros-tutor-motor')).toBeHidden();
 await expect(modelo).toHaveAttribute('title','DeepSeek V4.1 Flash Free · grátis');
 const largura=await modelo.evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth,title:el.title}));
 assert.ok(largura.scroll<=largura.client,`modelo cortado em 900 px: scrollWidth ${largura.scroll} > clientWidth ${largura.client}`);
 assert.match(largura.title,/Free · grátis/,'o title guarda o nome completo do modelo');
 await setTheme(page,'dark');
 await shot(page,'03c-seletor-900-escuro');
 await setTheme(page,'light');
 await resizeWindow(ctx.app,page,1120,820,{content:true});
 /* Parar antes do motor continua não entregando a pergunta. */
 await campo.fill('Não enviar esta pergunta.');
 const parouAntesDoMotor=await tutor.evaluate(el=>{
  el.querySelector('form').requestSubmit();
  const stop=el.querySelector('button[aria-label="Parar"]');
  if(stop.hidden||stop.disabled)return false;
  stop.click();
  return true;
 });
 assert.equal(parouAntesDoMotor,true,'Parar está disponível já no submit');
 await expect(tutor.getByRole('button',{name:'Parar'})).toBeHidden();
 await expect(campo).toHaveValue('Não enviar esta pergunta.');
 assert.doesNotMatch(lastPrompt(),/Não enviar esta pergunta/,'Parar antes do motor não entrega a pergunta');
 /* Pergunta com o recorte: a resposta do OpenCode simulado aparece no painel
    e o prompt leva o contexto do livro. */
 await campo.fill('O que acontece na página 6?');
 await shot(page,'04-pergunta');
 await tutor.getByRole('button',{name:'Enviar'}).click();
 await expect(tutor.getByRole('log')).toContainText('Resposta do livro na página 6.',{timeout:20000});
 await expect(tutor.getByRole('log')).toContainText('Hoje · Cap. 1');
 const primeiroPrompt=lastPrompt();
 assert.match(primeiroPrompt,/O que acontece na página 6\?/);
 assert.match(primeiroPrompt,/Livro desta conversa: Algorithms in practice/);
 assert.match(primeiroPrompt,/Trecho selecionado \(página 6, passo 1/);
 const bolha=tutor.locator('.livros-tutor-user').filter({hasText:'O que acontece na página 6?'});
 const chipEnviado=bolha.locator(':scope > .livros-tutor-chip-enviado:first-child');
 await expect(chipEnviado).toHaveText('p. 6 · passo 1');
 await expect.poll(()=>chipEnviado.locator('img:first-child').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
 await shot(page,'05-resposta');
 /* Troca de modelo e esforço pela própria conversa (#521). O descritor é a
    fonte da confirmação: o select mantém a escolha na tela enquanto o host
    responde. */
 const id=createHash('sha256').update(fs.readFileSync(arquivo)).digest('hex');
 const vinculoFile=path.join(runtime,'livros',id,'tutor.json');
 const vinculo=()=>JSON.parse(fs.readFileSync(vinculoFile,'utf8'));
 const alvo=vinculo(),descriptor=conversas.descriptorPath(runtime,alvo.id,alvo.engine);
 const record=()=>conversas.readClaudeConversation(descriptor,{runtime});
 await modelo.selectOption({label:'GPT 5.5'});
 await expect.poll(()=>record().model).toBe('opencode/gpt-5.5');
 await expect(esforco).toHaveValue('default','trocar o modelo zera o esforço');
 await esforco.selectOption({label:'Alto'});
 await expect.poll(()=>record().effort).toBe('high');
 assert.equal(record().model,'opencode/gpt-5.5');
 await shot(page,'06-modelo-trocado');
 /* Sem o recorte, o prompt não leva trecho. */
 await perguntar.click();
 const remover=tutor.getByRole('button',{name:'Remover contexto do livro'});
 await expect(remover.locator('svg')).toBeVisible();
 await campo.fill('Agora sem o recorte.');
 await remover.click();
 await expect(chip).toBeHidden();
 await expect(campo).toHaveValue('Agora sem o recorte.');
 await tutor.getByRole('button',{name:'Enviar'}).click();
 await expect(tutor.getByRole('log')).toContainText('Agora sem o recorte.');
 const segundoPrompt=lastPrompt();
 assert.doesNotMatch(segundoPrompt,/Trecho selecionado/);
 const semAnexo=tutor.locator('.livros-tutor-user').filter({hasText:'Agora sem o recorte.'});
 await expect(semAnexo.locator('img')).toHaveCount(0);
 /* O erro do turno fica visível e discreto no painel, e o turno seguinte o
    limpa (#521). */
 await campo.fill('falha do provedor');
 await tutor.getByRole('button',{name:'Enviar'}).click();
 const avisoErro=tutor.locator('.livros-tutor-erro');
 await expect(avisoErro).toBeVisible({timeout:20000});
 await expect(avisoErro).toContainText('Erro de teste do provedor.');
 await shot(page,'07-erro-do-turno');
 await campo.fill('Pergunta depois do erro.');
 await tutor.getByRole('button',{name:'Enviar'}).click();
 await expect(tutor.getByRole('log')).toContainText('Resposta do livro na página 6.');
 await expect(avisoErro).toBeHidden();
 await app.close();

 /* Reabrir o app: a escolha e o histórico da conversa continuam (#521). */
 const reaberto=ctx.app=await launch(),novaPagina=await reaberto.firstWindow();
 await statusOnline(novaPagina);
 await novaPagina.locator('#livros-tab').click();
 await novaPagina.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 const novoTutor=novaPagina.getByRole('complementary',{name:'Tutor do livro'});
 const novoModelo=novoTutor.getByLabel('Modelo'),novoEsforco=novoTutor.getByLabel('Esforço');
 await expect(novoModelo).toHaveValue('["opencode","gpt-5.5"]');
 await expect(novoEsforco).toHaveValue('high');
 await expect(novoTutor.getByRole('log')).toContainText('O que acontece na página 6?');
 await expect(novoTutor.getByRole('log')).toContainText('Resposta do livro na página 6.');
 await shot(novaPagina,'08-reaberto');
});
console.log('livros-tutor: PASS — OpenCode com modelo e esforço, resposta, erro do turno e escolha restaurada ao reabrir');

/* Sem catálogo não há modelo escolhível: o selo do motor continua visível e
   o seletor não aparece vazio (#521). */
await withArtifacts('livros-tutor-sem-modelos',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-tutor-sem-modelos'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820},
  modelDefault:{provider:'opencode',id:'deepseek-v4.1-flash-free',effort:'high'}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,FAKE_OPENCODE_EMPTY_MODELS:'1',
  FAKE_OPENCODE_REPLY:'Resposta do livro.'}});
 const page=await app.firstWindow();
 await statusOnline(page);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 const tutor=page.getByRole('complementary',{name:'Tutor do livro'});
 await expect(tutor.locator('.livros-tutor-motor')).toContainText('OpenCode');
 await expect(tutor.locator('.livros-tutor-escolha')).toBeHidden();
 await expect(tutor.getByLabel('Modelo')).toBeHidden();
 await shot(page,'20-sem-modelos');
 console.log('livros-tutor-sem-modelos: catálogo vazio mantém o selo do motor');
});
