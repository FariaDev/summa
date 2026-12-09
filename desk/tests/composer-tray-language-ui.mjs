/* Troca de idioma ao vivo na bandeja de anexos do composer: chips de PDF e
   miniaturas de imagem atualizam rótulo visível, `alt` e `aria-label` do × no
   lugar, preservando anexos, rascunho e foco — sem precisar trocar de matéria.
   Roda: node tests/composer-tray-language-ui.mjs (ou `npm run ui -- composer-tray-language`). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  withArtifacts,
  launchDesk,
  newRuntime,
  seedCourse,
  tinyPdf,
  writeConfigJson,
  freezeMotion,
  resizeWindow,
  screenshotDirectory,
  reviewShot,
  PLOT_PNG,
} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

const out = screenshotDirectory('composer-tray-language');

const waitLang = (page, lang) => page.waitForFunction((l) => document.documentElement.lang === l, lang, {timeout: 10000});

const traySnapshot = (page) => page.evaluate(() => {
  const img = document.querySelector('#attachments .attachment img');
  const imgRemove = img?.closest('.attachment')?.querySelector('.attachment-remove');
  const pdf = document.querySelector('#attachments .attachment .file');
  const pdfRemove = pdf?.closest('.attachment')?.querySelector('.attachment-remove');
  return {
    count: document.querySelectorAll('#attachments .attachment').length,
    imgAlt: img?.getAttribute('alt') ?? null,
    imgRemoveLabel: imgRemove?.getAttribute('aria-label') ?? null,
    pdfText: pdf?.textContent ?? null,
    pdfRemoveLabel: pdfRemove?.getAttribute('aria-label') ?? null,
    draft: document.querySelector('#composer-field')?.value ?? '',
  };
});

await withArtifacts('composer-tray-language', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('composer-tray-language');
  const course = seedCourse(runtime, 'calc');
  fs.writeFileSync(path.join(course, 'Limites.pdf'), tinyPdf('Limites', 1));
  const samplePdf = path.join(runtime, 'sample.pdf');
  const sampleImg = path.join(runtime, 'diagram.png');
  fs.writeFileSync(samplePdf, tinyPdf('Sample page', 1));
  fs.writeFileSync(sampleImg, Buffer.from(PLOT_PNG, 'base64'));
  writeConfigJson(runtime, {
    runtimePath: runtime,
    vaultPath: runtime,
    courses: [{id: 'calc', name: 'Calculus', path: course}],
    desk: {panels: [{label: 'Problems', prefer: ['Limites']}]},
  });

  ctx.app = await launchDesk({runtime, env: {LEARNING_DESK_LOCALE: 'pt-BR'}});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await resizeWindow(ctx.app, page, 1280, 820);
  await page.waitForSelector('.pdf-panel canvas', {timeout: 30000});
  await freezeMotion(page);
  await waitLang(page, 'pt-BR');

  /* Anexa um PDF de 1 página e uma imagem, e escreve um rascunho. */
  await page.locator('#attach-input').setInputFiles([samplePdf, sampleImg]);
  await page.waitForFunction(
    () => document.querySelectorAll('#attachments .attachment').length === 2,
    undefined,
    {timeout: 15000},
  );
  await page.locator('#prompt').fill('Revisar este exemplo');

  const ptBefore = await traySnapshot(page);
  assert.equal(ptBefore.count, 2, 'bandeja com 1 imagem e 1 PDF');
  assert.equal(ptBefore.pdfText, 'sample.pdf · 1 página');
  assert.equal(ptBefore.pdfRemoveLabel, 'Remover sample.pdf');
  assert.equal(ptBefore.imgAlt, 'Anexo: diagram.png');
  assert.equal(ptBefore.imgRemoveLabel, 'Remover diagram.png');
  assert.equal(ptBefore.draft, 'Revisar este exemplo');

  /* Troca o idioma da interface para inglês pelas Configurações, sem trocar de matéria. */
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]');
  await page.locator('#settings-tab-avisos').click();
  await page.locator('#ui-language [data-level="en"]').click();
  await waitLang(page, 'en');
  await page.keyboard.press('Escape'); /* #624: seção ao vivo sem Cancelar */
  await page.waitForFunction(() => !document.querySelector('#settings-dialog').open);
  await reviewShot(page, out, 'after-switch-en.png');

  const enAfter = await traySnapshot(page);
  assert.equal(enAfter.count, 2, 'os dois anexos continuam na bandeja');
  assert.equal(enAfter.draft, 'Revisar este exemplo', 'o rascunho é preservado');
  assert.equal(enAfter.pdfText, 'sample.pdf · 1 page', 'chip do PDF atualiza para inglês no lugar');
  assert.equal(enAfter.pdfRemoveLabel, 'Remove sample.pdf', 'botão remover do PDF atualiza para inglês');
  assert.equal(enAfter.imgAlt, 'Attachment: diagram.png', 'alt da imagem atualiza para inglês');
  assert.equal(enAfter.imgRemoveLabel, 'Remove diagram.png', 'botão remover da imagem atualiza para inglês');

  /* Foco no composer é preservado durante troca ao vivo de volta para PT-BR. */
  await page.locator('#prompt').focus();
  await page.evaluate(async () => {
    /* Persiste antes de trocar, como o `chooseLanguage` da Mesa: sem isso o
       `fillSettingsForm` repintaria a faixa com o idioma guardado (en) e o
       clique seguinte seria um re-pick ignorado (#625). */
    const result = await window.desk.languageSet({ui: 'pt-BR'});
    const {setUiLanguage} = await import('./src/ui-text.mjs');
    await setUiLanguage(result.ui);
  });
  await waitLang(page, 'pt-BR');
  const activeInComposer = await page.evaluate(() => document.activeElement?.id);
  assert.equal(activeInComposer, 'prompt', 'foco no composer é preservado na troca ao vivo');
  const ptBack = await traySnapshot(page);
  assert.equal(ptBack.pdfText, 'sample.pdf · 1 página', 'chip volta para português');
  assert.equal(ptBack.pdfRemoveLabel, 'Remover sample.pdf');
  assert.equal(ptBack.imgAlt, 'Anexo: diagram.png');
  assert.equal(ptBack.imgRemoveLabel, 'Remover diagram.png');
  assert.equal(ptBack.draft, 'Revisar este exemplo', 'rascunho continua intacto');

  /* Foco no botão remover de um chip dentro da bandeja também é preservado,
     inclusive quando Configurações abre a partir dele e fecha após a troca. */
  await page.locator('#attachments .attachment[data-key="pdf-0"] .attachment-remove').focus();
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]');
  await page.locator('#settings-tab-avisos').click();
  await page.locator('#ui-language [data-level="en"]').click();
  await waitLang(page, 'en');
  await page.keyboard.press('Escape'); /* #624: seção ao vivo sem Cancelar */
  await page.waitForFunction(() => !document.querySelector('#settings-dialog').open);
  const focusedRemove = await page.evaluate(() => ({
    key: document.activeElement?.closest?.('.attachment')?.dataset?.key ?? null,
    label: document.activeElement?.getAttribute?.('aria-label') ?? null,
  }));
  assert.deepEqual(
    focusedRemove,
    {key: 'pdf-0', label: 'Remove sample.pdf'},
    'foco volta ao mesmo botão remover do chip ao fechar Configurações após troca',
  );

  const preview = page.getByRole('button', {name: 'Open preview: Attachment: diagram.png'});
  await preview.focus();
  await page.evaluate(async () => {
    /* Persiste antes de trocar, como o `chooseLanguage` da Mesa: sem isso o
       `fillSettingsForm` repintaria a faixa com o idioma guardado (en) e o
       clique seguinte seria um re-pick ignorado (#625). */
    const result = await window.desk.languageSet({ui: 'pt-BR'});
    const {setUiLanguage} = await import('./src/ui-text.mjs');
    await setUiLanguage(result.ui);
  });
  const ptPreview = page.getByRole('button', {name: 'Abrir prévia: Anexo: diagram.png'});
  assert.equal(await ptPreview.and(page.locator(':focus')).count(), 1, 'troca o rótulo da prévia sem perder o foco');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog', {name: 'Imagem', exact: true}).waitFor({timeout: 5000});
  await page.keyboard.press('Escape');
  assert.equal(await ptPreview.and(page.locator(':focus')).count(), 1, 'Esc devolve o foco ao botão atualizado');

  /* O clique no × continua removendo o anexo depois da troca de idioma. */
  await page.locator('#attachments .attachment[data-key="pdf-0"] .attachment-remove').click();
  await page.waitForFunction(
    () => document.querySelectorAll('#attachments .attachment').length === 1,
    undefined,
    {timeout: 5000},
  );
  assert.equal(await page.locator('#attachments .attachment .file').count(), 0, 'PDF removido pelo × após troca');

  await page.waitForFunction(async () => {
    const {S} = await import('./src/state.mjs');
    return S.currentCourseId === 'calc' && S.connected && !S.connecting && !S.switching;
  }, undefined, {timeout: 30000});
  const pdfs = ['Lista 1.pdf', 'Lista 2.pdf', 'Lista 3.pdf', 'Revisão.pdf', 'Exercícios.pdf'].map(name => {
    const file = path.join(runtime, name);
    fs.writeFileSync(file, tinyPdf(name));
    return file;
  });
  const attachmentInput = page.locator('#attach-input');
  const savedPdfs = () => ctx.app.evaluate(() => globalThis.pdfRaceTrayWrites);
  await ctx.app.evaluate(({ipcMain}, delayedName) => {
    const attach = ipcMain._invokeHandlers.get('chat-attach-pdf');
    const save = ipcMain._invokeHandlers.get('tray-save');
    globalThis.pdfRaceTrayWrites = [];
    ipcMain.removeHandler('chat-attach-pdf');
    ipcMain.handle('chat-attach-pdf', async function holdPdfRead(event, file) {
      if (file.split(/[\\/]/).at(-1)?.normalize() === delayedName) {
        await new Promise(resolve => {globalThis.releasePdfRead = resolve;});
      }
      return attach(event, file);
    });
    ipcMain.removeHandler('tray-save');
    ipcMain.handle('tray-save', function observePdfTraySave(event, payload) {
      const result = save(event, payload);
      globalThis.pdfRaceTrayWrites.push(payload.pdfs.length);
      return result;
    });
  }, path.basename(pdfs[3]));
  await attachmentInput.setInputFiles(pdfs.slice(0, 3));
  await pollUntil(savedPdfs, writes => writes.includes(3), {what: 'três PDFs persistidos'});
  await attachmentInput.setInputFiles(pdfs[3]);
  await pollUntil(() => ctx.app.evaluate(() => typeof globalThis.releasePdfRead === 'function'), Boolean, {what: 'a leitura do quarto PDF foi retida'});
  await attachmentInput.setInputFiles(pdfs[4]);
  await pollUntil(savedPdfs, writes => writes.includes(4), {what: 'outro PDF ocupou a quarta vaga'});
  await ctx.app.evaluate(() => globalThis.releasePdfRead());
  await pollUntil(savedPdfs, writes => writes.filter(count => count >= 4).length === 2, {what: 'a bandeja foi persistida após a leitura atrasada'});
  const pdfChips = (await page.locator('#attachments .attachment .file').allTextContents()).map(chip => chip.normalize());
  await reviewShot(page, out, 'pdfs-concorrentes.png');
  assert.deepEqual(pdfChips, ['Lista 1.pdf', 'Lista 2.pdf', 'Lista 3.pdf', 'Exercícios.pdf'].map(name => `${name} · 1 página`), 'a leitura tardia não cria um quinto chip');
  assert.match(await page.locator('#toast').textContent(), /No máximo 4 PDFs por mensagem/);

  assert.deepEqual(errors, [], `erros de página: ${JSON.stringify(errors)}`);
  console.log('COMPOSER TRAY LANGUAGE UI PASSED: chips e botões remover atualizam no lugar com anexos, rascunho e foco preservados.');
});
