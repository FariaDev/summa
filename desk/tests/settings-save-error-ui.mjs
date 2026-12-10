// Falha de gravação nas Configurações (achado 3 da rodada 3): com o
// `config.json` substituído por um diretório, o Salvar explícito não pode
// fechar o diálogo em silêncio — o erro aparece no `#settings-error` com o
// diálogo aberto e o valor digitado preservado, e um segundo Salvar (com o
// arquivo de volta) conclui. Causa raiz: sob `LEARNING_DESK_RUNTIME` o
// `save-config` pulava a escrita (`persistConfig=false`) e a exceção nunca
// nascia; ver `boot-save-config.test.mjs` para o contrato do main.
//
// Rodada 5: o mesmo contrato com a pasta do runtime só leitura (0555) na
// aba Mesa, com edição de verdade — o caso que importa: a pessoa muda o
// título, o temporário da escrita atômica não nasce (EACCES) e o aviso
// aparece com o diálogo aberto e a edição preservada. Sem edição, o
// Salvar só fecha sem escrever (#42: não havia nada a salvar) — era o
// silêncio que o roteiro do avaliador fotografava como sucesso nas
// rodadas 4/5. O #882 provou esta pasta só no handler
// (`boot-save-config`) e esta janela só com o arquivo virar diretório
// (EISDIR); aqui a pasta fecha na janela. Este cenário já passa na main
// sem conserto nenhum: é trava, não prova de correção. No Windows,
// chmod não bloqueia a escrita (mesma ressalva do teste de unidade).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
 withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,tinyPdf,
 screenshotDirectory,reviewShot,freezeMotion,resizeWindow
} from './helpers.mjs';

const out = screenshotDirectory('falha-gravacao');

await withArtifacts('settings-save-error', async (ctx) => {
 const runtime = ctx.runtime = newRuntime('settings-save-error');
 const course = seedCourse(runtime, 'calc');
 fs.writeFileSync(path.join(course, 'Limites.pdf'), tinyPdf('Limites'));
 writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo I', path: course}]});
 writeDeskJson(runtime, {courseId: 'calc'});
 ctx.app = await launchDesk({runtime});
 const page = await ctx.app.firstWindow();
 const errors = [];
 page.on('pageerror', (e) => errors.push(e.message));
 await resizeWindow(ctx.app, page, 1400, 900);
 await page.waitForSelector('.pdf-panel', {timeout: 30000});
 await freezeMotion(page);

 await page.keyboard.press('ControlOrMeta+,');
 await page.waitForSelector('#settings-dialog[open]', {timeout: 15000});
 const nameField = page.locator('#cfg-courses .cfg-course').first().locator('.cfg-name');
 await nameField.fill('Cálculo I alterado');

 /* O arquivo real sai e um diretório toma o lugar: toda escrita atômica
    (temporário + rename) falha com EISDIR. */
 const configFile = path.join(runtime, 'config.json');
 fs.renameSync(configFile, `${configFile}.bak`);
 fs.mkdirSync(configFile);
 try {
  await page.locator('#settings-save').click();
  await page.waitForFunction(() => {
   const box = document.querySelector('#settings-error');
   return box && !box.hidden && box.textContent.trim();
  }, undefined, {timeout: 15000});
  await reviewShot(page, out, 'falha-gravacao-claro-1400.png');
  const state = await page.evaluate(() => ({
   open: document.querySelector('#settings-dialog')?.open,
   error: document.querySelector('#settings-error')?.textContent.trim(),
   errorHidden: document.querySelector('#settings-error')?.hidden,
   name: document.querySelector('#cfg-courses .cfg-course .cfg-name')?.value,
  }));
  assert.equal(state.open, true, 'com a gravação falhando, o diálogo continua aberto');
  assert.equal(state.errorHidden, false, 'o #settings-error fica visível');
  assert.ok(state.error, 'o #settings-error tem texto');
  assert.equal(state.name, 'Cálculo I alterado', 'o valor digitado continua no campo');
 } finally {
  fs.rmdirSync(configFile);
  fs.renameSync(`${configFile}.bak`, configFile);
 }

 /* Arquivo de volta: o mesmo Salvar conclui e grava o nome novo. */
 await page.locator('#settings-save').click();
 await page.waitForFunction(() => !document.querySelector('#settings-dialog')?.open, undefined, {timeout: 15000});
 const disk = JSON.parse(fs.readFileSync(configFile, 'utf8'));
 assert.equal(disk.courses[0].name, 'Cálculo I alterado', 'o segundo Salvar grava a config');
 assert.deepEqual(errors, [], 'nenhum erro de página');

 /* Pasta do runtime só leitura (0555), aba Mesa do avaliador com o título
    editado: o temporário da escrita atômica não nasce (EACCES) — o aviso
    aparece com o diálogo aberto, o disco fica intacto e, com a pasta
    gravável de novo, o mesmo Salvar grava o título. */
 if (process.platform !== 'win32') {
  const beforeDisk = fs.readFileSync(configFile, 'utf8');
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]', {timeout: 15000});
  await page.locator('#settings-tab-mesa').click();
  await page.locator('#cfg-title').fill('Mesa alterada');
  fs.chmodSync(runtime, 0o555);
  try {
   await page.locator('#settings-save').click();
   await page.waitForFunction(() => {
    const box = document.querySelector('#settings-error');
    return box && !box.hidden && box.textContent.trim();
   }, undefined, {timeout: 15000});
   await reviewShot(page, out, 'falha-gravacao-pasta-claro-1400.png');
   const state = await page.evaluate(() => ({
    open: document.querySelector('#settings-dialog')?.open,
    error: document.querySelector('#settings-error')?.textContent.trim(),
    title: document.querySelector('#cfg-title')?.value,
   }));
   assert.equal(state.open, true, 'com a pasta só leitura, o diálogo continua aberto');
   assert.ok(state.error?.toLowerCase().includes('não foi possível salvar'), `o aviso diz que não salvou: ${state.error}`);
   assert.equal(state.title, 'Mesa alterada', 'o título digitado continua no campo');
   assert.equal(fs.readFileSync(configFile, 'utf8'), beforeDisk, 'nada foi gravado no disco');
  } finally {
   fs.chmodSync(runtime, 0o755);
  }
  await page.locator('#settings-save').click();
  await page.waitForFunction(() => !document.querySelector('#settings-dialog')?.open, undefined, {timeout: 15000});
  assert.equal(JSON.parse(fs.readFileSync(configFile, 'utf8')).desk?.title, 'Mesa alterada', 'com a pasta gravável, o mesmo Salvar grava o título');
  assert.deepEqual(errors, [], 'nenhum erro de página no cenário da pasta só leitura');
 }
});

console.log('settings-save-error-ui: PASS — falha de gravação vira #settings-error visível, diálogo aberto e valor preservado (arquivo-diretório e pasta 0555 na aba Mesa).');
