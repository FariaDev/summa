// node tests/config-corrompido-ui.mjs — #664: config.json truncado na
// abertura vira cópia `config.json.corrompido-<data>` com os bytes originais,
// o aluno vê o aviso com o nome da cópia, e nada é ressemeado por cima.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,seedCourse,launchDesk,toastWait,reviewShot,screenshotDirectory} from './helpers.mjs';
import {pollUntil} from './waits.mjs';
import {closeApp} from './proc-tree.mjs';

await withArtifacts('config-corrompido', async ctx => {
  const runtime = ctx.runtime = newRuntime('config-corrompido');
  const course = seedCourse(runtime, 'calc');
  const truncado = `{"vaultPath":"${runtime}","courses":[{"id":"calc","name":"Cálculo","path":"${course}"}`;
  fs.writeFileSync(path.join(runtime, 'config.json'), truncado);

  const app = ctx.app = await launchDesk({runtime});
  const page = await app.firstWindow();

  await toastWait(page, 'config.json.corrompido');
  const toastText = await page.locator('#toast .toast-item').first().textContent();
  assert.match(toastText, /config\.json\.corrompido-\d{4}-\d{2}-\d{2}/, `o aviso nomeia a cópia: ${toastText}`);
  await reviewShot(page, screenshotDirectory('config-corrompido'), 'config-corrompido-900.png');

  const backupName = toastText.match(/config\.json\.corrompido-\d{4}-\d{2}-\d{2}(?:-\d+)?/)[0];
  assert.equal(fs.readFileSync(path.join(runtime, backupName), 'utf8'), truncado, 'a cópia guarda os bytes originais do aluno');
  assert.equal(fs.existsSync(path.join(runtime, 'config.json')), false, 'o ilegível saiu do lugar; a semente não o substituiu');

  await pollUntil(
    () => { try { return fs.readFileSync(path.join(runtime, 'desk.log'), 'utf8'); } catch { return ''; } },
    (log) => log.includes(backupName),
    {timeout: 10000, what: 'o nome da cópia no desk.log'}
  );
  await closeApp(app, {ledgerDir: runtime});
  ctx.app = null;
});
