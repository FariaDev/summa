// Host de matéria e estado da mesa (#43 fase 2: saiu do main.cjs). Runtime
// sintético em pasta temporária; o `live` é um objeto simples no lugar do main.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {spawnFakeXournalpp} from './fake-xournalpp-spawn.mjs';
import {fakeEnospcWriteFileSync} from './fake-enospc-fs.mjs';

const require = createRequire(import.meta.url);
const {createCourseStateHost} = require('../course-state-host.cjs');
const {createPdfGrants} = require('../pdf-grants.cjs');
const {historyIdentity} = require('../src/history-identity.cjs');
const resume = require('../resume.cjs');

const dirs = [];
after(() => { for (const dir of dirs) fs.rmSync(dir, {recursive: true, force: true}); });

/** Cache do GeoGebra em memória, no formato de ggb-cache.cjs. */
function memoryGgbCache() {
  const saved = new Map();
  return {saved, persist: (id, value) => saved.set(id, value), read: id => saved.get(id) || '', remember: (id, value) => saved.set(id, value)};
}

function courseStateHost({runtime: runtimeOverride, courseStates = {}, live: liveOverrides = {}, resumeSession = (file) => file, conversationData = () => ({}), trimMessageImages, historyIdentity: identityOf, allowedXopp = new Set(), appendLog = () => {}, onDeskSaveStuck = () => {}, persistFreeSession, freeSessionList, freeWorkspacePayload, sessionInfo, previewFile} = {}) {
  const runtime = runtimeOverride || fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-course-state-'));
  dirs.push(runtime);
  const live = {config: {courses: []}, courses: [{id: 'calc', name: 'Cálculo', path: path.join(runtime, 'calc')}, {id: 'fis', name: 'Física', path: ''}],
    courseId: 'calc', course: '', session: path.join(runtime, 'a.jsonl'), state: {theme: 'dark', study: {}, pdfs: []}, win: null, freeSessionId: '',
    freeMutation: false, deferredPersist: false, lastPersist: '', languageHost: {payload: () => ({lang: 'pt-BR'})}, ...liveOverrides};
  const ggbCache = memoryGgbCache();
  const calls = [];
  const allowed = new Set();
  const host = createCourseStateHost({live, runtime, FREE_ID: '__free__', stateFile: path.join(runtime, 'desk.json'), courseStates,
    allowed, pdfGrants: createPdfGrants({allowed}), allowedXopp, ggb: {resetRestored: () => calls.push('ggb-reset')}, ggbCache, appendLog, onDeskSaveStuck,
    previewFile: previewFile || (() => ''), sessionInfo: sessionInfo || (() => ({})), conversationData, piBinary: () => '', newSessionPath: (courseId) => path.join(runtime, `pi-${courseId}.jsonl`), resumeSession, freeSessionList: freeSessionList || (() => []),
    ...(trimMessageImages ? {trimMessageImages} : {}), ...(identityOf ? {historyIdentity: identityOf} : {}),
    persistFreeSession: persistFreeSession || (() => calls.push('free-persist')), applyFreeCourse: () => calls.push('free-apply'), freeWorkspacePayload: freeWorkspacePayload || (() => null),
    captureAvailable: () => false, deskVersionLabel: () => 'v-teste'});
  return {host, live, runtime, courseStates, ggbCache, calls, allowedXopp, allowed};
}

test('persist grava o desk.json da matéria e guarda o último payload', () => {
  const {host, live, runtime, courseStates} = courseStateHost();
  host.persist();
  const written = fs.readFileSync(path.join(runtime, 'desk.json'), 'utf8');
  assert.equal(JSON.parse(written).courseId, 'calc');
  assert.equal(live.lastPersist, written, 'o mesmo payload não é regravado na próxima chamada');
  assert.ok(courseStates.calc, 'o estado da matéria ativa entra em courseStates');
});

test('persist durante mutação Livre só adia; com force grava', () => {
  const {host, live, runtime} = courseStateHost({live: {freeMutation: true}});
  host.persist();
  assert.equal(live.deferredPersist, true);
  assert.equal(fs.existsSync(path.join(runtime, 'desk.json')), false);
  host.persist(true);
  assert.ok(fs.existsSync(path.join(runtime, 'desk.json')));
});

test('uma captura atrasada do GeoGebra atualiza só a sessão Livre de origem no desk.json', () => {
  const {host, live, runtime, calls} = courseStateHost({live: {
    courseId: '__free__', freeSessionId: 'a',
    state: {ggbBase64: 'old-A', free: {activeId: 'a', sessions: {a: {draft: 'A'}, b: {draft: 'B', ggbBase64: 'board-B'}}}},
  }});
  const target = host.captureGgbSnapshotTarget();
  live.freeSessionId = 'b';
  live.state.free.activeId = 'b';
  live.state.ggbBase64 = 'board-B';
  assert.equal(target.save('board-A'), true);
  const {free} = JSON.parse(fs.readFileSync(path.join(runtime, 'desk.json'), 'utf8'));
  assert.deepEqual(free, {activeId: 'b', sessions: {
    a: {draft: 'A', ggbBase64: 'board-A'}, b: {draft: 'B', ggbBase64: 'board-B'},
  }});
  assert.equal(live.state.ggbBase64, 'board-B');
  assert.deepEqual(calls, []);
});

test('applyCourse troca para a matéria salva e Livre vai para o host da aba Livre', () => {
  const {host, live, calls} = courseStateHost({courseStates: {fis: {session: '/x/fis.jsonl', draft: 'equação', pdfs: []}}});
  host.applyCourse('fis');
  assert.equal(live.courseId, 'fis');
  assert.equal(live.session, '/x/fis.jsonl');
  assert.equal(live.state.draft, 'equação');
  assert.equal(live.state.theme, 'dark');
  host.applyCourse('__free__');
  assert.deepEqual(calls, ['ggb-reset', 'free-apply']);
  host.applyCourse('sumiu');
  assert.equal(live.courseId, '');
});

test('applyCourse passa a sessão salva pelo resumeSession: marcador Pi vazio não ressuscita (#93)', () => {
  const calls = [];
  const empty = path.join(os.tmpdir(), `mesa-pi-vazio-${process.pid}-${Date.now()}.jsonl`);
  fs.writeFileSync(empty, '');
  try {
    const {host, live, runtime} = courseStateHost({courseStates: {fis: {session: empty}}, resumeSession: (file, courseId) => {
      calls.push([file, courseId]);
      return file ? path.join(runtime, 'opencode-novo.json') : path.join(runtime, `pi-${courseId}.jsonl`);
    }});
    host.applyCourse('fis');
    assert.deepEqual(calls, [[empty, 'fis']], 'a troca de matéria usa a MESMA normalização da abertura');
    assert.equal(live.session, path.join(runtime, 'opencode-novo.json'));
    assert.equal(fs.readFileSync(empty, 'utf8'), '', 'o arquivo da sessão antiga nunca é tocado');
  } finally {
    fs.rmSync(empty, {force: true});
  }
});

test('rememberPdfModel lembra o modelo por matéria e ignora modelo desconhecido', () => {
  const {host} = courseStateHost();
  host.rememberPdfModel({model: 'nao-existe'});
  assert.equal(host.lastPdfModel(), null);
  const known = require('../material-model.cjs').MODEL_IDS[0];
  host.rememberPdfModel({model: known});
  assert.equal(host.lastPdfModel().model, known);
});

test('initialData manda marcador de mídia mas calcula a identidade sobre o conteúdo completo (#121)', () => {
  const messages = [{role: 'user', content: [{type: 'text', text: 'Pergunta'}, {type: 'image', data: 'aW1n', mimeType: 'image/png'}]}];
  const {host, live} = courseStateHost({live: {session: '/rt/conversations/claude-a.json'}, conversationData: () => ({messages, cards: []}), trimMessageImages: (list) => list, historyIdentity});
  const payload = host.initialData();
  assert.equal(payload.messages[0].content[1].data, undefined, 'o base64 não vai no payload');
  assert.match(payload.messages[0].content[1].url, /^mesa-history-media:hm-[0-9a-f]{32}/);
  assert.equal(payload.historyIdentity, historyIdentity({session: live.session, messages, cards: []}), 'a identidade continua sendo a do conteúdo completo');
});

test('initialData monta o payload da matéria com sessão, versão e matérias', () => {
  const {host, live} = courseStateHost();
  const payload = host.initialData();
  assert.equal(payload.course, 'Cálculo');
  assert.equal(payload.session, live.session);
  assert.equal(payload.deskVersion, 'v-teste');
  assert.deepEqual(payload.courses.map(item => item.id), ['__free__', 'calc', 'fis']);
  assert.equal(host.materialContext(), 'Cálculo');
});

test('resumePayload não autoriza .xopp externo sem concessão', () => {
  const {host, runtime, allowedXopp} = courseStateHost();
  const xopp = path.join(runtime, 'fora.xopp');
  fs.writeFileSync(xopp, 'caderno');
  resume.saveResume(runtime, 'calc', {stopped: 'onde parei', next: 'próximo passo', xopp});

  const payload = host.resumePayload();
  assert.equal(payload.xopp, '');
  assert.equal(allowedXopp.has(xopp), false);
});

test('resumePayload permite .xopp externo escolhido no estado de sessão da matéria', () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-course-state-xopp-'));
  const xopp = path.join(runtime, 'fora.xopp');
  fs.writeFileSync(xopp, 'caderno');
  const {host, allowedXopp} = courseStateHost({runtime, courseStates: {calc: {sessionStudies: {'/sessao': {xopp}}}}});
  resume.saveResume(runtime, 'calc', {stopped: 'onde parei', next: 'próximo passo', xopp});

  const payload = host.resumePayload();
  assert.equal(payload.xopp, xopp);
  assert.equal(allowedXopp.has(xopp), true);
});

test('resumePayload mantém .xopp externo que já está autorizado', () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-course-state-xopp-'));
  const xopp = path.join(runtime, 'fora.xopp');
  fs.writeFileSync(xopp, 'caderno');
  const allowedXopp = new Set([xopp]);
  const {host} = courseStateHost({runtime, allowedXopp});
  resume.saveResume(runtime, 'calc', {stopped: 'onde parei', next: 'próximo passo', xopp});

  assert.equal(host.resumePayload().xopp, xopp);
});

test('resumePayload guarda o canônico do .xopp atrás de symlink', async () => {
  const {gzipSync} = await import('node:zlib');
  const {readNotebookPage} = await import('../src/extensions/summa-mcp/notebook-tool.mjs');
  const {fileURLToPath} = await import('node:url');
  const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-xournalpp.mjs');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-course-sym-'));
  dirs.push(base);
  try {
    const xml = `<?xml version="1.0" standalone="no"?>\n<xournal version="4">\n<page width="595.00" height="842.00">\n<background type="solid" color="#ffffffff" style="plain"/>\n<layer>\n<text fn="" size="12" color="#000000" font="Sans" x="100.00" y="100.00">Página</text>\n</layer>\n</page>\n</xournal>\n`;
    const real = path.join(base, 'real', 'aula.xopp');
    fs.mkdirSync(path.dirname(real), {recursive: true});
    fs.writeFileSync(real, gzipSync(xml));
    const link = path.join(base, 'cofre', 'aula.xopp');
    fs.mkdirSync(path.dirname(link), {recursive: true});
    fs.symlinkSync(real, link);
    const {createCourseStateHost: makeHost} = require('../course-state-host.cjs');
    const {createPdfGrants: makeGrants} = require('../pdf-grants.cjs');
    const resume = require('../resume.cjs');
    const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-course-rt-'));
    dirs.push(runtime);
    const live = {config: {courses: []}, courses: [{id: 'calc', name: 'Cálculo', path: base}], courseId: 'calc', course: base, session: path.join(runtime, 'a.jsonl'), state: {theme: 'dark', study: {}, pdfs: []}, win: null, freeSessionId: '', freeMutation: false, deferredPersist: false, lastPersist: '', languageHost: {payload: () => ({lang: 'pt-BR'})}};
    const allowedXopp = new Set();
    const allowed = new Set();
    const host = makeHost({live, runtime, FREE_ID: '__free__', stateFile: path.join(runtime, 'desk.json'), courseStates: {}, allowed, pdfGrants: makeGrants({allowed}), allowedXopp, ggb: {resetRestored: () => {}}, ggbCache: {persist: () => {}, read: () => '', remember: () => {}}, appendLog: () => {}, previewFile: () => '', sessionInfo: () => ({}), conversationData: () => ({}), resumeSession: (file) => file, freeSessionList: () => [], persistFreeSession: () => {}, applyFreeCourse: () => {}, freeWorkspacePayload: () => null, captureAvailable: () => false, deskVersionLabel: () => 'v-teste'});
    resume.saveResume(runtime, 'calc', {stopped: 'onde parei', next: 'próximo passo', xopp: link, pages: []});
    const payload = host.resumePayload();
    assert.equal(payload.xopp, link);
    assert.equal(allowedXopp.has(fs.realpathSync.native(real)), true, 'o canônico entra na lista');
    const ok = await readNotebookPage({caminho: link, pagina: 1}, {allowedXopp: [...allowedXopp], xournalPath: FAKE, spawnProcess: spawnFakeXournalpp});
    assert.equal(ok.page, 1);
  } finally {
  }
});

/* Falha de disco ao gravar o desk.json (#falhas, cenário 3/5): a escrita falha
   (o caminho virou uma pasta), o payload NÃO é marcado como gravado, o erro
   entra no log do host e o próximo persist grava o estado de verdade. Antes,
   o writeFileSync direto marcava `lastPersist` antes de tentar e o erro ia
   para o console: a versão daquele estado se perdia em silêncio. */
test('falha ao gravar o desk.json avisa no log, não marca o payload e tenta de novo', () => {
  const logs = [];
  const {host, live, runtime} = courseStateHost({appendLog: (area, line) => logs.push(`${area}: ${line}`)});
  host.persist();
  const stateFile = path.join(runtime, 'desk.json');
  const before = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.equal(before.theme, 'dark');
  fs.unlinkSync(stateFile);
  fs.mkdirSync(stateFile);
  fs.writeFileSync(path.join(stateFile, 'marcador.txt'), 'não apagar');
  live.state.theme = 'light';
  host.persist();
  assert.equal(fs.readFileSync(path.join(stateFile, 'marcador.txt'), 'utf8'), 'não apagar', 'a falha não destrói o que já estava no caminho');
  assert.ok(logs.some((line) => line.includes('desk.json')), `o log do host registra a falha: ${logs.join(' | ')}`);
  fs.rmSync(stateFile, {recursive: true});
  host.persist();
  const retried = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.equal(retried.theme, 'light', 'a nova tentativa grava o estado que falhou antes');
});

/* Disco cheio no meio da escrita direta (#falhas, cenário 3): o arquivo nunca
   fica truncado — ou o conteúdo novo inteiro entra, ou o antigo fica intacto
   e legível. */
test('disco cheio no meio da gravação do desk.json nunca deixa JSON truncado', (t) => {
  const {host, live, runtime} = courseStateHost();
  host.persist();
  const stateFile = path.join(runtime, 'desk.json');
  live.state.theme = 'light';
  t.mock.method(fs, 'writeFileSync', fakeEnospcWriteFileSync(fs.writeFileSync, (target) => target === stateFile));
  host.persist();
  t.mock.restoreAll();
  const raw = fs.readFileSync(stateFile, 'utf8');
  assert.notEqual(raw, 'PARCIAL', 'a escrita parcial do disco cheio não vira o desk.json');
  const parsed = JSON.parse(raw);
  assert.ok(parsed.theme === 'dark' || parsed.theme === 'light', `o desk.json fica legível (veio ${parsed.theme})`);
  assert.deepEqual(fs.readdirSync(runtime).filter((name) => name.includes('.tmp-')), [], 'nenhum temporário fica para trás');
});

/* Runtime removido com o app aberto (#falhas, cenário 5): o próximo persist
   recria a pasta e grava o estado, em vez de perder a sessão em silêncio. */
test('runtime removido com o app aberto é recriado no próximo persist', () => {
  const {host, live, runtime} = courseStateHost();
  host.persist();
  fs.rmSync(runtime, {recursive: true, force: true});
  live.state.theme = 'light';
  host.persist();
  const recreated = JSON.parse(fs.readFileSync(path.join(runtime, 'desk.json'), 'utf8'));
  assert.equal(recreated.courseId, 'calc', 'o estado volta a gravar na pasta recriada');
  assert.equal(recreated.theme, 'light');
});

/* Aviso persistente de falha repetida ao salvar (#falhas item 1): abaixo de
   3 falhas seguidas só há log e nova tentativa; na terceira, um aviso só;
   falhas seguintes não repetem; o primeiro sucesso limpa. Três separa o
   bloqueio passageiro (antivírus segurando o arquivo) da falha persistente
   (disco cheio, permissão) sem avisar por susto curto. */
test('aviso de salvamento nasce na terceira falha seguida e some no sucesso', () => {
  const stuckCalls = [];
  const {host, live, runtime} = courseStateHost({onDeskSaveStuck: (stuck) => stuckCalls.push(stuck)});
  host.persist();
  const stateFile = path.join(runtime, 'desk.json');
  fs.unlinkSync(stateFile);
  fs.mkdirSync(stateFile);
  live.state.theme = 'light';
  host.persist();
  host.persist();
  assert.deepEqual(stuckCalls, [], 'duas falhas seguidas ainda não avisam');
  host.persist();
  assert.deepEqual(stuckCalls, [true], 'a terceira falha seguida mostra o aviso uma vez');
  host.persist();
  host.persist();
  assert.deepEqual(stuckCalls, [true], 'falhas seguintes não repetem o aviso');
  fs.rmSync(stateFile, {recursive: true});
  host.persist();
  assert.deepEqual(stuckCalls, [true, false], 'a gravação bem-sucedida limpa o aviso');
  host.persist();
  assert.deepEqual(stuckCalls, [true, false], 'persist sem mudança não volta a avisar');
});

/* Mutantes (#546): sessões da matéria, captura atrasada do GeoGebra, payload
   do desk.json e concessões do caderno de retomada. */
const {cleanStudy} = require('../study.cjs');
const bookmarks = require('../bookmarks.cjs');

test('sessionStudy volta o estudo guardado da sessão e o vazio para sessão desconhecida', () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-csh-study-'));
  dirs.push(runtime);
  const xopp = path.join(runtime, 'caderno.xopp');
  fs.writeFileSync(xopp, 'caderno');
  const courseStates = {calc: {sessionStudies: {'/s1.jsonl': {title: 'Limites', xopp}}}};
  const {host} = courseStateHost({runtime, courseStates, live: {session: '/s1.jsonl'}});
  assert.equal(host.sessionStudy().title, 'Limites', 'sem argumento vale a sessão viva');
  assert.equal(host.sessionStudy('/s1.jsonl').xopp, xopp, 'caderno existente é conservado');
  assert.deepEqual(host.sessionStudy('/sumiu.jsonl'), cleanStudy({}), 'sessão sem registro volta ao estudo vazio');
});

test('courseSessions descarta caminho sumido, funde a sessão viva e ordena da mais nova', () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-csh-sessions-'));
  dirs.push(runtime);
  const f1 = path.join(runtime, 'a.jsonl');
  const f2 = path.join(runtime, 'b.jsonl');
  const viva = path.join(runtime, 'c.jsonl');
  for (const file of [f1, f2, viva]) fs.writeFileSync(file, '{}\n');
  const missing = path.join(runtime, 'sumiu.jsonl');
  const courseStates = {calc: {sessions: [
    {path: f1, started: 100, preview: 'pre-a'},
    {path: missing, started: 9999, preview: 'pre-x'},
    {path: f2, started: 300, preview: 'pre-b'},
  ]}};
  const {host} = courseStateHost({runtime, courseStates, live: {session: viva},
    previewFile: (file) => (file === viva ? 'pre-viva' : ''),
    sessionInfo: () => ({engine: 'claude'})});
  const sessions = host.courseSessions();
  assert.deepEqual(sessions.map((s) => s.path).sort(), [f1, f2, viva].sort(), 'a sumida não aparece');
  const startedList = sessions.map((s) => s.started || 0);
  assert.deepEqual(startedList, [...startedList].sort((a, b) => b - a), 'da mais nova para a mais antiga');
  const byPath = new Map(sessions.map((s) => [s.path, s]));
  assert.equal(byPath.get(f1).preview, 'pre-a', 'prévia guardada fica');
  assert.equal(byPath.get(viva).preview, 'pre-viva', 'sessão viva sem prévia guardada ganha a do arquivo');
  assert.ok(sessions.every((s) => s.engine === 'claude'), 'o sessionInfo funde em todas');
  assert.ok(sessions.every((s) => typeof s.label === 'string' && s.label.length > 0), 'toda sessão tem rótulo');
});

test('courseSessions na Livre é a lista do host da aba Livre', () => {
  const freeList = [{path: '/livre.jsonl', label: 'Livre'}];
  const {host} = courseStateHost({live: {courseId: '__free__'}, freeSessionList: () => freeList});
  assert.equal(host.courseSessions(), freeList);
});

test('rememberSession guarda a viva no fim, sem duplicar e sem caminho sumido', () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-csh-remember-'));
  dirs.push(runtime);
  const f1 = path.join(runtime, 'a.jsonl');
  const f2 = path.join(runtime, 'b.jsonl');
  fs.writeFileSync(f1, '{}\n');
  fs.writeFileSync(f2, '{}\n');
  const missing = path.join(runtime, 'sumiu.jsonl');
  const courseStates = {calc: {sessions: [
    {path: f1, started: 1, preview: 'velha'},
    {path: missing, started: 2, preview: 'sumida'},
    {path: f2, started: 3, preview: 'pre-b'},
  ]}};
  const {host} = courseStateHost({runtime, courseStates, live: {session: f1}, previewFile: () => 'pre-nova'});
  host.rememberSession();
  const saved = courseStates.calc.sessions;
  assert.deepEqual(saved.map((s) => s.path), [f2, f1], 'a viva vai para o fim, a sumida sai');
  assert.equal(saved[1].preview, 'pre-nova', 'a prévia é a do arquivo agora');
  assert.ok(saved[1].started > 3, 'o carimbo é o da sessão');
});

test('rememberSession sem sessão viva não toca no estado', () => {
  const courseStates = {};
  const {host} = courseStateHost({courseStates, live: {session: ''}});
  host.rememberSession();
  assert.deepEqual(courseStates, {});
});

test('persist da Livre que falha avisa no log e o desk.json continua gravando', () => {
  const logs = [];
  const {host, runtime} = courseStateHost({
    live: {courseId: '__free__'},
    persistFreeSession: () => { throw new Error('store da Livre quebrou'); },
    appendLog: (area, line) => logs.push(`${area}: ${line}`),
  });
  host.persist();
  assert.ok(logs.some((line) => line.startsWith('free:') && line.includes('store da Livre quebrou')), `o log guarda a falha: ${logs.join(' | ')}`);
  const saved = JSON.parse(fs.readFileSync(path.join(runtime, 'desk.json'), 'utf8'));
  assert.equal(saved.courseId, '__free__', 'o estado do app não é derrubado pela Livre');
});

test('payload já gravado não é escrito de novo; mudando o estado, grava', () => {
  const logs = [];
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-csh-dedup-'));
  dirs.push(runtime);
  const sessionPath = path.join(runtime, 'a.jsonl');
  fs.writeFileSync(sessionPath, '{}\n');
  const courseStates = {calc: {sessions: [{path: sessionPath, started: 42, preview: 'pre-a'}]}};
  const {host, live} = courseStateHost({runtime, courseStates, live: {session: sessionPath}, appendLog: (area, line) => logs.push(`${area}: ${line}`)});
  host.persist();
  const stateFile = path.join(runtime, 'desk.json');
  fs.unlinkSync(stateFile);
  fs.mkdirSync(stateFile);
  host.persist();
  assert.deepEqual(logs, [], 'sem mudança o caminho quebrado nem é tentado');
  live.state.theme = 'light';
  host.persist();
  assert.equal(logs.length, 1, 'com mudança a escrita é tentada e a falha logged');
  assert.match(logs[0], /desk\.json/);
});

test('captura atrasada do GeoGebra guarda na matéria de origem depois da troca', () => {
  const {host, live, ggbCache} = courseStateHost();
  const target = host.captureGgbSnapshotTarget();
  assert.equal(target.key, JSON.stringify(['calc', '']));
  live.courseId = 'fis';
  assert.equal(target.save('DATA-FIS'), true);
  assert.equal(ggbCache.read('calc'), 'DATA-FIS', 'o desenho volta para o caderno de onde saiu');
  assert.notEqual(live.state.ggbBase64, 'DATA-FIS', 'a matéria nova não recebe o desenho alheio');
});

test('captura do GeoGebra sem matéria ou sem sessão Livre é recusada', () => {
  const {host, live} = courseStateHost({live: {courseId: ''}});
  assert.equal(host.captureGgbSnapshotTarget().save('X'), false, 'sem matéria nada guarda');
  const free = courseStateHost({live: {courseId: '__free__', freeSessionId: ''}});
  assert.equal(free.host.captureGgbSnapshotTarget().save('X'), false, 'Livre sem sessão nada guarda');
  assert.equal(live.courseId, '');
});

test('captura na Livre com mutação em curso só marca o adiamento', () => {
  const {host, live, runtime} = courseStateHost({live: {courseId: '__free__', freeSessionId: 's1', freeMutation: true,
    state: {theme: 'dark', study: {}, pdfs: [], free: {sessions: {'s1': {}}}}}});
  assert.equal(host.captureGgbSnapshotTarget().save('G2'), true);
  assert.equal(live.state.ggbBase64, 'G2', 'sessão corrente recebe no estado vivo');
  assert.equal(live.deferredPersist, true, 'fica adiado para o save da Livre');
  assert.equal(fs.existsSync(path.join(runtime, 'desk.json')), false, 'nada é escrito durante a mutação');
});

test('deskPayload deixa o GeoGebra fora e resolve a moldura pela precedência', () => {
  const {host, live} = courseStateHost({live: {state: {theme: 'dark', study: {}, pdfs: [], ggbBase64: 'SEGREDO', bounds: {x: 9}}}});
  const plain = JSON.parse(host.deskPayload());
  assert.equal('ggbBase64' in plain, false, 'o desenho não vai no desk.json');
  assert.deepEqual(plain.bounds, {x: 9}, 'sem janela vale a moldura guardada');
  live.win = {isDestroyed: () => false, getBounds: () => ({x: 1, y: 2, width: 3, height: 4})};
  assert.deepEqual(JSON.parse(host.deskPayload()).bounds, {x: 1, y: 2, width: 3, height: 4}, 'janela viva manda');
  live.win.isDestroyed = () => true;
  assert.deepEqual(JSON.parse(host.deskPayload()).bounds, {x: 9}, 'janela destruída volta à guardada');
  live.miniMode = {windowBounds: () => ({x: 5})};
  assert.deepEqual(JSON.parse(host.deskPayload()).bounds, {x: 5}, 'miniatura manda sobre a janela');
  assert.deepEqual(JSON.parse(host.deskPayload({calc: {tema: 'x'}})).courseStates, {calc: {tema: 'x'}}, 'estados explícitos valem para a promoção');
});

test('applyCourse para a Livre delega e para matéria sumida limpa sem ressuscitar sessão', () => {
  const resumeCalls = [];
  const {host, live, calls} = courseStateHost({resumeSession: (file, courseId) => { resumeCalls.push([file, courseId]); return file; }});
  host.applyCourse('__free__');
  assert.ok(calls.includes('free-apply'), 'Livre vai para o host da aba Livre');
  host.applyCourse('sumiu');
  assert.equal(live.courseId, '');
  assert.equal(live.course, '');
  assert.deepEqual(resumeCalls, [], 'sem matéria não há sessão para retomar');
  assert.deepEqual(live.state.pdfs, []);
  assert.ok(calls.includes('ggb-reset'), 'o applet é recolhido na troca');
});

test('allCourses e materialContext nomeiam Livre e matéria, e somem no resto', () => {
  const {host, live} = courseStateHost();
  const all = host.allCourses();
  assert.equal(all[0].id, '__free__');
  assert.equal(all[0].kind, 'free');
  assert.equal(typeof all[0].name, 'string');
  assert.deepEqual(all.slice(1), [{id: 'calc', name: 'Cálculo', kind: 'course'}, {id: 'fis', name: 'Física', kind: 'course'}]);
  assert.equal(host.materialContext(), 'Cálculo');
  live.courseId = '__free__';
  assert.equal(host.materialContext(), '', 'Livre não tem nome de matéria');
  live.courseId = 'sumiu';
  assert.equal(host.materialContext(), '');
  assert.equal(host.pdfModelKey(), 'course:sumiu');
  live.courseId = '__free__';
  live.freeSessionId = 's9';
  assert.equal(host.pdfModelKey(), 'free:s9');
  live.freeSessionId = '';
  assert.equal(host.pdfModelKey(), 'free:');
});

test('resumePayload: caderno dentro da pasta da matéria vale, o vizinho prefixado não', () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-csh-xopp-'));
  dirs.push(runtime);
  const courseDir = path.join(runtime, 'calc');
  const inside = path.join(courseDir, 'sub', 'nota.xopp');
  const sibling = path.join(runtime, 'calc-mal', 'nota.xopp');
  fs.mkdirSync(path.dirname(inside), {recursive: true});
  fs.mkdirSync(path.dirname(sibling), {recursive: true});
  fs.writeFileSync(inside, 'caderno');
  fs.writeFileSync(sibling, 'caderno');
  const {host, allowedXopp} = courseStateHost({runtime, live: {course: courseDir}});
  resume.saveResume(runtime, 'calc', {stopped: 'parei', next: 'próximo passo', xopp: inside});
  assert.equal(host.resumePayload().xopp, inside, 'dentro da pasta ativa é concessão');
  assert.ok(allowedXopp.has(inside));
  resume.saveResume(runtime, 'calc', {stopped: 'parei', next: 'próximo passo', xopp: sibling});
  assert.equal(host.resumePayload().xopp, '', 'irmão com o mesmo prefixo não é a pasta');
});

test('bookmarksPayload só devolve favorito de documento autorizado', () => {
  const {host, runtime, allowed} = courseStateHost();
  const kept = path.join(runtime, 'kept.pdf');
  const dropped = path.join(runtime, 'dropped.pdf');
  bookmarks.saveBookmarks(runtime, 'calc', [
    {name: 'Fica', path: kept, page: 3},
    {name: 'Sai', path: dropped, page: 1},
  ]);
  allowed.add(kept);
  const payload = host.bookmarksPayload();
  assert.equal(payload.length, 1);
  assert.equal(payload[0].path, kept);
  assert.equal(payload[0].page, 3);
});
