// @ts-check
/* Helper compartilhado dos protocolos customizados (G1/AT1): a mesma URL
   canônica vira `mesa-*://host` no macOS/Linux e `http(s)://mesa-*.host` no
   workaround do wry no Windows. O teste fixa a plataforma por opção para a
   matriz não depender do sistema que roda o Node. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  ehWindowsWebView,
  origemDeUrlTexto,
  origemMesaGgb,
  origemPostMessageAceita,
  origemProtocoloCustom,
  origemSandboxPostMessageAceita,
  hostAtividadeComSufixoWindows,
  instalarReescritaIframesMesa,
  naoRepetirComandosAoSair,
  urlMesaActivity,
  urlMesaCarregavel,
  urlMesaGgb,
  urlProtocoloCustom,
} from '../casca-real/protocolo-custom.mjs';
import {activityOriginAllowed, buildActivityUrl} from '../casca-real/src/activity-messages.mjs';

test('protocolo custom: macOS/Linux usa a forma canônica e Windows a do wry', () => {
  assert.equal(urlMesaGgb('/ggb.html', {windows: false}), 'mesa-ggb://app/ggb.html');
  assert.equal(origemMesaGgb({windows: false}), 'mesa-ggb://app');
  assert.equal(urlMesaGgb('/ggb.html', {windows: true}), 'http://mesa-ggb.app/ggb.html');
  assert.equal(origemMesaGgb({windows: true}), 'http://mesa-ggb.app');
  assert.equal(urlMesaGgb('/ggb.html', {windows: true, https: true}), 'https://mesa-ggb.app/ggb.html');
  assert.equal(
    urlMesaActivity('act-abc123', 2, '/index.html', {windows: false}),
    'mesa-activity://act-abc123--v2/index.html',
  );
  assert.equal(
    urlMesaActivity('act-abc123', 2, '/index.html', {windows: true}),
    'http://mesa-activity.act-abc123--v2.mesa-activity.localhost/index.html',
  );
  assert.equal(urlMesaActivity('pv-a12', 3, '/index.html', {windows: true}), 'http://mesa-activity.pv-a12--v3.mesa-activity.localhost/index.html');
});

test('protocolo custom: pedaços fora da forma interna recusam com valor e esperado', () => {
  for (const [esquema, host, caminho] of [
    ['MESA-GGB', 'app', '/ggb.html'],
    ['mesa-ggb', 'APP', '/ggb.html'],
    ['mesa-ggb', 'user@app', '/ggb.html'],
    ['mesa-ggb', 'app:443', '/ggb.html'],
    ['mesa-ggb', '..', '/ggb.html'],
    ['mesa-ggb', 'app', 'ggb.html'],
    ['mesa-ggb', 'app', '/ggb.html#x'],
  ]) {
    assert.throws(
      () => urlProtocoloCustom(esquema, host, caminho, {windows: false}),
      /protocolo custom: .* esperado/,
      `${esquema}://${host}${caminho}`,
    );
  }
});

test('protocolo custom: origem serializada cobre o `null` de URL.origin e postMessage é estrito', () => {
  assert.equal(new URL('mesa-ggb://app/ggb.html').origin, 'null', 'premissa do URL JS para esquema não especial');
  assert.equal(origemDeUrlTexto('mesa-ggb://app/ggb.html'), 'mesa-ggb://app');
  assert.equal(origemDeUrlTexto('http://mesa-ggb.app/ggb.html'), 'http://mesa-ggb.app');
  assert.equal(origemDeUrlTexto('não é url'), '');
  assert.equal(origemPostMessageAceita('mesa-ggb://app', 'mesa-ggb://app'), true);
  assert.equal(origemPostMessageAceita('null', 'mesa-ggb://app'), false, 'origem opaca não prova identidade');
  assert.equal(origemPostMessageAceita('', 'mesa-ggb://app'), false, 'origem ausente não prova identidade');
  assert.equal(origemPostMessageAceita('http://mesa-ggb.app', 'mesa-ggb://app'), false);
  assert.equal(origemPostMessageAceita('https://evil.example', 'mesa-ggb://app'), false);
  assert.equal(origemSandboxPostMessageAceita('null'), true, 'sandbox sem allow-same-origin é opaco');
  assert.equal(origemSandboxPostMessageAceita(''), true, 'Chromium que omite a origem opaca ainda entra');
  assert.equal(origemSandboxPostMessageAceita('mesa-activity://act-abc--v1'), false, 'origem nominada não combina com o sandbox opaco');
});

test('protocolo custom: detecção do WebView2 não depende do sistema do teste', () => {
  assert.equal(ehWindowsWebView('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/120'), true);
  assert.equal(ehWindowsWebView('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15'), false);
  assert.equal(origemProtocoloCustom('mesa-ggb', 'app', {windows: false}), 'mesa-ggb://app');
});


test('protocolo custom: URL canônica vira workaround só no Windows e o iframe fiel é adaptado sem editar src/', () => {
  const canonica = 'mesa-activity://act-abc123--v2/index.html?theme=dark&accent=violet';
  assert.equal(urlMesaCarregavel(canonica, {windows: false}), canonica);
  assert.equal(
    urlMesaCarregavel(canonica, {windows: true}),
    'http://mesa-activity.act-abc123--v2.mesa-activity.localhost/index.html?theme=dark&accent=violet',
  );
  assert.equal(
    urlMesaCarregavel('mesa-ggb://app/ggb.html', {windows: true, https: true}),
    'https://mesa-ggb.app/ggb.html',
  );
  for (const urlGgb of [
    'mesa-ggb://evil/ggb.html',
    'mesa-ggb://app.evil.example/ggb.html',
    'mesa-ggb://user@app/ggb.html',
    'mesa-ggb://app:443/ggb.html',
    'mesa-ggb://app@evil/ggb.html',
  ]) {
    assert.equal(urlMesaCarregavel(urlGgb, {windows: true}), urlGgb, `mesa-ggb só reescreve host app: ${urlGgb}`);
  }
  assert.equal(urlMesaCarregavel('mesa-ggb://app', {windows: true}), 'http://mesa-ggb.app');
  assert.equal(urlMesaCarregavel('mesa-ggb://app/ggb.html?x=1', {windows: true}), 'http://mesa-ggb.app/ggb.html?x=1');
  assert.equal(urlMesaCarregavel('https://evil.example/index.html', {windows: true}), 'https://evil.example/index.html');

  class IframeFake {}
  let nativo = '';
  Object.defineProperty(IframeFake.prototype, 'src', {
    configurable: true,
    get() { return nativo; },
    /** @param {string} valor */
    set(valor) { nativo = String(valor); },
  });
  IframeFake.prototype.setAttribute = function setAttribute(/** @type {string} */ nome, /** @type {string} */ valor) {
    if (nome === 'src') nativo = String(valor);
  };
  const anterior = globalThis.window;
  globalThis.window = {HTMLIFrameElement: IframeFake};
  try {
    assert.equal(instalarReescritaIframesMesa({windows: true}), true);
    const quadro = new IframeFake();
    quadro.src = canonica;
    assert.equal(nativo, 'http://mesa-activity.act-abc123--v2.mesa-activity.localhost/index.html?theme=dark&accent=violet', 'setter de src reescreve');
    quadro.setAttribute('src', 'mesa-ggb://app/ggb.html');
    assert.equal(nativo, 'http://mesa-ggb.app/ggb.html', 'setAttribute(src) reescreve');
    quadro.setAttribute('src', 'https://evil.example/index.html');
    assert.equal(nativo, 'https://evil.example/index.html', 'URL externa não ganha prefixo interno');
  } finally {
    if (anterior === undefined) delete globalThis.window;
    else globalThis.window = anterior;
  }
});

test('protocolo custom: rewrite de atividade nunca vira loopback nem aceita host fora da revisão', () => {
  assert.equal(
    hostAtividadeComSufixoWindows('act-abc12345--v1'),
    'act-abc12345--v1.mesa-activity.localhost',
  );
  assert.equal(
    hostAtividadeComSufixoWindows('act-abc12345--v1.mesa-activity.localhost'),
    'act-abc12345--v1.mesa-activity.localhost',
    'forma já sufixada não ganha sufixo duplo',
  );
  for (const host of [
    'evil.mesa-activity.localhost',
    'mesa-activity.evil.mesa-activity.localhost',
    'act-abc12345--v1.extra.mesa-activity.localhost',
    'user@act-abc12345--v1',
    'act-abc12345--v1:8080',
    '127.0.0.1',
    'localhost',
    'act-abc12345--v1000001',
  ]) {
    assert.equal(hostAtividadeComSufixoWindows(host), null, host);
    const canonica = `mesa-activity://${host}/index.html`;
    assert.equal(urlMesaCarregavel(canonica, {windows: true}), canonica, 'host inválido não é transformado');
  }
  for (const gerada of [
    urlMesaActivity('act-abc12345', 1, '/index.html', {windows: true}),
    urlMesaCarregavel('mesa-activity://pv-abc12345--v2/index.html', {windows: true}),
  ]) {
    assert.equal(gerada.includes('127.0.0.1'), false, gerada);
    assert.equal(/(^|\.)localhost:/.test(gerada), false, gerada);
    assert.match(gerada, /^http:\/\/mesa-activity\.(?:act|pv|prv)-[a-z0-9-]+--v[1-9][0-9]{0,6}\.mesa-activity\.localhost\/index\.html/, gerada);
  }
});

test('activityOriginAllowed da 1.5.3: fora da origem opaca, só a revisão exata entra', () => {
  const item = {id: 'act-abc12345', version: 2};
  assert.equal(buildActivityUrl(item, 'dark', 'violet'), 'mesa-activity://act-abc12345--v2/index.html?theme=dark&accent=violet');
  assert.equal(activityOriginAllowed('mesa-activity://act-abc12345--v2', item), true);
  for (const origem of [
    'mesa-activity://act-abc12345--v1',
    'mesa-activity://act-outra123--v2',
    'mesa-activity://evil--v2',
    'http://mesa-activity.act-abc12345--v2.mesa-activity.localhost',
    'http://act-abc12345--v2.mesa-activity.localhost',
    'http://evil.mesa-activity.localhost',
  ]) {
    assert.equal(activityOriginAllowed(origem, item), false, origem);
  }
});


test('CSP_ATIVIDADE do Rust é byte a byte a mesma montada pelo shim JS', () => {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
  const rust = readFileSync(join(raiz, 'src-tauri/src/estudo.rs'), 'utf8');
  const textoRust = /pub const CSP_ATIVIDADE: &str = "([^"]+)";/.exec(rust)?.[1];
  assert.ok(textoRust, 'CSP_ATIVIDADE existe no Rust');
  const js = readFileSync(join(raiz, 'casca-real/cartao-atividades-shim.mjs'), 'utf8');
  const bloco = /const CSP_ATIVIDADE = \[([\s\S]*?)\]\.join\('; '\);/.exec(js)?.[1];
  assert.ok(bloco, 'lista CSP_ATIVIDADE existe no shim');
  const partes = [...bloco.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2]);
  assert.equal(partes.join('; '), textoRust, 'sem drift entre envelope do host e documento fiel');
  assert.equal(textoRust.includes('ipc:') || textoRust.includes('ipc.localhost'), false);
});

/** O caminho do Tauri (`ipc-protocol.js`): fetch e, na falha, o mesmo comando por postMessage. */
function paginaComIpc() {
  const ouvintes = /** @type {Record<string, () => void>} */ ({}), prazos = /** @type {(() => void)[]} */ ([]);
  const repetidos = /** @type {string[]} */ ([]);
  let cair = /** @type {(erro: Error) => void} */ (() => {});
  const janela = /** @type {any} */ ({
    addEventListener: (/** @type {string} */ nome, /** @type {() => void} */ f) => { ouvintes[nome] = f; },
    setTimeout: (/** @type {() => void} */ f) => { prazos.push(f); },
    fetch: () => new Promise((_ok, falhar) => { cair = falhar; }),
  });
  naoRepetirComandosAoSair(janela);
  const mandar = (/** @type {string} */ url) => janela.fetch(url).then((/** @type {any} */ r) => r.json()).catch(() => { repetidos.push(url); });
  const assentar = () => new Promise((ok) => setImmediate(ok));
  return {janela, ouvintes, prazos, repetidos, mandar, assentar, cair: () => cair(new TypeError('Load failed'))};
}

test('comando no ar quando a página recarrega não é repetido pelo Tauri', async () => {
  for (const url of ['ipc://localhost/casca_barra_menu', 'http://ipc.localhost/casca_barra_menu']) {
    const p = paginaComIpc();
    p.mandar(url);
    p.ouvintes.beforeunload();
    p.cair();
    await p.assentar();
    assert.deepEqual(p.repetidos, []);
  }
});

test('falha de verdade do IPC, sem saída ou depois de uma saída recusada, ainda cai no caminho reserva', async () => {
  const p = paginaComIpc();
  p.mandar('ipc://localhost/a');
  p.cair();
  await p.assentar();
  p.ouvintes.beforeunload();
  p.prazos.forEach((f) => f());
  p.mandar('ipc://localhost/b');
  p.cair();
  await p.assentar();
  assert.deepEqual(p.repetidos, ['ipc://localhost/a', 'ipc://localhost/b']);
});

test('resposta cortada no meio pela saída também não repete, e outros endereços ficam como estavam', async () => {
  const p = paginaComIpc();
  let cortar = /** @type {(erro: Error) => void} */ (() => {});
  const resposta = {json: () => new Promise((_ok, falhar) => { cortar = falhar; })};
  const janela = {...p.janela, fetch: async () => resposta};
  naoRepetirComandosAoSair(janela);
  const repetidos = /** @type {string[]} */ ([]);
  janela.fetch('ipc://localhost/a').then((/** @type {any} */ r) => r.json()).catch(() => { repetidos.push('a'); });
  await p.assentar();
  p.ouvintes.beforeunload();
  cortar(new TypeError('Load failed'));
  await p.assentar();
  assert.deepEqual(repetidos, []);
  p.mandar('./textos/pt.json');
  p.ouvintes.beforeunload();
  p.cair();
  await p.assentar();
  assert.deepEqual(p.repetidos, ['./textos/pt.json']);
});

test('gravação pedida já na saída vai direto pelo caminho reserva, sem passar pelo fetch', async () => {
  const p = paginaComIpc();
  p.ouvintes.beforeunload();
  p.mandar('ipc://localhost/casca_fila_gravar');
  await p.assentar();
  assert.deepEqual(p.repetidos, ['ipc://localhost/casca_fila_gravar']);
});
