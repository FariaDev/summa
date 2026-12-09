import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts, launchDesk, newRuntime, seedCourse, writeConfigJson, tinyPdf, statusOnline, screenshotDirectory, reviewShot, setTheme, freezeMotion, resizeWindow} from './helpers.mjs';
import {pollUntil, layoutStable} from './waits.mjs';

/* #754: a 900px com dois leitores e o chat lateral aberto, o rodapé do lateral
   escondia o rótulo "Atualizar contexto" (só o ícone ↻) e a barra do 1º leitor
   escondia o total de páginas (só "1", sem "/ 3"). O rótulo fica e o total
   fica; quem trunca antes é o nome do arquivo (escopo e seletor do leitor).
   As capturas saem antes das afirmações. Capturas só com MESA_REVIEW_SHOTS. */

const SHOT_DIR = screenshotDirectory('lateral-900');

await withArtifacts('lateral-900-rotulo-total', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('lateral-900');
  const course = seedCourse(runtime, 'Test');
  fs.writeFileSync(path.join(course, 'Limites.pdf'), tinyPdf(['Lista 2 - Limites', 'lim x->2 x^2-4'], 4));
  fs.writeFileSync(path.join(course, 'Formulario.pdf'), tinyPdf(['Formulario', 'lim sen x / x = 1'], 2));
  writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: 'Test', name: 'Cálculo I', path: course}], desk: {pinnedExtensions: false}});
  ctx.app = await launchDesk({runtime});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await statusOnline(page);
  await page.waitForSelector('.pdf-panel canvas', {timeout: 25000});
  await freezeMotion(page);
  await resizeWindow(ctx.app, page, 900, 650);
  await layoutStable(page, 'main');

  await page.locator('#sidechat-toggle').click();
  await page.locator('#sidechat-scope-text').waitFor({state: 'visible', timeout: 15000});
  await pollUntil(
    () => page.locator('#sidechat-scope-text').textContent().catch(() => ''),
    (text) => /Limites\.pdf/.test(text ?? ''),
    {what: 'o escopo do lateral com o material aberto', timeout: 15000});
  await layoutStable(page, '#sidechat');

  const facts = () => page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && box.width > 0 && box.height > 0;
    };
    const refreshSpan = document.querySelector('#sidechat-refresh span');
    const total = document.querySelector('#pdf-grid .pdf-panel .page-total');
    const scopeText = document.querySelector('#sidechat-scope-text');
    const select = document.querySelector('#pdf-grid .pdf-panel .pdf-select');
    return {
      refreshText: (refreshSpan?.textContent || '').trim(),
      refreshVisible: visible(refreshSpan),
      totalText: (total?.textContent || '').trim(),
      totalVisible: visible(total),
      scopeEllipsis: scopeText ? getComputedStyle(scopeText).textOverflow : null,
      selectEllipsis: select ? getComputedStyle(select).textOverflow : null,
    };
  });

  await reviewShot(page, SHOT_DIR, 'antes-depois-claro-900.png');
  const claro = await facts();

  await setTheme(page, 'dark');
  await layoutStable(page, '#sidechat');
  await reviewShot(page, SHOT_DIR, 'antes-depois-escuro-900.png');
  const escuro = await facts();

  for (const [tema, alvo] of [['claro', claro], ['escuro', escuro]]) {
    assert.equal(alvo.refreshText, 'Atualizar contexto', `${tema}: o botão mantém o rótulo no DOM (${JSON.stringify(alvo)})`);
    assert.ok(alvo.refreshVisible, `${tema}: o rótulo "Atualizar contexto" fica visível a 900px (viu ${JSON.stringify(alvo)})`);
    assert.ok(alvo.totalVisible, `${tema}: o total de páginas fica visível a 900px (viu ${JSON.stringify(alvo)})`);
    assert.match(alvo.totalText, /^\/\s*\d+$/, `${tema}: o total lê "/ N" (viu "${alvo.totalText}")`);
  }
  assert.equal(claro.scopeEllipsis, 'ellipsis', 'o nome do material trunca antes do rótulo');
  assert.equal(claro.selectEllipsis, 'ellipsis', 'o nome do arquivo trunca antes do total');

  assert.deepEqual(errors, [], `sem erro de página (${errors.join('; ')})`);
});
