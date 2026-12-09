/* QoL da Mesa — UI isolada (Playwright + fake Pi + runtime temporário).

   Cobre:
   1. Esc com o turno aberto: fecha menu, fecha a busca do PDF e só cancela o
      tutor quando NENHUMA camada dismissível está aberta;
   2. paleta ⌘K: abre, filtra sem acento, setas/Enter/Esc, foco restaurado,
      item disabled com o turno aberto e troca de matéria disponível;
   3. layouts pessoais: embutidos aplicam só view (chat/calculadora/apoio) e o
      guardar/renomear/excluir funciona pelos handlers reais do processo principal.

   NUNCA roda o app real: helpers.mjs aponta LEARNING_DESK_RUNTIME para um
   runtime temporário. Uso: node tests/qol-actions-ui.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {launchDesk, newRuntime, seedCourse, writeDeskJson, writeConfigJson, tinyPdf, statusOnline, currentSession, openStudyContext,pageWindow, reviewShot, screenshotDirectory, resizeWindow} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

const failOnPageErrors = [];
const shots = screenshotDirectory('paleta-rolagem');
let app = null;
let page = null;

async function step(name, fn) {
  try {
    await fn();
    console.log(`  ok   ${name}`);
  } catch (error) {
    console.log(`  FAIL ${name}\n       ${String(error?.message || error).slice(0, 400)}`);
    throw error;
  }
}

const valueOf = (prop) => page.evaluate((name) => getComputedStyle(document.documentElement).getPropertyValue(name), prop);

async function openHeldTurn(text = 'responda devagar') {
  await page.locator('#prompt').fill(text);
  await page.locator('#send').click();
  await page.waitForFunction(() => document.querySelector('#send').disabled, undefined, {timeout: 10000});
  await page.waitForFunction(() => !document.querySelector('#stop').hidden, undefined, {timeout: 10000});
}

async function waitIdle() {
  await page.waitForFunction(() => document.querySelector('#stop').hidden && !document.querySelector('#send').disabled, undefined, {timeout: 15000});
}

async function closeAnyDialog() {
  await page.evaluate(() => {
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  });
}

const runtime = newRuntime('qol-actions');
const courseA = seedCourse(runtime, 'A');
const courseB = seedCourse(runtime, 'B');
fs.writeFileSync(path.join(courseA, 'Limites.pdf'), tinyPdf('Exercise'));
fs.writeFileSync(path.join(courseA, 'Formulario.pdf'), tinyPdf('Support'));
writeDeskJson(runtime, {courseId: 'A',layoutPresets:{version:1,presets:[{id:'p-synthetic',name:'Pessoal do boot',layout:{
 chatWidth:400,calcHeight:240,pdfSplit:.5,chatCollapsed:false,calculatorCollapsed:false,referenceVisible:false,minimized:[false,false]
}}]}});
writeConfigJson(runtime, {
  vaultPath: runtime,
  courses: [
    {id: 'A', name: 'Matéria A', path: courseA},
    {id: 'B', name: 'Matéria B', path: courseB},
  ],
});

try {
  app = await launchDesk({runtime, env: {FAKE_OPENCODE_QUEUE_LOG: path.join(runtime, 'queue.jsonl'), FAKE_OPENCODE_QUEUE_HOLD_MS: '30000'}});
  page = await app.firstWindow();
  page.on('pageerror', (error) => failOnPageErrors.push(String(error?.message || error)));
  await page.waitForSelector('.pdf-panel', {timeout: 30000});
  await statusOnline(page);
  /* #578: na janela padrão o segundo leitor recolhe sozinho; os passos
     seguintes pressupõem os dois leitores à vista. */
  await resizeWindow(app, page, 1440, 900, {content: true});

  await step('layout pessoal aparece na paleta após boot sem abrir Configurações', async()=>{
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForSelector('#command-palette:not([hidden])');
    await page.locator('.palette-input').fill('Pessoal do boot');
    await page.waitForFunction(()=>[...document.querySelectorAll('#command-palette .palette-item .label')].some(el=>el.textContent.includes('Pessoal do boot')));
    await page.keyboard.press('Escape');
  });

  await step('Esc fecha o painel do contexto sem abortar o turno', async()=>{
    await openHeldTurn('segure para referências');
    await openStudyContext(page);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.querySelector('#context-dock').hidden);
    await page.waitForTimeout(250);// espera fixa: "nada acontece em 0,25 s" — Esc no painel de contexto não cancela o turno
    assert.equal(await page.locator('#stop').isHidden(),false);
    assert.equal(await page.locator('#send').isDisabled(),true);
    /* Sem camada aberta, este Esc é o que cancela o turno. */
    await page.keyboard.press('Escape');
    await waitIdle();
  });

  await step('override antigo de ⌘K vence o default novo da paleta, sem ser apagado', async () => {
    await page.evaluate(() => localStorage.setItem('mesa.keys', JSON.stringify({v: 1, overrides: {'pdf-find': 'Mod+k'}})));
    await page.reload();
    await page.waitForSelector('.pdf-panel', {timeout: 30000});
    await statusOnline(page);
    const keys = await page.evaluate(() => ({
      palette: window.mesaKeys.effective('command-palette'),
      find: window.mesaKeys.effective('pdf-find'),
      stored: JSON.parse(localStorage.getItem('mesa.keys') || '{}').overrides,
    }));
    assert.equal(keys.find, 'Mod+k', 'o override antigo continua gravado');
    assert.equal(keys.stored['pdf-find'], 'Mod+k');
    assert.notEqual(keys.palette, 'Mod+k', 'a paleta não rouba o combo em uso (fica sem atalho)');
    /* Com o foco na conversa a busca é a da conversa (#122, 56a431e5); aqui o
       que importa é o combo antigo vencer a paleta, então o foco sai do chat. */
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForFunction(() => {
      const form = document.querySelector('.pdf-panel .pdf-find');
      return form && !form.hidden && document.activeElement === form.querySelector('input');
    }, undefined, {timeout: 5000});
    assert.equal(await page.evaluate(() => !!document.querySelector('#command-palette:not([hidden])')), false, '⌘K abre a busca, não a paleta');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('.pdf-panel .pdf-find').hidden);
    await page.evaluate(() => localStorage.removeItem('mesa.keys'));
    await page.reload();
    await page.waitForSelector('.pdf-panel', {timeout: 30000});
    await statusOnline(page);
    const restored = await page.evaluate(() => window.mesaKeys.effective('command-palette'));
    assert.equal(String(restored).toLowerCase(), 'mod+k', 'sem override, a paleta volta ao default');
  });

  await step('Esc com o turno aberto fecha o menu e não cancela o tutor', async () => {
    await openHeldTurn('segure o turno');
    await page.locator('#settings-menu .nav-trigger').click();
    await page.waitForFunction(() => document.querySelector('#settings-menu')?.classList.contains('open'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#settings-menu')?.classList.contains('open'));
    await page.waitForTimeout(250);// espera fixa: "nada acontece em 0,25 s" — Esc no menu não cancela o turno
    assert.equal(await page.locator('#stop').isHidden(), false, 'o turno segue aberto');
    assert.equal(await page.locator('#send').isDisabled(), true, 'o composer segue no turno');
    await page.keyboard.press('Escape'); // nada aberto: agora cancela
    await waitIdle();
  });

  await step('Esc com o turno aberto fecha a busca do PDF e não cancela o tutor', async () => {
    await openHeldTurn('segure de novo');
    await page.locator('.pdf-panel .find-toggle').first().click();
    await page.waitForFunction(() => !document.querySelector('.pdf-panel .pdf-find').hidden);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('.pdf-panel .pdf-find').hidden);
    await page.waitForTimeout(250);// espera fixa: "nada acontece em 0,25 s" — Esc na busca não cancela o turno
    assert.equal(await page.locator('#stop').isHidden(), false, 'o turno segue aberto depois do find');
    await page.keyboard.press('Escape');
    await waitIdle();
  });

  await step('Esc fecha a busca do PDF sem foco e sem envio, sem cancelar o tutor', async () => {
    await openHeldTurn('segure enquanto busco no PDF');
    const panel = page.locator('.pdf-panel').first();
    const find = panel.locator('.pdf-find');
    const input = find.locator('input');
    await panel.locator('.find-toggle').click();
    await input.fill('Exercise');
    await panel.locator('.pdf-viewport .pdf-page').first().click();
    assert.equal(await input.evaluate(el => el === document.activeElement), false);
    await page.keyboard.press('Escape');
    await find.waitFor({state: 'hidden', timeout: 3000});
    assert.equal(await page.locator('#stop').isHidden(), false, 'o turno segue aberto depois do find');
    await page.keyboard.press('Escape');
    await waitIdle();
  });

  /* Regressão do CI Windows (run 48245321149): o passo acima falhou uma vez
     com o turno já fechado. O Parar acorda o prompt na hora (service.cjs
     acorda antes de cancelar no motor), então o `agent_settled` do turno
     cancelado pode atravessar o host e chegar DEPOIS do `agent_start` do
     turno seguinte — e derrubava o busy dele. O fecho atrasado, pelo canal
     real (`pi-event`), não pode recolher o turno novo. */
  await step('agent_settled atrasado do turno anterior não derruba o turno novo', async () => {
    const turnOf = () => page.evaluate(async () => {
      const {turnState} = await import('./src/chat/chat-turn-state.mjs');
      return {runId: turnState.turnRunId, closed: turnState.turnClosed};
    });
    await openHeldTurn('turno que vai ser cancelado');
    const runA = (await pollUntil(turnOf, v => !v.closed && !!v.runId, {timeout: 30000, what: 'o agent_start do turno cancelado'})).runId;
    await page.keyboard.press('Escape');
    await waitIdle();
    await openHeldTurn('turno novo segurado');
    await pollUntil(turnOf, v => !v.closed && !!v.runId && v.runId !== runA, {timeout: 30000, what: 'o agent_start do turno novo'});
    await app.evaluate((_, {win, payload}) => { win.webContents.send('pi-event', payload); }, {win: await pageWindow(app, page), payload: {type: 'agent_settled', runId: runA, conversationId: await currentSession(page), cancelled: true}});
    await page.waitForTimeout(300);// espera fixa: "nada acontece em 0,3 s" — o fecho atrasado não derruba o turno novo
    assert.equal(await page.locator('#stop').isHidden(), false, 'o turno novo segue aberto depois do settled atrasado');
    assert.equal((await turnOf()).closed, false, 'o turno novo não foi recolhido pelo fecho atrasado');
    await page.keyboard.press('Escape');
    await waitIdle();
  });

  await step('Esc fecha a busca visível antes da busca no leitor recolhido', async () => {
    const reference = page.locator('#reference-toggle');
    const referenceWasOpen = await reference.getAttribute('aria-pressed') === 'true';
    const toggleReference = async () => {
      await page.locator('#study-menu .nav-trigger').click();
      await reference.click();
    };
    if (!referenceWasOpen) await toggleReference();
    const [first, second] = [0, 1].map(index => page.locator('.pdf-panel').nth(index));
    const firstFind = first.locator('.pdf-find');
    const secondFind = second.locator('.pdf-find');
    await first.locator('.find-toggle').click();
    await firstFind.locator('input').fill('Exercise');
    await first.locator('.more').click();
    await first.locator('.pdf-more-pop .collapse').click();
    await firstFind.waitFor({state: 'hidden'});
    assert.equal(await firstFind.evaluate(el => el.hidden), false, 'a busca recolhida segue aberta');

    await second.locator('.find-toggle').click();
    await secondFind.locator('input').fill('Support');
    await secondFind.locator('input').press('Enter');
    await second.locator('.pdf-hl').first().waitFor();
    await page.locator('#prompt').click();
    assert.equal(await secondFind.evaluate(el => el.contains(document.activeElement)), false);
    await page.keyboard.press('Escape');
    await secondFind.waitFor({state: 'hidden', timeout: 3000});
    assert.equal(await second.locator('.pdf-hl').count(), 0, 'limpa o resultado da busca visível');

    await first.locator('.pdf-restore').click();
    await firstFind.waitFor({state: 'visible'});
    await second.locator('.find-toggle').click();
    await second.locator('.pdf-viewport .pdf-page').first().click();
    assert.equal(await second.evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Escape');
    await secondFind.waitFor({state: 'hidden', timeout: 3000});
    assert.equal(await firstFind.isVisible(), true, 'preserva a busca no leitor sem foco');
    await firstFind.locator('input').press('Escape');
    await firstFind.waitFor({state: 'hidden'});
    if (!referenceWasOpen) await toggleReference();
  });

  await step('Ctrl+F abre a busca no leitor visível com foco, ou em outro leitor visível', async () => {
    const reference = page.locator('#reference-toggle');
    const referenceWasOpen = await reference.getAttribute('aria-pressed') === 'true';
    const toggleReference = async () => {
      await page.locator('#study-menu .nav-trigger').click();
      await reference.click();
    };
    if (!referenceWasOpen) await toggleReference();
    const [first, second] = [0, 1].map(index => page.locator('.pdf-panel').nth(index));
    const firstFind = first.locator('.pdf-find');
    const secondFind = second.locator('.pdf-find');

    await first.locator('.more').click();
    await first.locator('.pdf-more-pop .collapse').click();
    await first.locator('.pdf-restore').waitFor({state: 'visible'});

    const focusHeaderCourse = () => page.locator('header.tabs-compact #course-menu .nav-trigger, header:not(.tabs-compact) #course-tabs button.active').first().focus();
    await focusHeaderCourse();
    await page.keyboard.press('ControlOrMeta+f');
    await secondFind.waitFor({state: 'visible', timeout: 3000});
    assert.equal(await secondFind.locator('input').evaluate(el => el === document.activeElement), true, 'foca o campo de busca do leitor visível');
    assert.equal(await firstFind.evaluate(el => el.hidden), true, 'não abre busca no leitor recolhido');
    await page.keyboard.press('Escape');
    await secondFind.waitFor({state: 'hidden', timeout: 3000});

    await first.locator('.pdf-restore').focus();
    await page.keyboard.press('ControlOrMeta+f');
    await secondFind.waitFor({state: 'visible', timeout: 3000});
    assert.equal(await firstFind.evaluate(el => el.hidden), true, 'foco na faixa recolhida não abre busca no leitor recolhido');
    await page.keyboard.press('Escape');
    await secondFind.waitFor({state: 'hidden', timeout: 3000});

    await first.locator('.pdf-restore').click();
    await first.locator('.pdf-viewport .pdf-page').first().waitFor({state: 'visible'});
    await second.locator('.pdf-viewport .pdf-page').first().click();
    await page.keyboard.press('ControlOrMeta+f');
    await secondFind.waitFor({state: 'visible', timeout: 3000});
    assert.equal(await secondFind.locator('input').evaluate(el => el === document.activeElement), true, 'prefere o leitor visível com foco');
    assert.equal(await firstFind.evaluate(el => el.hidden), true, 'mantém fechada a busca do outro leitor');
    await page.keyboard.press('Escape');
    await secondFind.waitFor({state: 'hidden', timeout: 3000});

    await first.locator('.more').click();
    await first.locator('.pdf-more-pop .collapse').click();
    await first.locator('.pdf-restore').waitFor({state: 'visible'});
    await second.locator('.more').click();
    await second.locator('.pdf-more-pop .collapse').click();
    await second.locator('.pdf-restore').waitFor({state: 'visible'});
    await focusHeaderCourse();
    await page.keyboard.press('ControlOrMeta+f');
    await page.waitForTimeout(150); // espera fixa: "nada abre em 0,15 s" — Ctrl+F sem leitor visível não abre busca
    assert.equal(await firstFind.evaluate(el => el.hidden), true, 'sem leitor visível, primeiro leitor não abre busca');
    assert.equal(await secondFind.evaluate(el => el.hidden), true, 'sem leitor visível, segundo leitor não abre busca');

    await first.locator('.pdf-restore').click();
    await second.locator('.pdf-restore').click();
    if (!referenceWasOpen) await toggleReference();
  });

  await step('paleta abre no ⌘K, aceita filtro sem acento e restaura o foco', async () => {
    assert.equal(await page.evaluate(() => typeof window.mesaPalette?.open), 'function');
    await page.locator('#prompt').click();
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForFunction(() => {
      const palette = document.querySelector('#command-palette');
      return palette && !palette.hidden;
    });
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('palette-input')), true, 'o campo recebe o foco');
    const paletteList = page.locator('#command-palette-list');
    await paletteList.hover();
    await page.mouse.wheel(0, 700);
    await page.waitForFunction(() => document.querySelector('#command-palette-list').scrollTop > 0);
    await page.locator('.palette-input').fill('a');
    await reviewShot(page.locator('#command-palette .palette'), shots, 'paleta-nova-busca.png');
    assert.equal(await paletteList.evaluate(list => list.scrollTop), 0, 'a nova busca começa no topo da paleta');
    await page.locator('.palette-input').fill('anotacoes');
    await page.waitForFunction(() => [...document.querySelectorAll('#command-palette .palette-item .label')].some((el) => el.textContent.includes('Anotações')));
    assert.ok(await page.locator('#command-palette .palette-item mark').count() > 0, 'o trecho casado fica marcado');
    const notesLabel = page.locator('#command-palette .palette-item .label').filter({hasText: /^Anotações$/});
    assert.deepEqual(await notesLabel.locator('mark').allTextContents(), ['Anotações']);
    await page.locator('.palette-input').evaluate(input=>input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,isComposing:true})));
    assert.equal(await page.locator('#command-palette').isVisible(),true,'Enter de composição não executa a ação');
    assert.equal(await page.locator('#study-notes-dialog[open]').count(),0,'nenhum diálogo da ação abre durante composição');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#command-palette').hidden);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'prompt', 'o foco volta para quem abriu');
  });

  await step('paleta executa ação com Enter e abre as Configurações', async () => {
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForFunction(() => !document.querySelector('#command-palette').hidden);
    await page.locator('.palette-input').fill('configuracoes');
    await page.waitForFunction(() => {
      const items = [...document.querySelectorAll('#command-palette .palette-item')];
      return items.some((el) => el.classList.contains('active') && el.textContent.includes('Configurações'));
    });
    await page.keyboard.press('Enter');
    await page.waitForSelector('#settings-dialog[open]', {timeout: 5000});
    await closeAnyDialog();
  });

  await step('paleta com o turno aberto: item disabled não executa e Esc fecha a paleta', async () => {
    await openHeldTurn('segure para a paleta');
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForFunction(() => !document.querySelector('#command-palette').hidden);
    await page.locator('.palette-input').fill('conferir');
    await page.waitForFunction(() => {
      const item = [...document.querySelectorAll('#command-palette .palette-item')].find((el) => el.textContent.includes('Conferir'));
      return !!item && item.classList.contains('disabled');
    });
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => !document.querySelector('#command-palette').hidden), true, 'item disabled não fecha/executa');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#command-palette').hidden);
    await page.waitForTimeout(200);// espera fixa: "nada acontece em 0,2 s" — fechar a paleta não cancela o turno
    assert.equal(await page.locator('#stop').isHidden(), false, 'fechar a paleta não cancela o turno');
    await page.keyboard.press('Escape');
    await waitIdle();
  });

  await step('paleta troca para a matéria disponível com Enter', async () => {
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForFunction(() => !document.querySelector('#command-palette').hidden);
    await page.locator('.palette-input').fill('materia b');
    await page.waitForFunction(() => [...document.querySelectorAll('#command-palette .palette-item .label')].some((el) => el.textContent.includes('Matéria B')));
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#course-tabs button.active')?.dataset.id === 'B', undefined, {timeout: 20000});
  });

  await step('layouts: embutido Exercícios aplica só view (chat, calculadora e apoio)', async () => {
    await page.keyboard.press('ControlOrMeta+,');
    await page.waitForSelector('#settings-dialog[open]', {timeout: 10000});
    await page.locator('#settings-tab-leitores').click();
    await page.locator('#layout-presets-open').click();
    await page.waitForSelector('#layout-presets-dialog[open]');
    await page.selectOption('#layout-preset-select', 'mesa-exercicios');
    await page.locator('#layout-preset-apply').click();
    await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--chat').trim() === '360px');
    assert.equal((await valueOf('--chat')).trim(), '360px');
    assert.equal((await valueOf('--calc')).trim(), '420px');
    assert.equal(await page.locator('#reference-toggle').getAttribute('aria-pressed'), 'true', 'o Formulário fica visível');
    assert.equal(await page.locator('#calc-toggle').getAttribute('aria-expanded'), 'true');
  });

  await step('layouts: Leitura esconde o Formulário sem trocar de conversa', async () => {
    const sessionBefore = await currentSession(page);
    await page.selectOption('#layout-preset-select', 'mesa-leitura');
    await page.locator('#layout-preset-apply').click();
    await page.waitForFunction(() => document.querySelector('#reference-toggle').getAttribute('aria-pressed') === 'false');
    assert.equal((await valueOf('--chat')).trim(), '420px');
    assert.equal(await currentSession(page), sessionBefore, 'a sessão não muda');
  });

  await step('layouts: guardar/renomear/excluir no backend disponível', async () => {
    /* Falhar se o processo principal não responder: sem backend em memória. */
    const usingReal = await page.evaluate(async () => {
      try {
        if (typeof window.desk.layoutPresetsGet !== 'function' || typeof window.desk.layoutPresetsSave !== 'function') return false;
        await window.desk.layoutPresetsGet();
        return true;
      } catch {
        return false;
      }
    });
    assert.equal(usingReal, true, 'layouts usam os handlers reais do Electron');
    await page.locator('#layout-presets-close').click();
    await page.waitForFunction(() => !document.querySelector('#layout-presets-dialog').open);
    await page.evaluate(() => window.mesaLayoutPresets.refresh());
    await page.locator('#layout-presets-open').click();
    await page.waitForSelector('#layout-presets-dialog[open]');
    await page.locator('#layout-preset-name').fill('Revisão QoL');
    await page.locator('#layout-preset-save').click();
    await page.waitForFunction(() => [...document.querySelectorAll('#layout-preset-select option')].some((option) => option.textContent.includes('Revisão QoL')));
    await page.selectOption('#layout-preset-select', 'mesa-leitura');
    await page.evaluate(() => {
      const select = document.querySelector('#layout-preset-select');
      select.value = [...select.options].find((option) => option.textContent.includes('Revisão QoL')).value;
      select.dispatchEvent(new Event('change'));
    });
    const presetShots = screenshotDirectory('layout-preset-nome');
    await reviewShot(page.locator('#layout-presets-dialog'), presetShots, 'layout-pessoal-selecionado.png');
    assert.equal(await page.locator('#layout-preset-name').inputValue(), 'Revisão QoL',
      'ao selecionar um layout pessoal, o nome não fica no layout anterior');
    await page.locator('#layout-preset-name').fill('Revisão 2');
    await page.locator('#layout-preset-rename').click();
    await page.waitForFunction(() => [...document.querySelectorAll('#layout-preset-select option')].some((option) => option.textContent.includes('Revisão 2')));
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#layout-preset-delete').click();
    await page.waitForFunction(() => ![...document.querySelectorAll('#layout-preset-select option')].some((option) => option.textContent.includes('Revisão 2')));
    await page.locator('#layout-presets-close').click();
    await page.waitForFunction(() => !document.querySelector('#layout-presets-dialog').open);
    await page.locator('#settings-dialog button[value="cancel"]').last().click();
    await page.waitForFunction(() => !document.querySelector('#settings-dialog').open);
  });

  await step('desk-layout-ready reaplica só a view depois de recompor os leitores', async () => {
    const sessionBefore = await currentSession(page);
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('desk-layout-ready', {detail: {layout: {
        chatWidth: 333,
        calcHeight: 333,
        pdfSplit: 0.3,
        chatCollapsed: false,
        calculatorCollapsed: true,
        minimized: [true, false],
      }}}));
    });
    await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--chat').trim() === '333px');
    assert.equal((await valueOf('--calc')).trim(), '333px');
    assert.equal(await page.locator('#calc-toggle').getAttribute('aria-expanded'), 'false', 'a calculadora recolhe');
    await page.waitForFunction(() => document.querySelector('.pdf-panel')?.classList.contains('minimized'));
    assert.equal(await currentSession(page), sessionBefore, 'o reapply da view não troca a sessão');
  });

  await step('menu nativo abre paleta sobre GeoGebra e restaura a vista ao fechar', async () => {
    await page.locator('#course-tabs button[data-id="geogebra"]').click();
    await page.waitForFunction(()=>document.querySelector('#references').classList.contains('ggb'));
    async function nativeVisible(expected){
      for(let attempt=0;attempt<50;attempt++){
        const visible=await (await pageWindow(app,page)).evaluate(win=>{
          return win.contentView.children.find(view=>view.webContents&&view.webContents!==win.webContents)?.getVisible();
        });
        if(visible===expected)return;
        await page.waitForTimeout(50);// espera fixa: intervalo do polling da vista nativa
      }
      throw Error(`Vista nativa não ficou visible=${expected}`);
    }
    await nativeVisible(true);
    await app.evaluate(({Menu},win)=>{
      win.contentView.children.find(view=>view.webContents&&view.webContents!==win.webContents).webContents.focus();
      Menu.getApplicationMenu().getMenuItemById('command-palette').click();
    },await pageWindow(app,page));
    await page.waitForSelector('#command-palette:not([hidden])');await nativeVisible(false);
    await page.locator('.palette-input').fill('configurações');
    await page.keyboard.press('Enter');await page.waitForSelector('#settings-dialog[open]');await nativeVisible(false);
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);await nativeVisible(true);
  });

  await step('sem erros de página', async () => {
    assert.deepEqual(failOnPageErrors, []);
  });

  console.log('PASS: qol-actions (esc, paleta e layouts)');
} finally {
  try {
    await app?.close();
  } catch {}
  try {
    fs.rmSync(runtime, {recursive: true, force: true});
  } catch {}
}
