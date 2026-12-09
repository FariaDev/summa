// node tests/settings-controls-ui.mjs — uma família por tipo de escolha (#625):
// escolha curta é faixa `radiogroup` de botões (o padrão do esforço do chat)
// com foco itinerante; nela não sobra `<select>` nem rádio nativo redondo.
// Liga/desliga continua interruptor e lista longa continua `<select>`.
// Percorre Tema, Densidade, leitura e Um/Dois leitores por teclado e afirma
// o mesmo papel do padrão reusado: um só botão no Tab, setas que escolhem.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
 withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,tinyPdf
} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

/* Ids das escolhas curtas e quantas opções cada uma tem. */
const SHORT_CHOICES = {
 'ui-language': 2, 'tutor-language': 3, 'theme-mode': 3, 'density-mode': 2,
 'reading-size': 4, 'reading-width': 3, 'code-size': 3, 'pdf-dark': 2, 'a11y-scale': 5,
};

await withArtifacts('settings-controls', async ctx => {
 const runtime = ctx.runtime = newRuntime('settings-controls');
 const course = seedCourse(runtime, 'calc');
 fs.writeFileSync(path.join(course, 'Limites.pdf'), tinyPdf('Limites', 3));
 writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo I', path: course}], desk: {panels: [{label: 'Enunciado', prefer: ['Limites']}]}});
 writeDeskJson(runtime, {courseId: 'calc'});
 ctx.app = await launchDesk({runtime});
 const page = await ctx.app.firstWindow();
 const errors = [];
 page.on('pageerror', e => errors.push(e.message));
 await page.waitForSelector('.pdf-panel', {timeout: 30000});

 await page.keyboard.press('ControlOrMeta+,');
 await page.waitForSelector('#settings-dialog[open]');
 await page.locator('#settings-tab-avisos').click();

 /* A regra travada: nenhuma escolha curta é <select>, e a seção inteira não
    tem <select> (a lista longa mora em Pastas, fora desta seção). */
 const structure = await page.evaluate((choices) => {
  const out = {};
  for (const id of Object.keys(choices)) {
   const box = document.getElementById(id);
   const radios = box ? [...box.querySelectorAll('[role="radio"]')] : [];
   out[id] = {
    tag: box?.tagName ?? null,
    role: box?.getAttribute('role'),
    radios: radios.length,
    checked: radios.filter(r => r.getAttribute('aria-checked') === 'true').map(r => r.dataset.level),
    tabStops: radios.filter(r => r.getAttribute('tabindex') === '0').map(r => r.dataset.level),
    labelledBy: box?.getAttribute('aria-labelledby'),
    labelExists: !!box?.getAttribute('aria-labelledby') && !!document.getElementById(box.getAttribute('aria-labelledby')) || !!box?.getAttribute('aria-label'),
   };
  }
  out.__selectsInAvisos = document.querySelectorAll('#settings-sec-avisos select').length;
  return out;
 }, SHORT_CHOICES);
 for (const [id, count] of Object.entries(SHORT_CHOICES)) {
  const got = structure[id];
  assert.equal(got.tag, 'DIV', `#${id} é a faixa, não um select`);
  assert.equal(got.role, 'radiogroup', `#${id} tem papel de radiogroup`);
  assert.equal(got.radios, count, `#${id} tem ${count} opções`);
  assert.equal(got.checked.length, 1, `#${id} tem exatamente um marcado`);
  assert.deepEqual(got.tabStops, got.checked, `#${id}: só o marcado entra no Tab`);
  assert.ok(got.labelExists, `#${id} é rotulado por #${got.labelledBy}`);
 }
 assert.equal(structure.__selectsInAvisos, 0, 'Aparência e avisos não usa mais o <select> nas escolhas curtas');

 /* Tema por teclado: Tab no marcado, → escolhe e foca, ← volta. */
 const themeOf = () => page.evaluate(() => document.documentElement.dataset.theme || 'auto');
 const checkedLevel = (id) => page.locator(`#${id} [aria-checked="true"]`).getAttribute('data-level');
 await page.evaluate(() => document.querySelector('#theme-mode [aria-checked="true"]')?.focus());
 const themeStart = await themeOf();
 await page.keyboard.press('ArrowRight');
 const themeNext = await themeOf();
 assert.notEqual(themeNext, themeStart, '→ troca o tema');
 assert.equal(await checkedLevel('theme-mode'), themeNext, 'a faixa marca o tema novo');
 assert.equal(await page.evaluate(() => document.activeElement?.dataset?.level), themeNext, 'o foco acompanha a seta');
 await page.keyboard.press('ArrowLeft');
 assert.equal(await themeOf(), themeStart, '← volta ao tema anterior');
 await page.keyboard.press('End');
 assert.equal(await checkedLevel('theme-mode'), 'dark', 'End vai à última opção');
 await page.keyboard.press('Home');
 assert.equal(await checkedLevel('theme-mode'), 'auto', 'Home vai à primeira opção');

 /* Densidade por teclado: → aperta (o mesmo gesto do esforço). */
 await page.evaluate(() => document.querySelector('#density-mode [aria-checked="true"]')?.focus());
 await page.keyboard.press('ArrowRight');
 await page.waitForFunction(() => document.body.classList.contains('dense'));
 assert.equal(await checkedLevel('density-mode'), 'compacta', '→ marca Compacta');
 assert.equal(await page.evaluate(() => document.activeElement?.dataset?.level), 'compacta', 'o foco fica no botão novo após o re-render do núcleo');
 await page.keyboard.press('ArrowLeft');
 await page.waitForFunction(() => !document.body.classList.contains('dense'));
 assert.equal(await checkedLevel('density-mode'), 'padrao', '← volta a Padrão');

 /* Leitura por clique e teclado: o valor guardado é o mesmo de antes. */
 await page.locator('#reading-size [data-level="large"]').click();
 await pollUntil(() => page.evaluate(() => document.documentElement.dataset.readingSize ?? null),
  value => value === 'large', {what: 'readingSize large no <html>'});
 assert.equal(await checkedLevel('reading-size'), 'large');

 /* Leitores: nada de rádio nativo; Um/Dois é a mesma faixa. */
 await page.locator('#settings-tab-leitores').click();
 await page.waitForSelector('#cfg-layout-count [role="radio"]');
 const readers = await page.evaluate(() => ({
  nativeRadios: document.querySelectorAll('#cfg-layout input[type="radio"]').length,
  role: document.querySelector('#cfg-layout-count')?.getAttribute('role'),
  checked: document.querySelector('#cfg-layout-count [aria-checked="true"]')?.dataset.level,
 }));
 assert.equal(readers.nativeRadios, 0, 'Leitores não usa mais o rádio nativo redondo');
 assert.equal(readers.role, 'radiogroup', 'Um/Dois leitores é radiogroup');
 assert.ok(readers.checked === '1' || readers.checked === '2', 'um dos dois começa marcado');
 const flipped = readers.checked === '1' ? '2' : '1';
 await page.locator(`#cfg-layout-count-${readers.checked}`).focus();
 await page.keyboard.press('ArrowRight');
 assert.equal(await checkedLevel('cfg-layout-count'), flipped, '→ escolhe o outro');
 assert.equal(await page.evaluate(() => document.activeElement?.id), `cfg-layout-count-${flipped}`, 'o foco acompanha');
 assert.equal(await page.locator('#cfg-layout-panel-2').isVisible(), flipped === '2', 'o segundo leitor acompanha a faixa');

 /* Enter na faixa salva, como salvava no select/radio: fecha o diálogo e grava. */
 await page.locator(`#cfg-layout-count-${flipped}`).focus();
 await page.keyboard.press('Enter');
 await page.waitForFunction(() => !document.querySelector('#settings-dialog').open);
 const savedPanels = await page.evaluate(() => window.desk.getConfig().then(cfg => cfg.config.desk?.panels?.length));
 assert.equal(savedPanels, Number(flipped), 'Enter gravou a contagem escolhida na faixa');
 assert.deepEqual(errors, [], 'sem erro de página');
});
console.log('settings-controls-ui PASSED');
