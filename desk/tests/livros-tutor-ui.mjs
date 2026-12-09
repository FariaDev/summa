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
 /* #628: desabilitado com o motivo à vista — `aria-disabled` focável, motivo
    no `title` e no `aria-describedby` (o padrão da prova), sem avançar o passo
    os dois botões dizem por quê. */
 const guardar=page.getByRole('button',{name:'Guardar trecho'});
 for(const [botao,dicaId] of [[perguntar,'livros-perguntar-dica'],[guardar,'livros-guardar-dica']]){
  await expect(botao).toHaveAttribute('aria-disabled','true');
  await expect(botao).toHaveAttribute('title','Avance um passo para liberar.');
  await expect(botao).toHaveAttribute('aria-describedby',dicaId);
  await expect(page.locator('#'+dicaId)).toHaveText('Avance um passo para liberar.');
 }
 await page.getByRole('button',{name:'Revelar',exact:true}).click();
 /* #628: ao avançar um passo os dois liberam e o motivo some dos dois. */
 for(const botao of [perguntar,guardar]){
  await expect(botao).toHaveAttribute('aria-disabled','false');
  await expect(botao).toHaveAttribute('title','');
  await expect(botao).not.toHaveAttribute('aria-describedby',/.+/);
 }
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
 /* #628: o campo dos Livros usa o mesmo placeholder do composer principal
    (`composer.hint.online`), conferido contra o texto vivo do chat. */
 const dicaPrincipal=await page.evaluate(async()=>{const {t}=await import('./src/ui-text.mjs');return t('composer.hint.online');});
 assert.equal(dicaPrincipal,'Pergunte…','o placeholder do composer principal é o esperado em pt-BR');
 await expect(campo).toHaveAttribute('placeholder',dicaPrincipal);
 await expect(chip).toBeFocused();
 /* A conversa nova nasce com o padrão do tutor principal (#521): o modelo
    marcado em `desk.json` e o esforço dele, no mesmo chip do composer (#548). */
 const escolha=tutor.locator('.livros-tutor-escolha'),chipModelo=escolha.locator('.livros-tutor-modelo');
 const popLivro=page.locator('#livros-model-pop'),lista=page.locator('#livros-model-list');
 await expect(chipModelo).toBeVisible();
 await expect(chipModelo.locator('.mi-text')).toHaveText('DeepSeek V4.1 Flash Free · alto');
 /* O chat principal, na mesma janela, já mostra o mesmo par: o rótulo do
    Livros tem de ser o mesmo, porque o texto é do núcleo e o CSS é o mesmo. */
 const rotuloChat=await page.locator('#model-indicator .mi-text').textContent();
 const ariaChat=await page.locator('#model-indicator').getAttribute('aria-label');
 assert.equal(await chipModelo.locator('.mi-text').textContent(),rotuloChat,'Livros e chat mostram o mesmo rótulo para o mesmo modelo');
 assert.equal(await chipModelo.getAttribute('aria-label'),ariaChat,'Livros e chat têm o mesmo nome acessível');
 assert.equal(await chipModelo.getAttribute('data-tip'),await page.locator('#model-indicator').getAttribute('data-tip'),'Livros e chat têm a mesma dica com modelo escolhido (#623 item 7)');
 /* #548: os rótulos e o nome acessível do popover do Livros usam o mesmo
    `data-i18n`/`data-i18n-attr` do resto do app; trocar o idioma retraduz. */
 await expect(page.locator('#livros-model-search')).toHaveAttribute('aria-label','Modelo');
 await page.evaluate(async()=>{const {setUiLanguage}=await import('./src/ui-text.mjs');await setUiLanguage('en');});
 await expect(popLivro).toHaveAttribute('aria-label','Model and effort');
 await expect(page.locator('#livros-model-search')).toHaveAttribute('aria-label','Model');
 await expect(lista).toHaveAttribute('aria-label','Model');
 await expect(page.locator('#livros-effort-label')).toHaveText('Effort');
 await page.evaluate(async()=>{const {setUiLanguage}=await import('./src/ui-text.mjs');await setUiLanguage('pt-BR');});
 await expect(popLivro).toHaveAttribute('aria-label','Modelo e esforço');
 /* #548: ↓ no chip abre e põe o foco na busca, como no indicador do chat. */
 await chipModelo.focus();
 await page.keyboard.press('ArrowDown');
 await expect(popLivro).toBeVisible();
 await expect(page.locator('#livros-model-search')).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(popLivro).toBeHidden();
 /* #548: Esc com as Configurações abertas por cima fica com o diálogo; o
    guard é o mesmo do leitor (`defaultPrevented` + `dialog[open]`). */
 await chipModelo.click();
 await expect(popLivro).toBeVisible();
 await page.keyboard.press('ControlOrMeta+,');
 await page.waitForSelector('#settings-dialog[open]');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 await expect(popLivro).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(popLivro).toBeHidden();
 /* #548: chat e Livros montados na mesma janela; abrir um não abre o outro,
    e Esc/clique fora fecham só o que está aberto. */
 const estadoPopovers=()=>page.evaluate(()=>({chat:!document.querySelector('#model-pop').hidden,livro:!document.querySelector('#livros-model-pop').hidden}));
 const abrirChat=()=>page.evaluate(()=>{const botao=document.querySelector('#model-indicator');botao.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));botao.click();});
 assert.deepEqual(await estadoPopovers(),{chat:false,livro:false});
 await chipModelo.click();
 assert.deepEqual(await estadoPopovers(),{chat:false,livro:true},'abrir o Livros não abre o chat');
 await page.keyboard.press('Escape');
 assert.deepEqual(await estadoPopovers(),{chat:false,livro:false},'Esc fecha só o Livros');
 await abrirChat();
 assert.deepEqual(await estadoPopovers(),{chat:true,livro:false},'abrir o chat não abre o Livros');
 await page.keyboard.press('Escape');
 assert.deepEqual(await estadoPopovers(),{chat:false,livro:false},'Esc fecha só o chat');
 await chipModelo.click();
 await page.locator('.livros-tutor-form textarea').click();
 assert.deepEqual(await estadoPopovers(),{chat:false,livro:false},'clique fora fecha o Livros');
 await abrirChat();
 await page.locator('.livros-tutor-form textarea').click();
 assert.deepEqual(await estadoPopovers(),{chat:false,livro:false},'clique fora fecha o chat');
 await shot(page,'03-modelo-padrao');
 /* #521/#548: o seletor mora no rodapé do campo, sem rótulo visível, e cabe na
    janela de 900 px, em claro e escuro. */
 await resizeWindow(ctx.app,page,900,820,{content:true});
 await shot(page,'03b-seletor-900-claro');
 await expect(tutor.locator('.livros-tutor-rodape .livros-tutor-escolha')).toBeVisible();
 await expect(chipModelo).toBeVisible();
 await expect(tutor.locator('.livros-tutor-motor')).toBeHidden();
 assert.match(await chipModelo.getAttribute('aria-label'),/DeepSeek V4\.1 Flash Free · alto/);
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
 /* Troca de modelo e esforço pela própria conversa (#521), agora pelo popover
    do componente (#548). O descritor é a fonte da confirmação: o chip mantém a
    escolha na tela enquanto o host responde. */
 const id=createHash('sha256').update(fs.readFileSync(arquivo)).digest('hex');
 const vinculoFile=path.join(runtime,'livros',id,'tutor.json');
 const vinculo=()=>JSON.parse(fs.readFileSync(vinculoFile,'utf8'));
 const alvo=vinculo(),descriptor=conversas.descriptorPath(runtime,alvo.id,alvo.engine);
 const record=()=>conversas.readNativeConversation(descriptor,{runtime});
 /* #654: recentes do chat aparecem no popover do Livros (mesma fonte). */
 await page.evaluate(async()=>{
  const m=await import('./src/model-picker-ui.mjs');
  m.loadModelRecents({opencode:[['opencode','gpt-5.5']]});
 });
 await chipModelo.click();
 await expect(popLivro).toBeVisible();
 await expect(lista.locator(`[data-key='${JSON.stringify(['opencode','gpt-5.5'])}']`).first()).toBeVisible();
 await expect(lista.locator(`[data-key='${JSON.stringify(['opencode','gpt-5.5'])}']`)).toHaveCount(2,'grupo de recentes do chat + grupo do provedor');
 /* A volta prova com um modelo NÃO semeado: pick do Big Pickle entra na
    frente dos recentes do chat (o semeado fica atrás), senão o assert
    seguinte testaria o próprio seed. */
 await lista.locator(`[data-key='${JSON.stringify(['opencode','big-pickle'])}']`).click();
 await expect.poll(()=>record().model).toBe('opencode/big-pickle');
 await expect.poll(()=>page.evaluate(async()=>{
  const m=await import('./src/model-picker-ui.mjs');
  return m.modelRecentsSnapshot().opencode;
 })).toEqual([['opencode','big-pickle'],['opencode','gpt-5.5']],'pick não semeado entra nos recentes do chat');
 await lista.locator(`[data-key='${JSON.stringify(['opencode','gpt-5.5'])}']`).first().click();
 await expect.poll(()=>record().model).toBe('opencode/gpt-5.5');
 await expect(chipModelo.locator('.mi-text')).toHaveText('GPT 5.5','trocar o modelo zera o esforço');
 await expect(page.locator('#livros-effort-strip')).toBeVisible();
 await page.locator('#livros-effort-strip [data-level="high"]').click();
 await expect.poll(()=>record().effort).toBe('high');
 await expect(chipModelo.locator('.mi-text')).toHaveText('GPT 5.5 · alto');
 assert.equal(record().model,'opencode/gpt-5.5');
 /* #654: o pick do Livros alimenta os recentes do chat, e a estrela daqui
    alimenta os favoritos dele — uma fonte só para os dois seletores. */
 const retratos=await page.evaluate(async()=>{
  const m=await import('./src/model-picker-ui.mjs');
  return {recentes:m.modelRecentsSnapshot(),favoritos:m.modelFavoritesSnapshot()};
 });
 assert.deepEqual(retratos.recentes.opencode?.[0],['opencode','gpt-5.5'],'depois do pick do GPT semeado, ele volta à frente');
 await lista.locator(`[data-key='${JSON.stringify(['opencode','deepseek-v4.1-flash-free'])}'] .model-row-star`).click();
 const favoritosChat=await page.evaluate(async()=>{
  const m=await import('./src/model-picker-ui.mjs');
  return m.modelFavoritesSnapshot();
 });
 assert.deepEqual(favoritosChat.opencode?.[0],['opencode','deepseek-v4.1-flash-free'],'estrela do Livros entra nos favoritos do chat');
 await shot(page,'06-modelo-trocado');
 await page.keyboard.press('Escape');
 await expect(popLivro).toBeHidden();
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
 await expect(avisoErro).toContainText('O OpenCode não respondeu neste turno.');
 await expect(avisoErro).not.toContainText('Erro de teste do provedor.');
 await shot(page,'07-erro-do-turno');
 await campo.fill('Pergunta depois do erro.');
 await tutor.getByRole('button',{name:'Enviar'}).click();
 await expect(tutor.getByRole('log')).toContainText('Resposta do livro na página 6.');
 await expect(avisoErro).toBeHidden();
 /* #548: a troca de aba aborta o signal do tutor; o chat continua com os
    listeners dele, mesmo depois de o painel do livro sumir. */
 await chipModelo.click();
 await expect(popLivro).toBeVisible();
 await page.evaluate(()=>document.querySelector('#course-tabs button[data-id="calc"]').click());
 await expect(page.locator('#livros-model-pop')).toHaveCount(0);
 await page.locator('#model-indicator').click();
 await expect(page.locator('#model-pop')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.locator('#model-pop')).toBeHidden();
 await app.close();

 /* Reabrir o app: a escolha e o histórico da conversa continuam (#521). */
 const reaberto=ctx.app=await launch(),novaPagina=await reaberto.firstWindow();
 await statusOnline(novaPagina);
 await novaPagina.locator('#livros-tab').click();
 await novaPagina.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 const novoTutor=novaPagina.getByRole('complementary',{name:'Tutor do livro'});
 const novoChip=novoTutor.locator('.livros-tutor-modelo');
 await expect(novoChip.locator('.mi-text')).toHaveText('GPT 5.5 · alto');
 await novoChip.click();
 await expect(novaPagina.locator('#livros-model-list [role="option"][aria-selected="true"]').first()).toHaveAttribute('data-key',JSON.stringify(['opencode','gpt-5.5']));
 await expect(novaPagina.locator('#livros-effort-strip [aria-checked="true"]')).toHaveAttribute('data-level','high');
 await novaPagina.keyboard.press('Escape');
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
 await expect(tutor.locator('.livros-tutor-modelo')).toBeHidden();
 await shot(page,'20-sem-modelos');
 console.log('livros-tutor-sem-modelos: catálogo vazio mantém o selo do motor');
});

/* Sem modelo escolhido (o automático) o chip do Livros é o MESMO do chat:
   ponto de estado verde, o rótulo curto "automático" do núcleo e o mesmo nome
   acessível — nunca o texto longo da linha do padrão truncado no rodapé (#616). */
await withArtifacts('livros-tutor-automatico',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-tutor-automatico'),curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 fs.writeFileSync(arquivo,gerarLivroPdf());
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,FAKE_OPENCODE_REPLY:'Resposta do livro.'}});
 const page=await app.firstWindow();
 await statusOnline(page);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 const tutor=page.getByRole('complementary',{name:'Tutor do livro'});
 const chipModelo=tutor.locator('.livros-tutor-modelo');
 await expect(chipModelo).toBeVisible();
 const rotuloChat=await page.locator('#model-indicator .mi-text').textContent();
 const ariaChat=await page.locator('#model-indicator').getAttribute('aria-label');
 assert.equal(rotuloChat?.trim(),'automático','o chat sem modelo escolhido mostra o automático');
 assert.equal((await chipModelo.locator('.mi-text').textContent())?.trim(),rotuloChat,'Livros e chat mostram o mesmo rótulo no automático');
 assert.equal(await chipModelo.getAttribute('aria-label'),ariaChat,'Livros e chat têm o mesmo nome acessível no automático');
 assert.doesNotMatch(await chipModelo.innerText(),/OpenCode escolhe/,'o texto longo do padrão não vai para o chip');
 await expect(chipModelo.locator('.mi-dot')).toBeVisible();
 await expect(chipModelo.locator('.mi-dot')).toHaveCSS('background-color',await page.locator('#model-indicator #status-dot').evaluate(el=>getComputedStyle(el).backgroundColor));
 /* #623 item 7: sem rede, o chip do Livros vira o aviso de internet, como o
    do composer — e volta ao modelo quando a rede volta. */
 await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{value:false,configurable:true});window.dispatchEvent(new Event('offline'));});
 await expect(chipModelo).toHaveAttribute('data-offline','');
 assert.match(await chipModelo.locator('.mi-text').textContent(),/Sem internet/,'o chip do Livros anuncia a falta de rede');
 assert.equal(await chipModelo.getAttribute('data-tip'),await page.locator('#model-indicator').getAttribute('data-tip'),'offline: a dica do Livros é a do chat');
 await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{value:true,configurable:true});window.dispatchEvent(new Event('online'));});
 await expect.poll(()=>chipModelo.evaluate((el)=>el.hasAttribute('data-offline'))).toBe(false);
 assert.equal((await chipModelo.locator('.mi-text').textContent())?.trim(),rotuloChat,'a rede voltou: o chip volta ao automático');
 await shot(page,'21-automatico');
 console.log('livros-tutor-automatico: chip igual ao do chat no automático (#616)');
});
