/* Abrir no quadro a partir da matéria (#228): a peça tocável no chat da matéria
   abre na Livre, numa sessão ligada, na aba dela e no passo em que parou; reabrir
   volta à mesma sessão e a conversa da matéria não muda. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {launchDesk, withArtifacts, resizeWindow, seedCourse, writeConfigJson, writeDeskJson, screenshotDirectory, reviewShot} from './helpers.mjs';
import {tempDir} from './temp-dir.mjs';
import {pollUntil} from './waits.mjs';
import {roteiros, specRoteiro} from './fixtures/quadro-roteiros.mjs';
import store from '../activity-store.cjs';

const out = screenshotDirectory('quadro-abrir');
const arvore = specRoteiro(roteiros[1]);

await withArtifacts('quadro-abrir-ui', async ctx => {
  ctx.runtime = tempDir('mesa-quadro-abrir');
  const course = seedCourse(ctx.runtime, 'Algoritmos');
  writeConfigJson(ctx.runtime, {runtimePath: ctx.runtime, vaultPath: ctx.runtime, courses: [{id: 'Algoritmos', name: 'Algoritmos', path: course}]});
  writeDeskJson(ctx.runtime, {courseId: 'Algoritmos'});
  ctx.app = await launchDesk({runtime: ctx.runtime});
  const page = await ctx.app.firstWindow();
  await resizeWindow(ctx.app, page, 1440, 900, {content: true});
  await page.waitForSelector('#free-bar[hidden]', {state: 'attached'});
  await page.evaluate(async () => { await (await import('./src/state.mjs')).connect(); });
  await page.locator('#prompt').fill('Mostre a inserção na árvore de busca.');
  await page.locator('#send').click();
  await page.waitForFunction(async () => !!(await window.desk.activityScope()).conversationId);
  const {conversationId} = await page.evaluate(() => window.desk.activityScope());
  // O renderer pode estar ocioso antes do envio; espere a resposta gravada antes de comparar a conversa.
  await pollUntil(() => JSON.parse(fs.readFileSync(conversationId, 'utf8')),
    record => record.delivery?.status === 'settled' && record.messages?.some(message => message.role === 'assistant'),
    {what: 'gravar a resposta do tutor na conversa da matéria'});
  await page.waitForFunction(async () => !(await import('./src/state.mjs')).S.busy);
  const activities = store.createActivityStore({runtime: ctx.runtime});
  const toolCallId = 'fixture-arvore-materia';
  const item = await activities.publish({conversationId, spec: arvore, toolCallId, recordPiece: async () => 29});
  /* O fake do motor não grava a chamada no histórico: o slot entra à mão, a cada visita à matéria. */
  const addSlot = () => page.evaluate(id => {
    const slot = document.createElement('div');
    slot.className = 'activity-slot';
    slot.dataset.activityCall = id;
    slot.dataset.status = 'completed';
    document.getElementById('messages').append(slot);
  }, toolCallId);
  await addSlot();

  /* Tocável no chat da matéria: o aluno avança até o passo 10 ali mesmo. */
  const card = page.locator('#messages .activity-card').filter({hasText: arvore.title});
  const board = card.getByRole('button', {name: 'Abrir no quadro'});
  await board.waitFor();
  await card.locator('[data-act="open"]').click();
  const inline = await (await card.locator('.activity-iframe').elementHandle()).contentFrame();
  const slider = inline.getByRole('slider');
  await slider.waitFor();
  for (let i = 0; i < 9; i++) await slider.press('ArrowRight');
  assert.equal(await slider.getAttribute('aria-valuenow'), '10');
  await page.keyboard.press('Escape');
  await reviewShot(page, out, 'materia.png');

  const courseOf = () => JSON.stringify([activities.list({conversationId}), fs.readFileSync(conversationId, 'utf8')]);
  const courseBefore = courseOf();
  /* Sem esperar o autosave: Abrir no quadro grava o passo pendente antes de abrir. */
  await board.press('Enter');
  await page.waitForSelector('#free-bar:not([hidden])');
  const tab = page.getByRole('tab', {name: arvore.title});
  await pollUntil(() => tab.getAttribute('aria-selected'), value => value === 'true', {what: 'selecionar a aba da peça'});
  const player = page.locator('#quadro-piece').frameLocator('iframe');
  await player.locator('.qr-head h1').filter({hasText: arvore.title}).waitFor();
  await pollUntil(() => player.getByRole('slider').getAttribute('aria-valuenow'), value => value === '10', {what: 'abrir no passo 10'});
  const desk = () => JSON.parse(fs.readFileSync(path.join(ctx.runtime, 'desk.json'), 'utf8'));
  const linked = await pollUntil(() => desk().free?.sessions?.[desk().free.activeId]?.linked, value => Array.isArray(value), {what: 'gravar a conversa ligada'});
  assert.deepEqual(linked, [{courseId: 'Algoritmos', session: conversationId}]);
  const session = desk().free.activeId;
  assert.equal(courseOf(), courseBefore, 'a conversa da matéria não muda');
  const coursePasso = activities.stateGet({conversationId, id: item.id, version: item.version, hash: item.hash}).state?.values?.passo;
  assert.ok(coursePasso >= 9, `o passo da matéria foi gravado antes de abrir (recebi ${coursePasso})`);
  /* A foto espera o quadro na altura cheia e o tutor ligado, como o aluno vê. */
  await page.waitForFunction(async () => (document.querySelector('#quadro-piece iframe')?.getBoundingClientRect().height || 0) > 400
    && !(await import('./src/state.mjs')).S.connecting);
  await reviewShot(page, out, 'livre.png');
  console.log('quadro-abrir-ui: PASS — Abrir no quadro leva a peça da matéria à Livre ligada, na aba dela e no passo 10.');

  await page.locator('#course-tabs button[data-id="Algoritmos"]').click();
  await page.waitForSelector('#free-bar[hidden]', {state: 'attached'});
  await page.waitForFunction(async () => (await window.desk.activityScope()).courseId === 'Algoritmos');
  /* #334: a recarga do histórico da matéria pode chegar depois e apagar o slot
     posto à mão; o Enter só falha quando o botão sumiu, então o slot volta e o
     Enter repete. Um Enter que chegou não repete (abriria duas vezes). */
  for (let attempt = 0; ; attempt++) {
    if (!(await page.locator(`#messages [data-activity-call="${toolCallId}"]`).count())) await addSlot();
    const pressed = await card.getByRole('button', {name: 'Abrir no quadro'}).press('Enter', {timeout: 3000}).then(() => true, () => false);
    if (pressed) break;
    assert.ok(attempt < 10, 'o botão Abrir no quadro não ficou na matéria');
  }
  await page.waitForSelector('#free-bar:not([hidden])');
  await pollUntil(() => tab.getAttribute('aria-selected'), value => value === 'true', {what: 'selecionar a aba de novo'});
  assert.equal(desk().free.activeId, session, 'reabre na sessão onde a peça já está');
  assert.equal(await page.getByRole('tab', {name: arvore.title}).count(), 1);
  console.log('quadro-abrir-ui: PASS — reabrir volta à mesma sessão Livre, sem aba repetida.');
});
