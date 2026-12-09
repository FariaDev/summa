// node tests/sidechat-model-mark-ui.mjs — o chat lateral mostra a MESMA marca
// de turno recusado do chat principal (#653): o motor recusa o modelo salvo no
// turno, a linha curta do aviso (#657) fica como cartão de erro do lateral (ao
// vivo e ao reabrir, vinda do descritor) e o modelo do lateral passa a ser a
// seleção recuperada, não o recusado.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {
  withArtifacts, launchDesk, newRuntime, seedCourse, seedNativeSession,
  writeConfigJson, writeDeskJson, statusOnline, resizeWindow, setTheme,
  reviewShot, screenshotDirectory,
} from './helpers.mjs';

const conversations = createRequire(import.meta.url)('../src/agents/conversations.cjs');
const MARK_FALLBACK = 'Modelo indisponível; troquei para o padrão. Envie de novo.';
const SESSION = 'ses_653SideMark0000000000000000000';

function seedSession(runtime, id, model) {
  const file = path.join(runtime, 'fake-session-seed.json');
  fs.writeFileSync(file, JSON.stringify({sessions: {[id]: {model}}}));
  return file;
}

async function openSidechatTab(page) {
  /* Reabrir o app restaura o painel visível: o clique só alterna se estiver fechado. */
  const aberta = await page.evaluate(() => { const sc = document.querySelector('#sidechat'); return !!sc && !sc.hidden; });
  if (!aberta) await page.locator('#sidechat-toggle').click();
  await page.waitForFunction(() => {
    const sc = document.querySelector('#sidechat');
    return sc && !sc.hidden;
  }, undefined, {timeout: 10000});
  await page.waitForFunction(() => {
    const box = document.querySelector('#sidechat-messages');
    const error = box && [...box.querySelectorAll('.sidechat-msg.system')].map(el => el.textContent).join(' ');
    if (error) throw new Error(error);
    return !!document.querySelector('#sidechat-prompt') && !document.querySelector('#sidechat-prompt').disabled;
  }, undefined, {timeout: 20000});
}

const temMark = page => page.waitForFunction(line => {
  const box = document.querySelector('#sidechat-messages');
  return !!box && box.textContent.includes(line);
}, MARK_FALLBACK, {timeout: 30000}).then(() => true, () => false);

const shots = screenshotDirectory('marca-modelo-653-lateral');
await withArtifacts('sidechat-model-mark', async ctx => {
  const runtime = ctx.runtime = newRuntime('sidechat-model-mark');
  const course = seedCourse(runtime, 'calc');
  const main = seedNativeSession(runtime, [], {courseId: 'calc', model: 'opencode/modelo-que-sumiu'});
  conversations.updateClaudeConversation(main, {nativeEstablished: true, nativeSessionId: SESSION}, {runtime});
  writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo', path: course}]});
  writeDeskJson(runtime, {courseId: 'calc', session: main, courseStates: {calc: {session: main, sessions: [{path: main, started: Date.now()}], pdfs: [], study: {title: '', xopp: ''}}}});
  const log = path.join(runtime, 'fake-opencode.jsonl');
  const seed = seedSession(runtime, SESSION, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const env = {FAKE_OPENCODE_SEED: seed, FAKE_OPENCODE_REFUSE_MODEL_TURN: 'opencode/modelo-que-sumiu', FAKE_OPENCODE_REPLY: 'Resposta do padrão.', FAKE_OPENCODE_LOG: log, FAKE_OPENCODE_ANNOUNCE_MODEL: '1'};

  const app = ctx.app = await launchDesk({runtime, env});
  const page = await app.firstWindow();
  await statusOnline(page);
  await page.waitForFunction(() => /modelo-que-sumiu/i.test(document.querySelector('#model-indicator .mi-text')?.textContent || ''), undefined, {timeout: 30000});
  await openSidechatTab(page);
  await page.locator('#sidechat-prompt').fill('Pergunta lateral recusada.');
  await page.locator('#sidechat-send').click();
  const viva = await temMark(page);

  /* Capturas da marca nos dois tamanhos e temas (só com MESA_REVIEW_SHOTS). */
  await resizeWindow(app, page, 1400, 900);
  await reviewShot(page, shots, 'lateral-1400-claro.png');
  await resizeWindow(app, page, 900, 700);
  await reviewShot(page, shots, 'lateral-900-claro.png');
  await setTheme(page, 'dark');
  await resizeWindow(app, page, 1400, 900);
  await reviewShot(page, shots, 'lateral-1400-escuro.png');
  await resizeWindow(app, page, 900, 700);
  await reviewShot(page, shots, 'lateral-900-escuro.png');
  await setTheme(page, 'light');
  await resizeWindow(app, page, 1400, 900);

  assert.equal(viva, true, 'a recusa no turno pinta a marca no lateral ao vivo');
  const erro = page.locator('#sidechat-messages .sidechat-error').last();
  assert.match(await erro.innerText(), new RegExp(MARK_FALLBACK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'a marca do lateral é a frase curta do aviso, no cartão de erro');
  const modelo = await page.evaluate(async () => (await import('./src/sidechat/sidechat.mjs')).sidechatState().model);
  assert.equal(modelo, 'opencode/deepseek-v4.1-flash-free', 'o modelo do lateral passa a ser a seleção recuperada (#657), não o recusado');
  await app.close(); ctx.app = null;

  /* Reabrir: a marca volta do descritor do lateral, depois da pergunta. */
  const reopened = ctx.app = await launchDesk({runtime, env: {FAKE_OPENCODE_SEED: seed, FAKE_OPENCODE_REPLY: 'Resposta do padrão.', FAKE_OPENCODE_LOG: log, FAKE_OPENCODE_ANNOUNCE_MODEL: '1'}});
  const reopenedPage = await reopened.firstWindow();
  await statusOnline(reopenedPage);
  await reopenedPage.waitForFunction(() => /modelo-que-sumiu|DeepSeek/i.test(document.querySelector('#model-indicator .mi-text')?.textContent || ''), undefined, {timeout: 30000});
  await openSidechatTab(reopenedPage);
  const reaberta = await temMark(reopenedPage);
  assert.equal(reaberta, true, 'reabrir o lateral mantém a marca do turno recusado');
  const texto = await reopenedPage.locator('#sidechat-messages').innerText();
  assert.equal(texto.split('Pergunta lateral recusada.').length - 1, 1, 'a pergunta continua única no histórico reaberto');
  await reopened.close();
  ctx.app = null;
});
console.log('sidechat-model-mark: PASS — marca de recusa visível ao vivo e ao reabrir no chat lateral');
