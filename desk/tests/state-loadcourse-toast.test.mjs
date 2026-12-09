import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

/* Caracterização da #722 (antes de fatiar o state.mjs): `loadCourse`/
   `switchCourse` alimentados com um `initialData` falso têm de deixar o
   `S` exatamente como hoje, e a fila de toasts tem de manter a regra do
   diálogo aberto (#42: nenhum aviso atrás de `<dialog>` modal). O DOM é
   o `dom-shim` completado com o que o boot do leitor lê; o IPC é um fake
   nomeado (`window.desk.switchCourse` devolve o payload falso). */

const {window, document, elFor} = installDom();

const elProto = Object.getPrototypeOf(document.createElement('div'));
elProto.selectedOptions = [];
elProto.before = function before() {};
elProto.after = function after() {};
elProto.checkVisibility = () => true;
elProto.scrollHeight = 0;
elProto.scrollTop = 0;
elProto.clientHeight = 0;
elProto.clientWidth = 0;
elProto.offsetWidth = 0;
elProto.ownerDocument = document;
document.defaultView = window;

/* O `MutationObserver` do shim descarta o callback; este captura cada
   observador para o teste entregar o registro de diálogo à mão. */
const mutationObservers = [];
globalThis.MutationObserver = class CapturingMutationObserver {
  constructor(callback) { this.callback = callback; mutationObservers.push(this); }
  observe(target, options) { this.target = target; this.options = options; }
  disconnect() {}
  takeRecords() { return []; }
};

/* A caixa `#toast` é um popover manual: o fake conta `showPopover` e
   mantém `children` de verdade (o `remove()` do shim não desanexa). */
const toastBox = document.createElement('div');
let popoverOpen = false;
let showPopoverCalls = 0;
toastBox.showPopover = () => { showPopoverCalls++; popoverOpen = true; };
toastBox.hidePopover = () => { popoverOpen = false; };
toastBox.matches = (selector) => selector === ':popover-open' ? popoverOpen : false;
Object.defineProperty(toastBox, 'childElementCount', {get() { return this.children.length; }});
const appendToToastBox = toastBox.append.bind(toastBox);
toastBox.append = (...nodes) => {
  for (const node of nodes) {
    const detach = node.remove.bind(node);
    node.remove = () => {
      detach();
      const at = toastBox.children.indexOf(node);
      if (at >= 0) toastBox.children.splice(at, 1);
    };
  }
  appendToToastBox(...nodes);
};
const querySelector = document.querySelector;
document.querySelector = (selector) => selector === '#toast' ? toastBox : querySelector(selector);

const state = await import('../src/state.mjs');
const {S, loadCourse, switchCourse, toast} = state;
window.desk.save = async () => undefined;

/**_payload completo que o host manda no boot/troca, reduzido ao que o
 * `loadCourse` lê (sem mensagens: o histórico entra pelo connect). */
function fakeInitialData(overrides = {}) {
  const data = {
    workspace: {kind: 'course', id: 'Matematica', title: 'Matematica'},
    course: 'Matematica',
    courseId: 'Matematica',
    config: {desk: {title: 'Summa'}},
    platform: 'darwin',
    deskVersion: '1.5.1',
    usesSystemNode: true,
    visibleEngines: ['opencode'],
    captureAvailable: true,
    windowCaptureAvailable: true,
    ambitusLinked: false,
    engine: 'opencode',
    capabilities: {images: true, modelSelection: true, effort: true},
    detectedOpenCode: '/usr/bin/opencode',
    session: '/sessao.jsonl',
    sessions: [{path: '/sessao.jsonl', label: '10/10, 13:27 · Algebra', engine: 'opencode', preview: '', started: 1700000000000}],
    state: {
      passivityNotice: true, webSearch: false, draft: 'rascunho', theme: 'dark', accent: 'violet',
      composerPins: [], composerAlong: true,
      study: {title: 'Q1', xopp: ''}, pdfs: [], referenceVisible: false, pdfSplit: 0.5,
      pdfRotations: {}, materialFolders: [], studyPlan: null,
      chatWidth: 420, calcHeight: 240, composerHeight: 96, viewLayout: null,
    },
    pending: undefined,
    bookmarks: [{name: 'p. 3', path: '/a.pdf', page: 3}],
    review: [],
    preferred: [],
    resume: undefined,
    library: [{name: 'a.pdf', path: '/a.pdf'}],
  };
  return {...data, ...overrides, state: {...data.state, ...(overrides.state || {})}};
}

test('loadCourse: o initialData falso cai nos campos do S', async () => {
  assert.equal(await loadCourse(fakeInitialData()), true);
  assert.deepEqual(S.workspace, {kind: 'course', id: 'Matematica', title: 'Matematica'});
  assert.equal(S.activeCourseName, 'Matematica');
  assert.equal(S.currentCourseId, 'Matematica');
  assert.deepEqual(S.visibleEngines, ['opencode']);
  assert.equal(S.captureOk, true);
  assert.equal(S.windowCaptureOk, true);
  assert.equal(S.ambitusLink, false);
  assert.equal(S.conferirApp, null);
  assert.equal(S.appConfig.desk.title, 'Summa');
  assert.equal(S.appConfig.platform, 'darwin');
  assert.equal(S.deskVersion, '1.5.1');
  assert.equal(S.usesSystemNode, true);
  assert.equal(S.engine, 'opencode');
  assert.deepEqual(S.detected, {opencode: '/usr/bin/opencode'});
  assert.equal(S.capabilities.images, true);
  assert.equal(S.capabilities.modelSelection, true);
  assert.equal(S.capabilities.retryLastTurn, false);
  assert.equal(S.currentSession, '/sessao.jsonl');
  assert.equal(S.sessions.length, 1);
  assert.equal(S.sessions[0].label, '10/10, 13:27 · Algebra');
  assert.equal(S.currentTheme, 'dark');
  assert.equal(S.currentAccent, 'violet');
  assert.equal(S.webSearch, false);
  assert.deepEqual(S.bookmarks, [{name: 'p. 3', path: '/a.pdf', page: 3}]);
  assert.deepEqual(S.library, [{name: 'a.pdf', path: '/a.pdf'}]);
  assert.equal(S.panels.length, 2);
  assert.equal(S.refVisible, false);
  assert.ok(S.pdfDivider, 'dois painéis nascem com divisor');
  assert.equal(elFor('#exercise-title').value, 'Q1');
});

test('switchCourse: a matéria nova vem do IPC e a ligação nasce desligada', async () => {
  window.desk.switchCourse = async () => fakeInitialData({
    workspace: {kind: 'course', id: 'Fisica', title: 'Fisica'},
    course: 'Fisica',
    courseId: 'Fisica',
    session: '/sessao2.jsonl',
    sessions: [{path: '/sessao2.jsonl', label: '11/10, 09:00 · Ondas', engine: 'opencode', preview: '', started: 1700000001000}],
    state: {theme: 'light', draft: '', referenceVisible: true},
  });
  await switchCourse('Fisica', {connect: false});
  assert.equal(S.currentCourseId, 'Fisica');
  assert.equal(S.activeCourseName, 'Fisica');
  assert.equal(S.currentSession, '/sessao2.jsonl');
  assert.equal(S.currentTheme, 'light');
  assert.equal(S.refVisible, true);
  assert.equal(S.panels.length, 2);
  assert.equal(S.switching, false);
  assert.equal(S.connected, false);
});

const toastObserver = mutationObservers.find((observer) => observer.callback.toString().includes('#toast'));
const toastTextOf = (item) => item?.children?.[0]?.textContent;

test('toast: vazio e stopped não mostram; o novo substitui e sai fechando', (t) => {
  assert.ok(toastObserver, 'o observador do #toast registrou no import');
  t.mock.timers.enable({apis: ['setTimeout']});
  try {
    toast('');
    toast('stopped');
    assert.equal(toastBox.children.length, 0);
    assert.equal(showPopoverCalls, 0);

    toast('primeiro aviso');
    assert.equal(toastBox.children.length, 1);
    assert.equal(toastTextOf(toastBox.children[0]), 'primeiro aviso');
    assert.equal(toastBox.children[0].getAttribute('class'), 'toast-item');
    assert.equal(showPopoverCalls, 1);

    toast('segundo aviso');
    assert.equal(toastBox.children.length, 1, 'o aviso novo substitui o que estava na tela');
    assert.equal(toastTextOf(toastBox.children[0]), 'segundo aviso');
    assert.equal(showPopoverCalls, 2);

    /* Diálogo aberto com aviso na tela: o aviso volta para cima dele (#42). */
    toastObserver.callback([{target: {tagName: 'DIALOG', open: true}}]);
    assert.equal(showPopoverCalls, 3);
    toastObserver.callback([{target: {tagName: 'DIV', open: true}}]);
    assert.equal(showPopoverCalls, 3, 'registro que não é diálogo não levanta o aviso');

    t.mock.timers.tick(3200);
    assert.match(toastBox.children[0].getAttribute('class') || '', /closing/, 'aos 3200 ms o aviso começa a sair');
    t.mock.timers.tick(600);
    assert.equal(toastBox.children.length, 0, 'aos 3800 ms o aviso sai do DOM');
    assert.equal(popoverOpen, false, 'sem aviso, o popover abaixa');

    toastObserver.callback([{target: {tagName: 'DIALOG', open: true}}]);
    assert.equal(showPopoverCalls, 3, 'diálogo aberto sem aviso na tela não levanta nada');
  } finally {
    t.mock.timers.reset();
  }
});
