import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {launchDesk, withArtifacts, enterFree, resizeWindow, seedCourse, writeConfigJson, writeDeskJson, screenshotDirectory, reviewShot} from './helpers.mjs';
import {tempDir} from './temp-dir.mjs';
import {roteiros, specRoteiro} from './fixtures/quadro-roteiros.mjs';
import {pollUntil} from './waits.mjs';

const [search] = roteiros.map(specRoteiro).map(({peca, alternativeMarkdown}) => ({...peca, alternativeMarkdown}));
const noisyPiece = {
  ...search,
  titulo: 'Vetor longo com avisos',
  roteiro: 'k => { const v = k.vetor("a", [1,2,3,4,5,6,7,8,9,10,11,12]); k.linha(1, "   "); k.linha(2, "x".repeat(115)); v.marcar(0, "achado"); k.linha(3, "Fim."); }',
};
const blockedLine = {...search, roteiro: 'k => { k.linha(99, "fora"); }'};
const blockedNonDet = {...search, roteiro: 'k => { globalThis.verPecaRun = (globalThis.verPecaRun || 0) + 1; k.linha(1, String(globalThis.verPecaRun)); }'};
const out = screenshotDirectory('ver-peca');

await withArtifacts('ver-peca-ui', async ctx => {
  ctx.runtime = tempDir('mesa-ver-peca');
  const course = seedCourse(ctx.runtime, 'Algoritmos');
  writeConfigJson(ctx.runtime, {runtimePath: ctx.runtime, vaultPath: ctx.runtime, courses: [{id: 'Algoritmos', name: 'Algoritmos', path: course}]});
  writeDeskJson(ctx.runtime, {courseId: 'Algoritmos'});

  const calls = [
    {name: 'criar_peca', id: 'vp-create', input: search},
    {name: 'ver_peca', id: 'vp-clean', input: {pecaId: '$last', entradas: {alvo: '40'}}},
    {name: 'ver_peca', id: 'vp-warn', input: {peca: noisyPiece}},
    {name: 'criar_peca', id: 'vp-block-line', input: blockedLine},
    {name: 'criar_peca', id: 'vp-block-nd', input: blockedNonDet},
  ];
  const log = path.join(ctx.runtime, 'ver-peca-calls.log');
  const readLog = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));

  ctx.app = await launchDesk({runtime: ctx.runtime, env: {
    FAKE_OPENCODE_MCP_CALLS: JSON.stringify(calls),
    FAKE_OPENCODE_MCP_LOG: log,
    FAKE_OPENCODE_MCP_AFTER: 'Inspeção concluída.',
  }});
  const page = await ctx.app.firstWindow();
  await resizeWindow(ctx.app, page, 1440, 900, {content: true});
  await page.locator('#course-tabs button[data-id="mesa-free"]').click();
  await enterFree(page);

  async function ask(text) {
    await page.waitForFunction(() => !document.querySelector('#send').disabled);
    await page.locator('#prompt').fill(text);
    await page.locator('#send').click();
  }

  // 1. Publica a peça normal
  await ask('Crie a peça de busca binária.');
  await page.getByRole('tab', {name: search.titulo}).waitFor();

  // 2. ver_peca na peça publicada com entradas diferentes ("E se alvo = 40?")
  await ask('E se o alvo for 40?');
  await pollUntil(() => readLog().length, n => n >= 2, {timeoutMs: 15000, label: 'ver_peca com entradas diferentes'});
  const cleanEntry = readLog()[1];
  const cleanImg = cleanEntry.images?.[0];
  const cleanTxt = cleanEntry.result;
  assert.ok(cleanImg && cleanImg.mimeType === 'image/png' && Buffer.from(cleanImg.data, 'base64').subarray(0, 4).toString('hex') === '89504e47', 'ver_peca deve devolver PNG válido');
  assert.match(cleanTxt, /Sem avisos\./);
  fs.writeFileSync(path.join(out, 'ver-peca-sheet-clean.png'), Buffer.from(cleanImg.data, 'base64'));
  // A peça do aluno no Quadro mantém a entrada padrão (não foi alterada pelo "E se…")
  const player = page.locator('#quadro-piece').frameLocator('iframe');
  assert.equal(await player.getByRole('textbox', {name: 'alvo'}).inputValue(), search.entradas.alvo.valor);

  // 3. ver_peca em peça com avisos: devolve avisos + PNG e aparece recolhida com alerta em --danger-text no chat
  await ask('Inspecione a peça com vetor longo e notas fora do limite.');
  await pollUntil(() => readLog().length, n => n >= 3, {timeoutMs: 15000, label: 'ver_peca com avisos'});
  const warnEntry = readLog()[2];
  const warnImg = warnEntry.images?.[0];
  const warnTxt = warnEntry.result;
  assert.ok(warnImg && Buffer.from(warnImg.data, 'base64').subarray(0, 4).toString('hex') === '89504e47');
  assert.match(warnTxt, /Avisos \(\d+\):/);
  assert.match(warnTxt, /vetor com 12 células; o quadro lê bem até 11/);
  assert.match(warnTxt, /nota com 115 caracteres; o limite é 110/);
  assert.match(warnTxt, /passo sem nota/);
  fs.writeFileSync(path.join(out, 'ver-peca-sheet-warn.png'), Buffer.from(warnImg.data, 'base64'));

  // Verifica no chat: recolhida (data-expanded="false") com ícone de alerta na cor computada de --danger-text
  const workWarn = page.locator('.work[data-warning="true"]').last();
  await workWarn.waitFor({timeout: 10000});
  assert.equal(await workWarn.getAttribute('data-expanded'), 'false', 'ver_peca deve aparecer recolhida no chat');
  const colors = await workWarn.evaluate(el => {
    const danger = getComputedStyle(document.documentElement).getPropertyValue('--danger-text').trim();
    const probe = document.createElement('span');
    probe.style.color = `var(--danger-text)`;
    document.body.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    const mark = el.querySelector('.work-mark');
    const step = el.querySelector('.work-step[data-warning="true"]');
    return {
      danger,
      expected,
      markColor: mark ? getComputedStyle(mark).color : '',
      markIcon: mark?.dataset.slotIcon || '',
      stepIcon: step?.querySelector('.step-icon')?.dataset.slotIcon || '',
    };
  });
  assert.equal(colors.markIcon, 'alert');
  assert.equal(colors.stepIcon, 'alert');
  assert.equal(colors.markColor, colors.expected, 'ícone de alerta deve usar --danger-text');
  await reviewShot(page, out, 'ver-peca-chat-collapsed.png');

  // Expande para capturar evidência do detalhe dos avisos também
  await workWarn.locator('.work-head').click();
  await workWarn.locator('.work-step[data-warning="true"] .step-toggle').click();
  await reviewShot(page, out, 'ver-peca-chat-expanded.png');

  // 4. criar_peca bloqueia publicação com aviso bloqueante (linha fora e não-determinismo)
  await ask('Tente publicar peça com linha fora do código.');
  await pollUntil(() => readLog().length, n => n >= 4, {timeoutMs: 15000, label: 'criar_peca linha fora'});
  assert.match(readLog()[3].result, /linha|1\.\./);

  await ask('Tente publicar peça não determinística.');
  await pollUntil(() => readLog().length, n => n >= 5, {timeoutMs: 15000, label: 'criar_peca não determinística'});
  assert.match(readLog()[4].result, /bloqueante|diferentes/);

  // Só a primeira peça válida foi publicada
  assert.equal(await page.locator('#quadro-tabs [role="tab"]').count(), 1);
  console.log('ver-peca-ui: PASS — ver_peca (PNG, avisos, entradas, alerta --danger-text recolhido) e bloqueio na criar_peca.');
});
