/* Configurações e Guia em tela cheia (Carbon r2, aprovado em 2026-11-10).
   Mede na janela real: as duas telas ocupam a janela inteira; a busca das
   Configurações filtra as linhas e a lateral; o interruptor liga/desliga o
   mesmo checkbox de antes e o Salvar grava o mesmo `desk.calculator`; Escape
   fecha as duas. As capturas claro/escuro em 1440×900 saem em
   `MESA_REVIEW_SHOTS` . */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {
  DESK, deskEnv, freezeMotion, newRuntime, resizeWindow, reviewShot, screenshotDirectory,
  seedCourse, setTheme, statusOnline, tinyPdf, withArtifacts, writeConfigJson,
  writeUserDataEntry,
} from './helpers.mjs';
import {layoutStable} from './waits.mjs';

const requested = process.env.MESA_REVIEW_SHOTS;
const SHOT_DIR = requested && requested !== '1' ? path.resolve(requested) : screenshotDirectory('settings-fullscreen');
fs.mkdirSync(SHOT_DIR, {recursive: true});

const box = (page, selector) => page.locator(selector).evaluate((el) => {
  const r = el.getBoundingClientRect();
  return {left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height};
});

async function assertFullscreen(page, selector, label) {
  const rect = await box(page, selector);
  const view = await page.evaluate(() => ({width: innerWidth, height: innerHeight}));
  assert.ok(Math.abs(rect.left) <= 1 && Math.abs(rect.top) <= 1, `${label}: começa no canto da janela (${JSON.stringify(rect)})`);
  assert.ok(Math.abs(rect.right - view.width) <= 1 && Math.abs(rect.bottom - view.height) <= 1, `${label}: ocupa a janela inteira (${JSON.stringify(rect)} em ${view.width}×${view.height})`);
}

async function saveAndClose(page) {
  await page.locator('#settings-save').click();
  await page.waitForFunction(() => !document.querySelector('#settings-dialog').open, undefined, {timeout: 15000});
  await page.waitForSelector('.pdf-panel', {timeout: 15000});
}

async function assertCourseFolderSearch(page, label) {
  const search = page.locator('#settings-search');
  const section = page.locator('#settings-sec-materias');
  await search.fill(label);
  assert.equal(await page.locator('#settings-search-empty').isHidden(), true, `a busca acha a coluna "${label}"`);
  assert.equal(await page.locator('#settings-tab-materias').isVisible(), true);
  assert.equal(await section.isVisible(), true);
  assert.equal(await section.locator('.cfg-course-head').getByText(label, {exact: true}).isVisible(), true);
  assert.equal(await section.locator('.cfg-course:visible').count(), await section.locator('.cfg-course').count());
  assert.equal(await section.locator('#cfg-add-course').isHidden(), true, 'o botão não casa com o rótulo da coluna');
  await search.fill('');
}

await withArtifacts('settings-fullscreen', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('settings-fullscreen');
  const course = seedCourse(runtime, 'A');
  fs.writeFileSync(path.join(course, 'Limites.pdf'), tinyPdf('Exercicio'));
  writeConfigJson(runtime, {
    runtimePath: runtime, vaultPath: runtime,
    courses: [{id: 'A', name: 'Cálculo', path: course}],
    desk: {title: 'Mesa de teste'},
  });
  /* userData temporário: a persistência normal (o override de runtime dos
     smokes comuns deliberadamente não grava configurações). */
  const entry = writeUserDataEntry(runtime);
  /* Produção esconde o Claude Code (#release OpenCode): a busca das
     Configurações precisa ser exercitada com esse controle oculto. */
  const env = deskEnv(runtime, {LEARNING_DESK_VISIBLE_ENGINES: 'opencode'});
  delete env.LEARNING_DESK_RUNTIME;
  ctx.app = await electron.launch({args: [entry], cwd: DESK, env});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await statusOnline(page);
  await freezeMotion(page);
  await page.waitForSelector('.pdf-panel canvas', {timeout: 30000});

  /* ---- 1. Configurações ocupam a janela inteira ---- */
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]');
  await layoutStable(page, '#settings-dialog');
  await assertFullscreen(page, '#settings-dialog', 'Configurações');
  assert.equal(await page.locator('#settings-search').isVisible(), true, 'a busca das Configurações está à vista');
  assert.equal(await page.locator('.settings-nav').isVisible(), true, 'a lateral está à vista');
  /* Revisão do 839f7227: a nota do idioma do tutor caía fora da grade, e
     Avisos repetia a dica do rodapé como frase da seção. */
  assert.equal(await page.locator('div.set-row .set-text #tutor-language-note').count(), 1, 'a nota do idioma do tutor fica na coluna do rótulo');
  /* Texto que não é necessário não entra (AGENTS.md, Interface): sem marca
     acima do título, sem frase de abertura e sem grupo que repete a seção. */
  assert.equal(await page.locator('#settings-dialog .settings-lead').count(), 0, 'nenhuma seção abre com frase');
  assert.equal(await page.locator('#settings-dialog .settings-brand').count(), 0, 'sem marca acima de "Configurações"');
  assert.equal(await page.locator('#settings-sec-mesa .set-group-label').count(), 0, 'Recursos da mesa sem os grupos "Mesa" e "Recursos"');
  /* Rodada 4, achado 12: a 1400px a coluna de 720px deixava o terço direito
     do painel vazio; em janela larga ela cresce até 940px. A 900px segue
     ocupando o painel sem estourar. */
  await page.locator('#settings-tab-mesa').click();
  await resizeWindow(ctx.app, page, 1400, 900);
  await layoutStable(page, '#settings-dialog');
  const secLarga = await box(page, '#settings-sec-mesa');
  assert.ok(secLarga.width >= 900, `1400px: a coluna do formulário alarga (${Math.round(secLarga.width)}px, esperado ≥900)`);
  await resizeWindow(ctx.app, page, 900, 650);
  await layoutStable(page, '#settings-dialog');
  const secEstreita = await box(page, '#settings-sec-mesa');
  assert.ok(secEstreita.width <= 612 && secEstreita.right <= 900, `900px: a coluna cabe no painel (${Math.round(secEstreita.width)}px)`);
  await resizeWindow(ctx.app, page, 1440, 900);

  /* ---- 1b. Rodapé e rótulo de grupo do r2 (2026-11-11) ---- */
  await page.locator('#settings-tab-avisos').click();
  const chrome=await page.evaluate(()=>{
   const cancel=document.querySelector('#settings-dialog .settings-actions button[value="cancel"]');
   const label=document.querySelector('#settings-sec-avisos .set-group > .set-group-label');
   const probe=document.createElement('i');
   probe.style.cssText='position:fixed;background:var(--code);color:var(--fg)';
   const muted=document.createElement('i');
   muted.style.cssText='position:fixed;color:var(--muted)';
   document.body.append(probe,muted);
   const code=getComputedStyle(probe).backgroundColor,fg=getComputedStyle(probe).color,mutedColor=getComputedStyle(muted).color;
   const cancelStyle=getComputedStyle(cancel),labelStyle=getComputedStyle(label);
   const facts={cancelBorder:cancelStyle.borderTopWidth,cancelBg:cancelStyle.backgroundColor,cancelColor:cancelStyle.color,
    code,fg,labelSize:labelStyle.fontSize,labelWeight:labelStyle.fontWeight,labelColor:labelStyle.color,mutedColor};
   probe.remove();muted.remove();
   return facts;
  });
  assert.equal(chrome.cancelBorder,'0px','o Cancelar não tem borda');
  assert.equal(chrome.cancelBg,chrome.code,'o Cancelar fica no fundo da camada');
  assert.equal(chrome.cancelColor,chrome.fg,'o Cancelar usa --fg');
  assert.equal(chrome.labelSize,'12px','o rótulo de grupo tem 12px');
  assert.equal(chrome.labelWeight,'600','o rótulo de grupo é semibold');
  assert.equal(chrome.labelColor,chrome.mutedColor,'o rótulo de grupo usa --muted (--text-2 do r2)');
  await page.locator('#settings-tab-materias').click();

  /* ---- 2. A busca filtra as linhas e a lateral ---- */
  await assertCourseFolderSearch(page, 'Pasta dos PDFs');
  await page.locator('#settings-search').fill('Título da janela');
  await page.waitForFunction(() => document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec === 'mesa');
  assert.equal(await page.locator('#settings-tab-materias').isHidden(), true, 'a busca esconde a seção sem resultado (Matérias)');
  assert.equal(await page.locator('#settings-tab-mesa').isVisible(), true, 'a seção com resultado fica na lateral');
  assert.equal(await page.locator('#cfg-title').isVisible(), true, 'a linha "Título da janela" fica à vista');
  assert.equal(await page.locator('#cfg-desk-calculator').isHidden(), true, 'as outras linhas da seção somem');
  await page.locator('#settings-search').fill('Título da janelax');
  assert.equal(await page.locator('#settings-search-empty').isVisible(), true, 'a busca sem resultado mostra o aviso');
  assert.equal(await page.locator('#settings-body > [data-sec]:visible').count(), 0, 'nenhuma seção aparece sem resultado');
  await page.locator('#settings-search').press('Backspace');
  assert.equal(await page.locator('#cfg-title').isVisible(), true, 'voltar ao termo anterior restaura a seção atual');
  assert.equal(await page.locator('#settings-search-empty').isHidden(), true, 'o aviso some quando a busca volta a casar');
  assert.equal(await page.locator('#settings-body > [data-sec]:visible').count(), 1, 'só a seção correspondente reaparece');
  await page.locator('#settings-search').fill('');
  await page.waitForFunction(() => document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec === 'mesa');
  assert.equal(await page.locator('#cfg-desk-calculator').isVisible(), true, 'limpar a busca devolve as linhas');
  await page.locator('#settings-search').press('Enter');
  assert.equal(await page.locator('#settings-dialog').evaluate((el) => el.open), true, 'Enter na busca não fecha nem salva');
  await page.locator('#settings-search').fill('Adicionar matéria');
  await page.waitForFunction(() => document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec === 'materias');
  assert.equal(await page.locator('#settings-search-empty').isHidden(), true, 'um botão à vista ("Adicionar matéria") é resultado da busca');
  assert.equal(await page.locator('#cfg-add-course').isVisible(), true, 'o botão "Adicionar matéria" fica à vista');
  const courseRows = page.locator('#cfg-courses .cfg-course');
  const courseCount = await courseRows.count();
  await page.locator('#cfg-add-course').click();
  assert.equal(await courseRows.count(), courseCount + 1, 'o botão acrescenta uma linha');
  const addedCourse = courseRows.last();
  assert.equal(await addedCourse.isVisible(), true, 'a linha nova fica à vista após adicionar pela busca');
  assert.equal(await addedCourse.locator('.cfg-name').evaluate((field) => field === document.activeElement), true, 'o foco vai para o nome da matéria nova');
  await addedCourse.locator('.cfg-remove').click();
  await page.locator('#settings-search').fill('Programas do tutor');
  await page.waitForFunction(() => document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec === 'pastas');
  assert.equal(await page.locator('#settings-search-empty').isHidden(), true, 'um título de grupo ("Programas do tutor") é resultado da busca');
  assert.equal(await page.locator('#cfg-free-models').isVisible(), true, 'o grupo "Programas do tutor" fica à vista');
  assert.equal(await page.locator('#cfg-vault').isHidden(), true, 'os outros grupos da seção somem');
  assert.equal(await page.locator('#settings-sec-pastas .set-group').first().isHidden(), true, 'o grupo Caminhos inteiro some');
  for (const [term, id, other] of [
    ['GeoGebra', '#cfg-desk-geogebraTab', '#cfg-desk-booksTab'],
    ['Livros', '#cfg-desk-booksTab', '#cfg-desk-geogebraTab'],
    ['Plano', '#cfg-desk-planTab', '#cfg-desk-geogebraTab'],
  ]) {
    await page.locator('#settings-search').fill(term);
    assert.equal(await page.locator('#settings-search-empty').isHidden(), true, `a busca acha o interruptor "${term}" em Abas`);
    await page.waitForFunction(() => document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec === 'abas');
    assert.equal(await page.locator(id).isVisible(), true, `o interruptor "${term}" fica à vista`);
    assert.equal(await page.locator(other).isHidden(), true, `os outros interruptores de Abas somem ao buscar "${term}"`);
  }
  await page.locator('#settings-search').fill('');
  await page.locator('#settings-tab-materias').click();
  await page.locator('#settings-search').fill('Claude Code');
  assert.equal(await page.locator('#settings-search-empty').isVisible(), true, 'termo sem campo correspondente não gera resultado na busca');
  assert.equal(await page.locator('#settings-tab-pastas').isHidden(), true, 'sem resultado, Pastas e programas não fica na lateral');
  assert.equal(await page.locator('#settings-body > [data-sec]:visible').count(), 0, 'sem resultado, nenhuma seção abre vazia');
  await page.locator('#settings-search').fill('Pasta do vault');
  await page.waitForFunction(() => document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec === 'pastas');
  assert.equal(await page.locator('#settings-search-empty').isHidden(), true, 'seção inativa continua casando pelos controles visíveis');
  assert.equal(await page.locator('#cfg-vault').isVisible(), true, 'a linha visível (Pasta do vault) aparece ao buscar de outra seção');
  assert.equal(await page.locator('#cfg-claude').count(), 0, 'o campo do executável do Claude não existe mais');
  await page.locator('#settings-search').fill('');
  await page.locator('#settings-tab-mesa').click();

  await page.locator('#settings-tab-avisos').click();
  const density = page.locator('div.set-row:has(> #density-mode)');
  const densityChrome = page.locator('#density-mode[role="radiogroup"]');
  assert.equal(await densityChrome.count(), 1, 'a faixa começa com o papel das Configurações');
  await page.locator('#ui-language [data-level="en"]').click();
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  assert.match(await density.textContent(), /Density/, 'o rótulo já foi traduzido');
  await reviewShot(density, SHOT_DIR, 'densidade-depois-de-trocar-idioma.png');
  assert.equal(await densityChrome.count(), 1, 'a tradução preserva a faixa Densidade');
  await assertCourseFolderSearch(page, 'PDF folder');
  const search = page.locator('#settings-search');
  const visibleTabs = page.locator('#settings-tabs button:visible');
  const focusedTab = () => page.evaluate(() => document.activeElement.id || document.activeElement.tagName);
  await search.fill('open');
  assert.deepEqual(await visibleTabs.allTextContents(), ['Summa features', 'Folders and programs']);
  await page.keyboard.press('Tab');
  assert.equal(await focusedTab(), 'settings-tab-mesa', 'Tab foca o primeiro resultado');
  for (const [key, section] of [
    ['ArrowDown', 'pastas'], ['ArrowDown', 'mesa'], ['ArrowUp', 'pastas'],
    ['ArrowLeft', 'mesa'], ['ArrowRight', 'pastas'], ['Home', 'mesa'], ['End', 'pastas'],
  ]) {
    await page.keyboard.press(key);
    assert.equal(await focusedTab(), `settings-tab-${section}`, `${key}: o foco vai para a seção visível`);
    assert.equal(await page.locator(`#settings-tab-${section}`).getAttribute('aria-current'), 'page');
  }
  await page.keyboard.press('Home');
  await page.keyboard.press('Tab');
  assert.equal(await focusedTab(), 'settings-tab-pastas', 'Tab foca o segundo resultado sem selecioná-lo');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focusedTab(), 'settings-tab-mesa', 'a seta parte da seção focada, não da seção selecionada');
  await search.fill('Summa features');
  assert.equal(await visibleTabs.count(), 1);
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focusedTab(), 'settings-tab-mesa', 'a seta mantém o foco no único resultado');
  for (const [term, id, other] of [
    ['Books', '#cfg-desk-booksTab', '#cfg-desk-planTab'],
    ['Plan', '#cfg-desk-planTab', '#cfg-desk-booksTab'],
  ]) {
    await search.fill(term);
    assert.equal(await page.locator('#settings-search-empty').isHidden(), true, `em inglês, a busca acha "${term}" em Tabs`);
    await page.waitForFunction(() => document.querySelector('#settings-tabs [aria-current="page"]')?.dataset.sec === 'abas');
    assert.equal(await page.locator(id).isVisible(), true, `em inglês, "${term}" fica à vista`);
    assert.equal(await page.locator(other).isHidden(), true, `em inglês, os outros interruptores somem ao buscar "${term}"`);
  }
  await search.fill('');
  await page.locator('#settings-tab-avisos').click();
  await page.locator('#ui-language [data-level="pt-BR"]').click();
  await page.waitForFunction(() => document.documentElement.lang === 'pt-BR');
  await page.locator('#settings-tab-mesa').click();

  /* ---- 3. O interruptor muda o mesmo checkbox que o Salvar lê ---- */
  const switchBox = await page.locator('#cfg-desk-calculator').evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {appearance: s.appearance, radius: s.borderRadius, width: r.width, height: r.height, checked: el.checked};
  });
  assert.equal(switchBox.appearance, 'none', 'o checkbox vira o interruptor do protótipo');
  assert.equal(switchBox.radius, '999px', 'interruptor em pílula (--r-round)');
  assert.deepEqual([Math.round(switchBox.width), Math.round(switchBox.height)], [40, 20], 'interruptor de 40×20');
  assert.equal(switchBox.checked, true, 'a calculadora começa ligada');
  await page.locator('#cfg-desk-calculator').click();
  assert.equal(await page.locator('#cfg-desk-calculator').isChecked(), false, 'o clique no interruptor desliga o mesmo checkbox');
  await saveAndClose(page);
  const saved = JSON.parse(fs.readFileSync(path.join(runtime, 'config.json'), 'utf8'));
  assert.equal(saved.desk.calculator, false, 'Salvar grava o mesmo desk.calculator de antes');
  assert.equal(await page.locator('#calculator').isHidden(), true, 'e a calculadora some da mesa');

  /* ---- 4. Escape com remoção pendente pergunta antes de fechar (#667) ---- */
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]');
  await page.locator('#cfg-courses .cfg-remove').click();
  await assertCourseFolderSearch(page, 'Pasta dos PDFs');
  await page.keyboard.press('Escape');
  await page.locator('#pi-dialog').waitFor({state: 'visible'});
  await page.locator('#pi-dialog #dialog-ok').click();
  await page.waitForFunction(() => !document.querySelector('#settings-dialog').open);

  /* ---- 5. O Guia também ocupa a janela inteira e o Escape o fecha ---- */
  await page.keyboard.press('ControlOrMeta+/');
  await page.waitForSelector('#help-dialog[open]');
  await layoutStable(page, '#help-dialog');
  await assertFullscreen(page, '#help-dialog', 'Guia');
  assert.equal(await page.locator('.guide-side').isVisible(), true, 'a lateral do Guia está à vista');
  assert.equal(await page.locator('#guide-search').isVisible(), true, 'a busca do Guia está à vista');
  assert.equal(await page.locator('#help-dialog .guide-sub').count(), 0, 'o Guia não tem subtítulo');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#help-dialog').open);

  /* ---- 6. Capturas claro/escuro, 1440×900 ---- */
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme);
    await page.keyboard.press('ControlOrMeta+,');
    await page.waitForSelector('#settings-dialog[open]');
    await page.locator('#settings-tab-avisos').click();
    await page.mouse.move(2, 2);
    await reviewShot(page, SHOT_DIR, `configuracoes-${theme === 'light' ? 'claro' : 'escuro'}.png`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#settings-dialog').open);
    await page.keyboard.press('ControlOrMeta+/');
    await page.waitForSelector('#help-dialog[open]');
    await page.mouse.move(2, 2);
    await reviewShot(page, SHOT_DIR, `guia-${theme === 'light' ? 'claro' : 'escuro'}.png`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#help-dialog').open);
  }
  await setTheme(page, 'light');
  assert.deepEqual(errors, []);
  console.log('PASS: Configurações e Guia em tela cheia, busca filtrando, interruptor no mesmo estado e Escape perguntando com pendência antes de fechar.');
  console.log('Screenshots:', SHOT_DIR);
});
