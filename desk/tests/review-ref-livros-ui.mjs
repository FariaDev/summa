/* #582: o cartão guardado a partir do chat principal sobre um exercício do
   Livros grava a referência do livro/exercício da conversa, não o PDF que
   estava aberto no leitor principal. A tentativa começa vazia (#543): a
   pergunta do aluno não é tentativa. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {
  launchDesk, newRuntime, reviewShot, screenshotDirectory, seedCourse, sendEnabled, setTheme,
  statusOnline, tinyPdfPages, withArtifacts, writeConfigJson, writeDeskJson,
} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

const shots = screenshotDirectory('review-ref-livros');
const QUESTION = 'No exercício 1.1 da Algorithms in practice, calculei o limite e deu 0. Onde eu errei?';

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
  for (let step = 0; step < 12 && (await covered.count()) > 0; step += 1) {
    await button('Revelar').click();
    await page.waitForTimeout(60);
  }
  await expect(button('Resolver').first()).toBeVisible();
  await button('Resolver').first().click();
  await expect(page.getByRole('region', {name: 'Exercício 1.1'})).toContainText('Find the next element.');

  /* Volta para a matéria (a estante fecha) e conversa no chat principal. */
  await page.locator('#course-tabs button[role="tab"]').filter({hasText: 'Cálculo de Limites'}).click();
  await sendEnabled(page);
  await page.locator('#prompt').fill(QUESTION);
  await page.locator('#send').click();
  await page.waitForSelector('.message.assistant button.msg-review', {timeout: 25000});
  await page.locator('.message.assistant').last().hover();
  await page.locator('.message.assistant button.msg-review').last().click();

  await page.waitForSelector('#review-dialog[open]', {timeout: 20000});
  await page.waitForFunction(() => !/Preparando/.test(document.querySelector('#review-draft-status')?.textContent || ''), undefined, {timeout: 15000});
  await reviewShot(page, shots, 'antes-claro.png');

  const before = await page.evaluate(() => ({
    ref: document.querySelector('#review-ref')?.textContent,
    attempt: document.querySelector('#review-attempt')?.value,
  }));
  await setTheme(page, 'dark');
  await reviewShot(page, shots, 'antes-escuro.png');
  await setTheme(page, 'light');

  /* O diálogo mostra o livro e a página do exercício; a tentativa começa vazia. */
  assert.match(before.ref, /Algorithms in practice, p\. 2/, 'a referência é o livro, não o paper aberto');
  assert.equal(before.attempt, '', 'a pergunta do aluno não vira tentativa (#543)');
  assert.equal(await page.locator('#review-ref-page').inputValue(), '2');

  await reviewShot(page, shots, 'depois-claro.png');
  await setTheme(page, 'dark');
  await reviewShot(page, shots, 'depois-escuro.png');
  await setTheme(page, 'light');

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

  await page.getByRole('tab', {name: 'Caderno'}).click();
  await page.waitForSelector('.review-row');
  await expect(page.locator('.review-row').first()).toContainText('Algorithms in practice, p. 2');
  await reviewShot(page, shots, 'caderno.png');

  /* A referência do Caderno abre o livro na página do exercício, não o paper
     que estava no leitor principal. */
  await page.locator('.review-item .review-ref').first().click();
  await expect(page.locator('.livros-leitor-cab .livros-numero')).toHaveText('p. 2 / 4');
  await reviewShot(page, shots, 'referencia-abre-livro.png');

  /* A referência é editável: remover deixa vazio e o popover de material do
     leitor escolhe outro PDF, sem `<select>` nativo à vista. */
  await page.getByRole('tab', {name: 'Caderno'}).click();
  await page.waitForSelector('.review-row');
  await page.locator('.review-edit').first().click();
  await page.waitForSelector('#review-dialog[open]');
  await page.locator('#review-ref-clear').click();
  await expect(page.locator('#review-ref')).toHaveText('Referência: sem referência');
  await expect(page.locator('#review-ref-page')).toBeHidden();
  await page.locator('#review-ref-change').click();
  await page.waitForSelector('#review-form .material-pop:not([hidden])');
  await page.locator('#review-form .material-row').filter({hasText: 'Attention Is All You Need'}).first().click();
  await expect(page.locator('#review-ref')).toContainText('Attention Is All You Need, p. 1');
  await reviewShot(page, shots, 'referencia-escolhida.png');
  await page.locator('#review-dialog button[value=cancel]').click();
  await page.waitForFunction(() => !document.querySelector('#review-dialog')?.open);

  assert.deepEqual(errors, []);
  await app.close();
});
