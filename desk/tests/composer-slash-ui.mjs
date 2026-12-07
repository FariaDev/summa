import assert from 'node:assert/strict';
import {
  launchDesk, newRuntime, reviewShot, screenshotDirectory, seedCourse, statusOnline,
  withArtifacts, writeConfigJson,
} from './helpers.mjs';
import {nextFrames, pollUntil} from './waits.mjs';

await withArtifacts('composer-slash', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('composer-slash');
  const course = seedCourse(runtime, 'calc');
  writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo I', path: course}]});
  const app = ctx.app = await launchDesk({runtime});
  const page = await app.firstWindow();
  await statusOnline(page);
  await page.evaluate(async () => { await (await import('./src/state.mjs')).connect(); });
  await app.evaluate(({ipcMain}) => {
    const commands = ipcMain._invokeHandlers.get('pi-commands');
    ipcMain.removeHandler('pi-commands');
    ipcMain.handle('pi-commands', async function holdFirstSlashCommands(event) {
      if (globalThis.releaseSlashCommands) return commands(event);
      const response = await commands(event);
      await new Promise(resolve => { globalThis.releaseSlashCommands = resolve; });
      return response;
    });
  });
  const field = page.locator('#prompt');
  const menu = page.locator('#slash-menu');
  await field.fill('/');
  await pollUntil(() => app.evaluate(() => Boolean(globalThis.releaseSlashCommands)), Boolean, {what: 'a primeira lista de comandos espera a liberação'});
  assert.equal(await menu.isHidden(), true, 'o menu ainda não foi mostrado');
  await field.press('Escape');
  await app.evaluate(() => globalThis.releaseSlashCommands());
  await page.evaluate(() => window.desk.commands());
  await nextFrames(page, 2);
  await reviewShot(page, screenshotDirectory('composer-slash-dismiss'), 'esc-antes-da-lista.png');
  assert.equal(await menu.isHidden(), true, 'Esc antes da resposta mantém o menu fechado');
  assert.equal(await page.locator('#composer-field').evaluate(el => el.value), '/', 'Esc não apaga o rascunho');

  await field.fill('');
  await field.fill('/');
  await menu.locator('.slash-item').filter({hasText: '/review'}).waitFor({state: 'visible'});
  await field.press('Escape');
  await menu.waitFor({state: 'hidden'});
});
