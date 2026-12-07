/* "Perguntar aqui" e "E se…" na janela (#227): o chip entra no composer sem
   enviar, mostra "Vai com a mensagem", o ramo não mexe na peça do aluno e o
   link `mesa-peca:` da resposta leva a peça ao passo. */
import assert from 'node:assert/strict';
import {launchDesk, withArtifacts, enterFree, resizeWindow, screenshotDirectory, reviewShot} from './helpers.mjs';
import {tempDir} from './temp-dir.mjs';
import {roteiros, specRoteiro} from './fixtures/quadro-roteiros.mjs';
import store from '../activity-store.cjs';

const out = screenshotDirectory('quadro-perguntar');
const arvore = specRoteiro(roteiros[1]);
await withArtifacts('quadro-perguntar-ui', async ctx => {
  ctx.runtime = tempDir('mesa-quadro-perguntar');
  ctx.app = await launchDesk({runtime: ctx.runtime});
  const page = await ctx.app.firstWindow();
  await resizeWindow(ctx.app, page, 1440, 900, {content: true});
  await enterFree(page);
  await page.evaluate(async () => { await (await import('./src/state.mjs')).connect(); });
  await page.locator('#prompt').fill('Exemplos de algoritmos');
  await page.locator('#send').click();
  await page.waitForFunction(async () => !!(await window.desk.activityScope()).conversationId);
  const {conversationId} = await page.evaluate(() => window.desk.activityScope());
  /* A resposta do primeiro turno empurra o chat; a peça entra depois dela. */
  await page.waitForFunction(async () => !(await import('./src/state.mjs')).S.busy);
  const toolCallId = 'fixture-arvore';
  const item = await store.createActivityStore({runtime: ctx.runtime}).publish({conversationId, spec: arvore, toolCallId});
  await page.evaluate(id => {
    const slot = document.createElement('div');
    slot.className = 'activity-slot';
    slot.dataset.activityCall = id;
    slot.dataset.status = 'completed';
    document.getElementById('messages').append(slot);
  }, toolCallId);
  const card = page.locator('.activity-card').filter({hasText: arvore.title});
  await card.locator('[data-act="open"]').click();
  await card.locator('.activity-iframe').waitFor();
  const piece = await (await card.locator('.activity-iframe').elementHandle()).contentFrame();
  await piece.locator('.qr-head h1').filter({hasText: arvore.title}).waitFor();
  const slider = piece.getByRole('slider');
  for (let i = 0; i < 9; i++) await slider.press('ArrowRight');
  assert.equal(await slider.getAttribute('aria-valuenow'), '10');
  const prompt = page.locator('#prompt'), chip = page.locator('#piece-ask .piece-ask-chip');
  await prompt.fill('');
  const sentBefore = await page.locator('#messages .message.user').count();

  /* Teclado no botão: o chat ainda rola sozinho e um clique por coordenada erra o alvo. */
  await piece.getByRole('button', {name: 'Perguntar aqui'}).press('Enter');
  assert.equal(await chip.innerText(), 'Roteiro · linha 2 · passo 10 de 29', 'o chip leva o passo pintado, nunca o seguinte');
  assert.equal(await prompt.evaluate(node => node === document.activeElement), true, 'o foco vai ao campo');
  assert.equal(await page.locator('#piece-ask-payload').isHidden(), true);
  await chip.click();
  assert.equal(await chip.getAttribute('aria-expanded'), 'true');
  assert.equal(await page.locator('.piece-ask-title').innerText(), 'Vai com a mensagem');
  assert.deepEqual(await page.locator('#piece-ask-payload dt').allInnerTexts(), ['Linha', 'Variáveis', 'Pilha', 'Árvore', 'Entrada', 'Passo']);
  assert.equal(await page.locator('#piece-ask-payload dd').last().innerText(), '10 de 29: Lugar vazio à esquerda de 30: 20 entra aqui.');
  await page.waitForTimeout(400);// espera fixa: um envio automático do chip apareceria em 0,4 s
  assert.equal(await page.locator('#messages .message.user').count(), sentBefore, 'o chip nunca envia sozinho');
  await reviewShot(page, out, 'perguntar-aqui.png');
  console.log('quadro-perguntar-ui: PASS — Perguntar aqui põe o chip do passo pintado, mostra Vai com a mensagem e não envia.');

  const valores = piece.getByRole('textbox', {name: 'valores'}), original = await valores.inputValue();
  await valores.fill('50 30 70 25');
  await piece.getByRole('button', {name: 'E se…'}).press('Enter');
  await page.waitForFunction(()=>/^Ramo · linha 2 · passo 10 de 29$/.test(document.querySelector('#piece-ask .piece-ask-chip')?.innerText||''),undefined,{timeout:10000});
  assert.match(await chip.innerText(), /^Ramo · linha 2 · passo 10 de 29$/);
  assert.equal(await page.locator('#composer-field').evaluate(el=>el.value), 'E se ', 'E se… começa a mensagem');
  await chip.click();
  assert.match((await page.locator('#piece-ask-payload').innerText()), /valores = 50 30 70 25[\s\S]*outra execução com a entrada nova; a sua não muda/);
  assert.equal(await valores.inputValue(), original, 'a peça do aluno não muda');
  assert.equal(await slider.getAttribute('aria-valuenow'), '10');
  await reviewShot(page, out, 'e-se.png');
  console.log('quadro-perguntar-ui: PASS — E se… põe o chip de ramo, começa com "E se " e não mexe na peça.');

  await page.evaluate(async id => {
    const {markup} = await import('./src/markdown.mjs');
    const reply = document.createElement('div');
    reply.className = 'message assistant piece-link-fixture';
    reply.innerHTML = markup(`O nó entra no [passo 4](mesa-peca:${id}?passo=4).`);
    document.getElementById('messages').append(reply);
  }, item.id);
  const link = page.locator('.piece-link-fixture a', {hasText: 'passo 4'});
  assert.equal(await link.getAttribute('href'), `#mesa-peca:${item.id}?passo=4`);
  await link.click();
  await piece.waitForFunction(() => document.querySelector('[role="slider"]').getAttribute('aria-valuenow') === '4');
  console.log('quadro-perguntar-ui: PASS — o link mesa-peca: da resposta leva a peça ao passo 4.');

  /* Teto de 50 pedidos por montagem: gasta o desta para provar que reabrir zera.
     Cada pedido aceito leva o foco ao campo; sem esperar por isso, o foco chega
     atrasado bem no Enter seguinte e o Enter envia o rascunho (#317). Esta
     montagem já fez 2 pedidos (Perguntar aqui e E se…). */
  const askedBefore = 2;
  for (let n = 0; n < 50; n += 1) {
    await piece.getByRole('button', {name: 'Perguntar aqui'}).press('Enter');
    if (askedBefore + n + 1 <= 50) await page.waitForFunction(() => document.activeElement === document.querySelector('#prompt'));
  }
  assert.equal(await page.locator('#messages .message.user').count(), sentBefore, 'gastar o teto não envia nada');
  /* Peça parada (como a da matéria reaberta): o link monta de novo e leva ao passo. */
  await card.locator('[data-act="stop"]').evaluate(button => button.click());
  await page.locator('.activity-card[data-state="stopped"]').filter({hasText: arvore.title}).waitFor();
  await page.evaluate(async id => {
    const {markup} = await import('./src/markdown.mjs');
    document.querySelector('.piece-link-fixture').innerHTML = markup(`Volte ao [passo 7](mesa-peca:${id}?passo=7).`);
  }, item.id);
  await page.locator('.piece-link-fixture a', {hasText: 'passo 7'}).click();
  await card.locator('.activity-iframe').waitFor();
  const reaberta = await (await card.locator('.activity-iframe').elementHandle()).contentFrame();
  await reaberta.waitForFunction(() => document.querySelector('[role="slider"]')?.getAttribute('aria-valuenow') === '7');
  console.log('quadro-perguntar-ui: PASS — o link de uma peça parada abre a peça no passo 7.');
  await reaberta.getByRole('button', {name: 'Perguntar aqui'}).press('Enter');
  await page.waitForFunction(() => /passo 7 de 29$/.test(document.querySelector('#piece-ask .piece-ask-chip')?.innerText || ''));
  console.log('quadro-perguntar-ui: PASS — reabrir a peça zera o teto de pedidos.');

  /* Sem gesto do aluno a atividade não troca o chip: o pedido sai 6 s depois do
     último clique, quando a ativação do Chromium (5 s) já venceu. */
  const chipAntes = await chip.innerText();
  await reaberta.evaluate(() => setTimeout(() => window.mesa.ask({rotulo: 'Forjado', linhas: [['Linha', '1: x']], passo: 1}), 6000));
  await page.waitForTimeout(7000);// espera fixa: a ativação transitória do Chromium dura 5 s
  assert.equal(await chip.innerText(), chipAntes, 'um ask sem gesto não troca o chip');
  console.log('quadro-perguntar-ui: PASS — ask sem gesto do aluno é ignorado.');

  await prompt.fill('E se entrasse 25?');
  await page.locator('#send').click();
  await page.locator('#messages .message.user').nth(sentBefore).waitFor();
  await page.locator('#piece-ask').waitFor({state: 'hidden'});
  assert.equal((await page.locator('#messages .message.user').nth(sentBefore).innerText()).includes('Peça na Mesa'), false);
  console.log('quadro-perguntar-ui: PASS — o chip segue com a mensagem e a bolha não mostra o bloco.');
});
