import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {captureFixtureEnv,freezeMotion,launchDesk,newRuntime,reviewShot,screenshotDirectory,seedCourse,statusOnline,tinyPdf,tutorMore,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';
import {isoOfDay,localDayOf} from '../src/study/study-stats-range.mjs';

await withArtifacts('no-hints-round', async ctx => {
  const runtime = ctx.runtime = newRuntime('no-hints-round');
  const course = seedCourse(runtime, 'calc');
  fs.writeFileSync(path.join(course, 'Derivadas.pdf'), tinyPdf('Derivadas'));
  writeConfigJson(runtime, {vaultPath:runtime, courses:[{id:'calc',name:'Cálculo',path:course}]});
  const day = localDayOf();
  const state = {studyPlan:{exams:[{id:'p1',name:'P1',date:isoOfDay(day + 7)}, {id:'p2',name:'P2',date:isoOfDay(day + 8)}]}};
  writeDeskJson(runtime, {courseId:'calc',...state,courseStates:{calc:state}});
  const env = captureFixtureEnv(runtime, {FAKE_OPENCODE_EXAM_ROUND:JSON.stringify({
    questions:{questions:['Calcule a derivada de x².']}, key:{key:['2x']},
    grade:{grade:[{correct:false,feedback:'Confira o expoente.',errorKind:'method'}]},
  })});
  ctx.app = await launchDesk({runtime,env});
  const page = await ctx.app.firstWindow();
  await statusOnline(page);
  const shots = process.env.MESA_REVIEW_SHOTS ? screenshotDirectory('no-hints-round') : '';
  if (shots) await freezeMotion(page);
  const offer = {name:'Rodada sem dicas',exact:true};
  const prompt = page.locator('#prompt');
  await prompt.fill('Rascunho da conversa anterior');
  await page.locator('.study-plan-trigger').click();
  const plan = page.locator('#study-plan-pop');
  await plan.getByRole('button', offer).waitFor({timeout:5000});
  assert.equal(await plan.locator('.study-plan-exam').filter({hasText:'P2'}).getByRole('button',offer).count(), 0);
  await reviewShot(plan,shots,'plano.png');
  await page.keyboard.press('Escape');
  await tutorMore(page,'#more-context').click();
  const context = page.locator('#context-dock');
  const start = context.getByRole('button', offer);
  await start.waitFor();
  await reviewShot(context,shots,'contexto.png');
  await start.click();
  const round = page.locator('#exam-round');
  await round.getByRole('button',{name:'Abrir simulado'}).waitFor({timeout:45000});
  assert.equal(await page.locator('#composer-field').evaluate(el=>el.value), '');
  await reviewShot(round,shots,'rodada.png');
  const before = await page.locator('#messages').innerText();
  await prompt.fill('Pode dar uma dica?');
  await prompt.press('Enter');
  const refusal = page.locator('#toast').filter({hasText:'Sem dicas até você entregar'});
  await refusal.waitFor({timeout:5000});
  assert.equal(await page.locator('#messages').innerText(), before);
  await reviewShot(page.locator('body'),shots,'recusa.png');
  assert.match(await page.evaluate(async () => {
    try {await window.desk.prompt({text:'Dica pelo IPC'});}
    catch (error) {return error.message;}
    return '';
  }), /Sem dicas até você entregar/);
  const submit = round.getByRole('button',{name:'Entregar',exact:true});
  assert.equal(await submit.isDisabled(), true);
  await round.getByRole('button',{name:'Conferir Xournal++'}).click();
  await page.waitForFunction(() => !document.querySelector('#exam-round button:disabled'));
  await page.reload();
  await statusOnline(page);
  await round.getByText('Sem dicas até você entregar',{exact:true}).waitFor();
  assert.equal(await submit.isEnabled(), true);
  await submit.click();
  await round.getByText('1. Confira o expoente.',{exact:false}).waitFor({timeout:45000});
  await reviewShot(round,shots,'entrega.png');
  await round.getByRole('button',{name:'Guardar para revisar'}).click();
  const chip = page.getByRole('dialog').filter({hasText:'Método'}).getByRole('button',{name:'Método',exact:true});
  await chip.waitFor();
  assert.equal(await chip.getAttribute('aria-pressed'), 'true');
  await reviewShot(page.getByRole('dialog').filter({hasText:'Método'}),shots,'revisar.png');
});
