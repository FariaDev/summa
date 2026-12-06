/* #327: Quadro e estante de Livros nas pontas da janela. O código do roteiro não
   rola para o lado (nem no chat, nem ampliado), o Quadro ampliado usa a tela
   larga em vez de parar em 960px, e a estante centra os livros com o "Adicionar
   livro" do tamanho de uma capa. Mede em 900 e 1440: 1920 não cabe na tela
   padrão do xvfb-run, e 1440 já passa dos tetos antigos (960px e a grade de
   1040px com o livro à esquerda). O leitor tem 620px de piso e, numa janela
   alta, cresce até a página caber inteira na altura. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {launchDesk, withArtifacts, enterFree, resizeWindow, newRuntime, seedCourse, writeConfigJson, writeDeskJson, statusOnline, screenshotDirectory, reviewShot} from './helpers.mjs';
import {tempDir} from './temp-dir.mjs';
import {roteiros, specRoteiro} from './fixtures/quadro-roteiros.mjs';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import store from '../activity-store.cjs';

const out = screenshotDirectory('responsividade');
const SIZES = [[900, 650], [1440, 900]];

async function abrirArvore(page, runtime) {
  await enterFree(page);
  await page.evaluate(async () => { await (await import('./src/state.mjs')).connect(); });
  await page.locator('#prompt').fill('Exemplos');
  await page.locator('#send').click();
  await page.waitForFunction(async () => !!(await window.desk.activityScope()).conversationId);
  const {conversationId} = await page.evaluate(() => window.desk.activityScope());
  const spec = specRoteiro(roteiros[1]);
  await store.createActivityStore({runtime}).publish({conversationId, spec, toolCallId: 'resp-327'});
  await page.evaluate(() => {
    const slot = document.createElement('div');
    slot.className = 'activity-slot';
    slot.dataset.activityCall = 'resp-327';
    slot.dataset.status = 'completed';
    document.getElementById('messages').append(slot);
  });
  const card = page.locator('.activity-card').filter({hasText: spec.title});
  await card.locator('[data-act="open"]').click();
  await card.locator('.activity-iframe').waitFor();
  const frame = await (await card.locator('.activity-iframe').elementHandle()).contentFrame();
  await frame.locator('.qr-head h1').waitFor();
  return {card, frame};
}

function medirQuadro(frame) {
  return frame.evaluate(() => {
    const code = document.querySelector('.qr-code');
    return {
      codeScroll: code.scrollWidth, codeClient: code.clientWidth,
      root: document.getElementById('mesa-activity-root').getBoundingClientRect().width,
      stage: document.querySelector('.qr-stage').getBoundingClientRect().width,
    };
  });
}

await withArtifacts('responsividade-ui-quadro', async ctx => {
  ctx.runtime = tempDir('mesa-responsividade');
  ctx.app = await launchDesk({runtime: ctx.runtime});
  const page = await ctx.app.firstWindow();
  await resizeWindow(ctx.app, page, 1440, 900, {content: true});
  const {card, frame} = await abrirArvore(page, ctx.runtime);
  for (const [w, h] of SIZES) {
    await resizeWindow(ctx.app, page, w, h, {content: true});
    await card.scrollIntoViewIfNeeded();
    const m = await medirQuadro(frame);
    assert.ok(m.codeScroll <= m.codeClient, `no chat a ${w}px o código não deve rolar para o lado: ${JSON.stringify(m)}`);
    await reviewShot(page, out, `quadro-chat-${w}.png`);
  }
  await card.locator('.activity-stage').hover();
  await card.locator('[data-act="expand"]').click();
  await frame.waitForFunction(() => document.documentElement.dataset.display === 'fullscreen');
  for (const [w, h] of SIZES) {
    await resizeWindow(ctx.app, page, w, h, {content: true});
    const m = await medirQuadro(frame);
    assert.ok(m.codeScroll <= m.codeClient, `ampliado a ${w}px o código não deve rolar para o lado: ${JSON.stringify(m)}`);
    if (w === 1440) {
      assert.ok(m.root > 960, `ampliado a 1440px o roteiro deve passar dos 960px antigos: ${JSON.stringify(m)}`);
      assert.ok(m.stage > 480, `ampliado a 1440px o desenho deve crescer além da largura natural: ${JSON.stringify(m)}`);
    }
    await reviewShot(page, out, `quadro-ampliado-${w}.png`);
  }
  console.log('responsividade-ui: PASS — código do Quadro sem rolagem lateral em 900 e 1440; ampliado passa de 960px.');
});

function medirEstante(page) {
  return page.evaluate(() => {
    const rect = el => el.getBoundingClientRect();
    const el = document.getElementById('livros-shelf'), shelf = rect(el);
    const card = rect(document.querySelector('.livros-card'));
    const capa = rect(document.querySelector('.livros-capa'));
    /* O tile de novo livro (PDF do computador + paper do arXiv) é que tem a altura de uma capa (#390). */
    const add = rect(document.querySelector('.livros-novo') || document.querySelector('.livros-adicionar'));
    /* clientWidth tira a barra de rolagem; a capa fica 2px menor pela borda do card. */
    return {left: card.left - shelf.left, right: shelf.left + el.clientWidth - add.right, card: card.height, capa: capa.height, add: add.height};
  });
}

await withArtifacts('responsividade-ui-estante', async ctx => {
  const runtime = ctx.runtime = newRuntime('mesa-responsividade-livros'), curso = seedCourse(runtime, 'calc');
  writeConfigJson(runtime, {vaultPath: runtime, runtimePath: runtime, language: {ui: 'pt-BR', tutor: 'pt-BR'}, courses: [{id: 'calc', name: 'Cálculo I', path: curso}]});
  writeDeskJson(runtime, {courseId: 'calc', theme: 'light'});
  const app = ctx.app = await launchDesk({runtime, env: {LEARNING_VAULT: runtime}});
  const page = await app.firstWindow();
  await statusOnline(page);
  const arquivo = path.join(runtime, 'Algorithms in practice.pdf');
  fs.writeFileSync(arquivo, gerarLivroPdf());
  await escolherLivros(app, [arquivo]);
  await page.locator('#livros-tab').click();
  await page.getByRole('button', {name: 'Adicionar livro'}).click();
  await page.locator('.livros-card .livros-capa').waitFor();
  for (const [w, h] of SIZES) {
    await resizeWindow(app, page, w, h, {content: true});
    const m = await medirEstante(page);
    assert.ok(Math.abs(m.left - m.right) <= 2, `a ${w}px os livros devem ficar no centro da estante: ${JSON.stringify(m)}`);
    assert.ok(Math.abs(m.add - m.capa) <= 4 && m.add < m.card, `a ${w}px o "Adicionar livro" deve ter a altura de uma capa: ${JSON.stringify(m)}`);
    await reviewShot(page, out, `estante-${w}.png`);
  }
  await page.getByRole('button', {name: 'Continuar'}).click();
  await page.locator('.livros-folha canvas').waitFor();
  const medirFolha = () => page.evaluate(() => {
    const vista = document.querySelector('.livros-vista'), folha = document.querySelector('.livros-folha').getBoundingClientRect();
    return {w: folha.width, h: folha.height, vistaW: vista.clientWidth - 64, vistaH: vista.clientHeight - 48};
  });
  await resizeWindow(app, page, 1440, 900, {content: true});
  const baixa = await medirFolha();
  assert.ok(Math.abs(baixa.w - 620) <= 1, `a 1440×900 a página fica nos 620px de piso: ${JSON.stringify(baixa)}`);
  await resizeWindow(app, page, 1280, 1400, {content: true});
  const alta = await medirFolha();
  assert.ok(alta.w > 640, `numa janela alta a página deve crescer além dos 620px: ${JSON.stringify(alta)}`);
  assert.ok(alta.h <= alta.vistaH + 1 || alta.w >= alta.vistaW - 1, `a página que cresce deve caber na altura da vista: ${JSON.stringify(alta)}`);
  await reviewShot(page, out, 'leitor-alto.png');
  console.log('responsividade-ui: PASS — estante centrada e "Adicionar livro" do tamanho de uma capa em 900 e 1440; a página do leitor cresce até a altura da vista.');
});
