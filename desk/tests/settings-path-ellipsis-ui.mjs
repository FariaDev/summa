import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts, launchDesk, newRuntime, writeConfigJson, tinyPdf, statusOnline, screenshotDirectory, reviewShot, setTheme, freezeMotion, resizeWindow} from './helpers.mjs';
import {pollUntil, layoutStable} from './waits.mjs';

/* #753: em Configurações › Pastas e Matérias, caminho longo cortava no meio
   da string, sem reticências nem o caminho inteiro. O campo corta com
   reticências (o padrão .about-origin-path: ellipsis + title) e o title
   guarda o caminho completo — ao abrir, ao escolher pelo diálogo e ao
   digitar no campo do vault. As capturas saem antes das afirmações, para o
   antes/depois da evidência nascerem da mesma rodada. Capturas só com
   MESA_REVIEW_SHOTS. */

const SHOT_DIR = screenshotDirectory('caminhos');
const LONG = (runtime, ...parts) => path.join(runtime, 'uma-pasta-muito-longa-para-cortar', 'outra-pasta-tambem-longa', ...parts);

await withArtifacts('caminhos-reticencias', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('caminhos');
  const deepCourse = LONG(runtime, 'curso');
  fs.mkdirSync(deepCourse, {recursive: true});
  fs.writeFileSync(path.join(deepCourse, 'Limites.pdf'), tinyPdf(['Lista 2 - Limites'], 4));
  const vaultPath = LONG(runtime, 'vault');
  const claudePath = LONG(runtime, 'bin', 'Claude Code');
  writeConfigJson(runtime, {
    runtimePath: runtime, vaultPath, claudePath,
    courses: [{id: 'calc', name: 'Cálculo I', path: deepCourse}],
    desk: {booksTab: true, freeTab: true, planTab: true},
  });
  ctx.app = await launchDesk({runtime});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await statusOnline(page);
  await page.waitForSelector('.pdf-panel canvas', {timeout: 25000}).catch(() => {});
  await freezeMotion(page);
  await resizeWindow(ctx.app, page, 1400, 900);

  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]', {timeout: 15000});

  const coursePath = () => page.evaluate(() => {
    const el = document.querySelector('#cfg-courses .cfg-path');
    return el ? {value: el.value, title: el.title, ellipsis: getComputedStyle(el).textOverflow,
      clipped: el.scrollWidth > el.clientWidth} : null;
  });
  const pathFacts = () => page.evaluate(() => {
    const info = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      return {value: el.value, title: el.title, ellipsis: getComputedStyle(el).textOverflow,
        clipped: el.scrollWidth > el.clientWidth};
    };
    return {vault: info('#cfg-vault'), claude: info('#cfg-claude'), xournal: info('#cfg-xournal')};
  });

  /* Matérias: a pasta dos PDFs da matéria. */
  await page.locator('#settings-sec-materias:not([hidden])').waitFor({timeout: 15000});
  await layoutStable(page, '#settings-sec-materias');
  await reviewShot(page, SHOT_DIR, 'antes-depois-materias-claro-1400.png');
  const courseFacts = await pollUntil(coursePath, (f) => f && f.value === deepCourse,
    {what: 'a pasta da matéria preenchida', timeout: 10000, onTimeout: 'return'});

  /* Pastas e programas: vault e executáveis. */
  await page.locator('#settings-tab-pastas').click();
  await page.locator('#settings-sec-pastas:not([hidden])').waitFor({timeout: 15000});
  await layoutStable(page, '#settings-sec-pastas');
  await reviewShot(page, SHOT_DIR, 'antes-depois-pastas-claro-1400.png');
  const pastas = await pollUntil(pathFacts, (f) => f.vault?.value === vaultPath && f.claude?.value === claudePath,
    {what: 'vault e Claude preenchidos', timeout: 10000, onTimeout: 'return'});

  /* Digitar no campo do vault acompanha o title. */
  const typed = LONG(runtime, 'vault-digitado');
  await page.locator('#cfg-vault').fill(typed);
  const afterType = await pollUntil(pathFacts, (f) => f.vault?.title === typed,
    {what: 'o title acompanhando a digitação', timeout: 10000, onTimeout: 'return'});

  await setTheme(page, 'dark');
  await layoutStable(page, '#settings-sec-pastas');
  await reviewShot(page, SHOT_DIR, 'antes-depois-pastas-escuro-1400.png');
  await page.locator('#settings-tab-materias').click();
  await page.locator('#settings-sec-materias:not([hidden])').waitFor({timeout: 15000});
  await layoutStable(page, '#settings-sec-materias');
  await reviewShot(page, SHOT_DIR, 'antes-depois-materias-escuro-1400.png');
  const dark = await pathFacts();

  assert.equal(courseFacts?.title, deepCourse, `o title guarda a pasta completa da matéria (viu ${JSON.stringify(courseFacts)})`);
  assert.equal(courseFacts?.ellipsis, 'ellipsis', `a pasta corta com reticências (viu ${JSON.stringify(courseFacts)})`);
  assert.ok(courseFacts?.clipped, `o caminho longo realmente não cabe no campo (viu ${JSON.stringify(courseFacts)})`);
  for (const [nome, field, expected] of [['vault', pastas?.vault, vaultPath], ['Claude', pastas?.claude, claudePath]]) {
    assert.equal(field?.title, expected, `o title guarda o caminho completo do ${nome} (viu ${JSON.stringify(field)})`);
    assert.equal(field?.ellipsis, 'ellipsis', `o ${nome} corta com reticências (viu ${JSON.stringify(field)})`);
    assert.ok(field?.clipped, `o caminho do ${nome} realmente não cabe no campo (viu ${JSON.stringify(field)})`);
  }
  assert.equal(afterType?.vault?.title, typed, `o title segue o que foi digitado (viu ${JSON.stringify(afterType?.vault)})`);
  assert.equal(dark.claude?.ellipsis, 'ellipsis', `no escuro o corte segue com reticências (viu ${JSON.stringify(dark.claude)})`);
  assert.equal(dark.claude?.title, claudePath, `no escuro o title segue completo (viu ${JSON.stringify(dark.claude)})`);

  assert.deepEqual(errors, [], `sem erro de página (${errors.join('; ')})`);
});
