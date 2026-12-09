'use strict';

/* Electron falso com nome para o `geogebra-host.cjs` (#53): uma janela que
   anota o que o main mandaria ao renderer e uma `WebContentsView` cujo
   `executeJavaScript` roda o código REAL do host contra um `FakeGgbApplet`
   (módulo `vm`), então abertura, restauração e comandos passam pelo caminho de
   verdade, só sem Chromium e sem internet. */
const vm = require('node:vm');
const {pathToFileURL} = require('node:url');

class FakeWebContents {
  constructor(applet, {ready, gateProbes = false}) {
    this.applet = applet;
    this.ready = ready;
    /* `gateProbes`: a pergunta pelo `__ggbReady` fica pendente até o teste
       liberar (`releaseProbe`). No Electron de verdade esse `executeJavaScript`
       é um IPC que não responde no mesmo tick; é essa janela que a reabertura
       encontra (#147). */
    this.gateProbes = gateProbes;
    this.pendingProbes = [];
    this.listeners = new Map();
    this.destroyed = false;
    this.loads = [];
    this.urls = [];
    this.url = '';
    this.windowOpenHandler = null;
    /* Sessão que só anota o que o host liga nela (#55): protocolo, filtro de rede
       e, desde a revisão de segurança, os handlers de permissão. Sem handler, o
       Electron concede tudo: é o que o fake reproduz. */
    this.session = {
      handledSchemes: [],
      networkFilter: null,
      requestHandler: null,
      checkHandler: null,
      protocol: {handle: (scheme) => this.session.handledSchemes.push(scheme)},
      webRequest: {onBeforeRequest: (filter) => { this.session.networkFilter = filter; }},
      setPermissionRequestHandler: (handler) => { this.session.requestHandler = handler; },
      setPermissionCheckHandler: (handler) => { this.session.checkHandler = handler; },
    };
  }

  on(event, listener) { this.listeners.set(event, listener); }
  isDestroyed() { return this.destroyed; }
  getURL() { return this.url; }
  setWindowOpenHandler(handler) { this.windowOpenHandler = handler; }

  /* Pedido que a página faz ao Chromium: a resposta vem pelo callback, como no Electron. */
  askPermission(permission) {
    return new Promise((resolve) => {
      if (this.session.requestHandler) this.session.requestHandler(this, permission, resolve);
      else resolve(true);
    });
  }

  checkPermission(permission) {
    return this.session.checkHandler ? this.session.checkHandler(this, permission) : true;
  }

  /* A página tenta navegar (clique num link, `location`): o evento é cancelável. */
  navigate(url) {
    const event = {defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }};
    this.listeners.get('will-navigate')?.(event, url);
    return event;
  }

  /* A página abre uma janela nova (`window.open`, link com alvo novo). */
  openWindow(url) {
    return this.windowOpenHandler({url});
  }

  /* O documento carrega "depois": o host só confia no applet depois do evento. */
  async loadFile(file) {
    this.loads.push(file);
    this.url = pathToFileURL(file).href;
    setTimeout(() => this.listeners.get('did-finish-load')?.(), 5);
  }

  async loadURL(url) {
    this.urls.push(url);
    this.url = url;
    setTimeout(() => this.listeners.get('did-finish-load')?.(), 5);
  }

  executeJavaScript(code) {
    if (!this.gateProbes || !String(code).includes('__ggbReady===true')) return this.runJavaScript(code);
    return new Promise((resolve) => { this.pendingProbes.push({code, resolve}); });
  }

  /* Libera a sonda mais antiga com o `__ggbReady` de agora. */
  releaseProbe() {
    const probe = this.pendingProbes.shift();
    if (!probe) return false;
    probe.resolve(this.runJavaScript(probe.code));
    return true;
  }

  runJavaScript(code) {
    /* Um documento só: a janela persiste entre evals, como no Chromium
       (o host guarda a época da leitura em `window.__ggbEpoch`, #689 F3). */
    if (!this.context) {
      this.window = {ggbApplet: this.applet};
      Object.defineProperty(this.window, '__ggbReady', {get: () => this.ready.value});
      this.context = vm.createContext({window: this.window, setTimeout, Promise});
    }
    return Promise.resolve(vm.runInContext(code, this.context));
  }

  async capturePage() {
    return {isEmpty: () => false, toPNG: () => Buffer.from('png-falso')};
  }
}

/** @param {import('./fake-ggb-applet.cjs').FakeGgbApplet} applet @param {{value: boolean}} ready `value` pode virar true depois.
 *  @param {{gateProbes?: boolean}} [options] `gateProbes` prende a sonda do `__ggbReady` até `releaseProbe`. */
function createFakeViewClass(applet, ready, options = {}) {
  return class FakeWebContentsView {
    static instances = [];

    constructor() {
      FakeWebContentsView.instances.push(this);
      this.webContents = new FakeWebContents(applet, {ready, ...options});
      this.visible = true;
      this.bounds = null;
    }

    setBounds(bounds) { this.bounds = bounds; }
    setVisible(value) { this.visible = value; }
  };
}

/** Janela que registra os envios ao renderer; `onSend` deixa o teste responder como o renderer faria. */
function createFakeWindow(onSend = () => {}) {
  const sent = [];
  return {
    sent,
    contentView: {addChildView() {}},
    webContents: {send(channel, payload) { sent.push({channel, payload}); onSend(channel, payload); }},
    isDestroyed: () => false,
  };
}

/** `ipcMain` que guarda os handlers para o teste os chamar. */
function createFakeIpcMain() {
  const handlers = new Map();
  return {handlers, handle: (channel, fn) => handlers.set(channel, fn), invoke: (channel, payload) => handlers.get(channel)({}, payload)};
}

function fakeSnapshotTarget(state) {
  return () => ({key: 'Calc', save(data) { state.ggbBase64 = data; return true; }});
}

/** Destino de snapshot trocável (#689 F3): a matéria corrente muda no meio da
 *  captura e cada chave guarda o seu próprio snapshot. */
function fakeSwitchableSnapshotTarget(initialKey = 'A') {
  const slots = new Map();
  let current = initialKey;
  return {
    target: () => ({key: current, save(data) { slots.set(current, data); return true; }}),
    setKey(key) { current = key; },
    seed(key, data) { slots.set(key, data); },
    saved(key) { return slots.get(key); },
  };
}

/** Prende a próxima leitura de base64 do host (#689 F1/F2): o dado é lido na
 *  hora (`started` avisa) e só chega à captura quando o teste chama `release`.
 *  Com `readAtRelease`, a leitura roda só no release (o documento pode ter
 *  mudado enquanto a captura estava em voo, #689 F3). */
function gateNextBase64(contents, {readAtRelease = false} = {}) {
  const execute = contents.executeJavaScript.bind(contents);
  let releaseGate;
  const gate = new Promise((resolve) => { releaseGate = resolve; });
  let startedResolve;
  const started = new Promise((resolve) => { startedResolve = resolve; });
  contents.executeJavaScript = async (code, ...args) => {
    if (!String(code).includes('typeof window.ggbApplet.getBase64')) return execute(code, ...args);
    contents.executeJavaScript = execute;
    if (readAtRelease) {
      startedResolve();
      await gate;
      return execute(code, ...args);
    }
    const data = await execute(code, ...args);
    startedResolve();
    await gate;
    return data;
  };
  return {started, release: () => releaseGate()};
}

/** Fila de gates para capturas concorrentes (#689 R2): cada `enqueue` prende a
 *  próxima leitura de base64, em ordem de emissão; `readAtRelease` roda a
 *  leitura só no release, como `gateNextBase64`. */
function gateBase64Queue(contents) {
  const execute = contents.executeJavaScript.bind(contents);
  const queue = [];
  contents.executeJavaScript = async (code, ...args) => {
    if (!String(code).includes('typeof window.ggbApplet.getBase64') || !queue.length) return execute(code, ...args);
    const gate = queue.shift();
    if (gate.readAtRelease) {
      gate.startedResolve();
      await gate.promise;
      return execute(code, ...args);
    }
    const data = await execute(code, ...args);
    gate.startedResolve();
    await gate.promise;
    return data;
  };
  return {
    enqueue(readAtRelease = false) {
      let releaseGate;
      const promise = new Promise((resolve) => { releaseGate = resolve; });
      let startedResolve;
      const started = new Promise((resolve) => { startedResolve = resolve; });
      queue.push({readAtRelease, promise, startedResolve});
      return {started, release: () => releaseGate()};
    },
  };
}

module.exports = {createFakeViewClass, createFakeWindow, createFakeIpcMain, fakeSnapshotTarget, fakeSwitchableSnapshotTarget, gateNextBase64, gateBase64Queue};
