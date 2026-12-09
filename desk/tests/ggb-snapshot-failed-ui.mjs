/* Snapshot que não salva (#689): a construção viva passa do teto de 400 mil,
   o resize captura e falha, o reload restaura a construção viva (não o
   snapshot velho), o desk.log guarda o motivo e a barra avisa o aluno.
   Com o aviso visível a dica da barra some (só cabe uma frase) e o botão fica
   em uma linha só. Applet falso de verdade (`fake-ggb.html`), capturas
   antes/depois da janela inteira. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DESK,freezeMotion,launchDesk,newRuntime,pageWindow,reviewShot,resizeWindow,screenshotDirectory,seedCourse,setTheme,withArtifacts,writeConfigJson,writeDeskJson} from './helpers.mjs';
import {pollUntil} from './waits.mjs';
import {settle} from './layout-measure.mjs';

const SAVE_FAILED = 'Não deu para salvar a construção; exporte-a antes de fechar o app.';
const COMBOS = [[900, 650, 'light'], [1400, 900, 'light'], [900, 650, 'dark'], [1400, 900, 'dark']];
const shotName = (phase, w, h, theme) => `${phase}-${w}-${h}-${theme === 'light' ? 'claro' : 'escuro'}.png`;

await withArtifacts('ggb-snapshot-failed', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('ggb-snapshot-failed');
  const calc = seedCourse(runtime, 'calc');
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo', path: calc}]});
  writeDeskJson(runtime, {courseId: 'calc'});
  const app = ctx.app = await launchDesk({runtime, env: {LEARNING_DESK_GGB_PAGE: path.join(DESK, 'tests/fixtures/fake-ggb.html')}});
  const page = await app.firstWindow(), win = await pageWindow(app, page);
  const inApplet = (code) => win.evaluate((bw, source) => {
    const view = bw.contentView.children.find((child) => child.webContents && child.webContents !== bw.webContents);
    return view?.webContents.executeJavaScript(source);
  }, code);
  const barShotDir = screenshotDirectory('ggb-snapshot-failed');
  const shoot = async (phase, w, h, theme) => {
    await setTheme(page, theme);
    await resizeWindow(app, page, w, h);
    await settle(page);
    await reviewShot(page, barShotDir, shotName(phase, w, h, theme));
  };
  const barMetrics = () => page.evaluate(() => {
    const bar = document.querySelector('#ggb-bar').getBoundingClientRect();
    const shot = document.querySelector('#ggb-shot').getBoundingClientRect();
    const note = document.querySelector('#ggb-board-note').getBoundingClientRect();
    const hint = document.querySelector('#ggb-bar small[data-i18n="ggb.bar.note"]');
    return {barH: bar.height, shotH: shot.height, noteH: note.height, hintHidden: hint ? hint.hidden : null};
  });
  await page.waitForFunction(async () => {
    const {S} = await import('./src/state.mjs');
    return S.currentCourseId === 'calc' && S.connected && !S.connecting && !S.switching;
  }, {timeout: 30000});
  await page.locator('.ggb-tab').click();
  await pollUntil(() => inApplet('window.__ggbReady===true'), Boolean, {timeout: 15000, what: 'applet pronto'});
  await freezeMotion(page);
  assert.equal(await inApplet('window.ggbApplet.evalCommand("Velho=1")'), true);
  assert.equal((await page.evaluate(() => window.desk.ggbSnapshot())).saved, true, 'snapshot pequeno salva');
  const antesMetrics = [];
  for (const [w, h, theme] of COMBOS) {
    await shoot('antes', w, h, theme);
    const metrics = await barMetrics();
    console.log(`antes ${w} ${theme}:`, JSON.stringify(metrics));
    assert.equal(metrics.hintHidden, false, `sem aviso a dica fica visível em ${w} ${theme}`);
    antesMetrics.push(metrics);
  }
  /* A construção viva passa do teto; o snapshot salvo continua sendo o do Velho. */
  await inApplet('window.ggbApplet.deleteObject("Velho")');
  assert.equal(await inApplet('window.ggbApplet.evalCommand("Grande="+"x".repeat(320000))'), true);
  const bigSize = await inApplet('window.ggbApplet.getBase64().length');
  assert.ok(bigSize > 400000, `a construção viva tem ${bigSize} caracteres`);
  await win.evaluate((bw) => bw.emit('resize'));
  await page.waitForFunction((phrase) => {
    const el = document.querySelector('#ggb-board-note');
    return !!el && !el.hidden && (el.textContent || '').startsWith(phrase);
  }, SAVE_FAILED, {timeout: 15000});
  for (const [index, [w, h, theme]] of COMBOS.entries()) {
    /* Cada resize novo recaptura (falha de novo) e reacende o aviso na barra. */
    await shoot('depois', w, h, theme);
    const shown = await page.evaluate(() => {
      const el = document.querySelector('#ggb-board-note');
      return {hidden: el.hidden, text: el.textContent || ''};
    });
    assert.equal(shown.hidden, false, `aviso visível em ${w} ${theme}`);
    assert.ok(shown.text.startsWith(SAVE_FAILED), `aviso em ${w} ${theme}: "${shown.text}"`);
    const metrics = await barMetrics();
    console.log(`depois ${w} ${theme}:`, JSON.stringify(metrics));
    assert.equal(metrics.hintHidden, true, `com o aviso ativo a dica some em ${w} ${theme}`);
    assert.ok(metrics.barH <= antesMetrics[index].barH + 2, `barra em altura de uma linha em ${w} ${theme}: ${metrics.barH}px contra ${antesMetrics[index].barH}px sem aviso`);
    assert.ok(metrics.noteH <= metrics.shotH + 2, `aviso em uma linha em ${w} ${theme}: nota ${metrics.noteH}px, botão ${metrics.shotH}px`);
    assert.ok(metrics.shotH <= antesMetrics[index].shotH + 2, `botão em uma linha em ${w} ${theme}: ${metrics.shotH}px contra ${antesMetrics[index].shotH}px sem aviso`);
  }
  /* O desk.log guarda o motivo como campo do JSON. */
  await pollUntil(async () => {
    try { return fs.readFileSync(path.join(runtime, 'desk.log'), 'utf8'); } catch { return ''; }
  }, (text) => text.split('\n').some((line) => {
    try { return JSON.parse(line).reason === 'tooBig'; } catch { return false; }
  }), {timeout: 15000, what: 'log tooBig no desk.log'});
  /* Reload de verdade: documento novo vazio; a restauração decide o que volta. */
  await win.evaluate((bw) => {
    const view = bw.contentView.children.find((child) => child.webContents && child.webContents !== bw.webContents);
    view.webContents.reload();
  });
  await pollUntil(() => inApplet('window.__ggbReady===true'), Boolean, {timeout: 15000, what: 'applet recarregado pronto'});
  const names = await pollUntil(() => inApplet('window.ggbApplet.getAllObjectNames()'), Boolean, {timeout: 15000, what: 'quadro restaurado depois do reload'});
  assert.equal(names, 'Grande', 'a construção viva volta; o snapshot velho não cobre');
  console.log('capturas:', barShotDir);
  console.log('GGB SNAPSHOT FAILED UI PASSED: resize preserva a viva, loga tooBig e avisa a barra.');
});
