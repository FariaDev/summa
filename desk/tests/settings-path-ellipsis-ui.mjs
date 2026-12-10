import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts, launchDesk, newRuntime, writeConfigJson, tinyPdf, statusOnline, screenshotDirectory, reviewShot, setTheme, freezeMotion, resizeWindow} from './helpers.mjs';
import {pollUntil, layoutStable} from './waits.mjs';

/* #753 + rodada 3: em Configurações › Pastas e Matérias, caminho longo sem
   foco corta MEIO (começo e fim visíveis, na largura do campo); o completo
   fica no title, no nome acessível e volta inteiro quando o campo ganha o
   foco. As capturas saem antes das afirmações, para a evidência nascer da
   mesma rodada. Capturas só com MESA_REVIEW_SHOTS. */

const SHOT_DIR = screenshotDirectory('caminhos');
const LONG = (runtime, ...parts) => path.join(runtime, 'uma-pasta-muito-longa-para-cortar', 'outra-pasta-tambem-longa', ...parts);

await withArtifacts('caminhos-reticencias', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('caminhos');
  const deepCourse = LONG(runtime, 'curso');
  fs.mkdirSync(deepCourse, {recursive: true});
  fs.writeFileSync(path.join(deepCourse, 'Limites.pdf'), tinyPdf(['Lista 2 - Limites'], 4));
  const vaultPath = LONG(runtime, 'vault');
  writeConfigJson(runtime, {
    runtimePath: runtime, vaultPath,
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

  const factsOf = (selector) => page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return el ? {
      display: el.value, full: el.dataset.fullPath || el.value, title: el.title,
      ariaLabel: el.getAttribute('aria-label'), ellipsis: getComputedStyle(el).textOverflow,
      clipped: el.scrollWidth > el.clientWidth,
    } : null;
  }, selector);
  const courseFacts = () => factsOf('#cfg-courses .cfg-path');
  const pathFacts = async () => ({
    vault: await factsOf('#cfg-vault'), xournal: await factsOf('#cfg-xournal'),
  });

  /* Matérias: a pasta dos PDFs da matéria. */
  await page.locator('#settings-sec-materias:not([hidden])').waitFor({timeout: 15000});
  await layoutStable(page, '#settings-sec-materias');
  await reviewShot(page, SHOT_DIR, 'meio-materias-claro-1400.png');
  const course = await pollUntil(courseFacts, (f) => f && f.title === deepCourse && f.full === deepCourse,
    {what: 'a pasta da matéria preenchida', timeout: 10000, onTimeout: 'return'});
  /* Com foco, a linha da matéria mostra o completo e o nome acessível
     original do núcleo volta. */
  await page.locator('#cfg-courses .cfg-path').click();
  const courseFocused = await pollUntil(courseFacts, (f) => f?.display === deepCourse,
    {what: 'a pasta da matéria inteira com foco', timeout: 10000, onTimeout: 'return'});
  assert.ok(courseFocused?.ariaLabel?.includes('Pasta dos PDFs da matéria'),
    `com foco, o rótulo do núcleo volta: ${courseFocused?.ariaLabel}`);

  /* Pastas e programas: vault e executáveis. */
  await page.locator('#settings-tab-pastas').click();
  await page.locator('#settings-sec-pastas:not([hidden])').waitFor({timeout: 15000});
  await layoutStable(page, '#settings-sec-pastas');
  await reviewShot(page, SHOT_DIR, 'meio-pastas-claro-1400.png');
  const pastas = await pollUntil(pathFacts, (f) => f.vault?.title === vaultPath,
    {what: 'vault preenchido', timeout: 10000, onTimeout: 'return'});

  /* Digitar no campo do vault acompanha o title; ao sair do campo, o meio
     cortado volta e o foco seguinte mostra o caminho inteiro. */
  const typed = LONG(runtime, 'vault-digitado');
  await page.locator('#cfg-vault').fill(typed);
  const afterType = await pollUntil(() => factsOf('#cfg-vault'), (f) => f?.title === typed,
    {what: 'o title acompanhando a digitação', timeout: 10000, onTimeout: 'return'});
  await page.locator('#cfg-xournal').click();
  const blurred = await pollUntil(() => factsOf('#cfg-vault'), (f) => f && f.display !== typed,
    {what: 'o vault encurtado ao perder o foco', timeout: 10000, onTimeout: 'return'});
  await reviewShot(page, SHOT_DIR, 'meio-vault-digitado-claro-1400.png');
  await page.locator('#cfg-vault').click();
  const refocused = await pollUntil(() => factsOf('#cfg-vault'), (f) => f?.display === typed,
    {what: 'o foco mostrando o caminho inteiro', timeout: 10000, onTimeout: 'return'});

  await setTheme(page, 'dark');
  await layoutStable(page, '#settings-sec-pastas');
  await reviewShot(page, SHOT_DIR, 'meio-pastas-escuro-1400.png');
  await page.locator('#settings-tab-materias').click();
  await page.locator('#settings-sec-materias:not([hidden])').waitFor({timeout: 15000});
  await layoutStable(page, '#settings-sec-materias');
  await reviewShot(page, SHOT_DIR, 'meio-materias-escuro-1400.png');
  const dark = await pathFacts();

  const meioCortado = (f, full, tail) => {
    assert.ok(f, `o campo existe (esperado ${full})`);
    assert.equal(f.full, full, 'o valor guardado é o caminho inteiro');
    assert.equal(f.title, full, 'o title guarda o caminho completo');
    assert.equal(f.ariaLabel, full, 'o nome acessível guarda o caminho completo');
    assert.ok(f.display.includes('…'), `a tela mostra o meio cortado: ${f.display}`);
    const headShown = f.display.split('…')[0];
    assert.ok(headShown.length >= 10 && full.startsWith(headShown), `começo visível: ${f.display}`);
    assert.ok(f.display.endsWith(tail), `fim visível: ${f.display}`);
    assert.equal(f.ellipsis, 'ellipsis', 'a reticência de CSS segue para o foco');
    assert.equal(f.clipped, false, `o campo cortado cabe na largura dele: ${f.display}`);
  };
  meioCortado(course, deepCourse, 'curso');
  meioCortado(pastas?.vault, vaultPath, 'vault');
  assert.equal(afterType?.display, typed, 'com foco, o campo mostra o caminho inteiro digitado');
  meioCortado(blurred, typed, 'vault-digitado');
  assert.equal(refocused?.display, typed, 'o foco devolve o caminho inteiro');
  assert.equal(dark.vault?.title, typed, 'no escuro o title segue completo');
  assert.equal(dark.vault?.display.includes('…'), true, 'no escuro o meio segue cortado');

  assert.deepEqual(errors, [], `sem erro de página (${errors.join('; ')})`);
});
