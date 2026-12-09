// node tests/config-corrompido-ui.mjs — #664: config.json truncado na
// abertura vira cópia `config.json.corrompido-<data>` com os bytes originais.
// Sem nada legível, a primeira abertura mostra o aviso no slot persistente
// dela (#setup-corrupt-note) e ele deriva do disco a cada boot. Com
// LEARNING_VAULT, o ambiente vence e o toast é o de cópia guardada. (O ramo
// recuperado da #684 — toast "Parte legível restaurada" — não é alcançável
// aqui: o harness injeta LEARNING_VAULT diante de config que não parseia
// (#571), e esse ramo cede ao ambiente; quem o cobre é o teste de boot.)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,launchDesk,toastWait,reviewShot,screenshotDirectory} from './helpers.mjs';
import {pollUntil} from './waits.mjs';
import {closeApp} from './proc-tree.mjs';

const truncadoDe = (runtime, course) => `{"vaultPath":"${runtime}","courses":[{"id":"calc","name":"Cálculo","path":"${course}"}`;

async function confereLog(runtime, backupName) {
  await pollUntil(
    () => { try { return fs.readFileSync(path.join(runtime, 'desk.log'), 'utf8'); } catch { return ''; } },
    (log) => log.includes(backupName),
    {timeout: 10000, what: 'o nome da cópia no desk.log'}
  );
}

await withArtifacts('config-corrompido', async ctx => {
  /* Nada legível (truncado dentro da string do cofre): primeira abertura, e o
     aviso mora no slot persistente dela, não no toast. */
  const runtime = ctx.runtime = newRuntime('config-corrompido');
  const truncado = `{"vaultPath":"${runtime}/cof`;
  fs.writeFileSync(path.join(runtime, 'config.json'), truncado);

  const app = ctx.app = await launchDesk({runtime});
  const page = await app.firstWindow();

  const slot = page.locator('#setup-corrupt-note');
  await slot.waitFor({state: 'visible', timeout: 20000});
  const slotText = await slot.textContent();
  assert.match(slotText, /config\.json\.corrompido-\d{4}-\d{2}-\d{2}/, `o slot nomeia a cópia: ${slotText}`);
  assert.match(slotText, /Pastas e sessões intactas/, `o slot diz que pastas e sessões estão intactas: ${slotText}`);
  await reviewShot(page, screenshotDirectory('config-corrompido'), 'config-corrompido-900.png');

  const backupName = slotText.match(/config\.json\.corrompido-\d{4}-\d{2}-\d{2}(?:-\d+)?/)[0];
  assert.equal(fs.readFileSync(path.join(runtime, backupName), 'utf8'), truncado, 'a cópia guarda os bytes originais do aluno');
  assert.equal(fs.existsSync(path.join(runtime, 'config.json')), false, 'o ilegível saiu do lugar; a semente não o substituiu');
  await confereLog(runtime, backupName);
  await closeApp(app, {ledgerDir: runtime});
  ctx.app = null;

  /* Segundo boot no mesmo runtime, sem config nova salva: o slot avisa de novo. */
  const app2 = ctx.app = await launchDesk({runtime});
  const page2 = await app2.firstWindow();
  const slot2 = page2.locator('#setup-corrupt-note');
  await slot2.waitFor({state: 'visible', timeout: 20000});
  assert.match(await slot2.textContent(), new RegExp(backupName), 'o segundo boot deriva o aviso do disco de novo');
  await closeApp(app2, {ledgerDir: runtime});
  ctx.app = null;
});

await withArtifacts('config-corrompido-toast', async ctx => {
  /* Fora da primeira abertura (cofre do ambiente já tem matéria): toast. */
  const runtime = ctx.runtime = newRuntime('config-corrompido-toast');
  const vault = path.join(runtime, 'vault');
  const courseDir = path.join(vault, 'Courses', 'Calc');
  fs.mkdirSync(courseDir, {recursive: true});
  fs.writeFileSync(path.join(courseDir, '_state.md'), '---\ncourse: Calc\n---\n');
  const truncado = truncadoDe(runtime, courseDir);
  fs.writeFileSync(path.join(runtime, 'config.json'), truncado);

  const app = ctx.app = await launchDesk({runtime, env: {LEARNING_VAULT: vault}});
  const page = await app.firstWindow();

  await toastWait(page, 'config.json.corrompido');
  const toastText = await page.locator('#toast .toast-item').first().textContent();
  assert.match(toastText, /config\.json\.corrompido-\d{4}-\d{2}-\d{2}/, `o toast nomeia a cópia: ${toastText}`);
  assert.match(toastText, /Pastas e sessões intactas/, `o toast diz que pastas e sessões estão intactas: ${toastText}`);
  const backupName = toastText.match(/config\.json\.corrompido-\d{4}-\d{2}-\d{2}(?:-\d+)?/)[0];
  assert.equal(fs.readFileSync(path.join(runtime, backupName), 'utf8'), truncado, 'a cópia guarda os bytes originais do aluno');
  await confereLog(runtime, backupName);
  await closeApp(app, {ledgerDir: runtime});
  ctx.app = null;
});
