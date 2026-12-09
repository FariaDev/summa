/* Regressão: publicar pela ponte estacionada restaurada (#641) depois de
   visitar a Livre. A concessão da matéria foi cunhada no boot, com
   `freeSessionId ''`; ao voltar da Livre o `freeSessionId` vivo é o da sessão
   livre, e a guarda de escopo da publicação recusava com "A sessão mudou; a
   atividade não foi publicada." — a flake intermitente do criar-peca-ui no
   Windows (a corrida decidia estacionar ou parar a ponte do boot). Fora da
   Livre, `freeSessionId` não é identidade da conversa. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {launchDesk, withArtifacts, enterFree, seedCourse, writeConfigJson, writeDeskJson, statusOnline, resizeWindow, reviewShot, screenshotDirectory} from './helpers.mjs';
import {tempDir} from './temp-dir.mjs';
import {specFor} from './fixtures/activity-specs.mjs';
import {pollUntil} from './waits.mjs';

await withArtifacts('activity-restore-scope', async ctx => {
  ctx.runtime = tempDir('mesa-restore-scope');
  const course = seedCourse(ctx.runtime, 'calc');
  writeConfigJson(ctx.runtime, {runtimePath: ctx.runtime, vaultPath: ctx.runtime, courses: [{id: 'calc', name: 'Cálculo', path: course}]});
  writeDeskJson(ctx.runtime, {courseId: 'calc'});
  const call = {name: 'criar_atividade', id: 'restore-scope-1', input: specFor('movimento')};
  const log = path.join(ctx.runtime, 'activity-calls.log');
  const results = () => fs.existsSync(log)
    ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line).result)
    : [];
  ctx.app = await launchDesk({runtime: ctx.runtime, env: {
    LEARNING_DESK_VISIBLE_ENGINES: 'opencode',
    FAKE_OPENCODE_MCP_CALL: JSON.stringify(call), FAKE_OPENCODE_MCP_LOG: log,
  }});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  /* Online no boot: o vínculo da ponte terminou, então a troca estaciona a
     ponte da matéria em vez de pará-la — o caminho restaurado fica coberto. */
  await statusOnline(page, {timeout: 60000});
  await resizeWindow(ctx.app, page, 1400, 900);
  const swapTo = async id => {
    const tab = page.locator(`#course-tabs button[data-id="${id}"]`);
    await tab.scrollIntoViewIfNeeded();
    await tab.waitFor({state: 'visible', timeout: 30000});
    await tab.click({timeout: 30000});
  };
  await swapTo('mesa-free');
  await enterFree(page);
  await swapTo('calc');
  await statusOnline(page, {timeout: 60000});
  const deskLog = fs.readFileSync(path.join(ctx.runtime, 'desk.log'), 'utf8');
  assert.ok(deskLog.includes('Ponte do tutor estacionada: troca de matéria para mesa-free'),
    'a ponte do boot estacionou na ida para a Livre (caminho restaurado exercido)');
  await page.waitForFunction(() => !document.querySelector('#send').disabled);
  await page.locator('#prompt').fill('Crie uma atividade de movimento.');
  await page.locator('#send').click();
  const replies = await pollUntil(results, values => values.length >= 1, {timeout: 30000, what: 'a publicação da atividade restaurada'});
  assert.match(replies[0], /mostrada na conversa/, `a atividade publicou pela ponte restaurada (recebido: ${replies[0]})`);
  assert.doesNotMatch(replies[0], /sessão mudou/);
  await page.locator('.activity-slot[data-activity-call="restore-scope-1"] .activity-card[data-state="ready"]').waitFor({timeout: 12000});
  await reviewShot(page, screenshotDirectory('activity-restore-scope'), 'publicada.png');
  assert.deepEqual(errors, []);
  console.log('activity-restore-scope-ui: PASS — publica pela ponte estacionada restaurada depois de visitar a Livre.');
});
