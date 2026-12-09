import assert from 'node:assert/strict';
import {withArtifacts, launchDesk, newRuntime, seedCourse, writeConfigJson, statusOnline, screenshotDirectory, reviewShot, setTheme, freezeMotion, resizeWindow} from './helpers.mjs';
import {pollUntil, layoutStable} from './waits.mjs';

/* #755: em Configurações › Leitores, "Como funciona" e "Layouts pessoais…"
   pareciam texto corrido (sem sublinhado): são botões que abrem o guia e o
   diálogo de layouts. A aparência de link do sistema (sublinhado pontilhado
   de --ring, como o .pdf-ref) vale para os dois, sem controle novo. As
   capturas saem antes das afirmações, para o antes/depois nascer da mesma
   rodada. Capturas só com MESA_REVIEW_SHOTS. */

const SHOT_DIR = screenshotDirectory('leitores-links');

await withArtifacts('leitores-links', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('leitores-links');
  const course = seedCourse(runtime, 'Test');
  writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: 'Test', name: 'Cálculo I', path: course}]});
  ctx.app = await launchDesk({runtime});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await statusOnline(page);
  await freezeMotion(page);
  await resizeWindow(ctx.app, page, 1400, 900);

  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]', {timeout: 15000});
  await page.locator('#settings-tab-leitores').click();
  await page.locator('#settings-sec-leitores:not([hidden])').waitFor({timeout: 15000});
  await layoutStable(page, '#settings-sec-leitores');

  const facts = () => page.evaluate(() => {
    const info = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {deco: cs.textDecorationLine, decoStyle: cs.textDecorationStyle,
        cursor: cs.cursor, color: cs.color};
    };
    return {
      comoFunciona: info('#settings-sec-leitores .set-head .set-link'),
      layouts: info('#layout-presets-open'),
    };
  });

  await reviewShot(page, SHOT_DIR, 'antes-depois-claro-1400.png');
  const claro = await pollUntil(facts, (f) => f.comoFunciona && f.layouts,
    {what: 'os dois links dos Leitores no DOM', timeout: 10000, onTimeout: 'return'});

  await setTheme(page, 'dark');
  await layoutStable(page, '#settings-sec-leitores');
  await reviewShot(page, SHOT_DIR, 'antes-depois-escuro-1400.png');
  const escuro = await facts();
  await setTheme(page, 'light');
  await layoutStable(page, '#settings-sec-leitores');

  for (const [tema, alvo] of [['claro', claro], ['escuro', escuro]]) {
    for (const [nome, link] of [['Como funciona', alvo.comoFunciona], ['Layouts pessoais…', alvo.layouts]]) {
      assert.ok(link, `${tema}: ${nome} existe`);
      assert.match(link.deco, /underline/, `${tema}: ${nome} sublinhado visível em repouso (viu "${link.deco}")`);
      assert.equal(link.decoStyle, 'dotted', `${tema}: ${nome} sublinhado pontilhado do sistema (viu "${link.decoStyle}")`);
      assert.equal(link.cursor, 'pointer', `${tema}: ${nome} cursor de ação (viu "${link.cursor}")`);
    }
  }

  /* Os dois continuam abrindo o que abriam: o "Como funciona" abre o guia. */
  await page.locator('#settings-sec-leitores .set-head .set-link').click();
  await pollUntil(() => page.locator('#help-dialog[open]').count().catch(() => 0),
    (n) => n === 1, {what: 'o guia aberto pelo "Como funciona"', timeout: 10000});
  await page.keyboard.press('Escape');
  await pollUntil(() => page.locator('#settings-dialog[open]').count().catch(() => 1),
    (n) => n === 1, {what: 'as Configurações de volta após o guia', timeout: 10000});

  assert.deepEqual(errors, [], `sem erro de página (${errors.join('; ')})`);
});
