import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {launchDesk, withArtifacts, enterFree, resizeWindow, seedCourse, writeConfigJson, writeDeskJson, screenshotDirectory, reviewShot} from './helpers.mjs';
import {tempDir} from './temp-dir.mjs';
import {roteiros, specRoteiro} from './fixtures/quadro-roteiros.mjs';
import {pollUntil} from './waits.mjs';

const [search, tree] = roteiros.map(specRoteiro).map(({peca, alternativeMarkdown}) => ({...peca, alternativeMarkdown}));
const revised = {...search, titulo: 'Busca binária revisada', pecaId: '$last'};
const invalid = {...search, roteiro: 'k => { k.linha(401, "fora"); }'};
const unstable = {...search, roteiro: 'k => { globalThis.testRun = (globalThis.testRun || 0) + 1; k.linha(1, String(globalThis.testRun)); }'};
const bigint = {...search, titulo: 'Contagem exata', roteiro: fs.readFileSync(new URL('./fixtures/bigint.roteiro.txt', import.meta.url), 'utf8').trim()};
const out = screenshotDirectory('criar-peca');

await withArtifacts('criar-peca-ui', async ctx => {
  ctx.runtime = tempDir('mesa-criar-peca');
  const course = seedCourse(ctx.runtime, 'Algoritmos');
  writeConfigJson(ctx.runtime, {runtimePath: ctx.runtime, vaultPath: ctx.runtime, courses: [{id: 'Algoritmos', name: 'Algoritmos', path: course}]});
  writeDeskJson(ctx.runtime, {courseId: 'Algoritmos'});
  const calls = [search, revised, invalid, unstable, bigint, tree].map((input, i) => ({name: 'criar_peca', id: `piece-test-${i}`, input}));
  const log = path.join(ctx.runtime, 'piece-calls.log');
  const results = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line).result);
  ctx.app = await launchDesk({runtime: ctx.runtime, env: {
    FAKE_OPENCODE_MCP_CALLS: JSON.stringify(calls), FAKE_OPENCODE_MCP_LOG: log,
    FAKE_OPENCODE_MCP_AFTER: 'Experimente mudar a entrada e acompanhar o que acontece a cada passo.',
  }});
  const page = await ctx.app.firstWindow();
  await resizeWindow(ctx.app, page, 1440, 900, {content: true});
  await page.locator('#course-tabs button[data-id="mesa-free"]').click();
  await enterFree(page);
  assert.equal(await page.locator('#quadro-tabs').isVisible(), false);

  async function ask(text) {
    await page.waitForFunction(() => !document.querySelector('#send').disabled);
    await page.locator('#prompt').fill(text);
    await page.locator('#send').click();
  }
  const panel = page.locator('#quadro-piece');
  const player = panel.frameLocator('iframe');
  const timeline = player.getByRole('slider');
  await ask('Mostre os passos da busca binária.');
  await page.getByRole('tab', {name: search.titulo}).waitFor();
  await player.getByRole('heading', {name: search.titulo}).waitFor();
  assert.equal(await page.getByRole('tab', {name: search.titulo}).getAttribute('aria-selected'), 'true');
  await reviewShot(page, out, 'livre.png');
  await page.locator('#sidechat-toggle').click();
  await page.locator('#support-slot #sidechat-prompt').waitFor({state: 'visible', timeout: 5000});
  assert.equal(await panel.isVisible(), true);
  await page.locator('#sidechat-close').click();
  console.log('criar-peca-ui: PASS — chat lateral permanece acessível com a peça aberta.');

  const alvo = player.getByRole('textbox', {name: 'alvo'});
  await alvo.fill('16');
  await alvo.press('Enter');
  await timeline.press('ArrowRight');
  await timeline.press('ArrowRight');
  await timeline.evaluate(node => node.blur());
  await page.waitForFunction(async () => {
    const {items} = await window.desk.activityList();
    if (!items[0]) return false;
    const {state} = await window.desk.activityStateGet(items[0]);
    return state?.values?.passo === 2 && state.values.entradas.alvo === '16';
  });
  await ask('Revise a peça mantendo meu exemplo.');
  await player.getByRole('heading', {name: revised.titulo}).waitFor();
  await player.locator('[data-r="read"]').getByText(/3\s*\//).waitFor();
  assert.equal(await player.getByRole('textbox', {name: 'alvo'}).inputValue(), '16');
  assert.equal(await page.locator('#quadro-tabs [role="tab"]').count(), 1);
  await reviewShot(page, out, 'revisao.png');

  for (const [i, [prompt, expected]] of [
    ['Tente publicar uma linha fora do código.', /401/],
    ['Tente publicar um roteiro instável.', /duas gravações com as mesmas entradas ficaram diferentes/],
  ].entries()) {
    await ask(prompt);
    const replies = await pollUntil(results, values => values.length === i + 3, {what: prompt});
    assert.match(replies[i + 2], expected);
    assert.equal((await page.evaluate(() => window.desk.activityList())).items.length, 2);
  }

  await ask('Publique uma contagem inteira exata.');
  const bigintReplies = await pollUntil(results, values => values.length === 5, {what: 'validar BigInt'});
  assert.match(bigintReplies[4], /Peça “Contagem exata” mostrada/);
  await player.getByText('9007199254740993', {exact: true}).waitFor();
  console.log('criar-peca-ui: PASS — publica e exibe uma variável BigInt sem perda.');

  await page.locator('#course-tabs button[data-id="Algoritmos"]').click();
  await page.waitForSelector('#free-bar[hidden]', {state: 'attached'});
  await ask('Mostre como inserir em uma árvore de busca.');
  const card = page.locator('#messages .activity-card').filter({hasText: tree.titulo});
  const open = card.getByRole('button', {name: 'Abrir no quadro'});
  await open.waitFor();
  assert.equal(await card.locator('iframe').count(), 0);
  await reviewShot(page, out, 'materia.png');
  /* Tocável no próprio chat (#228): "Abrir no quadro" leva à Livre, coberto em quadro-abrir-ui.mjs. */
  await card.locator('[data-act="open"]').click();
  await card.frameLocator('iframe').getByRole('heading', {name: tree.titulo}).waitFor();
  assert.equal(await card.evaluate(node => node.classList.contains('activity-fullscreen')), true);
  console.log('criar-peca-ui: PASS — abre na Livre, revisa com estado, recusa roteiros inválidos e abre pelo cartão na matéria.');

  await card.locator('.activity-expand').click();
  await page.locator('#course-tabs button[data-id="mesa-free"]').click();
  await enterFree(page);
  await page.getByRole('tab', {name: revised.titulo}).click();
  await player.getByRole('heading', {name: revised.titulo}).waitFor();
  const selectedId = await page.getByRole('tab', {name: revised.titulo}).getAttribute('data-piece-tab');
  await pollUntil(() => {
    const state = JSON.parse(fs.readFileSync(path.join(ctx.runtime, 'desk.json'), 'utf8'));
    return state.quadro?.[`free:${state.free.activeId}`]?.open;
  }, id => id === selectedId, {what: 'gravar aba ativa do Quadro'});
  await ctx.app.close();
  ctx.app = await launchDesk({runtime: ctx.runtime});
  const reopened = await ctx.app.firstWindow();
  await enterFree(reopened);
  assert.equal(await reopened.getByRole('tab', {name: revised.titulo}).getAttribute('aria-selected'), 'true');
  await reopened.locator('#quadro-piece').frameLocator('iframe').getByRole('heading', {name: revised.titulo}).waitFor();
  console.log('criar-peca-ui: PASS — reabre a peça selecionada após reiniciar, não a última publicada.');
});
