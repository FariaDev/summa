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

const MARK_PICK = 'Modelo indisponível; escolha outro.';
const temMark = (page, line = MARK_FALLBACK) => page.waitForFunction(texto => {
  const box = document.querySelector('#sidechat-messages');
  return !!box && box.textContent.includes(texto);
}, line, {timeout: 30000}).then(() => true, () => false);

const shots = screenshotDirectory('marca-modelo-653-lateral');
await withArtifacts('sidechat-model-mark', async ctx => {
  const runtime = ctx.runtime = newRuntime('sidechat-model-mark');
  const course = seedCourse(runtime, 'calc');
  const main = seedNativeSession(runtime, [], {courseId: 'calc', model: 'opencode/modelo-que-sumiu'});
  conversations.updateNativeConversation(main, {nativeEstablished: true, nativeSessionId: SESSION}, {runtime});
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

  /* ---- sem padrão aplicado (#652): a marca manda escolher outro e o modelo
     do lateral continua o recusado, que é o modelo da sessão ---- */
  const semPadrao = newRuntime('sidechat-model-mark-pick');
  const curso2 = seedCourse(semPadrao, 'calc');
  const sessao2 = 'ses_653SidePick00000000000000000';
  const main2 = seedNativeSession(semPadrao, [], {courseId: 'calc', model: 'opencode/modelo-que-sumiu'});
  conversations.updateNativeConversation(main2, {nativeEstablished: true, nativeSessionId: sessao2}, {runtime: semPadrao});
  writeConfigJson(semPadrao, {vaultPath: semPadrao, courses: [{id: 'calc', name: 'Cálculo', path: curso2}]});
  writeDeskJson(semPadrao, {courseId: 'calc', session: main2, courseStates: {calc: {session: main2, sessions: [{path: main2, started: Date.now()}], pdfs: [], study: {title: '', xopp: ''}}}});
  const seed2 = seedSession(semPadrao, sessao2, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const pickApp = ctx.app = await launchDesk({runtime: semPadrao, env: {FAKE_OPENCODE_SEED: seed2, FAKE_OPENCODE_REFUSE_MODEL_TURN: 'opencode/modelo-que-sumiu', FAKE_OPENCODE_DEFAULT_MODEL_STATUS: '503', FAKE_OPENCODE_REPLY: 'não devia responder', FAKE_OPENCODE_ANNOUNCE_MODEL: '1'}});
  const pickPage = await pickApp.firstWindow();
  await statusOnline(pickPage);
  await pickPage.waitForFunction(() => /modelo-que-sumiu/i.test(document.querySelector('#model-indicator .mi-text')?.textContent || ''), undefined, {timeout: 30000});
  await openSidechatTab(pickPage);
  await pickPage.locator('#sidechat-prompt').fill('Pergunta lateral sem padrão.');
  await pickPage.locator('#sidechat-send').click();
  const pickViva = await temMark(pickPage, MARK_PICK);
  assert.equal(pickViva, true, 'sem padrão, a marca do lateral manda escolher outro');
  const pickModelo = await pickPage.evaluate(async () => (await import('./src/sidechat/sidechat.mjs')).sidechatState().model);
  assert.equal(pickModelo, 'opencode/modelo-que-sumiu', 'sem padrão aplicado, o modelo do lateral continua o recusado (#652)');
  const pickTexto = await pickPage.locator('#sidechat-messages').innerText();
  assert.equal(pickTexto.split('Pergunta lateral sem padrão.').length - 1, 1, 'sem padrão, nada é reenviado sozinho: a pergunta fica única');
  assert.doesNotMatch(pickTexto, /troquei para o padrão/, 'a marca sem padrão não promete o padrão');
  await pickApp.close(); ctx.app = null;
});
console.log('sidechat-model-mark: PASS — marca de recusa visível ao vivo e ao reabrir no chat lateral');
