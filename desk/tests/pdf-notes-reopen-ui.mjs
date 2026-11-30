/* #192: reabrir uma nota em edição mantém a referência ao Alpha.pdf mesmo lendo
   o Beta.pdf. #328: o app sobe pelo launchDesk e fecha pelo withArtifacts, como
   os outros testes de janela; antes subia com spawn + CDP e saía com SIGKILL no
   processo principal, que deixava os filhos do Electron vivos no macOS e não
   gravava a linha de quit-timing. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {launchDesk, newRuntime, reviewShot, screenshotDirectory, seedCourse, seedNativeSession, tinyPdf, withArtifacts, writeConfigJson, writeDeskJson} from './helpers.mjs';

const require = createRequire(import.meta.url);
const shots = screenshotDirectory('pdf-notes-reopen');

let pids = [];
await withArtifacts('pdf-notes-reopen-ui', async ctx => {
  const runtime = ctx.runtime = newRuntime('pdf-notes-reopen');
  const course = seedCourse(runtime, 'synthetic');
  const alpha = path.join(course, 'Alpha.pdf');
  const beta = path.join(course, 'Beta.pdf');
  fs.writeFileSync(alpha, tinyPdf('Alpha: synthetic study material'));
  fs.writeFileSync(beta, tinyPdf('Beta: synthetic study material'));
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, language: {ui: 'en', tutor: 'en'}, courses: [{id: 'synthetic', name: 'Synthetic course', path: course}]});
  const session = seedNativeSession(runtime, [], {courseId: 'synthetic'});
  writeDeskJson(runtime, {releaseNotesSeen: require('../package.json').version, courseId: 'synthetic', session, courseStates: {synthetic: {session, pdfs: [{path: alpha, page: 1}]}}});
  ctx.app = await launchDesk({runtime, env: {LEARNING_VAULT: runtime}});
  const page = await ctx.app.firstWindow();
  await page.waitForSelector('.pdf-page[data-rendered] canvas');
  const gotIt = page.getByRole('button', {name: 'Got it', exact: true});
  if (await gotIt.isVisible()) await gotIt.click();
  await page.evaluate(async () => {const {applyTheme} = await import('./src/state.mjs'); applyTheme('light');});
  const open = async () => {
    await page.locator('#study-menu .nav-trigger').click();
    await page.locator('#study-menu #study-notes-open').click();
    await page.waitForFunction(() => {const dialog = document.querySelector('#study-notes-dialog'); return dialog?.open && getComputedStyle(dialog).opacity === '1';});
  };
  await open();
  await page.locator('#study-note-note').fill('This note belongs to Alpha.');
  await page.locator('#study-note-save').click();
  await page.locator('.study-note-card').waitFor();
  await page.locator('#study-notes-close').click();
  await page.locator('.pdf-select').first().selectOption(beta);
  await open();
  await page.locator('.study-note-actions button').first().click();
  await page.locator('#study-note-note').fill('Alpha note edited after reopening.');
  const snapshot = () => page.evaluate(() => ({
    target: {...document.querySelector('#study-note-quote').dataset},
    page: document.querySelector('#study-note-page').value,
    note: document.querySelector('#study-note-note').value,
    status: document.querySelector('#study-notes-status').textContent,
  }));
  const editing = await snapshot();
  await page.locator('#study-notes-close').click();
  await open();
  const reopened = await snapshot();
  await page.locator('#study-note-save').click();
  await page.waitForFunction(() => document.querySelector('.study-note-card')?.textContent.includes('Alpha note edited after reopening.'));
  const items = await page.evaluate(async () => (await window.desk.studyNotesRead({})).items);
  await reviewShot(page, shots, 'after.png');
  assert.equal(items.length, 1);
  assert.equal(items[0].ref.path, alpha, 'reopening an edit must not move the note to the current reader');
  assert.deepEqual(reopened.target, editing.target);
  assert.equal(items[0].note, 'Alpha note edited after reopening.');
  pids = await ctx.app.evaluate(({app}) => app.getAppMetrics().map(metric => metric.pid));
  console.log('PASS: close/reopen preserves the edited note and its Alpha.pdf reference while reading Beta.pdf');
});

/* #328: depois do fechamento, nenhum processo do app (principal, GPU, renderer,
   utilitários) continua vivo. `kill(pid, 0)` só pergunta se o pid existe. */
const alive = pids.filter(pid => {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
});
assert.ok(pids.length > 1, `getAppMetrics deveria listar o app e seus filhos: ${JSON.stringify(pids)}`);
assert.deepEqual(alive, [], `processos do app vivos depois do fechamento: ${JSON.stringify(alive)} de ${JSON.stringify(pids)}`);
console.log(`PASS: os ${pids.length} processos do app terminaram no fechamento`);
