/* #326: a pessoa escolhe que abas aparecem. Na janela real: o config.json
   esconde GeoGebra e Plano no boot; a Livre abre a fileira das matérias (Mesa afinada) e
   fica à vista na barra compacta; na seção Abas das Configurações a prévia
   acompanha os interruptores; esconder a Livre aberta leva à matéria e esconder o Caderno
   aberto o fecha, sem apagar nada. Persistência em userData temporário, como o
   settings-resources-ui. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {DESK, deskEnv, newRuntime, seedCourse, writeConfigJson, writeDeskJson, resizeWindow, writeUserDataEntry, withArtifacts, reviewShot, screenshotDirectory} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

const runtime = newRuntime('tabs-choice');
const course = seedCourse(runtime, 'Calc');
writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'Calc', name: 'Cálculo', path: course}], desk: {geogebraTab: false, planTab: false}});
writeDeskJson(runtime, {courseId: 'Calc'});
const entry = writeUserDataEntry(runtime);
const shots = process.env.MESA_REVIEW_SHOTS ? screenshotDirectory('abas') : '';
const readConfig = () => JSON.parse(fs.readFileSync(path.join(runtime, 'config.json'), 'utf8'));
const barIds = (page) => page.locator('#course-tabs button[role="tab"]').evaluateAll((tabs) => tabs.filter((tab) => tab.getClientRects().length).map((tab) => tab.dataset.id));

async function openTabsSettings(page) {
  await page.locator('#settings-menu .nav-trigger').click();
  await page.locator('#settings').click();
  await page.waitForSelector('#settings-dialog[open]');
  await page.locator('#settings-tab-abas').click();
}
async function saveSettings(page) {
  await page.locator('#settings-save').click();
  await page.waitForFunction(() => !document.querySelector('#settings-dialog').open);
}

await withArtifacts('tabs-choice-ui', async (ctx) => {
  ctx.runtime = runtime;
  const env = deskEnv(runtime);
  delete env.LEARNING_DESK_RUNTIME;
  ctx.app = await electron.launch({args: [entry], cwd: DESK, env});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await resizeWindow(ctx.app, page, 1440, 900, {content: true});
  await page.waitForSelector('.pdf-panel');
  await page.waitForSelector('#course-tabs button[data-id="Calc"]');

  assert.deepEqual(await barIds(page), ['mesa-free', 'Calc', 'review', '/livros'], 'GeoGebra escondido; a Livre abre a fileira das matérias');
  assert.equal(await page.locator('#study-plan-menu').isHidden(), true, 'planTab:false esconde o Plano');
  await reviewShot(page, shots, 'barra-1440x900.png');
  await resizeWindow(ctx.app, page, 900, 650, {content: true});
  await page.waitForFunction(() => document.querySelector('header').classList.contains('tabs-compact'));
  /* A classe `tabs-compact` chega antes de o layout da barra assentar; ler uma
     vez só falhou no Windows (CI das PRs #672 e #691). Espera a fileira assentar
     e mantém a mesma asserção sobre o último valor lido. */
  const compactIds = ['mesa-free', 'review', '/livros'];
  const compactBar = await pollUntil(() => barIds(page), (ids) => JSON.stringify(ids) === JSON.stringify(compactIds), {timeout: 5000, what: 'a barra compacta assentar', onTimeout: 'return'});
  assert.deepEqual(compactBar, compactIds, 'na barra compacta a Livre continua à vista, como as outras ferramentas');
  await reviewShot(page, shots, 'barra-compacta-900x650.png');
  await resizeWindow(ctx.app, page, 1440, 900, {content: true});

  await openTabsSettings(page);
  assert.equal(await page.locator('#cfg-desk-geogebraTab').isChecked(), false);
  assert.match(await page.locator('#settings-sec-abas').innerText(), /gráficos continuam saindo no Quadro ou em SVG na resposta/);
  assert.equal(await page.locator('#settings-sec-mesa .set-group-label').count(), 0, 'Recursos da mesa continua sem rótulo de grupo');
  const preview = () => page.locator('#cfg-tabs-preview > span').allTextContents();
  assert.deepEqual(await preview(), ['Livre', 'Cálculo', '', 'Caderno', 'Livros'], 'a miniatura mostra a barra salva');
  await reviewShot(page, shots, 'configuracoes-abas-1440x900.png');
  await page.locator('label:has(#cfg-desk-geogebraTab)').click();
  await page.locator('label:has(#cfg-desk-planTab)').click();
  assert.deepEqual(await preview(), ['Livre', 'Cálculo', '', 'Caderno', 'GeoGebra', 'Livros', 'Plano'], 'a miniatura acompanha os interruptores antes do Salvar');
  await page.locator('#settings-dialog button[value="cancel"]').last().click();
  assert.deepEqual(await barIds(page), ['mesa-free', 'Calc', 'review', '/livros'], 'Cancelar não muda a barra');

  /* Livre aberta e escondida: a Mesa vai à matéria; a sessão livre fica no disco. */
  await page.locator('#course-tabs [data-id="mesa-free"]').click();
  await page.waitForSelector('#free-bar:not([hidden])');
  await openTabsSettings(page);
  await page.locator('label:has(#cfg-desk-freeTab)').click();
  await saveSettings(page);
  await page.waitForFunction(() => document.querySelector('#course-tabs [data-id="Calc"]')?.getAttribute('aria-selected') === 'true');
  assert.deepEqual(await barIds(page), ['Calc', 'review', '/livros']);
  assert.equal(readConfig().desk.freeTab, false);

  /* Caderno aberto e escondido: ele fecha e o atalho não o reabre. */
  await page.locator('#review-tab').click();
  await page.waitForFunction(() => document.querySelector('#review-tab')?.getAttribute('aria-selected') === 'true');
  await openTabsSettings(page);
  await page.locator('label:has(#cfg-desk-notebookTab)').click();
  await saveSettings(page);
  await page.waitForFunction(() => !document.querySelector('#review-tab'));
  assert.deepEqual(await barIds(page), ['Calc', '/livros']);
  assert.equal(await page.evaluate(async () => (await import('./src/state.mjs')).S.reviewActive), false, 'o Caderno escondido fecha');

  /* Religar devolve tudo. */
  await openTabsSettings(page);
  for (const key of ['notebookTab', 'geogebraTab', 'freeTab', 'planTab']) await page.locator(`label:has(#cfg-desk-${key})`).click();
  await saveSettings(page);
  await page.waitForFunction(() => document.querySelectorAll('#course-tabs button[role="tab"]').length === 5);
  assert.deepEqual(await barIds(page), ['mesa-free', 'Calc', 'review', 'geogebra', '/livros']);
  assert.equal(await page.locator('#study-plan-menu').isHidden(), false, 'o Plano volta');
  assert.deepEqual(errors, []);
});
console.log('tabs-choice-ui: PASS — abas escolhidas no config, Livre primeiro, prévia na seção Abas, esconder a aba aberta e religar.');
