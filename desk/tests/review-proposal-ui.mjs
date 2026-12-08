/* Cartão proposto pelo tutor (#536): com os argumentos crus do OpenCode real
   (pedido do aluno colado na pergunta e a solução em "Onde travou"), a Mesa
   abre o diálogo só com a pergunta do card e deixa tentativa/dificuldade
   vazias. O card aprovado é o que vai para o Caderno e para a revisão espaçada. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  launchDesk, newRuntime, reviewShot, screenshotDirectory, seedCourse, sendEnabled,
  sizedPdfPages, statusOnline, withArtifacts, writeConfigJson, writeDeskJson,
} from './helpers.mjs';

const REQUEST = 'Crie dois cartões de revisão sobre o artigo Attention Is All You Need.';
const RAW = {
  question: `${REQUEST}Escreva a fórmula da atenção por produto escalar; Attention(Q, K, V), e explique o que são Q, K e V nesse cálculo.`,
  attempt: '',
  difficulty: 'Definir a atenção escalada por produto escalar e o papel de cada matriz; a fórmula está na eq. (1), attention.pdf, p. 4.',
};
const QUESTION = 'Escreva a fórmula da atenção por produto escalar; Attention(Q, K, V), e explique o que são Q, K e V nesse cálculo.';

const shots = screenshotDirectory('review-proposal-ui');

await withArtifacts('review-proposal-ui', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('review-proposal-ui');
  const course = seedCourse(runtime, 'calc');
  const pdf = path.join(course, 'Attention Is All You Need.pdf');
  fs.writeFileSync(pdf, sizedPdfPages([
    {text: 'Attention Is All You Need - Vaswani et al. 2017'},
    {text: '3.2.1 Scaled Dot-Product Attention'},
    {text: 'Attention(Q, K, V) = softmax(Q K^T / sqrt(d_k)) V   (eq. 1)'},
  ]));
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo I', path: course}]});
  writeDeskJson(runtime, {courseId: 'calc', courseStates: {calc: {pdfs: [{path: pdf, page: 1}], study: {title: '', xopp: ''}}}});

  const app = ctx.app = await launchDesk({
    runtime,
    env: {FAKE_OPENCODE_MCP_CALL: JSON.stringify({name: 'propor_revisao', id: 'review-536', input: RAW})},
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await statusOnline(page);
  await page.waitForSelector('.pdf-panel canvas', {timeout: 30000});
  await sendEnabled(page);
  await page.locator('#prompt').fill(REQUEST);
  await page.locator('#send').click();

  await page.waitForSelector('#review-dialog[open]', {timeout: 20000});
  const fields = await page.evaluate(() => ({
    lead: document.querySelector('#review-proposal-lead')?.textContent,
    question: document.querySelector('#review-question')?.value,
    attempt: document.querySelector('#review-attempt')?.value,
    difficulty: document.querySelector('#review-difficulty')?.value,
    ref: document.querySelector('#review-ref')?.textContent,
  }));
  assert.equal(fields.lead, 'O tutor propôs este cartão.');
  assert.equal(fields.question, QUESTION, 'a pergunta não repete o pedido do aluno');
  assert.equal(fields.attempt, '', 'tentativa vazia quando o aluno não escreveu');
  assert.equal(fields.difficulty, '', 'a solução do modelo não entra em "Onde travou"');
  assert.match(fields.ref, /Attention Is All You Need, p\. 1/);
  await reviewShot(page, shots, 'cartao-proposto-limpo.png');

  await page.locator('#review-save').click();
  await page.waitForFunction(() => !document.querySelector('#review-dialog')?.open, undefined, {timeout: 15000});
  await page.waitForFunction(() => document.querySelector('#stop')?.hidden, undefined, {timeout: 20000});
  const stored = JSON.parse(fs.readFileSync(path.join(runtime, 'review.json'), 'utf8'));
  assert.equal(stored.calc.length, 1);
  assert.equal(stored.calc[0].question, QUESTION);
  assert.equal(stored.calc[0].attempt, '');
  assert.equal(stored.calc[0].difficulty, '');
  assert.equal(stored.calc[0].ref.page, 1);
  assert.deepEqual(errors, []);
  await app.close();
});
