// @ts-check
/* Regressão G1/AT1: o documento do GeoGebra é same-origin por causa da ponte,
   então o lockdown servido pelo ggb.rs precisa cortar as bridges de invoke do
   Tauri antes do applet. O teste executa o prelude extraído do Rust numa VM
   com bridges falsas nos descriptors duros do Tauri/wry (não configuráveis):
   os ponteiros podem continuar presentes, mas todo caminho de chamada morre
   porque a cadeia dinâmica chrome.webview/webkit.messageHandlers está morta. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import vm from 'node:vm';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

/** @returns {string} */
function lockdownTauriExtraido() {
  const rust = readFileSync(join(RAIZ, 'src-tauri/src/protocolo_custom.rs'), 'utf8');
  const bloco = /pub const TAURI_LOCKDOWN_HTML: &str = r##"(<script[\s\S]*?<\/script>)"##;/.exec(rust)?.[1];
  assert.ok(bloco, 'TAURI_LOCKDOWN_HTML existe no protocolo_custom.rs');
  return bloco.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
}

/** @param {object} alvo @param {string} nome @param {unknown} valor */
function selarComoTauri(alvo, nome, valor) {
  Object.defineProperty(alvo, nome, {value: valor, writable: false, configurable: false});
}

/** Bridges nomeadas com a forma do Tauri/wry; `enviar` seria a única saída ao nativo. */
function criarBridgesTauriFake() {
  /** @type {unknown[][]} */
  const chamadas = [];
  /** @type {Record<string, unknown>} */
  const janela = {};
  const enviar = (canal, args) => chamadas.push([canal, args]);
  const protoWebview = {
    postMessage: (...args) => enviar('webview-postMessage', args),
    postMessageWithAdditionalObjects: (...args) => enviar('webview-postMessageWithAdditionalObjects', args),
    addEventListener: (...args) => enviar('webview-addEventListener', args),
    removeEventListener: (...args) => enviar('webview-removeEventListener', args),
  };
  const webview = Object.create(protoWebview);
  const chrome = {};
  selarComoTauri(chrome, 'webview', webview);
  const protoIpc = {
    postMessage: (...args) => enviar('webkit-ipc-postMessage', args),
    postMessageWithAdditionalObjects: (...args) => enviar('webkit-ipc-postMessageWithAdditionalObjects', args),
  };
  const manipuladorIpc = Object.create(protoIpc);
  const handlers = {};
  selarComoTauri(handlers, 'ipc', manipuladorIpc);
  const webkit = {};
  selarComoTauri(webkit, 'messageHandlers', handlers);
  const postarNaPonte = (...args) => {
    const ponteChrome = /** @type {{postMessage?: (...valor: unknown[]) => void}|undefined} */ (
      /** @type {{webview?: object}|undefined} */ (janela.chrome)?.webview
    );
    if (typeof ponteChrome?.postMessage === 'function') return ponteChrome.postMessage(...args);
    const ponteWebkit = /** @type {{postMessage?: (...valor: unknown[]) => void}|undefined} */ (
      /** @type {{messageHandlers?: {ipc?: object}}|undefined} */ (janela.webkit)?.messageHandlers?.ipc
    );
    if (typeof ponteWebkit?.postMessage === 'function') return ponteWebkit.postMessage(...args);
    throw new Error('bridge nativa ausente no fake');
  };
  const ipc = Object.freeze({postMessage: (...args) => postarNaPonte(...args)});
  const internos = {};
  for (const nome of ['invoke', 'ipc', 'postMessage']) {
    selarComoTauri(internos, nome, (...args) => janela.ipc.postMessage(...args));
  }
  selarComoTauri(internos, 'convertFileSrc', (...args) => enviar('convertFileSrc', args));
  selarComoTauri(internos, 'runCallback', (...args) => enviar('runCallback', args));
  selarComoTauri(janela, '__TAURI_INTERNALS__', internos);
  selarComoTauri(janela, '__TAURI__', {invoke: internos.invoke});
  selarComoTauri(janela, 'ipc', ipc);
  selarComoTauri(janela, 'chrome', chrome);
  selarComoTauri(janela, 'webkit', webkit);
  return {janela, chamadas, internos, ipc, webview, manipuladorIpc, protoWebview, protoIpc};
}

test('GGB invoke lockdown: bridges não configuráveis continuam presentes, mas mortas', () => {
  const {janela, chamadas, internos, ipc, webview, manipuladorIpc} = criarBridgesTauriFake();
  const contexto = vm.createContext({window: janela});
  vm.runInContext(lockdownTauriExtraido(), contexto);
  assert.equal(typeof janela.__TAURI_INTERNALS__, 'object', 'descriptor real do Tauri pode ser não configurável; presença não é falha');
  const chromeWebview = /** @type {{postMessageWithAdditionalObjects?: (...args: unknown[]) => void}} */ (
    /** @type {{webview?: object}|undefined} */ (/** @type {{chrome?: object}} */ (janela).chrome)?.webview
  );
  for (const [nome, chamar] of [
    ['__TAURI__.invoke', () => janela.__TAURI__.invoke('casca_estado_ler', {})],
    ['internos.invoke', () => internos.invoke('casca_estado_ler', {})],
    ['internos.ipc', () => internos.ipc('x')],
    ['internos.postMessage', () => internos.postMessage('x')],
    ['ipc.postMessage capturado', () => ipc.postMessage('x')],
    ['webview.postMessage capturado', () => webview.postMessage('x')],
    ['webview.postMessageWithAdditionalObjects capturado', () => webview.postMessageWithAdditionalObjects('x', [])],
    ['chrome.webview.postMessageWithAdditionalObjects', () => chromeWebview?.postMessageWithAdditionalObjects?.('x', [])],
    ['proto webview postMessage via call', () => Object.getPrototypeOf(webview).postMessage.call(webview, 'x')],
    ['proto webview postMessageWithAdditionalObjects via call', () => Object.getPrototypeOf(webview).postMessageWithAdditionalObjects.call(webview, 'x', [])],
    ['webview.addEventListener capturado', () => webview.addEventListener('message', () => {})],
    ['webkit ipc.postMessage capturado', () => manipuladorIpc.postMessage('x')],
    ['webkit ipc.postMessageWithAdditionalObjects capturado', () => manipuladorIpc.postMessageWithAdditionalObjects('x', [])],
    ['proto handlers.ipc postMessage via call', () => Object.getPrototypeOf(manipuladorIpc).postMessage.call(manipuladorIpc, 'x')],
    ['proto handlers.ipc postMessageWithAdditionalObjects via call', () => Object.getPrototypeOf(manipuladorIpc).postMessageWithAdditionalObjects.call(manipuladorIpc, 'x', [])],
  ]) {
    assert.throws(chamar, /bridge do Tauri indisponível neste documento/, nome);
  }
  assert.deepEqual(chamadas, [], 'nenhuma bridge capturada chegou ao Tauri');
});

test('GGB invoke lockdown: descriptor duro no prototype não aborta e o escape fica no limite documentado', () => {
  /** @type {unknown[][]} */
  const chamadas = [];
  const protoWebview = {};
  Object.defineProperty(protoWebview, 'postMessage', {
    value: (...args) => chamadas.push(['webview-postMessage', args]),
    writable: false,
    configurable: false,
  });
  const webview = Object.create(protoWebview);
  const chrome = {};
  selarComoTauri(chrome, 'webview', webview);
  const protoIpc = {};
  Object.defineProperty(protoIpc, 'postMessage', {
    value: (...args) => chamadas.push(['webkit-ipc-postMessage', args]),
    writable: false,
    configurable: false,
  });
  const manipuladorIpc = Object.create(protoIpc);
  const handlers = {};
  selarComoTauri(handlers, 'ipc', manipuladorIpc);
  const webkit = {};
  selarComoTauri(webkit, 'messageHandlers', handlers);
  const janela = {};
  selarComoTauri(janela, 'webkit', webkit);
  selarComoTauri(janela, 'chrome', chrome);
  const contexto = vm.createContext({window: janela});
  vm.runInContext(lockdownTauriExtraido(), contexto);
  assert.equal(janela.webkit, webkit, 'neutro não força descriptor duro');
  assert.equal(typeof Object.getPrototypeOf(manipuladorIpc).postMessage, 'function', 'proto duro não configurável permanece (limite ACL/CSP documentado)');
  assert.throws(() => manipuladorIpc.postMessage('x'), /bridge do Tauri indisponível neste documento/, 'própria instância ganha sombra morta');
  assert.throws(() => webview.postMessage('x'), /bridge do Tauri indisponível neste documento/, 'própria instância do webview ganha sombra morta');
  assert.deepEqual(chamadas, [], 'mesmo com descriptor duro, nada sai para o Tauri');
});

test('GGB fonte servido: lockdown injetado pelo Rust e CSP sem ipc nem ipc.localhost', () => {
  const ggbRs = readFileSync(join(RAIZ, 'src-tauri/src/ggb.rs'), 'utf8');
  assert.match(ggbRs, /html_com_lockdown_tauri\(&html\)/, 'ggb.rs injeta o lockdown na página final');
  assert.match(ggbRs, /fn pagina_servida_tem_lockdown_de_invoke_antes_do_applet/, 'regressão Rust do documento servido presente');
  const fonteLockdown = readFileSync(join(RAIZ, 'src-tauri/src/protocolo_custom.rs'), 'utf8');
  for (const marcador of ['chrome.webview', 'webkit', 'messageHandlers', 'metodoMorto', 'postMessageWithAdditionalObjects', 'Object.getPrototypeOf', 'protoMorto']) {
    assert.ok(fonteLockdown.includes(marcador), `lockdown cobre ${marcador}`);
  }
  let políticas = 0;
  for (const constante of [...ggbRs.matchAll(/const CSP_GGB_(?:OFFLINE|ONLINE): &str = "([^"]+)";/g)].map((m) => m[1])) {
    políticas += 1;
    assert.equal(constante.includes('ipc:'), false, constante);
    assert.equal(constante.includes('ipc.localhost'), false, constante);
    assert.match(constante, /connect-src 'self'/, 'connect-src restrito à própria origem do protocolo');
  }
  assert.equal(políticas, 2, 'as duas CSP do GeoGebra foram conferidas');
  const pagina = readFileSync(join(RAIZ, 'public/ggb.html'), 'utf8');
  assert.equal(pagina.includes('ipc.localhost'), false, 'ggb.html não referencia o transporte IPC por fetch');
});

test('GGB ACL: nenhuma capability abre remote para comandos do app', () => {
  const pasta = join(RAIZ, 'src-tauri/capabilities');
  const arquivos = readdirSync(pasta).filter((nome) => nome.endsWith('.json')).sort();
  assert.ok(arquivos.length > 0, 'capabilities existem');
  for (const arquivo of arquivos) {
    const capability = JSON.parse(readFileSync(join(pasta, arquivo), 'utf8'));
    assert.equal('remote' in capability, false, `${arquivo} não pode autorizar URLs remotas`);
    assert.notEqual(capability.local, false, `${arquivo} não pode desligar a superfície local legítima`);
  }
});
