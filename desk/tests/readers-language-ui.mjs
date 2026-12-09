/* Nomes dos leitores no idioma da interface (auditoria de UI/UX, rodada 7, D1):
   em EN, Ajustes → Leitores mostrava o default em português ("Enunciado")
   enquanto a barra do mesmo leitor mostra "Problems" (e "Formulário" no
   lugar de "Formula sheet"). Aqui se prova na janela real, nos dois temas e
   em 1440×900 e 900×650: com o config em PT e a interface em EN, os campos
   mostram "Problems"/"Formula sheet & support"/"Formula sheet" como a barra;
   salvar sem tocar nos nomes NÃO grava inglês no config.json; nome editado
   de verdade grava o digitado; de volta ao PT, o original aparece.
   Capturas em /tmp/opencode/ui-rodada7-consertos/ (olho humano). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {DESK, deskEnv, newRuntime, seedCourse, tinyPdfPages, writeConfigJson, withArtifacts, freezeMotion, resizeWindow, setTheme, writeUserDataEntry, screenshotDirectory} from './helpers.mjs';
import {layoutStable, pollUntil} from './waits.mjs';

const OUT = '/tmp/opencode/ui-rodada7-consertos';
const SIZES = [[1440, 900], [900, 650]];
const THEMES = ['light', 'dark'];
const PT_PANELS = [
  {label: 'Enunciado', prefer: ['Limites'], toggle: ''},
  {label: 'Formulário & apoio', prefer: ['Formul'], toggle: 'Formulário'},
];

await withArtifacts('readers-language', async (ctx) => {
  fs.mkdirSync(OUT, {recursive: true});
  const runtime = ctx.runtime = newRuntime('readers-language');
  const course = seedCourse(runtime, 'calc');
  fs.writeFileSync(path.join(course, 'Limites.pdf'), tinyPdfPages(3, 'Limites'));
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo I', path: course}], desk: {panels: PT_PANELS}});
  const configFile = path.join(runtime, 'config.json');
  const readPanels = () => JSON.parse(fs.readFileSync(configFile, 'utf8')).desk.panels;
  /* userData temporário: o Salvar grava de verdade no config.json do teste. */
  const entry = writeUserDataEntry(runtime);
  const launch = () => {
    const env = deskEnv(runtime, {LEARNING_DESK_LOCALE: 'en-US'});
    delete env.LEARNING_DESK_RUNTIME;
    return electron.launch({args: [entry], cwd: DESK, env});
  };
  ctx.app = await launch();
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForSelector('.pdf-panel canvas', {timeout: 30000});
  await freezeMotion(page);

  const openSettings = async () => {
    await page.keyboard.press('ControlOrMeta+,');
    await page.waitForSelector('#settings-dialog[open]');
  };
  const closeSettings = async () => {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#settings-dialog').open);
  };
  const saveSettings = async () => {
    await page.locator('#settings-save').click();
    await page.waitForFunction(() => !document.querySelector('#settings-dialog').open, undefined, {timeout: 15000});
    await page.waitForSelector('.pdf-panel', {timeout: 15000});
  };
  const readerFields = () => page.evaluate(() => ({
    label1: document.querySelector('#cfg-layout-label-1')?.value ?? null,
    label2: document.querySelector('#cfg-layout-label-2')?.value ?? null,
    toggle2: document.querySelector('#cfg-layout-toggle-2')?.value ?? null,
  }));
  const barLabels = () => page.evaluate(() => [...document.querySelectorAll('#pdf-grid .pdf-panel > .pdf-title > strong')].map((el) => el.textContent.trim()));
  const selectNames = () => page.locator('.pdf-panel .pdf-select').evaluateAll((selects) => selects.map((select) => select.getAttribute('aria-label')));
  const switchLanguage = async (language) => {
    await page.locator('#settings-tab-avisos').click();
    await page.locator(`#ui-language [data-level="${language}"]`).click();
    await page.waitForFunction((lang) => document.documentElement.lang === lang, language, {timeout: 10000});
  };

  /* 1. A barra já traduz; o editor acompanha, nos dois temas e tamanhos. */
  assert.deepEqual(await barLabels(), ['Problems', 'Formula sheet & support'], 'a barra traduz os defaults em EN');
  for (const [width, height] of SIZES) {
    await resizeWindow(ctx.app, page, width, height);
    for (const theme of THEMES) {
      await setTheme(page, theme);
      await layoutStable(page, 'main');
      await openSettings();
      await page.locator('#settings-tab-leitores').click();
      await layoutStable(page, '#settings-dialog');
      const tag = `en ${theme} ${width}x${height}`;
      assert.equal(await page.locator('#settings-title').textContent(), 'Settings', `${tag}: diálogo em inglês`);
      await page.screenshot({path: path.join(OUT, `d1-ajustes-leitores-en-${theme}-${width}x${height}.png`)});
      assert.deepEqual(await readerFields(), {label1: 'Problems', label2: 'Formula sheet & support', toggle2: 'Formula sheet'}, `${tag}: editor mostra o mesmo nome da barra`);
      await closeSettings();
    }
  }

  /* 2. Salvar em EN sem mexer nos nomes não grava inglês no config. */
  await resizeWindow(ctx.app, page, 1440, 900);
  await openSettings();
  await page.locator('#settings-tab-mesa').click();
  await page.locator('#cfg-title').fill('My desk');
  await page.locator('#settings-tab-leitores').click();
  assert.deepEqual(await readerFields(), {label1: 'Problems', label2: 'Formula sheet & support', toggle2: 'Formula sheet'}, 'antes de salvar, o editor segue traduzido');
  await saveSettings();
  assert.deepEqual(readPanels().map((panel) => panel.prefer), [['Limites'], ['Formul']], 'termos preservados após salvar com outra mudança');
  assert.equal(readPanels()[0].label, 'Enunciado', 'o nome do autor continua em português no config.json');
  assert.equal(readPanels()[1].label, 'Formulário & apoio', 'o segundo nome continua em português');
  assert.equal(readPanels()[1].toggle, 'Formulário', 'o atalho continua em português');

  /* 3. De volta ao PT, o original aparece. */
  const reader = page.locator('.pdf-panel').first();
  const pager = reader.locator('.pager');
  await pager.click();
  await reader.locator('.page-number').fill('2');
  await reader.locator('.page-number').press('Enter');
  await page.waitForFunction(() => document.querySelector('.pdf-panel .pager-current').textContent === '2');
  const originalReader = await reader.elementHandle();
  const selectedPdf = await reader.locator('.pdf-select').inputValue();
  const labelChrome = () => Promise.all([
    reader.locator('.material-pop').getAttribute('aria-label'),
    reader.locator('.printed-input').getAttribute('aria-label'),
    reader.locator('.pdf-drop-hint').textContent(),
    page.locator('#support-restore .pdf-restore-label').textContent(),
    page.locator('#reference-toggle').textContent().then((label) => label.trim()),
  ]);
  await openSettings();
  await switchLanguage('pt-BR');
  assert.deepEqual(await barLabels(), ['Enunciado', 'Formulário & apoio'], 'EN → PT: leitores já montados mudam de rótulo');
  assert.deepEqual(await selectNames(), ['Documento de Enunciado', 'Documento de Formulário & apoio'], 'EN → PT: nomes acessíveis acompanham a barra');
  assert.deepEqual(await labelChrome(), ['Material de Enunciado', 'Ir para página impressa em Enunciado', 'Solte para abrir em Enunciado', 'Formulário & apoio', 'Formulário'], 'EN → PT: demais rótulos do leitor e do apoio');
  await page.locator('#settings-tab-leitores').click();
  assert.deepEqual(await readerFields(), {label1: 'Enunciado', label2: 'Formulário & apoio', toggle2: 'Formulário'}, 'em PT, os nomes originais aparecem');
  const printedOpen = () => page.evaluate(async () => (await import('./src/state.mjs')).S.panels[0].printedOpen);
  const beforePrinted = await printedOpen();
  await page.locator('#cfg-layout-printed-1').click();
  const afterPrinted = await printedOpen();
  if(process.env.MESA_REVIEW_SHOTS){
    const shot = path.join(screenshotDirectory('readers-language-printed'), 'leitores.png');
    await page.screenshot({path: shot});
    console.log('captura:', shot);
  }
  assert.equal(afterPrinted, !beforePrinted, 'a ação Página impressa continua funcionando após trocar o idioma');
  /* #788: o botão fecha o bloco do Leitor 1 (fio embaixo, sublinhado de ação
     como os demais links da seção) em vez de flutuar como rótulo órfão entre
     a dica de termos e o "Leitor 2". */
  const printedGroup = await page.evaluate(() => {
    const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect();
    const hint = rect('#cfg-layout-prefer-hint-1');
    const printed = rect('#cfg-layout-printed-1');
    const nextLegend = document.querySelector('#cfg-layout-panel-2 > legend')?.getBoundingClientRect();
    const panel = document.querySelector('#cfg-layout-panel-1');
    return {
      borderBottomWidth: panel ? getComputedStyle(panel).borderBottomWidth : '',
      decoration: document.querySelector('#cfg-layout-printed-1') ? getComputedStyle(document.querySelector('#cfg-layout-printed-1')).textDecorationLine : '',
      before: printed && hint ? printed.top - hint.bottom : -1,
      after: printed && nextLegend ? nextLegend.top - printed.bottom : -1,
    };
  });
  assert.equal(printedGroup.borderBottomWidth, '1px', 'o bloco do Leitor 1 fecha com um fio depois do Numeração impressa');
  assert.match(printedGroup.decoration, /underline/, 'Numeração impressa lê como ação (sublinhado), não como rótulo');
  assert.ok(printedGroup.after > printedGroup.before, `o botão fica colado no grupo dele (antes ${printedGroup.before}px, depois ${printedGroup.after}px)`);
  await page.locator('#cfg-layout-printed-1').click();
  await page.screenshot({path: path.join(OUT, 'd1-ajustes-leitores-pt-light-1440x900.png')});
  await switchLanguage('en');
  assert.deepEqual(await barLabels(), ['Problems', 'Formula sheet & support'], 'PT → EN: leitores já montados mudam de rótulo');
  assert.deepEqual(await selectNames(), ['Document in Problems', 'Document in Formula sheet & support'], 'PT → EN: nomes acessíveis acompanham a barra');
  assert.deepEqual(await labelChrome(), ['Material for Problems', 'Go to printed page in Problems', 'Drop to open in Problems', 'Formula sheet & support', 'Formula sheet'], 'PT → EN: demais rótulos do leitor e do apoio');
  await switchLanguage('pt-BR');
  await closeSettings();
  assert.ok(await originalReader.evaluate((el) => el.isConnected), 'a troca de idioma não remonta o leitor');
  assert.equal(await reader.locator('.pdf-select').inputValue(), selectedPdf, 'o PDF selecionado continua aberto');
  assert.equal(await pager.locator('.pager-current').textContent(), '2', 'a página atual é preservada');

  /* 4. Nome editado de verdade grava o digitado e vale nos dois idiomas. */
  await openSettings();
  await page.locator('#settings-tab-leitores').click();
  await page.locator('#cfg-layout-label-1').fill('Lista da Ana');
  await page.locator('#cfg-layout-toggle-2').fill('Apoio');
  await saveSettings();
  assert.equal(readPanels()[0].label, 'Lista da Ana', 'nome editado grava o digitado');
  assert.equal(readPanels()[1].toggle, 'Apoio', 'atalho editado grava o digitado');
  await openSettings();
  await page.locator('#settings-tab-leitores').click();
  assert.equal((await readerFields()).label1, 'Lista da Ana', 'em PT, o nome editado aparece como digitado');
  await page.locator('#settings-tab-avisos').click();
  await page.locator('#ui-language [data-level="en"]').click();
  await page.waitForFunction(() => document.documentElement.lang === 'en', undefined, {timeout: 10000});
  assert.deepEqual(await barLabels(), ['Lista da Ana', 'Formula sheet & support'], 'nome personalizado fica intacto ao lado do default traduzido');
  assert.equal((await selectNames())[0], 'Document in Lista da Ana', 'nome acessível usa o rótulo personalizado intacto');
  assert.equal((await labelChrome()).at(-1), 'Apoio', 'atalho personalizado não é traduzido');
  await page.locator('#settings-tab-leitores').click();
  assert.equal((await readerFields()).label1, 'Lista da Ana', 'em EN, o nome editado passa direto, sem traduzir');
  await pollUntil(() => JSON.parse(fs.readFileSync(path.join(runtime, 'desk.json'), 'utf8')).uiLanguage, (value) => value === 'en', {what: 'uiLanguage "en" em desk.json'});
  await closeSettings();

  assert.deepEqual(errors, [], 'sem erro de página');
  console.log('READERS LANGUAGE UI PASSED: tradução ao vivo nos dois sentidos, PDF e página preservados, rótulo personalizado intacto.');
});
