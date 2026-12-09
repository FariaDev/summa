// node tests/chat-model-persist-ui.mjs — o modelo escolhido sobrevive à
// reabertura (#528). O `/api/model` de um servidor recém-subido pode vir vazio
// e depois parcial; o catálogo não é prova de que o modelo sumiu. A sessão já
// existe no servidor: reabrir reaplica a escolha salva com POST /model, sem
// recriar a sessão. O seletor relê o catálogo ao abrir e continua marcando a
// escolha salva. O segundo cenário prova a recusa real do motor no turno: o
// adaptador troca para o padrão, avisa sem prometer resposta e devolve a
// pergunta ao composer; nada é reenviado sozinho. O terceiro cobre o servidor
// sem padrão.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {
  withArtifacts, newRuntime, seedCourse, seedNativeSession, writeConfigJson, writeDeskJson,
  launchDesk, statusOnline, indicatorText, openModelPop, closeModelPop, selectedModelKey,
  modelRowSelector,
} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

const conversations = createRequire(import.meta.url)('../src/agents/conversations.cjs');
const SAVE_WARNING = /não está (mais )?disponível/;
const MARK_FALLBACK = 'Modelo indisponível; troquei para o padrão. Envie de novo.';
const MARK_PICK = 'Modelo indisponível; escolha outro.';
const VALID_SESSION = 'ses_528ValidModel000000000000000000';
const REMOVED_SESSION = 'ses_528RemovedModel0000000000000000';
const NO_DEFAULT_SESSION = 'ses_528NoDefaultModel000000000000000';

/** Marca a conversa como já estabelecida e com a sessão nativa salva. */
function reopenable(runtime, file, nativeSessionId) {
  conversations.updateClaudeConversation(file, {nativeEstablished: true, nativeSessionId}, {runtime});
  return file;
}

/** Semeia a sessão que o `opencode serve` já tem ao reabrir. */
function seedSession(runtime, id, model) {
  const file = path.join(runtime, 'fake-session-seed.json');
  fs.writeFileSync(file, JSON.stringify({sessions: {[id]: {model}}}));
  return file;
}

/** Lê os pedidos do fake no formato que o `FAKE_OPENCODE_LOG` grava. */
function fakeRequests(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/** Os POSTs de modelo, na ordem; a última é a escolha ativa. */
function modelPosts(file) {
  return fakeRequests(file).filter((entry) => entry.method === 'POST' && entry.url.endsWith('/model')).map((entry) => entry.body?.model || null);
}

/** Os prompts aceitos, na ordem; o refazer reenvia o mesmo texto. */
function prompts(file) {
  return fakeRequests(file).filter((entry) => entry.method === 'POST' && entry.url.endsWith('/prompt')).map((entry) => String(entry.body?.text || ''));
}

/** Envia uma mensagem e espera a resposta nova com o modelo no rodapé. */
async function sendAndReadModel(page, text, model) {
  const before = await page.locator('#messages .message.assistant').count();
  await page.locator('#prompt').fill(text);
  await page.locator('#send').click();
  await page.waitForFunction(({before, expected}) => {
    const items = [...document.querySelectorAll('#messages .message.assistant')];
    return items.length > before && items.at(-1).querySelector('.message-time')?.title === expected;
  }, {before, expected: model}, {timeout: 30000});
  return page.locator('#messages .message.assistant .message-time').last().textContent();
}

/** Abre o seletor, espera a releitura assentar e devolve a chave marcada. */
async function selectedAfterRefresh(page, provider, id) {
  await openModelPop(page);
  await page.waitForSelector(modelRowSelector(provider, id), {timeout: 30000});
  const key = await selectedModelKey(page);
  await closeModelPop(page);
  return key;
}

/** A escolha salva, a sessão nativa e a mesa da conversa. */
function seedConversation(runtime, sessionId, model) {
  const course = seedCourse(runtime, 'calc');
  const session = reopenable(runtime, seedNativeSession(runtime, [], {courseId: 'calc', model}), sessionId);
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo', path: course}]});
  writeDeskJson(runtime, {courseId: 'calc', session, courseStates: {calc: {session, sessions: [{path: session, started: Date.now()}], pdfs: [], study: {title: '', xopp: ''}}}});
  return {course, session};
}

await withArtifacts('chat-model-persist', async (ctx) => {
  /* ---- catálogo vazio/parcial: reabrir reaplica a escolha e o seletor a mantém ---- */
  const runtime = ctx.runtime = newRuntime('model-persist');
  seedConversation(runtime, VALID_SESSION, 'opencode/gpt-5.5');
  const log = path.join(runtime, 'fake-opencode.jsonl');
  const seed = seedSession(runtime, VALID_SESSION, {id: 'gpt-5.5', providerID: 'opencode'});
  const env = {FAKE_OPENCODE_SEED: seed, FAKE_OPENCODE_EMPTY_CATALOG_READS: '1', FAKE_OPENCODE_PARTIAL_CATALOG_READS: '1', FAKE_OPENCODE_CATALOG_HIDE: 'opencode/gpt-5.5', FAKE_OPENCODE_REPLY: 'ok', FAKE_OPENCODE_LOG: log, FAKE_OPENCODE_ANNOUNCE_MODEL: '1'};

  for (const pass of ['primeira abertura', 'depois de reabrir']) {
    const app = ctx.app = await launchDesk({runtime, env});
    const page = await app.firstWindow();
    await statusOnline(page);
    await page.waitForFunction(() => /gpt-5\.5/i.test(document.querySelector('#model-indicator .mi-text')?.textContent || ''), undefined, {timeout: 30000});
    assert.match(await indicatorText(page), /gpt-5\.5/i, `${pass}: o indicador mostra o modelo salvo mesmo sem catálogo completo`);
    assert.equal(await page.locator('#toast').textContent().then((text) => SAVE_WARNING.test(text)), false, `${pass}: catálogo atrasado não vira aviso de modelo sumido`);
    assert.equal(await selectedAfterRefresh(page, 'opencode', 'gpt-5.5'), JSON.stringify(['opencode', 'gpt-5.5']), `${pass}: depois da releitura, a linha marcada continua a escolha salva`);
    const footer = await sendAndReadModel(page, `Responda apenas: ok (${pass}).`, 'opencode/gpt-5.5');
    assert.match(footer, /gpt-5\.5/, `${pass}: o rodapé da resposta mostra o modelo`);
    assert.deepEqual(modelPosts(log).at(-1), {id: 'gpt-5.5', providerID: 'opencode'}, `${pass}: a sessão existente recebeu o modelo salvo`);
    assert.equal(fakeRequests(log).some((entry) => entry.method === 'POST' && entry.url === '/api/session'), false, `${pass}: a sessão existente não foi recriada`);
    const deskLog = fs.readFileSync(path.join(runtime, 'desk.log'), 'utf8');
    assert.equal(SAVE_WARNING.test(deskLog), false, `${pass}: o desk.log não registra o modelo como fora do catálogo`);
    await app.close(); ctx.app = null;
  }

  /* ---- o motor recusa no turno: padrão e aviso honesto, sem reenvio automático ---- */
  const removed = newRuntime('model-removed');
  seedConversation(removed, REMOVED_SESSION, 'opencode/modelo-que-sumiu');
  const removedLog = path.join(removed, 'fake-opencode.jsonl');
  const removedSeed = seedSession(removed, REMOVED_SESSION, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const removedApp = ctx.app = await launchDesk({runtime: removed, env: {FAKE_OPENCODE_SEED: removedSeed, FAKE_OPENCODE_REFUSE_MODEL_TURN: 'opencode/modelo-que-sumiu', FAKE_OPENCODE_REPLY: 'Resposta do modelo padrão.', FAKE_OPENCODE_LOG: removedLog, FAKE_OPENCODE_ANNOUNCE_MODEL: '1'}});
  const removedPage = await removedApp.firstWindow();
  await statusOnline(removedPage);
  await removedPage.waitForFunction(() => /modelo-que-sumiu/i.test(document.querySelector('#model-indicator .mi-text')?.textContent || ''), undefined, {timeout: 30000});
  assert.equal(SAVE_WARNING.test(await removedPage.locator('#toast').textContent()), false, 'a escrita do modelo não avisa: a recusa só vem no turno');
  const removedBefore = await removedPage.locator('#messages .message.assistant').count();
  await removedPage.locator('#prompt').fill('Explique o limite.');
  await removedPage.locator('#send').click();
  /* #551: a recusa vira marca no diário do próprio turno, não toast. Espera a
     frase aparecer e depois o tempo do aviso antigo passar. */
  await removedPage.waitForFunction((line) => {
    const work = [...document.querySelectorAll('article.work')].at(-1);
    return /Turno interrompido/.test(work?.querySelector('.work-title')?.textContent || '') && work?.textContent?.includes(line);
  }, MARK_FALLBACK, {timeout: 30000});
  const removedDiary = removedPage.locator('article.work').last();
  assert.match(await removedDiary.locator('.work-title').innerText(), /Turno interrompido/, 'o turno recusado tem o mesmo cabeçalho das outras falhas');
  assert.equal(await removedDiary.locator('.work-step[data-status="error"] .step-label').innerText(), 'Erro', 'a marca é um passo de erro do diário');
  assert.match(await removedDiary.locator('.work-step[data-status="error"] .step-text').innerText(), new RegExp(MARK_FALLBACK), 'a linha curta fica no próprio histórico');
  await removedPage.waitForTimeout(4200); // espera fixa: o toast antigo durava 3,2 s + 0,6 s de saída
  assert.equal((await removedPage.locator('#toast').textContent()).trim(), '', 'depois do aviso antigo, nada de toast: a marca é a mensagem');
  await removedPage.waitForFunction(() => document.querySelector('#model-indicator .mi-text')?.textContent.trim() === 'DeepSeek V4.1 Flash Free', undefined, {timeout: 30000});
  assert.equal(await removedPage.locator('#messages .message.assistant').count(), removedBefore, 'nada é reenviado sozinho: sem resposta automática');
  assert.equal(await removedPage.locator('#messages .message.user').count(), 1, 'a pergunta aparece uma vez no histórico da tela');
  assert.doesNotMatch(await removedPage.locator('#messages').innerText(), /Model unavailable/, 'o diário não repete o erro técnico em inglês');
  const sent = prompts(removedLog);
  assert.equal(sent.length, 1, 'o serviço não refaz a pergunta sozinho');
  assert.match(sent[0], /^Explique o limite\./, 'a pergunta original foi preservada');
  assert.deepEqual(modelPosts(removedLog).at(-1), {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}, 'a sessão existente recebeu o padrão');
  assert.equal(fakeRequests(removedLog).some((entry) => entry.method === 'POST' && entry.url === '/api/session'), false, 'a recusa não recria a sessão');
  const removedDeskLog = fs.readFileSync(path.join(removed, 'desk.log'), 'utf8');
  assert.match(removedDeskLog, /Modelo indisponível; troquei para o padrão\. Envie de novo\./, 'o desk.log registra a frase curta');
  assert.match(removedDeskLog, /Model unavailable/, 'o detalhe técnico fica só no desk.log');
  assert.equal(await selectedAfterRefresh(removedPage, 'opencode', 'deepseek-v4.1-flash-free'), JSON.stringify(['opencode', 'deepseek-v4.1-flash-free']), 'o seletor marca o padrão em uso');
  await removedApp.close(); ctx.app = null;

  /* Reabrir a MESMA conversa: a marca é local (o servidor não grava a recusa),
     então precisa voltar do descritor pelo mesmo caminho do diário. */
  const reopenedApp = ctx.app = await launchDesk({runtime: removed, env: {FAKE_OPENCODE_REPLY: 'Resposta do modelo padrão.', FAKE_OPENCODE_LOG: removedLog}});
  const reopenedPage = await reopenedApp.firstWindow();
  await statusOnline(reopenedPage);
  await reopenedPage.waitForFunction((line) => {
    const work = [...document.querySelectorAll('article.work')].at(-1);
    return /Turno interrompido/.test(work?.querySelector('.work-title')?.textContent || '') && work?.textContent?.includes(line);
  }, MARK_FALLBACK, {timeout: 30000});
  const reopenedDiary = reopenedPage.locator('article.work').last();
  assert.equal(await reopenedDiary.getAttribute('data-expanded'), 'true', 'o diário reconstruído abre com o motivo à vista');
  assert.match(await reopenedDiary.locator('.work-step[data-status="error"] .step-text').innerText(), new RegExp(MARK_FALLBACK), 'reabrir mantém a marca do turno recusado');
  assert.equal(await reopenedPage.locator('#messages .message.user').count(), 1, 'e a pergunta continua única');
  /* #651: a seleção recuperada foi gravada no descritor — reabrir mostra o
     padrão no chip, não o modelo recusado de volta. */
  await reopenedPage.waitForFunction(() => document.querySelector('#model-indicator .mi-text')?.textContent.trim() === 'DeepSeek V4.1 Flash Free', undefined, {timeout: 30000});
  await reopenedApp.close(); ctx.app = null;

  /* ---- servidor sem padrão aplicado: o recusado continua visível no chip,
     a marca manda escolher outro e nada é reenviado sozinho (#652) ---- */
  const noDefault = newRuntime('model-no-default');
  seedConversation(noDefault, NO_DEFAULT_SESSION, 'opencode/modelo-que-sumiu');
  const noDefaultLog = path.join(noDefault, 'fake-opencode.jsonl');
  const noDefaultSeed = seedSession(noDefault, NO_DEFAULT_SESSION, {id: 'modelo-que-sumiu', providerID: 'opencode'});
  const noDefaultApp = ctx.app = await launchDesk({runtime: noDefault, env: {FAKE_OPENCODE_SEED: noDefaultSeed, FAKE_OPENCODE_REFUSE_MODEL_TURN: 'opencode/modelo-que-sumiu', FAKE_OPENCODE_DEFAULT_MODEL_STATUS: '503', FAKE_OPENCODE_REPLY: 'não devia responder', FAKE_OPENCODE_LOG: noDefaultLog}});
  const noDefaultPage = await noDefaultApp.firstWindow();
  await statusOnline(noDefaultPage);
  await noDefaultPage.waitForFunction(() => /modelo-que-sumiu/i.test(document.querySelector('#model-indicator .mi-text')?.textContent || ''), undefined, {timeout: 30000});
  await noDefaultPage.locator('#prompt').fill('Pergunta sem padrão.');
  await noDefaultPage.locator('#send').click();
  await noDefaultPage.waitForFunction((line) => {
    const work = [...document.querySelectorAll('article.work')].at(-1);
    return /Turno interrompido/.test(work?.querySelector('.work-title')?.textContent || '') && work?.textContent?.includes(line);
  }, MARK_PICK, {timeout: 30000});
  await pollUntil(() => noDefaultPage.evaluate(async () => (await import('./src/state.mjs')).S.choice.model), (model) => /modelo-que-sumiu/.test(model), {what: 'a escolha continua com o recusado', timeout: 10000});
  assert.equal((await noDefaultPage.locator('#toast').textContent()).trim(), '', 'sem padrão também não há toast: a marca no diário é a mensagem');
  assert.doesNotMatch(await noDefaultPage.locator('#messages').innerText(), /usa o padrão do servidor/, 'a marca não promete o padrão');
  assert.match(await indicatorText(noDefaultPage), /modelo-que-sumiu/, 'o indicador mostra o modelo que continua na sessão (#652)');
  assert.doesNotMatch(await indicatorText(noDefaultPage), /DeepSeek/, 'nenhum padrão inventado aparece no indicador');
  const noDefaultSent = prompts(noDefaultLog);
  assert.equal(noDefaultSent.length, 1, 'sem padrão, nenhuma segunda tentativa');
  assert.match(noDefaultSent[0], /^Pergunta sem padrão\./, 'a pergunta original foi enviada');
  assert.deepEqual(modelPosts(noDefaultLog).at(-1), {id: 'modelo-que-sumiu', providerID: 'opencode'}, 'nenhum padrão inventado foi escrito');
  assert.equal(await selectedAfterRefresh(noDefaultPage, 'opencode', 'deepseek-v4.1-flash-free').catch(() => ''), '', 'o seletor não marca um modelo que não foi aplicado');
  ctx.runtime = noDefault;
  await noDefaultApp.close(); ctx.app = null;
});

console.log('chat-model-persist-ui: ok');
