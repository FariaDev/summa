'use strict';

/* Runner dos dois cenários de `tests/engine-gate.test.mjs` (#721 etapa 1),
   cada um num processo filho limpo:
   - `gate`: produção sem TEST_MODE — sessão nova, Livre, lateral, resume e
     ponte montam só OpenCode. Todo `require` de `src/agents/claude-*.cjs` é
     contado e trocado por stub, então o teste vê a INSTANCIAÇÃO do adaptador
     Claude (e os requires novos depois da carga dos hosts), nunca o SDK real.
   - `legacy`: descritor Claude antigo em fixture de formato real — aparece na
     lista da Livre, abre para leitura e o arquivo fica byte a byte intacto,
     sem carregar nenhum `claude-*.cjs` de verdade (sem stub aqui: o cache de
     `require` é a prova). Só módulos que sobrevivem à remoção do Claude
     (#721 etapas 2/3) entram neste cenário. */

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const {EventEmitter} = require('node:events');

const scenario = process.argv[2];
const runtime = process.argv[3];
const deskDir = path.resolve(__dirname, '..', '..');

function emit(result) {
  process.stdout.write(`\n__RESULT__ ${JSON.stringify(result)}\n`, () => process.exit(0));
}

/** Adaptador fake dos motores permitidos: entrega aceita na hora. */
class FakeEngineAdapter extends EventEmitter {
  constructor() {
    super();
    this.sent = [];
    this.conversationId = '';
    this.stopped = false;
  }
  snapshot() { return {busy: false, model: {id: 'fake-model', input: ['text']}}; }
  async connect() {}
  async history() { return []; }
  controlsSnapshot() { return {models: [], levels: [], selection: {model: null, effort: null}, modelSelection: false, effort: false}; }
  async send(input) {
    this.sent.push(input);
    this.emit('event', {type: 'delivery', id: input.id, status: 'accepted'});
    return {id: input.id, accepted: true};
  }
  async cancel() { return {cancelled: true}; }
  respond() { return {ok: true}; }
  stop() { this.stopped = true; }
}

async function runGate() {
  let claudeAdapterInstances = 0;
  const claudeLoads = [];
  class CountingClaudeAdapter extends FakeEngineAdapter {
    constructor(options = {}) {
      super();
      claudeAdapterInstances += 1;
      this.options = options;
      this.conversationId = options.conversationId || '';
    }
  }
  const stubs = {
    'claude-adapter.cjs': {ClaudeAdapter: CountingClaudeAdapter},
    'claude-environment.cjs': {findClaudeLauncher: () => '', detectClaude: async () => null},
  };
  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    const base = path.basename(String(request));
    const fromAgents = String(request).includes('agents')
      || String(parent && parent.filename || '').includes(`${path.sep}src${path.sep}agents${path.sep}`);
    if (/^claude-[^/\\]*\.cjs$/.test(base) && fromAgents) {
      claudeLoads.push(base);
      return stubs[base] || {};
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  const conversations = require(path.join(deskDir, 'src/agents/conversations.cjs'));
  const freeWorkspaces = require(path.join(deskDir, 'free-workspaces.cjs'));
  const {NativeService} = require(path.join(deskDir, 'src/agents/service.cjs'));
  const FREE_ID = freeWorkspaces.freeCourseId();
  const live = {
    config: {}, courseId: 'Calculo I', course: '', session: '', freeSessionId: '', bridge: null,
    state: {}, win: null,
    languageHost: {tutor: () => 'pt-BR', tutorLanguage: () => 'pt-BR', t: (key) => key},
    cardHost: {list: () => []}, studyServices: {usage: () => {}},
  };
  const tutor = require(path.join(deskDir, 'tutor-engine-host.cjs'))
    .createTutorEngineHost({live, runtime, deskDir, TEST_MODE: false, FREE_ID});
  const {createFreeSessionHost} = require(path.join(deskDir, 'free-session-host.cjs'));
  const {createMesaSidechat} = require(path.join(deskDir, 'sidechat-host.cjs'));
  const {createTutorBridgeHost} = require(path.join(deskDir, 'tutor-bridge-host.cjs'));
  const loadsAfterInit = claudeLoads.length;

  const freeLive = {
    courseId: FREE_ID, course: '', session: '', freeSessionId: '',
    state: {theme: 'dark', free: {activeId: '', sessions: {}}},
    languageHost: {t: (key) => key},
  };
  const freeHost = createFreeSessionHost({
    live: freeLive, runtime, FREE_ID, ggb: {resetRestored: () => {}},
    engine: (file) => tutor.engine(file), defaultEngine: tutor.defaultEngine,
    visibleEngines: tutor.visibleEngines, previewFile: tutor.previewFile,
  });

  const result = {scenario, loadsAfterInit, steps: {}};
  const step = async (name, fn) => {
    try { result.steps[name] = await fn(); }
    catch (error) { result.steps[name] = {error: String(error && error.message || error)}; }
  };
  const engineOf = (file) => tutor.engine(file);

  await step('visible', async () => ({engines: tutor.visibleEngines()}));
  await step('newSessionClaude', async () => {
    const created = tutor.newSessionPath('Calculo I', 'claude');
    return {engine: engineOf(created), base: path.basename(created)};
  });
  await step('resumeOldClaude', async () => {
    const old = conversations.createNativeConversation({runtime, courseId: 'Calculo I', engine: 'claude'});
    const resumed = tutor.resumeSession(old, 'Calculo I');
    return {engine: engineOf(resumed), sameAsOld: resumed === old, base: path.basename(resumed)};
  });
  await step('freeClaude', async () => {
    const record = freeHost.createFreeSession('claude');
    return {engine: engineOf(record.nativePath), base: path.basename(record.nativePath)};
  });
  await step('serviceDefault', async () => {
    const adapter = new FakeEngineAdapter();
    try {
      const service = new NativeService({adapter});
      const engine = service.engine;
      service.stop();
      return {threw: false, engine};
    } catch (error) { return {threw: true, message: String(error && error.message || error)}; }
  });
  await step('serviceEmptyEngine', async () => {
    try {
      const service = new NativeService({adapter: new FakeEngineAdapter(), engine: ''});
      service.stop();
      return {threw: false};
    } catch (error) { return {threw: true, message: String(error && error.message || error)}; }
  });
  await step('serviceExplicit', async () => {
    const service = new NativeService({adapter: new FakeEngineAdapter(), engine: 'opencode'});
    const engine = service.engine;
    service.stop();
    return {engine};
  });
  await step('principalBridge', async () => {
    const session = tutor.newSessionPath('Calculo I', 'opencode');
    const bridgeLive = {
      ...live, session, bridge: null, activityGrant: null, tutorMaterialGrant: null,
      activityGeneration: 1, materialPreviewHost: {cancel: () => {}},
      activityHost: {invalidate: () => {}}, activityPreview: {clearDrafts: () => {}},
      activityBridge: {revoke: () => {}}, tutorMaterialBridge: {revoke: () => {}},
      reviewProposalHost: {cancelAll: () => {}}, sidechatManager: {suspend: () => {}},
    };
    let prepareClaudeCalls = 0;
    const fakeBridge = {engine: 'opencode', on: () => {}, removeAllListeners: () => {}, stop: () => {}};
    const host = createTutorBridgeHost({
      live: bridgeLive, runtime, ggb: {service: null}, pendingDialogs: new Set(),
      appendLog: () => {}, captureActivityScope: () => ({generation: 1}),
      prepareTutorMaterial: async () => ({}), engine: (file) => tutor.engine(file || bridgeLive.session),
      prepareClaude: () => { prepareClaudeCalls += 1; throw Error('prepareClaude chamado em produção'); },
      testClaudeSdkLoader: () => undefined, claudeBinary: () => '', claudeDetector: () => undefined,
      isNative: (kind) => kind === 'claude' || kind === 'opencode',
      openCodeTutor: {connect: () => fakeBridge, release: () => {}, forgetActivityCalls: () => null, rememberActivityCalls: () => {}},
    });
    const bridge = await host.connect();
    return {engine: bridge.engine, prepareClaudeCalls, sessionEngine: engineOf(session)};
  });
  await step('sidechat', async () => {
    const mainSession = tutor.newSessionPath('Calculo I', 'opencode');
    let prepareClaudeSideCalls = 0;
    let claudeBinaryCalls = 0;
    const sideAdapters = [];
    const manager = createMesaSidechat({
      runtime, freeId: FREE_ID,
      session: () => mainSession, courseId: () => 'Calculo I',
      courses: () => [{id: 'Calculo I', name: 'Calculo I'}],
      config: () => ({desk: {}}), state: () => ({study: {}}), bridge: () => null,
      engine: () => tutor.engine(mainSession),
      validPdf: (file) => file, allowedXopp: new Set(), promptImages: async () => [],
      descriptorCache: {get: () => null},
      prepareClaudeSide: () => { prepareClaudeSideCalls += 1; throw Error('prepareClaudeSide chamado em produção'); },
      connectOpenCodeSide: (request) => {
        const adapter = new FakeEngineAdapter();
        adapter.conversationId = request.descriptor;
        sideAdapters.push(adapter);
        return new NativeService({adapter, engine: 'opencode', messages: request.record.messages || []});
      },
      testClaudeSdkLoader: () => undefined,
      claudeBinary: () => { claudeBinaryCalls += 1; return ''; },
      claudeDetector: () => undefined, win: () => null, appendLog: () => {},
      languageHost: {tutorT: (key) => key, tutorLanguage: () => 'pt-BR'},
      readPdf: async () => ({}), readNotebook: async () => ({}),
      searchMaterial: async () => [], listMaterials: async () => [],
      activityBridge: () => ({revoke: () => {}}), roundRefusal: () => '',
    });
    const opened = manager.open({});
    const warmed = await manager.warm({id: opened.id});
    const sent = await manager.prompt({id: opened.id, text: 'olá do lateral'});
    return {
      openedEngine: opened.engine, warmed: warmed.warmed === true,
      sentOk: sent.sent === true, sentEngine: sent.engine,
      sideAdapterSent: sideAdapters.reduce((total, adapter) => total + adapter.sent.length, 0),
      prepareClaudeSideCalls, claudeBinaryCalls,
    };
  });

  result.claudeAdapterInstances = claudeAdapterInstances;
  result.claudeLoadsDuringPaths = claudeLoads.slice(loadsAfterInit);
  result.claudeLoadsAtInit = claudeLoads.slice(0, loadsAfterInit);
  return result;
}

function runLegacy() {
  /* A cadeia da Livre arrasta `claude-environment` hoje (sanitize →
     tool-updates), sem relação com o descritor: o stub explode se alguma
     função dele for chamada, e o arquivo real nunca entra no cache. O
     `existsSync` é a guarda para as etapas 2/3: se o arquivo sumir e algum
     `require` esquecido sobrar, o erro de módulo volta a aparecer em vez de
     o stub esconder o resto. */
  const claudeStubCalls = [];
  const exploding = (name) => () => {
    claudeStubCalls.push(name);
    throw Error(`claude-environment chamado na leitura do descritor antigo: ${name}`);
  };
  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (/^claude-[^/\\]*\.cjs$/.test(path.basename(String(request)))) {
      let resolved = '';
      try { resolved = Module._resolveFilename(request, parent); } catch { /* cai no load original */ }
      if (resolved && fs.existsSync(resolved)) {
        return {
          findClaudeLauncher: exploding('findClaudeLauncher'),
          detectClaude: exploding('detectClaude'),
          claudeFit: exploding('claudeFit'),
        };
      }
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  const conversations = require(path.join(deskDir, 'src/agents/conversations.cjs'));
  const freeWorkspaces = require(path.join(deskDir, 'free-workspaces.cjs'));
  const {createFreeSessionHost} = require(path.join(deskDir, 'free-session-host.cjs'));
  const {visibleEngines} = require(path.join(deskDir, 'visible-engines.cjs'));

  /* Descritor Claude antigo no formato real gravado (#717), com texto
     sintético: é a sessão que as etapas 2/3 têm de continuar abrindo. */
  const uuid = '11111111-1111-4111-8111-111111111111';
  const dir = path.join(runtime, 'conversations');
  fs.mkdirSync(dir, {recursive: true});
  const oldPath = path.join(dir, `claude-${uuid}.json`);
  const descriptor = {
    schemaVersion: 1, engine: 'claude', id: uuid,
    nativeSessionId: '22222222-2222-4222-8222-222222222222',
    nativeEstablished: true, courseId: 'Calculo I', started: 1735689600000,
    preview: 'Pergunta sintética antiga',
    messages: [
      {role: 'user', content: [{type: 'text', text: 'Pergunta sintética antiga'}]},
      {role: 'assistant', content: [{type: 'text', text: 'Resposta sintética antiga'}]},
    ],
  };
  fs.writeFileSync(oldPath, JSON.stringify(descriptor));
  const recordId = 'conversa-claude-antiga';
  freeWorkspaces.ensureWorkspace(runtime, {sessionId: recordId, title: 'Conversa antiga'});
  freeWorkspaces.setNativePath(runtime, recordId, oldPath);

  const live = {
    courseId: freeWorkspaces.freeCourseId(), course: '', session: '', freeSessionId: '',
    state: {theme: 'dark', free: {activeId: recordId, sessions: {}}},
    languageHost: {t: (key) => key},
  };
  const host = createFreeSessionHost({
    live, runtime, FREE_ID: freeWorkspaces.freeCourseId(), ggb: {resetRestored: () => {}},
    engine: (file) => conversations.conversationEngine(file, {runtime}),
    defaultEngine: () => 'opencode', visibleEngines: () => visibleEngines(),
    previewFile: (file) => conversations.conversationMetadata(file, {runtime}).preview,
  });

  const bytesBefore = fs.readFileSync(oldPath, 'utf8');
  const listed = host.freeSessionList().find((entry) => entry.path === oldPath) || null;
  const record = freeWorkspaces.findWorkspace(runtime, recordId);
  host.hydrateFreeRecord(record);
  const openedSession = live.session;
  live.state.free = {activeId: recordId, sessions: {}};
  const elected = host.ensureFreeRecord();
  const created = host.createFreeSession('claude');
  const read = conversations.readNativeConversation(oldPath, {runtime});
  const bytesAfter = fs.readFileSync(oldPath, 'utf8');
  const claudeCacheLoads = Object.keys(require.cache)
    .filter((file) => /(^|[\\/])claude-[^\\/]*\.cjs$/.test(file)
      && file.includes(`${path.sep}src${path.sep}agents${path.sep}`))
    .map((file) => path.basename(file));

  return {
    scenario,
    steps: {
      listed: listed ? {engine: listed.engine, preview: listed.preview, label: listed.label} : null,
      openedSessionIsOld: openedSession === oldPath,
      elected: {id: elected.id, base: path.basename(elected.nativePath || '')},
      createdFree: {engine: conversations.conversationEngine(created.nativePath, {runtime}), base: path.basename(created.nativePath)},
      messages: read && Array.isArray(read.messages)
        ? read.messages.map((message) => message.content[0] && message.content[0].text)
        : null,
      descriptorUnchanged: bytesAfter === bytesBefore,
      claudeCacheLoads,
      claudeStubCalls,
    },
  };
}

(async () => {
  try {
    emit(scenario === 'legacy' ? runLegacy() : await runGate());
  } catch (error) {
    emit({scenario, fatal: String(error && error.stack || error)});
  }
})();
