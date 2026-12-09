import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts, launchDesk, newRuntime, seedCourse, seedNativeSession, tinyPdfPages, writeConfigJson, writeDeskJson, statusOnline, freezeMotion, resizeWindow} from './helpers.mjs';
import {deskJsonDaCena} from '../scripts/captura-consistencia-plano.mts';
import {pollUntil, layoutStable} from './waits.mjs';

/* A semente da varredura de captura (captura-consistencia.mts) precisa
   mostrar o Plano semeado no popover depois dos gestos da cena (Livre →
   matéria). O boot lê o studyPlan do topo do desk.json — o espelho que o
   persist grava — então a semente carrega os dois espelhos; sem o do topo,
   a primeira troca de matéria apaga o plano semeado (deriva da fixture). */

await withArtifacts('plano-semente-captura', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('plano-semente');
  const curso = seedCourse(runtime, 'calc');
  const apostila = path.join(curso, 'Apostila de captura.pdf');
  fs.writeFileSync(apostila, tinyPdfPages(3, 'Apostila de captura'));
  const session = seedNativeSession(runtime, [], {courseId: 'calc'});
  writeConfigJson(runtime, {
    runtimePath: runtime, vaultPath: runtime,
    language: {ui: 'pt-BR', tutor: 'pt-BR'},
    courses: [{id: 'calc', name: 'Cálculo I', path: curso}],
    desk: {booksTab: true, freeTab: true, planTab: true},
  });
  writeDeskJson(runtime, deskJsonDaCena({runtime, curso, apostila, session}));
  ctx.app = await launchDesk({runtime});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await statusOnline(page);
  await page.waitForSelector('.pdf-panel canvas', {timeout: 25000}).catch(() => {});
  await freezeMotion(page);
  await resizeWindow(ctx.app, page, 1400, 900);
  await layoutStable(page, 'main');

  /* Os gestos da cena: Livre persiste o estado de saída da matéria; voltar
     para ela relê o que ficou gravado. */
  await page.locator('#course-tabs button[data-id="mesa-free"]').click();
  await pollUntil(() => page.evaluate(() => {
    const bar = document.querySelector('#free-bar');
    return !!bar && !bar.hidden;
  }), (v) => v === true, {what: 'a aba Livre aberta', timeout: 15000, onTimeout: 'return'});
  await page.locator('#course-tabs button[data-id="calc"]').click();
  await page.waitForFunction(() => document.querySelector('#free-bar')?.hidden === true, undefined, {timeout: 15000});
  await statusOnline(page);
  await layoutStable(page, 'main');

  await page.locator('#study-plan-menu .study-plan-trigger').click();
  const pop = page.locator('#study-plan-pop');
  await pop.waitFor({state: 'visible', timeout: 15000});
  const facts = () => page.evaluate(() => ({
    tasks: [...document.querySelectorAll('#study-plan-pop .study-plan-text')].map((el) => el.value),
    notes: document.querySelector('#study-plan-notes')?.value ?? null,
    exams: [...document.querySelectorAll('#study-plan-pop .study-plan-exam')].map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
  }));
  const got = await pollUntil(facts, (f) => f.tasks.length === 2,
    {what: 'as tarefas semeadas no popover', timeout: 10000, onTimeout: 'return'});
  assert.deepEqual(got.tasks, ['Revisar limites', 'Lista 3'], `as tarefas semeadas aparecem (viu ${JSON.stringify(got)})`);
  assert.equal(got.notes, 'Anotações de captura.', `as anotações semeadas aparecem (viu ${JSON.stringify(got)})`);
  assert.ok(got.exams.some((exame) => exame.includes('Prova de Cálculo')), `a prova semeada aparece (viu ${JSON.stringify(got)})`);

  assert.deepEqual(errors, [], `sem erro de página (${errors.join('; ')})`);
});
