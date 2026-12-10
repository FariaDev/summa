// node tests/chat-error-actions-ui.mjs — a saída do turno que falhou (achado 2
// da rodada 3 de UI/UX): a bolha de erro do tutor ganhava o MESMO "Tentar de
// novo" das respostas e, na recusa do modelo, o atalho para o popover de
// modelo. O reenvio continua manual: nada sai sem o clique (decisão do
// Lucas), e o botão é um só — o refazer do erro tira o da resposta anterior e
// a resposta nova tira o do erro. Reabrir a conversa repõe as ações no diário
// reconstruído do último turno.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {
  withArtifacts, newRuntime, seedCourse, seedNativeSession, writeConfigJson, writeDeskJson,
  launchDesk, statusOnline, sendEnabled, closeModelPop,
} from './helpers.mjs';

const conversations = createRequire(import.meta.url)('../src/agents/conversations.cjs');
const MARK_FALLBACK = 'Modelo indisponível; troquei para o padrão. Envie de novo.';
const SESSION = 'ses_r3bErrorActions00000000000000000';

/** Lê os prompts aceitos pelo fake (`FAKE_OPENCODE_LOG`). */
function prompts(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
    .filter((entry) => entry.method === 'POST' && entry.url.endsWith('/prompt')).map((entry) => String(entry.body?.text || ''));
}

/** Semeia a sessão que o `opencode serve` já tem ao reabrir. */
function seedSession(runtime, id, model) {
  const file = path.join(runtime, 'fake-session-seed.json');
  fs.writeFileSync(file, JSON.stringify({sessions: {[id]: {model}}}));
  return file;
}

/* Conversa com uma resposta antiga (que nasce com o "Tentar de novo" dela) e o
   modelo salvo já removido do catálogo, para o turno novo ser recusado. */
function seedConversation(runtime) {
  const course = seedCourse(runtime, 'calc');
  const now = Date.now() - 120_000;
  const session = seedNativeSession(runtime, [
    {role: 'user', content: [{type: 'text', text: 'Pergunta antiga'}], timestamp: now},
    {role: 'assistant', content: [{type: 'text', text: 'Resposta antiga'}], timestamp: now + 1_000, model: 'opencode/deepseek-v4.1-flash-free'},
  ], {courseId: 'calc', model: 'opencode/modelo-que-sumiu', started: now, preview: 'Pergunta antiga'});
  conversations.updateNativeConversation(session, {nativeEstablished: true, nativeSessionId: SESSION}, {runtime});
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo', path: course}]});
  writeDeskJson(runtime, {courseId: 'calc', session, courseStates: {calc: {session, sessions: [{path: session, started: now, preview: 'Pergunta antiga'}], pdfs: [], study: {title: '', xopp: ''}}}});
  return session;
}

const errorActions = (page) => page.evaluate(() => {
  const work = [...document.querySelectorAll('article.work')].at(-1);
  const retry = work?.querySelector('.work-error-actions .msg-retry');
  return {
    rows: document.querySelectorAll('.work-error-actions').length,
    retryLabel: retry?.getAttribute('aria-label') || '',
    retryDisabled: retry ? retry.disabled : null,
    retryInAnswer: [...document.querySelectorAll('#messages .message-actions .msg-retry')].length,
    modelText: work?.querySelector('.work-model-action')?.textContent?.trim() || '',
    expanded: work?.dataset.expanded || '',
  };
});

await withArtifacts('chat-error-actions', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('error-actions');
  seedConversation(runtime);
  const log = path.join(runtime, 'fake-opencode.jsonl');
  const seed = seedSession(runtime, SESSION, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const env = {FAKE_OPENCODE_SEED: seed, FAKE_OPENCODE_REFUSE_MODEL_TURN: 'opencode/modelo-que-sumiu', FAKE_OPENCODE_REPLY: 'Resposta do modelo padrão.', FAKE_OPENCODE_LOG: log, FAKE_OPENCODE_ANNOUNCE_MODEL: '1'};

  const app = ctx.app = await launchDesk({runtime, env});
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await statusOnline(page);
  await page.waitForFunction(() => document.querySelectorAll('#messages .message.assistant').length === 1, undefined, {timeout: 30000});
  await page.waitForFunction(() => document.querySelector('#messages .message-actions .msg-retry') !== null, undefined, {timeout: 30000});
  assert.equal((await errorActions(page)).rows, 0, 'a resposta antiga não ganha fileira de erro');

  await page.locator('#prompt').fill('Explique o limite.');
  await page.locator('#send').click();
  await page.waitForFunction((line) => {
    const work = [...document.querySelectorAll('article.work')].at(-1);
    return /Turno interrompido/.test(work?.querySelector('.work-title')?.textContent || '') && work?.textContent?.includes(line)
      && !!work.querySelector('.work-error-actions .msg-retry');
  }, MARK_FALLBACK, {timeout: 30000});
  await sendEnabled(page, {timeout: 30000});

  /* Nada foi reenviado sozinho: o refazer espera o clique da pessoa. */
  assert.equal(prompts(log).length, 1, 'sem clique, nenhuma segunda tentativa');
  assert.match(prompts(log)[0], /^Explique o limite\./, 'a pergunta original foi preservada');
  const failed = await errorActions(page);
  assert.equal(failed.rows, 1, 'a bolha do erro ganha a fileira de saída');
  assert.equal(failed.retryLabel, 'Tentar de novo', 'o botão é o mesmo das respostas, com o mesmo nome');
  assert.equal(failed.retryDisabled, false, 'parado, dá para tentar de novo');
  assert.equal(failed.retryInAnswer, 0, 'um botão só: o do erro tirou o da resposta antiga');
  assert.equal(failed.modelText, 'Modelo e esforço', 'erro de modelo ganha o atalho com o nome do popover');

  /* Dobrar o diário repinta a árvore, mas a saída continua à vista. */
  await page.locator('article.work').last().locator('.work-head').click();
  assert.equal((await errorActions(page)).expanded, 'false', 'o diário dobrou');
  assert.equal((await errorActions(page)).rows, 1, 'dobrado, o erro continua com a saída');
  await page.locator('article.work').last().locator('.work-head').click();
  assert.equal((await errorActions(page)).expanded, 'true', 'o diário reabriu com o motivo');

  /* O atalho abre o popover de modelo que já existe. */
  assert.equal(await page.locator('#model-pop').evaluate((el) => el.hidden), true, 'o popover começa fechado');
  await page.locator('.work-model-action').click();
  await page.waitForFunction(() => document.querySelector('#model-pop')?.hidden === false, undefined, {timeout: 15000});
  assert.equal(await page.locator('#model-pop').evaluate((el) => el.hidden), false, 'o atalho abriu o popover de modelo');
  await closeModelPop(page);

  /* O clique refaz a última pergunta uma vez, sem duplicar a bolha dela. */
  await page.locator('.work-error-actions .msg-retry').click();
  await page.waitForFunction(() => [...document.querySelectorAll('#messages .message.assistant .body')].some((el) => el.textContent.includes('Resposta do modelo padrão.')), undefined, {timeout: 30000});
  await sendEnabled(page, {timeout: 30000});
  assert.equal(prompts(log).length, 2, 'o clique reenviou a pergunta uma vez');
  assert.match(prompts(log)[1], /^Explique o limite\./, 'a segunda tentativa é a mesma pergunta');
  const questions = await page.evaluate(() => [...document.querySelectorAll('#messages .message.user .body')].map((el) => el.textContent.trim()));
  assert.deepEqual(questions, ['Pergunta antiga', 'Explique o limite.'], 'a pergunta aparece uma vez só');
  assert.equal((await errorActions(page)).rows, 0, 'a resposta nova aposenta a fileira do erro');
  assert.equal((await errorActions(page)).retryInAnswer, 1, 'o botão voltou para a última resposta');
  await app.close(); ctx.app = null;

  /* ---- reabrir conversa cujo último turno é o erro: as ações voltam ---- */
  const reopenedRuntime = ctx.runtime = newRuntime('error-actions-reopen');
  seedConversation(reopenedRuntime);
  const reopenedLog = path.join(reopenedRuntime, 'fake-opencode.jsonl');
  const reopenedSeed = seedSession(reopenedRuntime, SESSION, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const reopenedEnv = {FAKE_OPENCODE_SEED: reopenedSeed, FAKE_OPENCODE_REFUSE_MODEL_TURN: 'opencode/modelo-que-sumiu', FAKE_OPENCODE_REPLY: 'Resposta do modelo padrão.', FAKE_OPENCODE_LOG: reopenedLog, FAKE_OPENCODE_ANNOUNCE_MODEL: '1'};
  const first = ctx.app = await launchDesk({runtime: reopenedRuntime, env: reopenedEnv});
  const firstPage = await first.firstWindow();
  await statusOnline(firstPage);
  await firstPage.waitForFunction(() => /modelo-que-sumiu/i.test(document.querySelector('#model-indicator .mi-text')?.textContent || ''), undefined, {timeout: 30000});
  await firstPage.locator('#prompt').fill('Pergunta recusada.');
  await firstPage.locator('#send').click();
  await firstPage.waitForFunction((line) => {
    const work = [...document.querySelectorAll('article.work')].at(-1);
    return work?.textContent?.includes(line) && !!work.querySelector('.work-error-actions .msg-retry');
  }, MARK_FALLBACK, {timeout: 30000});
  await first.close(); ctx.app = null;

  const second = ctx.app = await launchDesk({runtime: reopenedRuntime, env: {...reopenedEnv, FAKE_OPENCODE_REFUSE_MODEL_TURN: ''}});
  const secondPage = await second.firstWindow();
  await statusOnline(secondPage);
  await secondPage.waitForFunction((line) => {
    const work = [...document.querySelectorAll('article.work')].at(-1);
    return work?.textContent?.includes(line) && !!work.querySelector('.work-error-actions .msg-retry');
  }, MARK_FALLBACK, {timeout: 30000});
  const reopened = await errorActions(secondPage);
  assert.equal(reopened.rows, 1, 'reabrir repõe a fileira no último turno falhado');
  assert.equal(reopened.retryInAnswer, 0, 'um botão só: o do erro manda, não o da resposta antiga');
  assert.equal(reopened.modelText, 'Modelo e esforço', 'reabrir mantém o atalho do modelo');
  assert.deepEqual(errors, [], 'sem erro de página');
  await second.close(); ctx.app = null;
});

console.log('chat-error-actions-ui: ok');
