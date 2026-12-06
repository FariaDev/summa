import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {freezeMotion,launchDesk,newRuntime,reviewShot,screenshotDirectory,seedCourse,statusOnline,tinyPdf,tutorMore,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';
import {pollUntil,readJsonSnapshot} from './waits.mjs';
import {isoOfDay,localDayOf} from '../src/study/study-stats-range.mjs';

const today = new Date();
const date = days => isoOfDay(localDayOf(today) + days);
const exam = (id, days) => ({id, name: id, date: date(days)});

await withArtifacts('provas-plano', async ctx => {
 const runtime = ctx.runtime = newRuntime('provas-plano');
 const calc = seedCourse(runtime, 'calc'), physics = seedCourse(runtime, 'physics');
 const pdf = path.join(calc, 'Exemplo.pdf');
 fs.writeFileSync(pdf, tinyPdf('Exemplo sintético'));
 writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo', path: calc},{id: 'physics', name: 'Física', path: physics}]});
 const calcState = {study: {title: 'Limites · questão 2'}, studyPlan: {exams: [exam('P2',14),exam('P1',9),exam('P0',-1)]}};
 writeDeskJson(runtime, {courseId: 'calc', ...calcState, courseStates: {
  calc: calcState,
  physics: {studyPlan: {exams: [exam('Final',15)]}},
 }});
 fs.writeFileSync(path.join(runtime, 'review.json'), JSON.stringify({calc: Array.from({length: 5}, (_, i) => ({
  question: `Revisão de exemplo ${i + 1}`, ref: {name: 'Exemplo.pdf', path: pdf, page: 1},
 }))}));
 const shots = process.env.MESA_REVIEW_SHOTS ? screenshotDirectory('provas-plano') : '';
 const stateFile = path.join(runtime, 'desk.json');
 const waitForPlan = (accept, what) => pollUntil(() => readJsonSnapshot(stateFile), state => {
  const plan = state?.courseStates?.calc?.studyPlan;
  return plan && accept(plan);
 }, {what});
 const errors = [];
 async function boot() {
  ctx.app = await launchDesk({runtime});
  const page = await ctx.app.firstWindow();
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(today);
  await statusOnline(page);
  if (shots) await freezeMotion(page);
  return page;
 }
 let page = await boot();
 const pop = () => page.locator('#study-plan-pop');
 const notice = () => page.locator('#context-dock #context-notice');
 const status = () => notice().getByRole('status');
 async function openContext() {
  await tutorMore(page, '#more-context').click();
  await page.locator('#context-dock').waitFor();
 }
 async function openPlan() {
  await page.locator('.study-plan-trigger').press('Enter');
  await pop().waitFor();
 }
 const seen = text => status().filter({hasText: text}).waitFor({timeout: 5000});

 const cdp = await page.context().newCDPSession(page);
 await cdp.send('Emulation.setTimezoneOverride', {timezoneId: 'America/Sao_Paulo'});
 await openPlan();
 const examDate = pop().locator(`time[datetime="${date(9)}"]`);
 const [year, month, dayOfMonth] = date(9).split('-');
 const examDates = [];
 for (const language of ['pt-BR', 'en']) {
  await page.evaluate(async language => {
   const {setUiLanguage} = await import('./src/ui-text.mjs');
   await setUiLanguage(language);
  }, language);
  examDates.push(await examDate.textContent());
 }
 assert.deepEqual(examDates, [`${dayOfMonth}/${month}/${year}`, `${month}/${dayOfMonth}/${year}`]);
 await page.evaluate(async () => {
  const {setUiLanguage} = await import('./src/ui-text.mjs');
  await setUiLanguage('pt-BR');
 });
 await page.keyboard.press('Escape');
 await cdp.send('Emulation.setTimezoneOverride', {timezoneId: ''});
 await cdp.detach();

 await openContext();
 await seen('P1 de Cálculo em 9 dias · 5 revisões vencidas');
 await reviewShot(page.locator('#context-dock'), shots, 'contexto-5-revisoes.png');
 assert.equal(await page.locator('#messages #context-notice').count(), 0);

 await page.evaluate(() => { window.examTestTurns = 0; window.addEventListener('desk-idle', () => window.examTestTurns++); });
 for (let i = 1; i <= 4; i++) {
  const prompt = page.locator('#prompt');
  await prompt.fill('e agora?');
  await prompt.press('Enter');
  await page.waitForFunction(count => window.examTestTurns === count, i);
 }
 await seen('P1 de Cálculo em 9 dias · 5 revisões vencidas');
 await notice().getByRole('button', {name: 'Dispensar'}).click();
 await seen('As 4 últimas respostas vieram sem tentativa sua.');
 await reviewShot(page.locator('#context-dock'), shots, 'contexto-dispensado.png');
 await waitForPlan(plan => plan.examDismissedOn === date(0), 'a dispensa de hoje em desk.json');
 await ctx.app.close();

 page = await boot();
 await openContext();
 await notice().waitFor({state: 'hidden'});
 await page.clock.setFixedTime(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 12));
 await page.locator('#context-dock-close').click();
 await page.locator('#chat-more').click();await page.locator('#chat-full').click();
 assert.equal(await page.locator('body.chat-full').count(), 1);
 await openContext();
 await seen('P1 de Cálculo em 8 dias · 5 revisões vencidas');
 await notice().getByRole('button', {name: 'Abrir o Caderno'}).click();
 assert.equal(await page.locator('body.chat-full').count(), 0, 'Opening the Notebook exits full-screen chat');
 await page.locator('#review-today').waitFor();
 await reviewShot(page.locator('#review-today'), shots, 'caderno-aberto.png');

 await openPlan();
 await pop().getByText('P0', {exact: true}).waitFor();
 await reviewShot(pop(), shots, 'plano-provas.png');
 await page.keyboard.press('Tab');
 assert.equal(await pop().locator('[data-action="add"]').evaluate(el => el === document.activeElement), true);
 await page.keyboard.press('Tab');
 assert.equal(await pop().isVisible(), true, 'Tab keeps the Plan open while moving between controls');
 assert.equal(await pop().locator('#study-plan-notes').evaluate(el => el === document.activeElement), true);
 for (const action of ['exam-edit', 'exam-delete', 'exam-plan', 'exam-mock', 'exam-edit', 'exam-delete', 'exam-plan', 'exam-mock', 'exam-edit', 'exam-delete', 'exam-add']) {
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').getAttribute('data-action'), action);
 }
 await page.keyboard.press('Enter');
 const name = pop().getByRole('textbox', {name: 'Nome da prova'});
 const day = pop().getByRole('textbox', {name: 'Data'});
 await name.fill('Substitutiva');
 await name.press('Tab');
 assert.equal(await day.evaluate(el => el === document.activeElement), true);
 await day.fill('2026-02-30');
 await day.press('Tab');
 await page.keyboard.press('Tab');
 assert.equal(await page.locator(':focus').getAttribute('data-action'), 'exam-cancel');
 await page.keyboard.press('Tab');
 await pop().waitFor({state: 'hidden'});
 await openPlan();
 assert.equal(await name.count(), 1, 'Reopening the Plan after Tab past Cancel brings back the unsaved exam form');
 assert.deepEqual([await name.inputValue(), await day.inputValue()], ['Substitutiva', '2026-02-30']);
 await pop().getByRole('button', {name: 'Salvar prova'}).click();
 await pop().getByRole('alert').filter({hasText: 'Data recebida: "2026-02-30". Use YYYY-MM-DD.'}).waitFor();
 await reviewShot(pop(), shots, 'plano-data-invalida.png');
 await day.fill(date(2));
 await pop().getByRole('button', {name: 'Salvar prova'}).click();
 const substitute = pop().locator('.study-plan-exam').filter({hasText: 'Substitutiva'});
 await substitute.getByRole('button', {name: 'Editar prova'}).click();
 await name.fill('Recuperação');
 await reviewShot(pop(), shots, 'plano-editar.png');
 await pop().getByRole('button', {name: 'Salvar prova'}).click();
 await waitForPlan(plan => plan.exams.some(row => row.name === 'Recuperação' && row.date === date(2)), 'a prova editada em desk.json');
 await pop().locator('.study-plan-exam').filter({hasText: 'Recuperação'}).getByRole('button', {name: 'Apagar prova'}).click();
 await waitForPlan(plan => !plan.exams.some(row => row.name === 'Recuperação'), 'a remoção da prova em desk.json');
 await reviewShot(pop(), shots, 'plano-apos-apagar.png');
 await page.keyboard.press('Escape');

 const physicsTab = page.locator('#course-tabs button[data-id="physics"]');
 const courseMenu = page.locator('#course-menu .nav-trigger');
 if (await courseMenu.isVisible()) {
  await courseMenu.click();
  await page.locator('#course-pop button[data-id="physics"]').click();
 } else {
  await physicsTab.click();
 }
 await page.locator('#course-tabs button[data-id="physics"].active').waitFor({state: 'attached'});
 await statusOnline(page);
 await page.clock.setFixedTime(today);
 await openContext();
 await notice().waitFor({state: 'hidden'});
 await reviewShot(page.locator('#context-dock'), shots, 'contexto-15-dias.png');
 await page.clock.setFixedTime(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 12));
 await page.locator('#context-dock-close').click();
 await openContext();
 await seen(/^Final de Física em 14 dias$/);
 await reviewShot(page.locator('#context-dock'), shots, 'contexto-sem-revisoes.png');
 assert.deepEqual(errors, []);
});
