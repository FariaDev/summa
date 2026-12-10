// Envio ao tutor (`pi-prompt`; #43 fase 2: saiu do main.cjs), com o motor Pi.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ptMatches} from './pt-text.mjs';
import {createRequire} from 'node:module';
import {fakeIpcMain} from './fake-electron-shell.mjs';
import {fakeTutorBridge} from './fake-tutor-bridge.mjs';
import {displayUserText} from '../text.mjs';
import {imageOnlyPrompt} from '../src/image-only-send.mjs';

const require = createRequire(import.meta.url);
const {registerTutorPromptHost} = require('../tutor-prompt-host.cjs');
const {studentTurnText, forgetStudentTurn} = require('../src/student-turn.mts');
/* Catálogo pt-BR: a frase padrão do envio só com imagem (#109) sai daqui. */
const ptBR = require('../src/locales/pt-BR.json');

function tutorPromptHost({engine = 'pi', runtime = '/rt', session = '/s.jsonl', bridge = fakeTutorBridge({get_state: {isStreaming: true}}), authorizePdfs, warmPdf} = {}) {
  const ipcMain = fakeIpcMain();
  const accepted = [];
  const live = {config: {desk: {}}, state: {study: {title: 'Lista 2'}}, courseId: 'calc', courses: [{id: 'calc', name: 'Cálculo'}], session,
    bridge, lastContextKey: '', languageHost: {tutorLanguage: () => 'pt-BR', tutor: () => 'pt-BR', ui: () => 'pt-BR', tutorT: key => ptBR[key]},
    studyServices: {accepted: entry => accepted.push(entry.engine)}};
  registerTutorPromptHost({registrar: ipcMain, live, runtime, FREE_ID: '__free__', allowedXopp: new Set(), ggb: {newRequest() {}}, appendLog: () => {},
    engine: () => engine, connect: () => bridge, promptImages: () => [], validPdf: file => file, authorizePdfs, assertNoFreeMutation() {}, assertNoNav() {}, warmPdf});
  return {ipcMain, bridge, live, accepted};
}

test('pi-prompt manda texto com ref e contexto e marca o contexto no aceite', async () => {
  const {ipcMain, bridge, live, accepted} = tutorPromptHost();
  let sent = null;
  bridge.request = async (method, params) => { bridge.seen.push(method); if (method === 'prompt') sent = params; return method === 'get_state' ? {isStreaming: true} : {}; };
  const out = await ipcMain.invoke('pi-prompt', {text: 'me ajuda', refs: [{path: '/p/Limites.pdf', page: 3}]});
  assert.equal(out.streaming, true);
  assert.match(sent.message, /^me ajuda/);
  assert.match(sent.message, /\/p\/Limites\.pdf#page=3/);
  assert.match(sent.message, /Cálculo/);
  assert.notEqual(live.lastContextKey, '', 'o aceite grava a chave do contexto enviado');
  assert.deepEqual(accepted, ['pi']);
});

/* Tentativas do Conferir (rodada 4): a captura (imagem com `capturedAt`) vira
   tentativa do exercício nas Estatísticas; imagem colada não. */
test('pi-prompt com captura do Conferir registra a tentativa e o exercício no aceite', async () => {
  const {ipcMain, bridge, live} = tutorPromptHost();
  const entries = [];
  live.studyServices.accepted = entry => entries.push(entry);
  bridge.request = async (method) => method === 'get_state' ? {isStreaming: true} : {};
  await ipcMain.invoke('pi-prompt', {text: 'confere?', images: [{dataUrl: 'data:image/png;base64,AAAA', capturedAt: 1700000000000, exercise: 'Lista 2 · Q3', app: 'Xournal++'}]});
  await ipcMain.invoke('pi-prompt', {text: 'e esta?', images: [{dataUrl: 'data:image/png;base64,AAAA'}]});
  assert.deepEqual(entries.map(({attempt, exercise}) => ({attempt, exercise})), [{attempt: 1, exercise: 'Lista 2 · Q3'}, {attempt: undefined, exercise: undefined}]);
});

/* #536: a aba Livre não tem Caderno, então não guarda fala para a proposta. */
test('aba Livre não guarda a fala para a proposta de revisão (#536)', async () => {
  forgetStudentTurn();
  const {ipcMain, bridge, live} = tutorPromptHost();
  live.courseId = '__free__';
  bridge.request = async (method) => method === 'get_state' ? {isStreaming: true} : {};
  await ipcMain.invoke('pi-prompt', {text: 'conversa livre'});
  assert.equal(studentTurnText(live.session), '');
});

test('matéria guarda a fala para a proposta de revisão (#536)', async () => {
  forgetStudentTurn();
  const {ipcMain, bridge, live} = tutorPromptHost();
  bridge.request = async (method) => method === 'get_state' ? {isStreaming: true} : {};
  await ipcMain.invoke('pi-prompt', {text: 'me ajuda na revisão'});
  assert.match(studentTurnText(live.session), /me ajuda na revisão/);
});

/* #109: só imagem, sem texto. O motor recebe a frase padrão; o que o aluno digitou (nada) não entra. */
test('pi-prompt só com imagem manda a frase padrão ao motor (#109)', async () => {
  const {ipcMain, bridge} = tutorPromptHost();
  let sent = null;
  bridge.request = async (method, params) => { if (method === 'prompt') sent = params; return method === 'get_state' ? {isStreaming: true} : {}; };
  await ipcMain.invoke('pi-prompt', {text: '', images: [{dataUrl: 'data:image/png;base64,AAAA'}]});
  assert.equal(sent.message.split('\n\n')[0], imageOnlyPrompt(ptBR['send.imageOnly']), 'a marca e a frase padrão abrem a mensagem, sem texto do aluno antes delas');
});

test('depois do reload a bolha de só-imagem não mostra a frase padrão (#109)', async () => {
  const {ipcMain, bridge} = tutorPromptHost();
  let sent = null;
  bridge.request = async (method, params) => { if (method === 'prompt') sent = params; return method === 'get_state' ? {isStreaming: true} : {}; };
  await ipcMain.invoke('pi-prompt', {text: '', images: [{dataUrl: 'data:image/png;base64,AAAA'}], refs: [{path: '/p/Limites.pdf', page: 3}]});
  assert.match(sent.message, /\/p\/Limites\.pdf#page=3/, 'o contexto vai depois da frase padrão');
  assert.equal(displayUserText(sent.message), '', 'a bolha fica só com a imagem');
});

test('pi-prompt com texto digitado e imagem não troca o texto pela frase padrão (#109)', async () => {
  const {ipcMain, bridge} = tutorPromptHost();
  let sent = null;
  bridge.request = async (method, params) => { if (method === 'prompt') sent = params; return method === 'get_state' ? {isStreaming: true} : {}; };
  await ipcMain.invoke('pi-prompt', {text: 'o que é isto?', images: [{dataUrl: 'data:image/png;base64,AAAA'}]});
  assert.match(sent.message, /^o que é isto\?/);
  assert.doesNotMatch(sent.message, /Responda de acordo/);
});

test('pi-prompt recusa texto que não é string', async () => {
  const {ipcMain} = tutorPromptHost();
  await assert.rejects(async () => ipcMain.invoke('pi-prompt', {text: 42}), ptMatches(/pi-prompt: text recebeu 42; esperado string\(0\.\./));
});

test('ref sem caminho devolve o aviso traduzido, não um TypeError (regressão da #43 fase 2)', async () => {
  /* `let message=payload.text` sombreava a função `message` do i18n: a ref
     inválida virava "message is not a function". */
  const {ipcMain} = tutorPromptHost();
  const {message} = require('../src/i18n.mjs');
  await assert.rejects(async () => ipcMain.invoke('pi-prompt', {text: 'oi', refs: [{page: 1}]}), error => {
    assert.equal(error.message, message('err.ref.reselect'));
    return true;
  });
});

/* #70: o `read` do OpenCode não tem página e procurava `….pdf#page=53`; a
   referência vai com o caminho limpo e a página à parte. */
test('pi-prompt no OpenCode manda a referência com o caminho limpo', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const conversations = require('../src/agents/conversations.cjs');
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-prompt-oc-'));
  try {
    const session = conversations.createNativeConversation({runtime, courseId: 'calc', engine: 'opencode'});
    const sent = [];
    const bridge = {uncertain: false, adapter: {snapshot: () => ({busy: true})},
      request: async (method, params) => { sent.push(params); return {}; }};
    const {ipcMain} = tutorPromptHost({engine: 'opencode', runtime, session, bridge});
    const out = await ipcMain.invoke('pi-prompt', {text: 'confere', refs: [{path: '/p/Apostila de M03.pdf', page: 53}]});
    assert.equal(out.streaming, true);
    assert.match(sent[0].message, /\/p\/Apostila de M03\.pdf \(p\. 53\)/);
    assert.doesNotMatch(sent[0].message, /#page=/);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

const attachedPdf = {name: 'Aula.pdf', path: '/tmp/fora/Aula.pdf', pages: 12};

test('pi-prompt manda o PDF anexado como referência e nomeia mesa_ler_pdf', async () => {
  const {ipcMain, bridge} = tutorPromptHost({authorizePdfs(raw) {
    assert.deepEqual(raw, [attachedPdf]);
    return [attachedPdf];
  }});
  let sent = null;
  bridge.request = async (method, params) => { if (method === 'prompt') sent = params; return method === 'get_state' ? {isStreaming: false} : {}; };
  await ipcMain.invoke('pi-prompt', {text: 'explica', pdfs: [attachedPdf]});
  assert.match(sent.message, /^explica/);
  assert.match(sent.message, /\[PDFs anexados a esta mensagem\]\n  · Aula\.pdf \(12 páginas\) — \/tmp\/fora\/Aula\.pdf\n/);
  assert.match(sent.message, /mesa_ler_pdf/);
  assert.doesNotMatch(sent.message, /%PDF/);
  assert.doesNotMatch(sent.message, /mcp__mesa__ler_pdf/);
});

test('opencode recebe a referência do PDF; o read nativo não ganha esse caminho', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const conversations = require('../src/agents/conversations.cjs');
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-prompt-pdf-'));
  try {
    for (const engine of ['opencode']) {
      const session = conversations.createNativeConversation({runtime, courseId: 'calc', engine});
      const sent = [];
      const bridge = {uncertain: false, adapter: {snapshot: () => ({busy: false})},
        request: async (_method, params) => { sent.push(params); return {}; }};
      const {ipcMain} = tutorPromptHost({engine, runtime, session, bridge, authorizePdfs: () => [attachedPdf]});
      await ipcMain.invoke('pi-prompt', {text: 'lê', refs: [{path: '/lib/Livro.pdf', page: 2}], pdfs: [attachedPdf]});
      assert.match(sent.at(-1).message, /\/tmp\/fora\/Aula\.pdf/);
      assert.doesNotMatch(sent.at(-1).message, /%PDF/);
      assert.match(sent.at(-1).message, /mesa_ler_pdf/);
      assert.doesNotMatch(sent.at(-1).message, /mcp__mesa__ler_pdf/);
      assert.match(sent.at(-1).message, /\/lib\/Livro\.pdf \(p\. 2\)/);
    }
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

/* Sessão legada sem registro (atualização da 1.5.2): o envio não liga motor
   nenhum e a recusa é a mensagem única de registro ausente, retryable. */
test('sessão antiga sem registro não envia e responde retryable', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-prompt-legado-'));
  try {
    const session = path.join(runtime, 'conversations', 'claude-11111111-2222-4333-8444-555555555555.json');
    let requested = false;
    const bridge = {uncertain: false, adapter: {snapshot: () => ({busy: false})},
      request: async () => { requested = true; return {}; }};
    const {ipcMain} = tutorPromptHost({engine: 'claude', runtime, session, bridge});
    const out = await ipcMain.invoke('pi-prompt', {text: 'continua? '});
    assert.equal(out.sent, false);
    assert.equal(out.retryable, true);
    const {message} = require('../src/i18n.mjs');
    assert.equal(out.error, message('err.opencode.recordMissing'), 'a mesma mensagem de registro ausente do OpenCode');
    assert.match(ptBR['err.opencode.recordMissing'], /registro desta sessão está indisponível/);
    assert.equal(requested, false, 'nada foi ao motor');
    assert.equal(fs.existsSync(session), false, 'nenhum arquivo foi criado no lugar');
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

test('OpenCode aquece o PDF citado sem colocar o texto na mensagem', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const conversations = require('../src/agents/conversations.cjs');
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-prompt-warm-'));
  const warmed = [];
  try {
    const session = conversations.createNativeConversation({runtime, courseId: 'calc', engine: 'opencode'});
    const sent = [];
    const bridge = {uncertain: false, adapter: {snapshot: () => ({busy: false})},
      request: async (_method, params) => { sent.push(params); return {}; }};
    const {ipcMain} = tutorPromptHost({engine: 'opencode', runtime, session, bridge, warmPdf: (request) => warmed.push(request)});
    const out = await ipcMain.invoke('pi-prompt', {text: 'confere', refs: [{path: '/p/Apostila de M03.pdf', page: 53}]});
    assert.equal(out.streaming, false);
    assert.match(sent[0].message, /\/p\/Apostila de M03\.pdf \(p\. 53\)/);
    assert.doesNotMatch(sent[0].message, /Limites fundamentais/);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(warmed, [{file: '/p/Apostila de M03.pdf', first: 53}]);
    warmed.length = 0;
    assert.deepEqual(await ipcMain.invoke('tutor-warm', [{path: '/p/Outro.pdf', page: 2}]), {warmed: true});
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(warmed, [{file: '/p/Outro.pdf', first: 2}]);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
});

/* Teto de salvar_nota (auditoria de segurança): cada mensagem aceita do aluno
   abre um turno novo no teto; resultado de cartão não é turno e não abre. */
test('pi-prompt aceito abre turno novo; resultado de cartão não abre', async () => {
  const ipcMain = fakeIpcMain();
  const live = {config: {desk: {}}, state: {study: {title: ''}}, courseId: 'calc', courses: [{id: 'calc', name: 'Cálculo'}], session: '/s.jsonl',
    bridge: fakeTutorBridge({get_state: {isStreaming: true}}), lastContextKey: '',
    languageHost: {tutorLanguage: () => 'pt-BR', tutor: () => 'pt-BR', ui: () => 'pt-BR'},
    studyServices: {accepted() {}, newStudentTurnCalls: 0, newStudentTurn() { this.newStudentTurnCalls += 1; }}};
  live.bridge.request = async () => ({});
  const api = registerTutorPromptHost({registrar: ipcMain, live, runtime: '/rt', FREE_ID: '__free__', allowedXopp: new Set(), ggb: {newRequest() {}}, appendLog: () => {},
    engine: () => 'pi', connect: () => live.bridge, promptImages: () => [], validPdf: (file) => file, assertNoFreeMutation() {}, assertNoNav() {}});
  await ipcMain.invoke('pi-prompt', {text: 'oi'});
  assert.equal(live.studyServices.newStudentTurnCalls, 1, 'mensagem do aluno abre turno novo');
  await api.sendText('[Resultado do cartão: card-x]');
  assert.equal(live.studyServices.newStudentTurnCalls, 1, 'resultado de cartão não abre turno novo');
});

/* #228: a sessão Livre ligada a uma matéria diz o nome dela, menos com o contexto de estudo desligado. */
test('pi-prompt na Livre ligada nomeia a matéria só com o contexto de estudo ligado', async () => {
  for (const studyContext of [true, false]) {
    const {ipcMain, bridge, live} = tutorPromptHost();
    let sent = null;
    bridge.request = async (method, params) => { if (method === 'prompt') sent = params; return method === 'get_state' ? {isStreaming: true} : {}; };
    Object.assign(live, {courseId: '__free__', freeSessionId: 'livre-1', config: {desk: {studyContext}}});
    live.state.free = {sessions: {'livre-1': {linked: [{courseId: 'calc', session: '/curso.jsonl'}]}}};
    await ipcMain.invoke('pi-prompt', {text: 'oi'});
    if (studyContext) assert.match(sent.message, /Cálculo/);
    else assert.doesNotMatch(sent.message, /Cálculo/);
  }
});
