/* Cartão proposto num turno só com imagem (#536): o aluno não escreveu nada,
   então tentativa e dificuldade ficam vazias. A solução que o modelo inventou
   não pode entrar no card por falta de fala do aluno. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  launchDesk, newRuntime, seedCourse, sendEnabled, statusOnline, tinyPdfPages,
  withArtifacts, writeConfigJson, writeDeskJson,
} from './helpers.mjs';

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const RAW = {
  question: 'Explique a atenção escalada por produto escalar.',
  attempt: 'tentei desenhar as matrizes',
  difficulty: 'a fórmula está na eq. (1), attention.pdf, p. 4.',
};

await withArtifacts('review-proposal-imagem', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('review-proposal-imagem');
  const course = seedCourse(runtime, 'calc');
  const pdf = path.join(course, 'Attention Is All You Need.pdf');
  fs.writeFileSync(pdf, tinyPdfPages(3, 'attention'));
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo I', path: course}]});
  writeDeskJson(runtime, {courseId: 'calc', courseStates: {calc: {pdfs: [{path: pdf, page: 1}], study: {title: '', xopp: ''}}}});

  const app = ctx.app = await launchDesk({
    runtime,
    env: {FAKE_OPENCODE_MCP_CALL: JSON.stringify({name: 'propor_revisao', id: 'review-536-image', input: RAW})},
  });
  try {
    const page = await app.firstWindow();
    await statusOnline(page);
    await page.waitForSelector('.pdf-panel canvas', {timeout: 30000});
    await page.locator('#attach-input').setInputFiles({name: 'pagina.png', mimeType: 'image/png', buffer: PNG_1X1});
    await page.waitForSelector('#attachments .attachment img', {timeout: 10000});
    assert.equal(await page.locator('#composer-field').evaluate((el) => el.value), '', 'o turno é só imagem');
    await sendEnabled(page);
    await page.locator('#send').click();

    await page.waitForSelector('#review-dialog[open]', {timeout: 20000});
    const fields = await page.evaluate(() => ({
      question: document.querySelector('#review-question')?.value,
      attempt: document.querySelector('#review-attempt')?.value,
      difficulty: document.querySelector('#review-difficulty')?.value,
    }));
    assert.equal(fields.question, RAW.question);
    assert.equal(fields.attempt, '', 'sem fala do aluno, a tentativa fica vazia');
    assert.equal(fields.difficulty, '', 'sem fala do aluno, a dificuldade fica vazia');
    await page.keyboard.press('Escape');
  } finally {
    await app.close().catch(() => {});
  }
});
