/* Quadro aberto continua aberto quando o histórico recarrega (reconexão, troca
   de conversa): o card é recriado e volta montado, sem o aluno clicar em Abrir. */
import assert from 'node:assert/strict';
import {launchDesk, withArtifacts, enterFree, resizeWindow} from './helpers.mjs';
import {tempDir} from './temp-dir.mjs';
import {roteiros, specRoteiro} from './fixtures/quadro-roteiros.mjs';
import store from '../activity-store.cjs';

const [aberto, fechado] = roteiros.slice(0, 2).map(specRoteiro);

await withArtifacts('activity-history-reopen-ui', async ctx => {
  ctx.runtime = tempDir('mesa-activity-history-reopen');
  ctx.app = await launchDesk({runtime: ctx.runtime});
  const page = await ctx.app.firstWindow();
  await resizeWindow(ctx.app, page, 1440, 900, {content: true});
  await enterFree(page);
  await page.evaluate(async () => { await (await import('./src/state.mjs')).connect(); });
  await page.locator('#prompt').fill('Dois roteiros');
  await page.locator('#send').click();
  await page.waitForFunction(async () => !!(await window.desk.activityScope()).conversationId);
  await page.waitForFunction(async () => !(await import('./src/state.mjs')).S.busy);
  const {conversationId} = await page.evaluate(() => window.desk.activityScope());
  const activities = store.createActivityStore({runtime: ctx.runtime});
  const cardFor = spec => page.locator('.activity-card').filter({hasText: spec.title});
  for (const spec of [aberto, fechado]) {
    const toolCallId = `fixture-${spec.peca.arquivo}`;
    await activities.publish({conversationId, spec, toolCallId});
    await page.evaluate(id => {
      const slot = document.createElement('div');
      slot.className = 'activity-slot';
      slot.dataset.activityCall = id;
      slot.dataset.status = 'completed';
      document.getElementById('messages').append(slot);
    }, toolCallId);
    await cardFor(spec).waitFor();
  }
  await cardFor(aberto).locator('[data-act="open"]').click();
  await cardFor(aberto).locator('.activity-iframe').waitFor();
  await cardFor(aberto).evaluate(node => { window.cardAntigo = node; });

  await page.evaluate(() => window.dispatchEvent(new CustomEvent('desk-history-rendered', {detail: {slots: []}})));
  await page.waitForFunction(title => [...document.querySelectorAll('.activity-card')]
    .some(node => node !== window.cardAntigo && node.textContent.includes(title)), aberto.title);
  await cardFor(aberto).locator('.activity-iframe').waitFor({timeout: 15000});
  assert.equal(await cardFor(aberto).evaluate(node => node === window.cardAntigo), false, 'o card foi recriado pela recarga');
  assert.equal(await cardFor(fechado).locator('.activity-iframe').count(), 0, 'o card que estava fechado continua fechado');
  console.log('activity-history-reopen-ui: PASS — o quadro aberto volta aberto depois da recarga; o fechado fica fechado.');
});
