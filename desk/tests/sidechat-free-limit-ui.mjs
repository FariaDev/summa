/* O limite do grátis no chat lateral (#144): o aviso do lateral oferece a
   MESMA saída do tutor — sem conta, entrar ou usar chave; com a chave, trocar
   de modelo. O botão é do LATERAL: a troca vale para a sessão lateral e o
   modelo do tutor continua o mesmo. Nenhum modelo de verdade: o `serve` é o
   `fake-opencode.mjs` com `FAKE_OPENCODE_FAIL=free-limit` (o formato real, que
   só falha no grátis) e a chave é testada no console falso. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {withArtifacts,newRuntime,seedCourse,writeDeskJson,writeConfigJson,launchDesk,statusOnline,currentEngine,pickModel,selectedModelKey,modelRows,fakeEngineLauncher,resizeWindow,screenshotDirectory,reviewShot} from './helpers.mjs';
import {pollUntil} from './waits.mjs';
import {createFakeOpencode} from './fake-opencode.mjs';
import {trackTempDir} from './temp-dir.mjs';

const require = createRequire(import.meta.url);
const conversations = require('../src/agents/conversations.cjs');
const FAKE_OPENCODE_BIN = fakeEngineLauncher(path.resolve(import.meta.dirname, 'fake-opencode.mjs'));
const CIPHER = path.resolve(import.meta.dirname, 'fake-secret-cipher.cjs');
const KEY = 'sk-janela-teste-limite-lateral-11223344';
const FREE_MODEL = 'deepseek-v4.1-flash-free';
const PAID_MODEL = 'gpt-5.5';
const FREE_LINE = 'O modelo grátis não respondeu aqui. Entre numa conta ou use uma chave.';
const LOGGED_LINE = 'O modelo grátis não respondeu aqui. Escolha outro modelo para continuar.';
const ASK = 'Explique derivadas, por favor';
const NOTE = '#sidechat-free-limit-note';

const tempDir = (tag) => trackTempDir(fs.mkdtempSync(path.join(os.tmpdir(), `mesa-${tag}-`)));
const sidechatIdle = (page) => page.waitForFunction(async () => {
  const mod = await import('./src/sidechat/sidechat.mjs');
  const state = mod.sidechatState();
  return !state.busy && !state.sending;
}, undefined, {timeout: 30000});
const noteText = (page) => page.locator(NOTE).innerText().then((text) => text.replace(/\s+/g, ' ').trim());
const pickSettled = (page, id) => pollUntil(() => selectedModelKey(page), (value) => value && JSON.parse(value)[1] === id, {what: `o modelo ${id} escolhido`, timeout: 30000});

await withArtifacts('sidechat-free-limit', async (ctx) => {
  const fake = await createFakeOpencode({validKeys: [KEY]});
  const runtime = ctx.runtime = newRuntime('sidechat-free-limit');
  const folder = seedCourse(runtime, 'Calculo');
  writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: 'Calculo', name: 'Cálculo', path: folder}]});
  const first = conversations.createNativeConversation({runtime, courseId: 'Calculo', engine: 'opencode'});
  writeDeskJson(runtime, {courseId: 'Calculo', session: first, courseStates: {Calculo: {session: first, sessions: [{path: first}]}}});
  fs.chmodSync(FAKE_OPENCODE_BIN, 0o755);
  const clipboardFile = path.join(tempDir('clip'), 'clipboard.txt');
  fs.writeFileSync(clipboardFile, 'texto qualquer que não é chave');
  const app = ctx.app = await launchDesk({runtime, opencode: false, env: {
    LEARNING_DESK_OPENCODE: FAKE_OPENCODE_BIN, FAKE_OPENCODE_FAIL: 'free-limit',
    LEARNING_DESK_OPENCODE_BASE: fake.url, LEARNING_DESK_SECRET_CIPHER: CIPHER,
    LEARNING_DESK_FAKE_CLIPBOARD: clipboardFile,
  }});
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await statusOnline(page, {timeout: 60000});
  assert.equal(await currentEngine(page), 'opencode');
  await pollUntil(async () => (await modelRows(page)).length, (count) => count >= 3, {what: 'o catálogo do servidor no seletor', timeout: 30000});
  await pickModel(page, 'opencode', FREE_MODEL);
  await pickSettled(page, FREE_MODEL);

  /* 1. Sem conta: o aviso do lateral pede entrar ou usar chave e abre o mesmo
     diálogo do tutor. */
  await page.locator('#sidechat-toggle').click();
  await page.waitForFunction(() => {
    const sidechat = document.querySelector('#sidechat');
    return sidechat && !sidechat.hidden;
  });
  await page.locator('#sidechat-prompt').fill(ASK);
  await page.locator('#sidechat-send').click();
  await page.locator(`${NOTE}:not([hidden])`).waitFor({timeout: 30000});
  /* Revisão #714 item 3: repintar sem mudar o idioma não reescreve a frase
     (região viva reanunciaria); três repintas, nenhuma mutação na frase. */
  const mutacoes = await page.evaluate(async (noteSel) => {
    const el = document.querySelector(`${noteSel} .free-limit-text`);
    let count = 0;
    const obs = new MutationObserver((records) => { count += records.length; });
    obs.observe(el, {childList: true, characterData: true, subtree: true});
    const {LANGUAGE_EVENT} = await import('./src/ui-text.mjs');
    for (let i = 0; i < 3; i++) window.dispatchEvent(new Event(LANGUAGE_EVENT));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    obs.disconnect();
    return count;
  }, NOTE);
  assert.equal(mutacoes, 0, 'repintar sem mudar o idioma não reescreve a frase do aviso');
  assert.equal(await noteText(page), `${FREE_LINE} Entrar ou usar chave`);
  await page.locator(`${NOTE} .free-limit-action`).click();
  await page.waitForSelector('#free-models-dialog[open]', {timeout: 15000});

  /* 2. Guardar a chave pelo diálogo que já existe (console falso): testa só a
     lista, guarda e religa. */
  await page.locator('#free-models-open-site').click();
  await page.locator('#free-models-key').waitFor({state: 'visible', timeout: 15000});
  fs.writeFileSync(clipboardFile, `${KEY}\n`);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.locator('#free-models-clip').waitFor({state: 'visible', timeout: 15000});
  await page.locator('#free-models-clip-yes').click();
  await page.waitForSelector('#free-models-done:not(:empty)', {timeout: 30000});
  assert.ok(!(await page.content()).includes(KEY), 'a chave inteira nunca chega à página');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#free-models-dialog').open, undefined, {timeout: 15000});
  await statusOnline(page, {timeout: 60000});
  await sidechatIdle(page);

  /* 3. Com a chave, um lateral novo herda o grátis: o aviso do LATERAL oferece
     trocar de modelo, com a mesma frase do tutor. */
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('#sidechat-new').click();
  await page.waitForFunction(() => document.querySelector('#sidechat-prompt') && !document.querySelector('#sidechat-prompt').disabled, undefined, {timeout: 15000});
  await page.locator('#sidechat-prompt').fill(ASK);
  await page.locator('#sidechat-send').click();
  await page.locator(`${NOTE}:not([hidden])`).waitFor({timeout: 30000});
  await sidechatIdle(page);
  assert.equal(await noteText(page), `${LOGGED_LINE} Escolher outro modelo`);
  assert.equal(JSON.parse(await selectedModelKey(page))[1], FREE_MODEL, 'o tutor segue no grátis antes da troca');

  /* 4. A troca é do lateral: o seletor do aviso muda o modelo da sessão lateral
     e o indicador do tutor continua no grátis. O seletor é o chip do
     `model-picker` do chat (o mesmo do tutor dos Livros, #548/#616), nunca um
     `<select>` nativo no aviso (#615). A 900px (#623 item 1): o popover do
     lateral tem a largura do chat principal, sem truncar o nome longo. */
  const tamanhoOriginal = await page.evaluate(() => ({w: innerWidth, h: innerHeight}));
  await resizeWindow(app, page, 900, 700);
  await page.locator(`${NOTE} .free-limit-action`).click();
  assert.equal(await page.locator(`${NOTE} select`).count(), 0, 'sem select nativo no aviso do lateral');
  const chip = page.locator(`${NOTE} .sidechat-free-limit-modelo`);
  await chip.waitFor({state: 'visible', timeout: 5000});
  assert.equal((await chip.locator('.mi-text').textContent())?.trim(), 'DeepSeek V4.1 Flash Free', 'o chip mostra o modelo atual do lateral');
  /* #623 item 3: com modelo escolhido, a dica do chip é a do par (modelo ·
     nível), a mesma do chat — não só a do modelo. */
  assert.equal(await chip.getAttribute('data-tip'), await page.locator('#model-indicator').getAttribute('data-tip'),
    'a dica do chip do lateral é a do par, igual à do chat');
  const pop = page.locator('#sidechat-model-pop');
  await pop.waitFor({state: 'visible', timeout: 5000});
  /* #623 item 2: a região viva `role=status` é a frase do aviso; o popover
     (que muda a cada tecla da busca) mora fora dela. */
  const estrutura = await page.evaluate((noteSel) => {
    const note = document.querySelector(noteSel);
    const texto = note?.querySelector('.free-limit-text');
    const popEl = document.querySelector('#sidechat-model-pop');
    return {
      textoRole: texto?.getAttribute('role'),
      popNaFrase: !!texto?.contains(popEl),
      popNaRegiaoViva: !!note?.querySelector('[role="status"]')?.contains(popEl),
    };
  }, NOTE);
  assert.equal(estrutura.textoRole, 'status', 'a região viva guarda só a frase do aviso');
  assert.equal(estrutura.popNaFrase, false, 'o popover não está dentro da frase viva');
  assert.equal(estrutura.popNaRegiaoViva, false, 'o popover não está dentro de nenhuma região viva');
  /* #623 item 1: a 900px o popover não trunca (o chat principal usa 360px). */
  await reviewShot(page, screenshotDirectory('623-popover'), 'popover-lateral-900.png');
  const popBox = await pop.boundingBox();
  assert.ok(popBox && popBox.width >= 340, `popover do lateral a 900px: ${popBox?.width}px (esperado >= 340px)`);
  /* Revisão #714 item 2: com o popover aberto, mover o layout (janela a
     1100px) reposiciona o popover junto do chip — sem respiro perdido. */
  await resizeWindow(app, page, 1100, 700);
  const gapsDoChip = (noteSel) => {
    const popEl = document.querySelector('#sidechat-model-pop');
    const chipEl = document.querySelector(`${noteSel} .sidechat-free-limit-modelo`);
    if (!popEl || popEl.hidden || !chipEl) return null;
    const popRect = popEl.getBoundingClientRect();
    const chipRect = chipEl.getBoundingClientRect();
    return {
      gapBottom: (innerHeight - popRect.bottom) - (innerHeight - chipRect.top),
      gapRight: popRect.right - chipRect.right,
    };
  };
  await page.waitForFunction((noteSel) => {
    const popEl = document.querySelector('#sidechat-model-pop');
    const chipEl = document.querySelector(`${noteSel} .sidechat-free-limit-modelo`);
    if (!popEl || popEl.hidden || !chipEl) return false;
    const popRect = popEl.getBoundingClientRect();
    const chipRect = chipEl.getBoundingClientRect();
    return Math.abs((innerHeight - popRect.bottom) - (innerHeight - chipRect.top)) <= 10
      && Math.abs(popRect.right - chipRect.right) <= 2;
  }, NOTE, {timeout: 3000});
  const gaps = await page.evaluate(gapsDoChip, NOTE);
  assert.ok(gaps && Math.abs(gaps.gapBottom) <= 10, `popover aberto segue o chip na vertical: ${JSON.stringify(gaps)}`);
  assert.ok(gaps && Math.abs(gaps.gapRight) <= 2, `popover aberto segue o chip na horizontal: ${JSON.stringify(gaps)}`);
  await resizeWindow(app, page, tamanhoOriginal.w, tamanhoOriginal.h);
  assert.ok((await page.locator('#sidechat-model-list [role="option"][data-key]').count()) >= 3, 'a lista do seletor tem os modelos do catálogo');
  /* Reabrir o seletor limpa a busca, como no chat e no tutor dos Livros:
     digitar, Esc, reabrir pelo aviso volta ao campo vazio e à lista cheia. */
  const busca = page.locator('#sidechat-model-search');
  await busca.fill('gpt');
  assert.equal(await page.locator(`#sidechat-model-list [data-key='${JSON.stringify(['opencode', FREE_MODEL])}']`).count(), 0, 'a busca filtra a lista');
  await page.keyboard.press('Escape');
  await pop.waitFor({state: 'hidden', timeout: 5000});
  await page.locator(`${NOTE} .free-limit-action`).click();
  await pop.waitFor({state: 'visible', timeout: 5000});
  assert.equal(await busca.inputValue(), '', 'reabrir limpa o campo de busca');
  assert.ok((await page.locator('#sidechat-model-list [role="option"][data-key]').count()) >= 3, 'reabrir mostra a lista completa');
  await page.locator(`#sidechat-model-list [data-key='${JSON.stringify(['opencode', PAID_MODEL])}']`).click();
  await page.waitForFunction((selector) => document.querySelector(selector)?.hidden === true, NOTE, {timeout: 15000});
  const sideModel = await page.evaluate(async () => {
    const mod = await import('./src/sidechat/sidechat.mjs');
    return mod.sidechatState().model;
  });
  assert.equal(sideModel, `opencode/${PAID_MODEL}`, 'o modelo do lateral mudou');
  assert.equal(JSON.parse(await selectedModelKey(page))[1], FREE_MODEL, 'o modelo do tutor não muda');

  /* 5. O mesmo lateral responde no modelo pago, sem repetir o aviso. */
  await page.locator('#sidechat-prompt').fill('Depois do modelo pago');
  await page.locator('#sidechat-send').click();
  await page.waitForFunction(() => document.querySelector('#sidechat-messages')?.textContent.includes('Resposta do OpenCode falso'), undefined, {timeout: 60000});
  assert.equal(await page.locator(NOTE).isHidden(), true, 'sem aviso de limite na resposta paga');

  /* 6. Corrida da troca (#623 item 4): uma instância própria com api falsa
     controlável. Trocar de sessão durante o `await` não pode gravar o
     modelo na sessão nova nem fechar o aviso dela. */
  await page.evaluate(async () => {
    const mod = await import('./src/sidechat/sidechat-free-limit.mjs');
    document.querySelector('#sidechat-free-limit-note')?.remove();
    const root = document.createElement('div');
    root.id = 'corrida-623';
    /* Perto do pé, como o aviso real (acima do composer): o popover abre
       para cima a partir do chip e precisa caber na janela. */
    root.style.cssText = 'position:fixed;left:400px;bottom:120px;width:300px';
    document.body.append(root);
    const state = {id: 'sessao-1', model: 'opencode/gpt-5.5', engine: 'opencode'};
    let falhar = false, resolver = null, assentou = false;
    const apiFalsa = {
      sidechatSetModel: ({model}) => falhar
        ? Promise.reject(new Error('falha simulada 623'))
        : new Promise((resolve) => { resolver = () => { assentou = true; resolve({model: `${model.provider}/${model.id}`}); }; }),
    };
    const livre = mod.createSidechatFreeLimit({state, api: () => apiFalsa, root: () => root});
    window.__c623 = {state, livre, root, setFalhar: (v) => { falhar = v; }, release: () => resolver?.(), pendente: () => resolver !== null, assentou: () => assentou};
    await livre.paint();
  });
  /* Os cliques são de verdade (Playwright): o popover fecha no foco, e o
     clique sintético do `evaluate` não exercita o caminho do usuário. */
  /* A lista centra a linha escolhida com rolagem e as linhas fora da vista
     ficam sem caixa (`content-visibility`): o alvo é a linha vizinha da
     selecionada, já visível — outro modelo qualquer serve para a corrida. */
  const escolher623 = async () => {
    const id = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#sidechat-model-pop [data-key]')];
      const at = rows.findIndex((row) => row.dataset.key === '["opencode","gpt-5.5"]');
      const row = rows[at + 1] || rows[at - 1] || rows[0];
      row?.scrollIntoView({block: 'center'});
      return row ? JSON.parse(row.dataset.key)[1] : '';
    });
    await page.waitForFunction((mid) => {
      const row = document.querySelector(`#sidechat-model-pop [data-key='["opencode","${mid}"]']`);
      return !!row && row.getBoundingClientRect().height > 0;
    }, id, {timeout: 3000});
    await page.locator(`#sidechat-model-pop [data-key='["opencode","${id}"]']`).first().click({force: true});
    return id;
  };
  await page.locator('#corrida-623 .free-limit-action').click();
  await page.locator('#sidechat-model-pop:not([hidden])').waitFor({timeout: 5000});
  const escolhida623 = await escolher623();
  await page.waitForFunction(() => window.__c623.pendente(), undefined, {timeout: 3000});
  assert.equal(await page.evaluate(() => window.__c623.pendente()), true, `a troca está em voo (a api falsa foi chamada): ${JSON.stringify(await page.evaluate(() => ({
    popDisabled: document.querySelector('#sidechat-model-pop')?.dataset.disabled,
    listaDisabled: document.querySelector('#sidechat-model-list')?.getAttribute('aria-disabled'),
    selecionada: document.querySelector('#sidechat-model-pop [aria-selected="true"]')?.dataset.key,
  })))}`);
  await page.evaluate(() => { window.__c623.state.id = 'sessao-2'; window.__c623.release(); });
  await page.waitForFunction(() => window.__c623.assentou(), undefined, {timeout: 3000});
  const modeloNaNovaSessao = await page.evaluate(() => window.__c623.state.model);
  assert.equal(modeloNaNovaSessao, 'opencode/gpt-5.5', 'a troca que resolve após a sessão mudar não grava na nova (#623 item 4)');
  /* Erro na troca (#623 item 7): aviso, modelo intacto e seletor reabilitado.
     O `paint` de novo mostra o aviso se o sucesso da corrida o escondeu. */
  await page.evaluate(() => window.__c623.setFalhar(true));
  await page.evaluate(async () => { await window.__c623.livre.paint(); });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#sidechat-model-pop')?.hidden !== false, undefined, {timeout: 3000});
  await page.locator('#corrida-623 .free-limit-action').click();
  await page.locator('#sidechat-model-pop:not([hidden])').waitFor({timeout: 5000});
  await page.evaluate((mid) => {
    document.querySelector(`#sidechat-model-pop [data-key='["opencode","${mid}"]']`)?.scrollIntoView({block: 'center'});
  }, escolhida623);
  await page.waitForFunction((mid) => {
    const row = document.querySelector(`#sidechat-model-pop [data-key='["opencode","${mid}"]']`);
    return !!row && row.getBoundingClientRect().height > 0;
  }, escolhida623, {timeout: 3000});
  await page.locator(`#sidechat-model-pop [data-key='["opencode","${escolhida623}"]']`).first().click({force: true});
  await page.waitForFunction(() => document.querySelector('#toast')?.textContent?.includes('falha simulada 623') ?? false, undefined, {timeout: 3000});
  const erro623 = await page.evaluate(() => ({
    modelo: window.__c623.state.model,
    toast: document.querySelector('#toast')?.textContent?.includes('falha simulada 623') ?? false,
    buscaTravada: document.querySelector('#sidechat-model-search')?.disabled ?? null,
  }));
  assert.equal(erro623.modelo, 'opencode/gpt-5.5', 'o erro não troca o modelo do lateral (#623 item 7)');
  assert.equal(erro623.toast, true, 'o erro da troca aparece no toast (#623 item 7)');
  assert.equal(erro623.buscaTravada, false, 'o seletor volta a funcionar depois do erro (#623 item 7)');
  await page.evaluate(() => { window.__c623.root.remove(); delete window.__c623; });
  assert.deepEqual(errors, [], 'sem erro de página');
  await fake.close();
});
console.log('ok sidechat-free-limit-ui');
