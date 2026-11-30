import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {freezeMotion,launchDesk,newRuntime,reviewShot,screenshotDirectory,seedCourse,statusOnline,tinyPdf,tutorMore,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';
import {isoOfDay,localDayOf} from '../src/study/study-stats-range.mjs';

const today = new Date();
const date = days => isoOfDay(localDayOf(today) + days);
const exam = (name, days) => ({id: name, name, date: date(days)});
const labels = {plan: 'Montar plano para a prova', mock: 'Pedir simulado'};

await withArtifacts('exam-offers', async ctx => {
  const runtime = ctx.runtime = newRuntime('exam-offers');
  const calc = seedCourse(runtime, 'calc');
  const pdf = path.join(calc, 'Derivadas.pdf');
  fs.writeFileSync(pdf, tinyPdf('Derivadas e integrais'));
  writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo', path: calc}]});
  const state = {study: {title: 'Derivadas'}, studyPlan: {exams: [exam('P1', 14), exam('P2', 15), exam('P0', -1)]}};
  const composerLayout = process.env.MESA_REVIEW_SHOTS ? {composerHeight: 192} : {};
  writeDeskJson(runtime, {courseId: 'calc', ...state, ...composerLayout, courseStates: {calc: state}});
  fs.writeFileSync(path.join(runtime, 'review.json'), JSON.stringify({calc: [{question: 'Calcule a derivada', ref: {name: 'Derivadas.pdf', path: pdf, page: 1}}]}));
  ctx.app = await launchDesk({runtime});
  const page = await ctx.app.firstWindow();
  await page.clock.setFixedTime(today);
  await statusOnline(page);
  const shots = process.env.MESA_REVIEW_SHOTS ? screenshotDirectory('exam-offers') : '';
  if (shots) await freezeMotion(page);

  const day = await page.evaluate(async () => (await window.desk.studyReviewToday()).items[0].due);
  const scheduleFile = path.join(runtime, 'review-schedule.json');
  const store = JSON.parse(fs.readFileSync(scheduleFile, 'utf8'));
  store.courses.calc.items[0].history = Array.from({length: 6}, (_, i) => ({
    day: day - i, at: +today - i * 86400000, result: 'errei', kind: 'execution',
  }));
  fs.writeFileSync(scheduleFile, JSON.stringify(store));

  const plan = page.locator('#study-plan-pop');
  const context = page.locator('#context-dock');
  const prompt = page.locator('#prompt');
  const openPlan = async () => {
    await page.locator('.study-plan-trigger').click();
    await plan.waitFor();
    return plan.locator('.study-plan-exam').filter({hasText: 'P1'});
  };
  const openContext = async () => {
    await tutorMore(page, '#more-context').click();
    await context.getByRole('status').filter({hasText: /P1 de Cálculo em 14 dias · 1 revisão vencida/}).waitFor();
    return context.locator('#context-notice');
  };
  const messages = page.locator('#messages');
  const before = await messages.innerText();
  await page.evaluate(() => {
    window.examOfferTurns = 0;
    window.addEventListener('desk-idle', () => window.examOfferTurns++);
  });
  const expectedDate = `Prova: P1 · ${date(14)} · Dias até a prova: 14`;
  const expectedPattern = 'Dê atenção ao meu padrão de erro no Caderno: Execução.';
  for (const [surface, open] of [['plano', openPlan], ['contexto', openContext]]) {
    for (const [kind, label] of Object.entries(labels)) {
      await prompt.fill('');
      const host = await open();
      if (surface === 'plano') {
        for (const other of ['P2', 'P0']) {
          assert.equal(await plan.locator('.study-plan-exam').filter({hasText: other}).getByRole('button', {name: label}).count(), 0);
        }
      }
      if (kind === 'plan') await reviewShot(surface === 'plano' ? plan : context, shots, `${surface}.png`);
      await host.getByRole('button', {name: label, exact: true}).click({timeout: 5000});
      await page.waitForFunction(() => document.activeElement?.id === 'prompt' && document.querySelector('#composer-field').value.length > 0);
      const text = await page.locator('#composer-field').evaluate(el=>el.value);
      assert.ok(text.includes(expectedDate));
      assert.ok(text.includes(expectedPattern));
      if (kind === 'plan') {
        assert.match(text, /dia a dia.*ler_pdf/);
        assert.match(text, /1 revisão vencida/);
      } else assert.match(text, /modelo de PDF Simulado/);
      assert.equal(await messages.innerText(), before);
      assert.equal(await page.evaluate(() => window.examOfferTurns), 0);
      assert.equal(await page.locator('#send').getAttribute('disabled'), null);
      await reviewShot(page.locator('#composer'), shots, `${surface}-${kind}-composer.png`);
    }
  }
});
