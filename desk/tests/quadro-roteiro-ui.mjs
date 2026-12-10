import assert from 'node:assert/strict';
import {launchDesk, withArtifacts, enterFree, resizeWindow, screenshotDirectory, reviewShot, settleActivityFrame} from './helpers.mjs';
import {tempDir} from './temp-dir.mjs';
import {roteiros, specRoteiro} from './fixtures/quadro-roteiros.mjs';
import {jsonSize, MAX_STATE_BYTES} from '../src/activity-messages.mjs';
import store from '../activity-store.cjs';

const out = screenshotDirectory('quadro-roteiro');
const specs = roteiros.map(specRoteiro);
const pares = specRoteiro({
  titulo: 'Entradas vinculadas', arquivo: 'pares.roteiro.js', linguagem: 'JavaScript',
  codigo: ['return inicio === fim;'],
  entradas: {inicio: {valor: '1', rotulo: 'Início'}, fim: {valor: '1', rotulo: 'Fim'}},
  roteiro(k, {inicio, fim}) {
    if (inicio !== fim) throw new Error('Os valores devem ser iguais.');
    const par = [inicio, fim];
    k.linha(1, `Par: ${inicio}, ${fim}.`, {par, percurso: [inicio]});
    k.linha(1, 'Fim.', {par, percurso: [inicio, fim], novo: []});
  },
});
const volume = specRoteiro({
  titulo: 'Volume de entradas', arquivo: 'volume.roteiro.js', linguagem: 'JavaScript',
  codigo: ['registrar(v);'],
  entradas: Object.fromEntries(Array.from({length: 11}, (_, i) => [`v${i}`, {valor: '', rotulo: `Entrada ${i}`}])),
  roteiro(k) {
    for (let i = 0; i < 11; i++) k.linha(1, `Passo ${i + 1}`);
  },
});
await withArtifacts('quadro-roteiro-ui', async ctx => {
  ctx.runtime = tempDir('mesa-quadro-roteiro');
  ctx.app = await launchDesk({runtime: ctx.runtime});
  const page = await ctx.app.firstWindow();
  await resizeWindow(ctx.app, page, 1440, 900, {content: true});
  await enterFree(page);
  await page.evaluate(async () => { await (await import('./src/state.mjs')).connect(); });
  await page.locator('#prompt').fill('Exemplos de algoritmos');
  await page.locator('#send').click();
  await page.waitForFunction(async () => !!(await window.desk.activityScope()).conversationId);
  const {conversationId} = await page.evaluate(() => window.desk.activityScope());
  const activities = store.createActivityStore({runtime: ctx.runtime});
  const cardFor = spec => page.locator('.activity-card').filter({hasText: spec.title});
  async function abrir(spec) {
    const toolCallId = `fixture-${spec.peca.arquivo}`;
    await activities.publish({conversationId, spec, toolCallId});
    await page.evaluate(id => {
      const slot = document.createElement('div');
      slot.className = 'activity-slot';
      slot.dataset.activityCall = id;
      slot.dataset.status = 'completed';
      document.getElementById('messages').append(slot);
    }, toolCallId);
    const card = cardFor(spec);
    /* #338: com o foco no quadro, o Escape anterior sai da tela cheia por
       mensagem (activity-page-script.cjs); clicar antes dela chegar acertava o
       lugar de antes do layout mudar e o cartão ficava fechado. */
    await page.waitForFunction(() => !document.querySelector('.activity-card.activity-fullscreen'));
    await card.locator('[data-act="open"]').click();
    await card.locator('.activity-iframe').waitFor();
    await card.locator('.activity-stage').hover();
    await card.locator('[data-act="expand"]').click();
    const frame = await (await card.locator('.activity-iframe').elementHandle()).contentFrame();
    await frame.locator('.qr-head h1').filter({hasText: spec.title}).waitFor();
    await settleActivityFrame(page, frame);
    return frame;
  }

  const busca = await abrir(specs[0]), slider = busca.getByRole('slider');
  await busca.locator('.est-cel').first().evaluate(node => { window.primeiraCelula = node; });
  await slider.press('ArrowRight');
  await slider.press('ArrowRight');
  assert.equal(await slider.getAttribute('aria-valuenow'), '3');
  assert.equal(await slider.getAttribute('aria-valuemax'), '12');
  assert.equal(await busca.locator('.est-cel').first().evaluate(node => node === window.primeiraCelula), true);
  assert.equal(await busca.locator('.est-ptr-t').count(), 3);
  await slider.evaluate(node => node.blur());
  await reviewShot(page, out, 'busca-binaria.png');
  await busca.locator('[data-r="play"]').click();
  await busca.waitForFunction(() => Number(document.querySelector('[role="slider"]').getAttribute('aria-valuenow')) > 3);
  await busca.locator('[data-r="play"]').click();
  await slider.press('End');
  assert.equal(await slider.getAttribute('aria-valuenow'), '12');
  const alvo = busca.getByRole('textbox', {name: 'alvo'});
  await alvo.fill('16');
  await alvo.press('Enter');
  assert.equal(await slider.getAttribute('aria-valuenow'), '1');
  /* #629: nos extremos o pino não passa por baixo do botão → (passo 1) nem
     do contador "1 / 12" (último passo) — o alvo da seta fica livre. */
  const respiro = async (rotulo, lado) => {
    const caixas = await busca.evaluate(() => {
      const r = sel => document.querySelector(sel).getBoundingClientRect();
      return {pino: r('.qr-pino'), seta: r('[data-r="next"]'), leitura: r('.qr-read')};
    });
    /* Respiro de verdade, não só disjoint: o pino no extremo guarda ≥4px do
       vizinho (sem margem eram ~2px e o trilho colava no botão, #629). */
    const folga = lado === 'esquerda' ? caixas.pino.left - caixas.seta.right : caixas.leitura.left - caixas.pino.right;
    assert.ok(folga >= 4, `${rotulo}: pino respira ${folga.toFixed(1)}px do vizinho (${JSON.stringify(caixas)})`);
    return caixas;
  };
  await respiro('passo 1', 'esquerda');
  /* Depois do Enter no alvo a gravação é outra (alvo 16: 4 passos) — o End
     vale para o máximo vivo, não para os 12 da gravação inicial. */
  const maxVivo = await slider.getAttribute('aria-valuemax');
  await slider.press('End');
  await busca.waitForFunction(max => document.querySelector('[role="slider"]').getAttribute('aria-valuenow') === max, maxVivo);
  await respiro('último passo', 'direita');
  await slider.press('Home');
  await busca.waitForFunction(() => document.querySelector('[role="slider"]').getAttribute('aria-valuenow') === '1');
  const {width: scrubWidth, height: scrubHeight} = await slider.boundingBox();
  await slider.click({position: {x: scrubWidth / (Number(await slider.getAttribute('aria-valuemax')) - 1), y: scrubHeight / 2}});
  assert.equal(await slider.getAttribute('aria-valuenow'), '2', 'sair da entrada já aplicada não deve desfazer o clique no scrub');
  console.log('quadro-roteiro-ui: PASS — clicar no scrub após Enter preserva o passo escolhido.');
  await slider.press('End');
  const saved = Number(await slider.getAttribute('aria-valuenow')) - 1;
  await busca.waitForFunction(step => window.mesa.getState()?.passo === step && window.mesa.getState().entradas.alvo === '16', saved);
  await page.keyboard.press('Escape');

  const tree = await abrir(specs[1]), timeline = tree.getByRole('slider');
  const original = await tree.locator('.est-no').first().evaluate(node => node.style.transform);
  await timeline.press('ArrowRight');
  await timeline.press('ArrowRight');
  assert.equal(await timeline.getAttribute('aria-valuemax'), '29');
  assert.equal(await tree.locator('.qr-marco').count(), 7);
  /* Rodada 3 (achado 11): o progresso anda no acento sobre o trilho restante
     dos marcos e o pino é um botão redondo de 18px. Antes o pino media 8x14 e
     o trilho era cinza sem preenchimento — o aluno não descobria o controle. */
  const pinoBox = await tree.locator('.qr-pino').boundingBox();
  assert.ok(pinoBox.width >= 16 && pinoBox.height >= 16, `pino deve ser um botão visível (recebi ${pinoBox.width}x${pinoBox.height})`);
  const tons = await timeline.evaluate(node => ({
    pino: getComputedStyle(node.querySelector('.qr-pino')).backgroundColor,
    marco: getComputedStyle(node.querySelector('.qr-marco')).backgroundColor,
    preenchido: getComputedStyle(node, '::before').backgroundColor,
    larguraPreenchida: parseFloat(getComputedStyle(node, '::before').width),
    larguraTrilho: node.getBoundingClientRect().width,
  }));
  assert.notEqual(tons.pino, tons.marco, 'pino e trilho restante têm tons diferentes');
  assert.equal(tons.preenchido, tons.pino, 'o progresso anda no mesmo acento do pino');
  /* Passo 3 de 29: o preenchimento cobre (3-1)/(29-1) do trilho. */
  assert.ok(Math.abs(tons.larguraPreenchida - tons.larguraTrilho * 2 / 28) <= 2,
    `preenchimento deve acompanhar o passo (recebi ${tons.larguraPreenchida}px de ${tons.larguraTrilho}px)`);
  assert.equal(await tree.locator('.est-no').count(), 2);
  assert.equal(await tree.locator('.est-no').first().evaluate(node => node.style.transform), original);
  assert.equal(await tree.locator('.est-no.novo').count(), 1);
  assert.equal(await tree.locator('.qr-chamada').count(), 2);
  const valores = tree.getByRole('textbox', {name: 'valores'});
  const width = await valores.evaluate(input => {
    const style = getComputedStyle(input);
    const canvas = document.createElement('canvas').getContext('2d');
    canvas.font = `${style.fontSize} ${style.fontFamily}`;
    const available = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return {available, needed: canvas.measureText(input.value).width};
  });
  assert.ok(width.available >= width.needed - 1, 'valores deve caber sem rolagem no campo');
  await timeline.evaluate(node => node.blur());
  await reviewShot(page, out, 'arvore-busca.png');

  await timeline.press('End');
  for (let i = 0; i < 3; i++) await timeline.press('ArrowLeft');
  assert.equal(await timeline.getAttribute('aria-valuenow'), '26');
  assert.equal(await tree.locator('.est-no').count(), 7);
  assert.equal(await tree.locator('.est-no-t').filter({hasText: /^45$/}).count(), 1);
  assert.equal(await tree.locator('.est-no').first().evaluate(node => node.style.transform), original);
  await timeline.evaluate(node => node.blur());
  await reviewShot(page, out, 'arvore-busca-passo-26.png');

  await timeline.press('Home');
  await timeline.press('ArrowRight');
  await timeline.press('ArrowRight');
  const valoresGravados = await valores.inputValue();
  const inputWidth = () => valores.evaluate(input => input.getBoundingClientRect().width);
  const defaultWidth = await inputWidth();
  await valores.fill('');
  const emptyWidth = await inputWidth();
  assert.ok(emptyWidth > 0 && emptyWidth < defaultWidth);
  await valores.fill('50 '.repeat(150));
  assert.ok(await inputWidth() > defaultWidth);
  assert.ok(await valores.evaluate(input => input.getBoundingClientRect().right <= input.closest('.qr-entradas').getBoundingClientRect().right));
  assert.ok(await tree.locator('.qr-entradas').evaluate(row => row.getBoundingClientRect().width <= row.closest('.qr-col').querySelector('.qr-stage').getBoundingClientRect().width));
  await valores.fill('inválido');
  await valores.press('Enter');
  assert.match(await tree.locator('[data-r="nota"]').innerText(), /inválida|invalid input/i);
  assert.equal(await timeline.getAttribute('aria-valuenow'), '3');
  assert.equal(await tree.locator('.est-no').count(), 2);
  await timeline.press('ArrowRight');
  assert.equal(await timeline.getAttribute('aria-valuenow'), '4');
  assert.equal(await valores.inputValue(), valoresGravados, 'após rejeição o campo deve mostrar a entrada da gravação mantida');
  console.log('quadro-roteiro-ui: PASS — após entrada rejeitada, avançar mantém o valor da gravação exibido.');
  await page.keyboard.press('Escape');

  const linked = await abrir(pares);
  const inicio = linked.getByRole('textbox', {name: 'Início'}), fim = linked.getByRole('textbox', {name: 'Fim'});
  const nota = linked.locator('[data-r="nota"]');
  await inicio.fill('2');
  await fim.fill('2');
  await fim.press('Enter');
  assert.equal(await nota.innerText(), 'Par: 2, 2.', 'Enter deve aplicar as duas entradas juntas');
  console.log('quadro-roteiro-ui: PASS — Enter aplica as duas entradas vinculadas juntas.');

  const passos = linked.getByRole('slider');
  await passos.press('End');
  assert.deepEqual(await linked.locator('.qr-var b').allTextContents(), ['2,2', '2,2', '']);
  assert.deepEqual(await linked.locator('.qr-var.mudou span').allTextContents(), ['percurso'], 'só o array cujo texto mudou deve ser destacado');
  console.log('quadro-roteiro-ui: PASS — arrays são destacados somente quando seu texto muda.');
  await fim.press('Enter');
  assert.equal(await passos.getAttribute('aria-valuenow'), '2');
  await inicio.fill('3');
  await fim.fill('4');
  await fim.press('Enter');
  assert.match(await nota.innerText(), /Os valores devem ser iguais/);
  assert.deepEqual([await inicio.inputValue(), await fim.inputValue()], ['2', '2']);
  assert.equal(await passos.getAttribute('aria-valuenow'), '2');
  await page.keyboard.press('Escape');

  const large = await abrir(volume), largeTimeline = large.getByRole('slider');
  const campos = large.getByRole('textbox');
  const valoresNoTeto = Object.fromEntries(Object.keys(volume.peca.entradas).map((name, i) => [name, i < 10 ? '漢'.repeat(500) : '']));
  const faltam = MAX_STATE_BYTES - jsonSize({passo: 10, entradas: valoresNoTeto});
  valoresNoTeto.v10 = '漢'.repeat(Math.floor(faltam / 3)) + 'x'.repeat(faltam % 3);
  assert.equal(jsonSize({passo: 10, entradas: valoresNoTeto}), MAX_STATE_BYTES);
  for (const [i, value] of Object.values(valoresNoTeto).entries()) await campos.nth(i).fill(value);
  await campos.nth(10).press('Enter');
  await largeTimeline.press('End');
  const estadoNoTeto = await large.evaluate(() => window.mesa.getState());
  assert.equal(estadoNoTeto?.passo, 10);
  assert.equal(jsonSize(estadoNoTeto), MAX_STATE_BYTES);

  const ultimoCampo = campos.nth(10);
  await ultimoCampo.fill(valoresNoTeto.v10 + 'x');
  await ultimoCampo.press('Enter');
  const limite = new RegExp(`${MAX_STATE_BYTES + 1}.*${MAX_STATE_BYTES}`);
  assert.match(await large.locator('[data-r="nota"]').innerText(), limite, 'o estado do último passo deve caber no limite de bytes');
  assert.equal(await ultimoCampo.inputValue(), valoresNoTeto.v10);
  assert.equal(await largeTimeline.getAttribute('aria-valuenow'), '11');
  console.log('quadro-roteiro-ui: PASS — estado no limite é salvo; um byte a mais rejeita e restaura a entrada.');
});
console.log('quadro-roteiro-ui: PASS — dois roteiros na sandbox, identidade do SVG, transporte, entrada editada e erro preservam a gravação anterior.');
