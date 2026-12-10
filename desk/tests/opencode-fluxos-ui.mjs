// Passada de ponta a ponta com o OpenCode falso (#522, 1.5.4): os três elos
// que a cobertura existente partia em dois testes e nunca juntava —
//   1. o tutor da matéria gera o quiz (`mesa_quiz` pelo MCP do fake), o aluno
//      responde, vê a explicação e conclui: UMA mensagem de resultado volta
//      ao tutor, que responde. (`cards-leak-ui` parava no cartão na tela;
//      `cards-ui` começava de um cartão semeado à mão.)
//   2. o Conferir anexa a captura da janela de escrita e a pergunta vai JUNTO
//      no envio: o tutor responde com o anexo na bolha do usuário.
//      (`conferir-ui` parava no anexo na bandeja.)
//   3. "Pedir ao tutor" no leitor vazio: o pedido vira a prévia do PDF do
//      tutor e o Salvar gera o arquivo já aberto no leitor.
//      (`reader-empty-ui` parava no envio; `course-pdf-ui` começava do menu
//      de estudo, não da folha do leitor.)
// Runtime em caminho neutro e curto (/tmp/h154-…) para as capturas não
// mostrarem caminho de worktree nem nome de usuário. Uso:
//   npm run ui -- opencode-fluxos
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {pollUntil} from './waits.mjs';
import {
  launchDesk, reviewShot, screenshotDirectory, sendEnabled,
  setTheme, statusOnline, withArtifacts, writeConfigJson, writeDeskJson,
} from './helpers.mjs';

const out = screenshotDirectory('opencode-fluxos');
const COURSE = 'Cálculo I';

/** Runtime sintético em /tmp curto, com a matéria `calc` já semeada. */
function runtimeNeutro(tag) {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), `h154-${tag}-`));
  const curso = path.join(runtime, 'learning', 'Courses', 'calc');
  fs.mkdirSync(curso, {recursive: true});
  writeConfigJson(runtime, {vaultPath: runtime, runtimePath: runtime, courses: [{id: 'calc', name: COURSE, path: curso}]});
  writeDeskJson(runtime, {courseId: 'calc', theme: 'light', accent: 'violet', bounds: {width: 1400, height: 900}});
  return {runtime, curso};
}

/* PNG sólido 800×600: o `PLOT_PNG` dos helpers é 1×1 (a bandeja força o
   tamanho; a bolha não), e captura de verdade é grande — o fixture do
   Conferir precisa ter o tamanho de uma captura para a bolha ser medida. */
function pngGrandeDataUrl(w = 800, h = 600) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    let crc = 0xffffffff;
    for (const byte of Buffer.concat([Buffer.from(type), data])) {
      crc ^= byte;
      for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, Buffer.from(type), data, tail]);
  };
  const row = Buffer.alloc(w * 4 + 1);
  for (let x = 0; x < w; x++) row.set([232, 120, 110, 255], 1 + x * 4);
  const raw = Buffer.concat(Array.from({length: h}, () => row));
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

/** Fixture do Conferir (janela Xournal++): mesmo formato de `captureFixtureEnv`. */
function fixtureConferir(runtime) {
  const dataUrl = pngGrandeDataUrl();
  const file = path.join(runtime, 'capture-fixture.json');
  const win = {id: '1', app: 'Xournal++', title: 'Lista.xopp', bounds: {X: 0, Y: 0, Width: 1200, Height: 800}, dataUrl};
  fs.writeFileSync(file, JSON.stringify({windows: [win], dataUrl}));
  return {LEARNING_DESK_CAPTURE_FIXTURE: file};
}

/** Lê o log de prompts do fake (`FAKE_OPENCODE_QUEUE_LOG`), linhas JSON. */
function lerPrompts(log) {
  if (!fs.existsSync(log)) return [];
  return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line).message);
}

/* ---------- 1. Cartão gerado pelo tutor, até a resposta do tutor ---------- */
await withArtifacts('opencode-fluxos-cartao', async (ctx) => {
  const {runtime} = runtimeNeutro('cartao');
  const log = path.join(runtime, 'fila.log');
  const quiz = {name: 'quiz', input: {
    question: 'Quanto é 2+2?', options: [{label: '3'}, {label: '4'}],
    correctAnswer: '4', explanation: 'EXPLICACAO-SECRETA-154: dois mais dois é quatro.',
  }};
  ctx.app = await launchDesk({runtime, env: {
    FAKE_OPENCODE_MCP_CALLS: JSON.stringify([quiz, null]),
    FAKE_OPENCODE_MCP_AFTER: 'Deixei um cartão para você.',
    FAKE_OPENCODE_QUEUE_LOG: log,
  }});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await statusOnline(page);
  await page.locator('#prompt').fill('me faz um quiz de soma');
  await page.locator('#send').click();
  await page.waitForSelector('.quiz-card .quiz-option', {timeout: 30000});
  assert.equal(await page.locator('.quiz-option.correct').count(), 0, 'a resposta certa não aparece antes de responder');
  assert.ok(!(await page.locator('#messages').textContent()).includes('EXPLICACAO-SECRETA-154'), 'a explicação não vaza no DOM antes da resposta');
  await reviewShot(page, out, 'cartao-claro.png');

  await page.locator('.quiz-option').nth(1).click();
  await page.waitForSelector('.quiz-verdict', {timeout: 10000});
  assert.equal(await page.locator('.quiz-option.correct').count(), 1, 'a opção certa é pintada depois da resposta');
  assert.match(await page.locator('.quiz-explain').textContent(), /EXPLICACAO-SECRETA-154/, 'a explicação entra no cartão depois da resposta');
  await page.locator('.quiz-conclude').click();
  await page.waitForSelector('.quiz-sent', {timeout: 15000});

  /* O resultado chega ao motor UMA vez, e o tutor responde a ele. */
  await pollUntil(() => lerPrompts(log).filter((text) => text.startsWith('[Resultado do cartão: ')).length,
    (count) => count >= 1, {timeout: 30000, what: 'o resultado do cartão no log do fake'});
  assert.equal(lerPrompts(log).filter((text) => text.startsWith('[Resultado do cartão: ')).length, 1,
    `o resultado do cartão vai ao tutor uma única vez (${JSON.stringify(lerPrompts(log))})`);
  /* O fake responde ao prompt de resultado com a frase canned dele
     (`fake-opencode.mjs`: `[Resultado do cartão:` → "Recebi o resultado…"). */
  await page.waitForFunction(() => [...document.querySelectorAll('.message.assistant .body')]
    .some((el) => el.textContent.includes('Recebi o resultado do cartão.')), undefined, {timeout: 30000});
  await sendEnabled(page);
  await setTheme(page, 'dark');
  await reviewShot(page, out, 'cartao-escuro.png');
  assert.deepEqual(errors, [], `sem erro de página (${errors.join(' | ')})`);
  console.log('OK cartao: tutor gera o quiz, aluno responde, conclui manda uma vez e o tutor responde');
});

/* ---------- 2. Conferir: a captura vai junto no envio e o tutor responde ---------- */
await withArtifacts('opencode-fluxos-conferir', async (ctx) => {
  const {runtime} = runtimeNeutro('conferir');
  const log = path.join(runtime, 'fila.log');
  ctx.app = await launchDesk({runtime, env: {
    ...fixtureConferir(runtime),
    FAKE_OPENCODE_REPLY: 'Vejo sua resolução: o passo 2 troca o sinal.',
    FAKE_OPENCODE_QUEUE_LOG: log,
  }});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await statusOnline(page);
  const check = page.locator('#check');
  if (await check.evaluate((el) => !!el.closest('#attach-pop'))) {
    await page.locator('#attach').click();
  }
  await check.click();
  await page.waitForSelector('#attachments .attachment', {timeout: 15000});
  assert.deepEqual(
    await page.locator('#attachments .attachment').evaluateAll((els) => els.map((el) => el.querySelector('img')?.alt || el.textContent.trim())),
    ['Anexo: xournal.png'], 'a captura do Xournal++ entra na bandeja como anexo');
  await reviewShot(page, out, 'conferir-claro.png');

  await page.locator('#prompt').fill('Confere minha resolução, por favor');
  await page.locator('#send').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.message.assistant .body')]
    .some((el) => el.textContent.includes('Vejo sua resolução')), undefined, {timeout: 30000});
  assert.match(await page.locator('.message.user').last().textContent(), /Confere minha resolução/,
    'a pergunta do Conferir aparece na conversa');
  const bubbleImgs = await page.locator('.message.user').last().evaluate((el) => [...el.querySelectorAll('img')]
    .map((img) => ({alt: img.alt, w: Math.round(img.getBoundingClientRect().width), h: Math.round(img.getBoundingClientRect().height)})));
  assert.ok(bubbleImgs.some((img) => img.w > 40 && img.h > 40),
    `a bolha do usuário carrega a imagem conferida em tamanho legível (${JSON.stringify(bubbleImgs)})`);
  assert.equal(await page.locator('#attachments .attachment').count(), 0, 'enviar esvazia a bandeja de anexos');
  await pollUntil(() => lerPrompts(log).some((text) => text.includes('Confere minha resolução')),
    (yes) => yes, {timeout: 30000, what: 'a pergunta do Conferir no motor'});
  await setTheme(page, 'dark');
  await reviewShot(page, out, 'conferir-escuro.png');
  assert.deepEqual(errors, [], `sem erro de página (${errors.join(' | ')})`);
  console.log('OK conferir: captura anexada, pergunta enviada com a imagem, tutor responde');
});

/* ---------- 3. "Pedir ao tutor" no leitor vazio, até o PDF aberto ---------- */
await withArtifacts('opencode-fluxos-pedir-tutor', async (ctx) => {
  const {runtime, curso} = runtimeNeutro('pedir');
  const markdown = '# Lista de exercícios\n\n1. Calcule o limite quando x tende a 1.\n2. Explique a derivada.';
  const createPdf = {name: 'criar_pdf', input: {title: 'Lista de exercícios — limites', markdown}};
  ctx.app = await launchDesk({runtime, env: {FAKE_OPENCODE_MCP_CALL: JSON.stringify(createPdf)}});
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await statusOnline(page);
  await page.locator('.reader-sheet').first().waitFor({timeout: 30000});
  await page.locator('.reader-sheet').first().getByRole('button', {name: 'Pedir ao tutor'}).click();
  await page.locator('#tutor-pdf-dialog[open]').waitFor({timeout: 5000});
  assert.match(await page.locator('#tutor-pdf-request').inputValue(), /lista de exerc/i, 'o pedido já fala de lista de exercícios');
  await reviewShot(page, out, 'pedir-tutor-claro.png');

  await page.locator('#tutor-pdf-send').click();
  await page.locator('#free-pdf-dialog[open]').waitFor({timeout: 60000});
  assert.equal(await page.locator('#free-pdf-content').inputValue(), markdown, 'a prévia do tutor é o rascunho dele');
  await setTheme(page, 'dark');
  await reviewShot(page, out, 'pedir-tutor-escuro.png');

  await page.locator('#free-pdf-save').click();
  await page.waitForFunction(() => !document.querySelector('#free-pdf-dialog')?.open
    && document.querySelectorAll('.pdf-panel canvas').length > 0, undefined, {timeout: 60000});
  assert.equal(await page.locator('.reader-sheet:visible').count(), 0, 'o PDF gerado abre no leitor, sem a folha vazia visível');
  const dir = path.join(curso, 'Materiais da Mesa');
  assert.deepEqual(fs.readdirSync(dir).length, 1, `o PDF salvo existe na matéria (${fs.readdirSync(dir).join(', ')})`);
  assert.deepEqual(errors, [], `sem erro de página (${errors.join(' | ')})`);
  console.log('OK pedir-tutor: folha do leitor → pedido → prévia → Salvar → PDF aberto');
});

console.log('opencode-fluxos-ui: os três elos ponta a ponta passaram');
