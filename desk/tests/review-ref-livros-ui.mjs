/* #582: o cartão guardado a partir do chat principal sobre um exercício do
   Livros grava a referência do livro/exercício da conversa, não o PDF que
   estava aberto no leitor principal. A tentativa começa vazia (#543): a
   pergunta do aluno não é tentativa. A referência é uma linha só, editável no
   popover do seletor de material; editar um cartão de livro não mostra o
   seletor. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {
  launchDesk, newRuntime, reviewShot, screenshotDirectory, seedCourse, sendEnabled, setTheme,
  statusOnline, tinyPdfPages, withArtifacts, writeConfigJson, writeDeskJson,
} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

const require = createRequire(import.meta.url);
const review = require('../review.cjs');
const shots = screenshotDirectory('review-ref-livros');
const QUESTION = 'No exercício 1.1 da Algorithms in practice, calculei o limite e deu 0. Onde eu errei?';

async function openCourseTab(page) {
  const tab = page.locator('#course-tabs button[role="tab"][data-id="calc"]');
  if (await tab.isVisible()) { await tab.click(); return; }
  await page.locator('#course-menu .nav-trigger').click();
  await page.locator('#course-pop [data-id="calc"]').click();
}

await withArtifacts('review-ref-livros', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('review-ref-livros');
  const course = seedCourse(runtime, 'calc');
  const attention = path.join(course, 'Attention Is All You Need.pdf');
  const calculo = path.join(course, 'Fundamental Theorem of Calculus.pdf');
  fs.writeFileSync(attention, tinyPdfPages(3, 'attention'));
  fs.writeFileSync(calculo, tinyPdfPages(9, 'calculo'));
  writeConfigJson(runtime, {
    runtimePath: runtime,
    vaultPath: runtime,
    language: {ui: 'pt-BR', tutor: 'pt-BR'},
    courses: [{id: 'calc', name: 'Cálculo de Limites', path: course}],
  });
  writeDeskJson(runtime, {
    courseId: 'calc',
    theme: 'light',
    bounds: {width: 1120, height: 820},
    courseStates: {
      calc: {
        pdfs: [{path: attention, page: 1}, {path: calculo, page: 1}],
        study: {title: '', xopp: ''},
      },
    },
  });

  const book = path.join(runtime, 'Algorithms in practice.pdf');
  fs.writeFileSync(book, gerarLivroPdf());
  const app = ctx.app = await launchDesk({
    runtime,
    env: {
      FAKE_OPENCODE_REPLY: 'A resposta não é 0: o limite é 2.',
      FAKE_OPENCODE_REVIEW_DRAFT: JSON.stringify({question: 'Calcule o limite.', attempt: '', difficulty: ''}),
      FAKE_OPENCODE_REVIEW_DELAY: '0',
    },
  });
  const page = await app.firstWindow();
  const button = (name) => page.getByRole('button', {name, exact: true});
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await statusOnline(page);
  await page.waitForSelector('.pdf-panel canvas', {timeout: 30000});

  /* Abre o livro no Livros, vai ao exercício 1.1 e deixa o Resolver aberto. */
  await escolherLivros(app, [book]);
  await page.locator('#livros-tab').click();
  await button('Adicionar livro').click();
  await button(/^(Continuar|Começar)$/).click();
  await expect(page.locator('.livros-leitor-cab .livros-numero')).toHaveText('p. 1 / 4');
  await button('Próxima página').click();
  await expect(page.locator('.livros-leitor-cab .livros-numero')).toHaveText('p. 2 / 4');
  const covered = page.locator('.livros-velo:not(.is-revealed)');
  await expect(covered.first()).toBeVisible();
  await pollUntil(async () => {
    const count = await covered.count();
    if (count) await button('Revelar').click();
    return count;
  }, (count) => count === 0, {timeout: 15000, interval: 100, what: 'as cortinas do exercício abrirem'});
  await expect(button('Resolver').first()).toBeVisible();
  await button('Resolver').first().click();
  await expect(page.getByRole('region', {name: 'Exercício 1.1'})).toContainText('Find the next element.');

  /* Volta para a matéria (a estante fecha) e conversa no chat principal. */
  await openCourseTab(page);
  await sendEnabled(page);
  await page.locator('#prompt').fill(QUESTION);
  await page.locator('#send').click();
  await page.waitForSelector('.message.assistant button.msg-review', {timeout: 25000});
  await page.locator('.message.assistant').last().hover();
  await page.locator('.message.assistant button.msg-review').last().click();

  await page.waitForSelector('#review-dialog[open]', {timeout: 20000});
  await page.waitForFunction(() => !/Preparando/.test(document.querySelector('#review-draft-status')?.textContent || ''), undefined, {timeout: 15000});

  const before = await page.evaluate(() => ({
    ref: document.querySelector('#review-ref')?.textContent,
    trigger: document.querySelector('#review-ref-trigger')?.textContent,
    attempt: document.querySelector('#review-attempt')?.value,
  }));
  await reviewShot(page, shots, 'com-referencia-claro.png');
  await setTheme(page, 'dark');
  await reviewShot(page, shots, 'com-referencia-escuro.png');
  await setTheme(page, 'light');

  /* Com referência, o popover marca o material atual. */
  await page.locator('#review-ref-trigger').click();
  await page.waitForSelector('#review-form .material-pop:not([hidden])');
  await expect(page.locator('#review-form .material-row[aria-selected="true"]')).toHaveText('Algorithms in practice');
  await reviewShot(page, shots, 'com-referencia-popover-claro.png');
  await setTheme(page, 'dark');
  await reviewShot(page, shots, 'com-referencia-popover-escuro.png');
  await setTheme(page, 'light');
  await page.locator('#review-ref-trigger').click();
  await expect(page.locator('#review-form .material-pop')).toBeHidden();

  /* O diálogo mostra o livro e a página do exercício; a tentativa começa vazia. */
  assert.match(before.ref, /Algorithms in practice, p\. 2/, 'a referência é o livro, não o paper aberto');
  assert.equal(before.trigger, 'Algorithms in practice', 'o gatilho mostra só o nome do material');
  assert.equal(before.attempt, '', 'a pergunta do aluno não vira tentativa (#543)');
  assert.equal(await page.locator('#review-ref-page').inputValue(), '2');

  await page.locator('#review-save').click();
  await page.waitForFunction(() => !document.querySelector('#review-dialog')?.open, undefined, {timeout: 15000});
  await page.waitForFunction(() => document.querySelector('#stop')?.hidden, undefined, {timeout: 20000});

  const stored = await pollUntil(
    () => {
      try { return JSON.parse(fs.readFileSync(path.join(runtime, 'review.json'), 'utf8')); } catch { return {}; }
    },
    (data) => Object.keys(data).some((name) => name.startsWith('livro:')),
    {timeout: 15000, interval: 100, what: 'o cartão salvo no caderno do livro'},
  );
  const key = Object.keys(stored).find((name) => name.startsWith('livro:'));
  assert.ok(key, 'o cartão foi guardado no caderno do livro');
  assert.equal(stored[key][0].ref.path, key);
  assert.equal(stored[key][0].ref.page, 2);
  assert.match(stored[key][0].ref.exercise, /^\d+:\d+$/);
  assert.equal(stored[key][0].attempt, '');

  /* Um cartão de PDF no mesmo Caderno para exercitar o seletor editável. */
  review.reviewSave(runtime, {courseId: 'calc', mode: 'add', item: {question: 'Explique a atenção', ref: {name: 'Attention Is All You Need', page: 1, path: attention}}});

  await page.locator('#review-tab').click();
  await page.waitForSelector('.review-row');
  await expect(page.locator('.review-row').filter({hasText: 'Algorithms in practice, p. 2'})).toHaveCount(1);
  await page.locator('.review-row').filter({hasText: 'Calcule o limite.'}).click();
  await reviewShot(page, shots, 'caderno.png');

  /* A referência do Caderno abre o livro na página do exercício, não o paper
     que estava no leitor principal. */
  await page.locator('.review-item .review-ref').click();
  await expect(page.locator('.livros-leitor-cab .livros-numero')).toHaveText('p. 2 / 4');
  await reviewShot(page, shots, 'referencia-abre-livro.png');

  /* Editar um cartão de livro não mostra o seletor e mantém a referência. */
  await page.locator('#review-tab').click();
  await page.waitForSelector('.review-row');
  await page.locator('.review-row').filter({hasText: 'Calcule o limite.'}).click();
  await page.locator('.review-edit').click();
  await page.waitForSelector('#review-dialog[open]');
  await expect(page.locator('#review-ref-trigger')).toHaveCount(0);
  await expect(page.locator('#review-ref')).toBeVisible();
  await expect(page.locator('#review-ref')).toContainText('Algorithms in practice, p. 2');
  await page.locator('#review-attempt').fill('tentei');
  await page.locator('#review-save').click();
  await page.waitForFunction(() => !document.querySelector('#review-dialog')?.open);
  await pollUntil(() => {
    try { return JSON.parse(fs.readFileSync(path.join(runtime, 'review.json'), 'utf8'))[key]?.[0]; } catch { return null; }
  }, (item) => item?.attempt === 'tentei', {timeout: 15000, interval: 100, what: 'a edição do cartão de livro'});
  const edited = JSON.parse(fs.readFileSync(path.join(runtime, 'review.json'), 'utf8'))[key][0];
  assert.equal(edited.ref.path, key, 'a referência do exercício não muda na edição');

  /* A referência editável do cartão de PDF: linha única, sem referência vazia,
     popover do material e o mesmo gatilho fechando ao clicar de novo. */
  await pollUntil(async () => page.locator('#toast .toast-item').count(), (count) => count === 0, {timeout: 8000, interval: 100, what: 'o aviso sair antes da captura'});
  await page.locator('.review-row').filter({hasText: 'Explique a atenção'}).click();
  await page.locator('.review-edit').click();
  await page.waitForSelector('#review-dialog[open]');
  await expect(page.locator('#review-ref-trigger')).toHaveText('Attention Is All You Need');
  await expect(page.locator('#review-ref-page')).toHaveValue('1');
  await page.locator('#review-ref-clear').click();
  await expect(page.locator('#review-ref-trigger')).toHaveText('Escolher material');
  await expect(page.locator('#review-ref')).toHaveText('Referência: sem referência');
  await expect(page.locator('#review-ref-page')).toBeHidden();
  await expect(page.locator('#review-ref-clear')).toBeHidden();
  await reviewShot(page, shots, 'sem-referencia-claro.png');
  await setTheme(page, 'dark');
  await reviewShot(page, shots, 'sem-referencia-escuro.png');
  await setTheme(page, 'light');
  await page.locator('#review-ref-trigger').click();
  await page.waitForSelector('#review-form .material-pop:not([hidden])');
  await expect(page.locator('#review-form .material-row[aria-selected="true"]')).toHaveCount(0);
  await reviewShot(page, shots, 'sem-referencia-popover-claro.png');
  await setTheme(page, 'dark');
  await reviewShot(page, shots, 'sem-referencia-popover-escuro.png');
  await setTheme(page, 'light');
  await page.locator('#review-ref-trigger').click();
  await expect(page.locator('#review-form .material-pop')).toBeHidden();
  await page.locator('#review-ref-trigger').click();
  await page.waitForSelector('#review-form .material-pop:not([hidden])');
  await page.locator('#review-form .material-row').filter({hasText: 'Fundamental Theorem of Calculus'}).first().click();
  await expect(page.locator('#review-ref-trigger')).toHaveText('Fundamental Theorem of Calculus');
  await reviewShot(page, shots, 'referencia-escolhida.png');
  await page.locator('#review-dialog button[value=cancel]').click();
  await page.waitForFunction(() => !document.querySelector('#review-dialog')?.open);

  /* Comparação visual: o gatilho da Origem do Montar PDF usa o mesmo popover. */
  await page.evaluate(async () => {
    const host = document.querySelector('#messages');
    const article = document.createElement('article');
    article.className = 'message assistant';
    article._raw = '# Resposta sintética\n\nConteúdo para a Origem.';
    const body = document.createElement('div');
    body.className = 'body';
    body.textContent = article._raw;
    article.append(body);
    host.append(article);
    const {initFreeStudy} = await import('./src/study/free-study-loader.mjs');
    await initFreeStudy();
    document.querySelector('#free-generate-pdf')?.click();
  });
  await page.waitForSelector('#free-pdf-dialog[open]', {timeout: 15000});
  if (await page.locator('#free-pdf-source').isEnabled()) {
    await page.locator('#free-pdf-source').click();
    await page.waitForSelector('#free-pdf-dialog .material-pop:not([hidden])');
  }
  await reviewShot(page, shots, 'origem-montar-pdf.png');
  await page.locator('#free-pdf-dialog .help-head button[value="cancel"]').click();
  await page.waitForFunction(() => !document.querySelector('#free-pdf-dialog')?.open);

  assert.deepEqual(errors, []);
  await app.close();
});
