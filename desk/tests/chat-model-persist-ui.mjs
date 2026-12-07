// node tests/chat-model-persist-ui.mjs — o modelo escolhido sobrevive à
// reabertura (#528). O `/api/model` de um servidor recém-subido pode vir vazio
// e depois parcial; a leitura cedo demais descartava o modelo salvo e o turno
// caía no padrão sem avisar. O teste salva o modelo, fecha, reabre com esse
// catálogo atrasado e confere o seletor e o rodapé da resposta; o segundo
// cenário prova o modelo que sumiu de um catálogo assentado: o seletor mostra
// o padrão que o turno usa e um aviso discreto aparece.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {
  withArtifacts, newRuntime, seedCourse, seedNativeSession, writeConfigJson, writeDeskJson,
  launchDesk, statusOnline, sendEnabled, indicatorText, openModelPop, closeModelPop, selectedModelKey,
} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

const conversations = createRequire(import.meta.url)('../src/agents/conversations.cjs');
const SAVE_WARNING = /não está mais disponível/;

/** Marca a conversa como já estabelecida: é o que a reabertura vê. */
function reopenable(runtime, file, nativeSessionId) {
  conversations.updateClaudeConversation(file, {nativeEstablished: true, nativeSessionId}, {runtime});
  return file;
}

/** Lê os pedidos do fake no formato que o `FAKE_OPENCODE_LOG` grava. */
function fakeRequests(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/** O modelo que o fake recebeu no POST da sessão (a última sessão criada). */
function createdSessionModel(file) {
  const created = fakeRequests(file).filter((entry) => entry.method === 'POST' && entry.url === '/api/session');
  return created.at(-1)?.body?.model || null;
}

/** Envia uma mensagem e espera a resposta com o modelo no rodapé. */
async function sendAndReadModel(page, text, model) {
  await sendEnabled(page);
  const before = await page.locator('#messages .message.assistant').count();
  await page.locator('#prompt').fill(text);
  await page.locator('#send').click();
  await page.waitForFunction(({before, expected}) => {
    const items = [...document.querySelectorAll('#messages .message.assistant')];
    return items.length > before && items.at(-1).querySelector('.message-time')?.title === expected;
  }, {before, expected: model}, {timeout: 30000});
  return page.locator('#messages .message.assistant .message-time').last().textContent();
}

await withArtifacts('chat-model-persist', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('model-persist');
  const course = seedCourse(runtime, 'calc');
  const session = reopenable(runtime, seedNativeSession(runtime, [], {courseId: 'calc', model: 'opencode/gpt-5.5'}), 'ses_528ValidModel000000000000000000');
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo', path: course}]});
  const desk = {courseId: 'calc', session, courseStates: {calc: {session, sessions: [{path: session, started: Date.now()}], pdfs: [], study: {title: '', xopp: ''}}}};
  writeDeskJson(runtime, desk);
  const log = path.join(runtime, 'fake-opencode.jsonl');
  /* Vazio na primeira leitura, parcial (sem o GPT 5.5) na segunda; só o
     terceiro snapshot é o catálogo completo — o mesmo ritmo medido no 2.4.5. */
  const env = {FAKE_OPENCODE_EMPTY_CATALOG_READS: '1', FAKE_OPENCODE_PARTIAL_CATALOG_READS: '1', FAKE_OPENCODE_CATALOG_HIDE: 'opencode/gpt-5.5', FAKE_OPENCODE_REPLY: 'ok', FAKE_OPENCODE_LOG: log, FAKE_OPENCODE_ANNOUNCE_MODEL: '1'};

  for (const pass of ['primeira abertura', 'depois de reabrir']) {
    const app = ctx.app = await launchDesk({runtime, env});
    const page = await app.firstWindow();
    await statusOnline(page);
    await page.waitForFunction(() => document.querySelector('#model-indicator .mi-text')?.textContent.includes('GPT 5.5'), undefined, {timeout: 30000});
    assert.equal(await indicatorText(page), 'GPT 5.5', `${pass}: o seletor mostra o modelo salvo`);
    assert.equal(await page.locator('#toast').textContent().then((text) => SAVE_WARNING.test(text)), false, `${pass}: catálogo atrasado não vira aviso de modelo sumido`);
    await openModelPop(page);
    assert.equal(await selectedModelKey(page), JSON.stringify(['opencode', 'gpt-5.5']), `${pass}: a linha marcada é a que o turno usa`);
    await closeModelPop(page);
    const footer = await sendAndReadModel(page, `Responda apenas: ok (${pass}).`, 'opencode/gpt-5.5');
    assert.match(footer, /gpt-5\.5/, `${pass}: o rodapé da resposta mostra o modelo`);
    assert.deepEqual(createdSessionModel(log), {id: 'gpt-5.5', providerID: 'opencode'}, `${pass}: a sessão nasceu com o modelo salvo`);
    const deskLog = fs.readFileSync(path.join(runtime, 'desk.log'), 'utf8');
    assert.equal(SAVE_WARNING.test(deskLog), false, `${pass}: o desk.log não registra o modelo como fora do catálogo`);
    await app.close(); ctx.app = null;
  }

  /* ---- o modelo realmente sumiu do catálogo assentado ---- */
  const removed = newRuntime('model-removed');
  const removedCourse = seedCourse(removed, 'calc');
  const removedSession = reopenable(removed, seedNativeSession(removed, [], {courseId: 'calc', model: 'opencode/modelo-que-sumiu'}), 'ses_528RemovedModel0000000000000000');
  writeConfigJson(removed, {runtimePath: removed, vaultPath: removed, courses: [{id: 'calc', name: 'Cálculo', path: removedCourse}]});
  writeDeskJson(removed, {courseId: 'calc', session: removedSession, courseStates: {calc: {session: removedSession, sessions: [{path: removedSession, started: Date.now()}], pdfs: [], study: {title: '', xopp: ''}}}});
  const removedLog = path.join(removed, 'fake-opencode.jsonl');
  const removedApp = ctx.app = await launchDesk({runtime: removed, env: {FAKE_OPENCODE_EMPTY_CATALOG_READS: '1', FAKE_OPENCODE_REPLY: 'ok', FAKE_OPENCODE_LOG: removedLog, FAKE_OPENCODE_ANNOUNCE_MODEL: '1'}});
  const removedPage = await removedApp.firstWindow();
  await pollUntil(() => removedPage.locator('#toast').textContent(), (text) => SAVE_WARNING.test(text), {what: 'o aviso de modelo indisponível', timeout: 30000});
  await statusOnline(removedPage);
  assert.equal(await indicatorText(removedPage), 'DeepSeek V4.1 Flash Free', 'o seletor mostra o padrão que a sessão usa, não o modelo que sumiu');
  assert.equal((await indicatorText(removedPage)).includes('modelo-que-sumiu'), false, 'o seletor não mente sobre a escolha antiga');
  await openModelPop(removedPage);
  assert.equal(await selectedModelKey(removedPage), JSON.stringify(['opencode', 'deepseek-v4.1-flash-free']), 'a linha marcada é o padrão que o turno vai usar');
  await closeModelPop(removedPage);
  const footer = await sendAndReadModel(removedPage, 'Responda apenas: modelo ok.', 'opencode/deepseek-v4.1-flash-free');
  assert.match(footer, /deepseek-v4\.1-flash-free/, 'o rodapé mostra o padrão usado');
  assert.deepEqual(createdSessionModel(removedLog), {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}, 'a sessão usa o padrão mostrado');
  assert.match(fs.readFileSync(path.join(removed, 'desk.log'), 'utf8'), SAVE_WARNING, 'o desk.log registra a troca com a frase do catálogo');
});

console.log('chat-model-persist-ui: ok');
