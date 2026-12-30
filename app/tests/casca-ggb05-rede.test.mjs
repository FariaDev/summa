// @ts-check
/* GGB-05: a guarda de rede do GeoGebra no porte — o equivalente ao filtro
   de sessão da 1.5.3 (`ggbOnlineAllowed`/`blockNetwork` de
   ggb-pack-protocol.cjs, que o geogebra-host.cjs instala na view: offline
   com pacote não sai rede nenhuma; online só geogebra.org, o app, data:,
   blob: e mesa-ggb:). Como o WKWebView não tem webRequest por iframe, a
   execução mora na página do applet (public/ggb.html, bloco
   "Guarda de rede GGB-05") e aqui se prova em VM, nos dois modos, com os
   textos fiéis do log de recusa. O predicado canônico em Rust se prova em
   src-tauri/src/ggb.rs (`guarda_online_so_geogebra_e_o_app`,
   `guarda_offline_forca_sem_rede_e_textos_fieis`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {criarPonteQuadro, textoRedeRecusadaGgb} from '../casca-real/ggb-shim.mjs';
import {criarMetodosGgbQuadro} from '../casca-real/ggb-quadro.mjs';

/** O evento mínimo que a guarda dispara num XHR bloqueado. */
class FakeEvento {
  /** @param {string} type */
  constructor(type) { this.type = type; }
}

/** O XMLHttpRequest fake: conta aberturas, envios e erros disparados. */
class FakeXmlHttpRequest {
  constructor() {
    this.abertos = [];
    this.enviados = 0;
    this.erros = 0;
    /** @type {((evento: FakeEvento) => void) | null} */
    this.aoErro = null;
  }

  /** @param {string} metodo @param {string} url */
  open(metodo, url) { this.abertos.push([metodo, url]); }
  send() { this.enviados++; }
  /** @param {string} tipo @param {(evento: FakeEvento) => void} fn */
  addEventListener(tipo, fn) { if (tipo === 'error') this.aoErro = fn; }
  /** @param {FakeEvento} evento @returns {boolean} */
  dispatchEvent(evento) {
    if (evento.type === 'error') { this.erros++; this.aoErro?.(evento); }
    return true;
  }
}

/** Construtor fake com a URL construída registrada (WebSocket/EventSource/Worker). */
class FakeConstrutorDeRede {
  constructor() {
    const nome = /** @type {any} */ (this.constructor).nomeFake;
    const registro = /** @type {any} */ (this.constructor).construidos;
    registro.push({nome, url: String(/** @type {any} */ (this).urlFake ?? '')});
  }
}

class FakeWebSocket extends FakeConstrutorDeRede {
  static nomeFake = 'WebSocket';
  /** @type {any[]} */
  static construidos = [];
  /** @param {string} url */
  constructor(url) { super(); /** @type {any} */ (this).urlFake = url; }
}

class FakeEventSource extends FakeConstrutorDeRede {
  static nomeFake = 'EventSource';
  /** @type {any[]} */
  static construidos = [];
  /** @param {string} url */
  constructor(url) { super(); /** @type {any} */ (this).urlFake = url; }
}

class FakeWorker extends FakeConstrutorDeRede {
  static nomeFake = 'Worker';
  /** @type {any[]} */
  static construidos = [];
  /** @param {string} url */
  constructor(url) { super(); /** @type {any} */ (this).urlFake = url; }
}

/** A imagem fake: o `src` de verdade para a guarda embrulhar o setter. */
class FakeImagem {
  constructor() { this.srcInterno = ''; }
  get src() { return this.srcInterno; }
  set src(valor) { this.srcInterno = String(valor); }
}

/**
 * Monta a VM só com o bloco da guarda do ggb.html (marcadores GGB-05),
 * no modo dado: `location` do documento e `OFFLINE` como a página define.
 * @param {boolean} offline @param {string} href
 */
function montarGuardaDaPagina(offline, href) {
  const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ggb.html'), 'utf8');
  const inicio = html.indexOf('/* Guarda de rede GGB-05 — início.');
  const marcaFim = '/* Guarda de rede GGB-05 — fim. */';
  const fim = html.indexOf(marcaFim, inicio);
  assert.ok(inicio > 0 && fim > inicio, 'o bloco da guarda GGB-05 existe no ggb.html');
  const bloco = html.slice(inicio, fim + marcaFim.length);
  /** @type {any[]} */
  const postadas = [];
  /** @type {string[]} */
  const alvosPostados = [];
  /** @type {any[]} */
  const fetches = [];
  /** @type {any[]} */
  const beacons = [];
  FakeWebSocket.construidos = [];
  FakeEventSource.construidos = [];
  FakeWorker.construidos = [];
  const janelaFalsa = {
    fetch: async (/** @type {any} */ entrada) => {
      fetches.push(typeof entrada === 'string' ? entrada : entrada?.url);
      return {ok: true};
    },
    XMLHttpRequest: FakeXmlHttpRequest,
    WebSocket: FakeWebSocket,
    EventSource: FakeEventSource,
    Worker: FakeWorker,
    HTMLImageElement: FakeImagem,
    navigator: {sendBeacon: (/** @type {any} */ url) => { beacons.push(url); return true; }},
    parent: {postMessage: (/** @type {any} */ msg, /** @type {string} */ alvo) => { postadas.push(msg); alvosPostados.push(alvo); }},
  };
  const protocolo = new URL(href).protocol;
  const contexto = vm.createContext({
    window: janelaFalsa,
    location: {protocol: protocolo, href, origin: new URL(href).origin},
    document: {referrer: 'tauri://localhost/casca.html'},
    URL, Event: FakeEvento, console, setTimeout, clearTimeout,
  });
  vm.runInContext(`const OFFLINE=${offline};\n${bloco}`, contexto);
  const recusadas = () => postadas.filter((m) => m.tipo === 'summa-ggb-rede-recusada');
  return {janelaFalsa, postadas, alvosPostados, fetches, beacons, recusadas};
}

test('GGB-05 fonte: sem saída cega pelo protocolo da origem e sem ggb.html same-origin no quadro', () => {
  const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const pagina = readFileSync(path.join(raiz, 'public', 'ggb.html'), 'utf8');
  assert.equal(pagina.includes('p===location.protocol'), false, 'a saída cega da origem http: foi removida');
  assert.match(pagina, /host==='mesa-ggb\.app'/, 'a exceção do Windows é o host exato do workaround');
  const quadro = readFileSync(path.join(raiz, 'casca-real', 'ggb-quadro.mjs'), 'utf8');
  assert.equal(quadro.includes("'./ggb.html'"), false, 'o quadro nunca embute ggb.html na autoridade da casca');
});

test('GGB-05 online: geogebra.org passa; sink, file: e javascript: são recusados na página', async () => {
  const {janelaFalsa, alvosPostados, fetches, beacons, recusadas} = montarGuardaDaPagina(false, 'mesa-ggb://app/ggb.html');
  const fetch = janelaFalsa.fetch;
  assert.deepEqual(await fetch('https://www.geogebra.org/apps/deployggb.js'), {ok: true});
  assert.deepEqual(await fetch('wss://cdn.geogebra.org/socket'), {ok: true});
  assert.deepEqual(await fetch('data:image/png;base64,iVBORw0='), {ok: true});
  assert.deepEqual(await fetch('mesa-ggb://app/pack/deployggb.js'), {ok: true});
  assert.deepEqual(await fetch('./ggb.html'), {ok: true}, 'a própria autoridade canônica passa');
  await assert.rejects(fetch('https://sink.exemplo/p.png?d=DADOS'), /rede recusada no GeoGebra: https:\/\/sink\.exemplo\/p\.png\?d=DADOS/);
  await assert.rejects(fetch('https://geogebra.org.evil.example/x'), /rede recusada/);
  await assert.rejects(fetch('http://127.0.0.1:9/p.png'), /rede recusada/);
  await assert.rejects(fetch('http://ipc.localhost/casca_estado_ler'), /rede recusada/, 'o transporte IPC por fetch não sai do documento');
  await assert.rejects(fetch('file:///etc/passwd'), /rede recusada/);
  await assert.rejects(fetch('javascript:alert(1)'), /rede recusada/);
  assert.deepEqual(fetches, [
    'https://www.geogebra.org/apps/deployggb.js', 'wss://cdn.geogebra.org/socket',
    'data:image/png;base64,iVBORw0=', 'mesa-ggb://app/pack/deployggb.js', './ggb.html',
  ], 'só o permitido chegou ao fetch original');
  const socket = new janelaFalsa.WebSocket('wss://www.geogebra.org/socket');
  assert.equal(socket.urlFake, 'wss://www.geogebra.org/socket');
  assert.throws(() => new janelaFalsa.WebSocket('wss://sink.exemplo/socket'), /rede recusada/);
  assert.throws(() => new janelaFalsa.EventSource('https://sink.exemplo/eventos'), /rede recusada/);
  assert.throws(() => new janelaFalsa.Worker('https://sink.exemplo/worker.js'), /rede recusada/);
  await assert.rejects(fetch('http://evil.example/ggb.html'), /rede recusada/, 'sem saída cega por http: mesmo quando a origem do Windows é http');
  const workerBom = new janelaFalsa.Worker('blob:tauri://localhost/1234');
  assert.equal(workerBom.urlFake, 'blob:tauri://localhost/1234');
  const xhrBom = new janelaFalsa.XMLHttpRequest();
  xhrBom.open('GET', 'https://www.geogebra.org/dados.json');
  xhrBom.send();
  assert.equal(xhrBom.enviados, 1, 'XHR do geogebra.org enviou');
  const xhrRuim = new janelaFalsa.XMLHttpRequest();
  xhrRuim.open('GET', 'https://sink.exemplo/p.png?d=DADOS');
  xhrRuim.send();
  assert.equal(xhrRuim.enviados, 0, 'XHR do sink nunca enviou');
  assert.equal(xhrRuim.erros, 1, 'XHR bloqueado disparou error, como o cancelamento fiel');
  const imagem = new janelaFalsa.HTMLImageElement();
  imagem.src = 'https://www.geogebra.org/figura.png';
  assert.equal(imagem.src, 'https://www.geogebra.org/figura.png');
  imagem.src = 'https://sink.exemplo/p.png?d=DADOS';
  assert.equal(imagem.src, 'https://www.geogebra.org/figura.png', 'src recusado não trocou');
  assert.equal(janelaFalsa.navigator.sendBeacon('https://www.geogebra.org/log'), true);
  assert.equal(janelaFalsa.navigator.sendBeacon('https://sink.exemplo/beacon'), false);
  assert.deepEqual(beacons, ['https://www.geogebra.org/log']);
  const urls = recusadas().map((m) => m.url);
  assert.ok(urls.includes('https://sink.exemplo/p.png?d=DADOS'), 'o sink avisou o pai');
  assert.ok(urls.includes('file:///etc/passwd'));
  assert.ok(recusadas().every((m) => m.origem === 'summa-ggb' && m.offline === false), 'origem e modo certos (outro realm do vm)');
  assert.ok(alvosPostados.length > 0 && alvosPostados.every((alvo) => alvo === 'tauri://localhost'), 'alvo explícito do pai, nunca curinga');
});

test('GGB-05 origem http do Windows: só mesa-ggb.app é próprio; evil não passa pelo protocolo http', async () => {
  const {janelaFalsa, fetches} = montarGuardaDaPagina(false, 'http://mesa-ggb.app/ggb.html');
  const fetch = janelaFalsa.fetch;
  assert.deepEqual(await fetch('/pack/deployggb.js'), {ok: true}, 'relativo na origem workaround passa');
  assert.deepEqual(await fetch('http://mesa-ggb.app/pack/deployggb.js'), {ok: true});
  await assert.rejects(fetch('http://evil.example/p.png'), /rede recusada/);
  await assert.rejects(fetch('http://mesa-ggb.app.evil.example/p.png'), /rede recusada/);
  await assert.rejects(fetch('http://user@mesa-ggb.app/pack/deployggb.js'), /rede recusada/);
  await assert.rejects(fetch('http://127.0.0.1:9/p.png'), /rede recusada/);
  assert.deepEqual(fetches, ['/pack/deployggb.js', 'http://mesa-ggb.app/pack/deployggb.js']);
});

test('GGB-05 offline forçado: nem o geogebra.org sai; mesa-ggb: e data: passam', async () => {
  const {janelaFalsa, fetches, recusadas} = montarGuardaDaPagina(true, 'mesa-ggb://app/ggb.html');
  const fetch = janelaFalsa.fetch;
  assert.deepEqual(await fetch('mesa-ggb://app/pack/HTML5/5.0/web3d/web3d.nocache.js'), {ok: true});
  assert.deepEqual(await fetch('data:image/png;base64,iVBORw0='), {ok: true});
  assert.deepEqual(await fetch('/pack/deployggb.js'), {ok: true}, 'relativo resolve para o mesa-ggb: do pacote');
  await assert.rejects(fetch('https://www.geogebra.org/apps/deployggb.js'), /rede recusada/);
  await assert.rejects(fetch('http://ipc.localhost/casca_estado_ler'), /rede recusada/, 'offline também fecha o ipc.localhost');
  await assert.rejects(fetch('https://cdn.geogebra.org/x.js'), /rede recusada/);
  await assert.rejects(fetch('wss://www.geogebra.org/socket'), /rede recusada/);
  assert.deepEqual(fetches, ['mesa-ggb://app/pack/HTML5/5.0/web3d/web3d.nocache.js', 'data:image/png;base64,iVBORw0=', '/pack/deployggb.js']);
  assert.throws(() => new janelaFalsa.WebSocket('wss://www.geogebra.org/socket'), /rede recusada/);
  const xhr = new janelaFalsa.XMLHttpRequest();
  xhr.open('POST', 'http://127.0.0.1:9/p.png?d=DADOS');
  xhr.send();
  assert.equal(xhr.enviados, 0, 'offline: o sink local do teste também não sai');
  assert.equal(xhr.erros, 1);
  const imagem = new janelaFalsa.HTMLImageElement();
  imagem.src = 'https://www.geogebra.org/figura.png';
  assert.equal(imagem.src, '', 'offline: imagem da web recusada');
  assert.ok(recusadas().length >= 4);
  assert.ok(recusadas().every((m) => m.offline === true), 'todas as recusas marcadas offline');
  assert.ok(recusadas().some((m) => m.url === 'https://www.geogebra.org/apps/deployggb.js'));
});

test('GGB-05 textos fiéis de recusa: online/offline com a URL cortada em 200', () => {
  assert.equal(
    textoRedeRecusadaGgb('https://sink.exemplo/p.png?d=DADOS', false),
    'rede recusada no GeoGebra online: https://sink.exemplo/p.png?d=DADOS',
  );
  assert.equal(
    textoRedeRecusadaGgb('https://www.geogebra.org/x', true),
    'rede recusada no GeoGebra offline: https://www.geogebra.org/x',
  );
  const longa = 'https://sink.exemplo/' + 'a'.repeat(300);
  const texto = textoRedeRecusadaGgb(longa, false);
  assert.equal(texto.length, 'rede recusada no GeoGebra online: '.length + 200);
  assert.equal(textoRedeRecusadaGgb(null, false), 'rede recusada no GeoGebra online: ');
  assert.equal(textoRedeRecusadaGgb(undefined, true), 'rede recusada no GeoGebra offline: ');
});

test('GGB-05 ponte: o aviso de recusa da página sobe com a URL e o modo', () => {
  /** @type {Array<[string, boolean]>} */
  const avisos = [];
  const ponte = criarPonteQuadro({
    enviar: () => {},
    aoRedeRecusada: (url, offline) => avisos.push([url, offline]),
  });
  assert.equal(ponte.receber({origem: 'summa-ggb', tipo: 'summa-ggb-rede-recusada', url: 'https://sink.exemplo/p.png?d=DADOS', offline: false}), true);
  assert.equal(ponte.receber({origem: 'summa-ggb', tipo: 'summa-ggb-rede-recusada', url: 'https://www.geogebra.org/x', offline: true}), true);
  assert.equal(ponte.receber({origem: 'summa-ggb', tipo: 'summa-ggb-rede-recusada', offline: false}), true, 'sem URL a mensagem é da ponte, mas nada avisa');
  assert.equal(ponte.receber({origem: 'outra', tipo: 'summa-ggb-rede-recusada', url: 'https://sink.exemplo/x'}), false, 'mensagem alheia é ignorada');
  assert.deepEqual(avisos, [
    ['https://sink.exemplo/p.png?d=DADOS', false],
    ['https://www.geogebra.org/x', true],
  ]);
});

/* ---- A fiação real do quadro: a recusa vira o log fiel, teto de 5 por
   documento, com a cadeia iframe fake -> ponte -> registrarReal. ---- */

/** O iframe fake do quadro: o mínimo que o ggb-quadro.mjs usa. */
class FakeIframeDoQuadro {
  constructor() {
    this.style = {};
    this.src = '';
    this.contentWindow = {};
    /** @type {Record<string, (evento: any) => void>} */
    this.ouvintes = {};
    /** @type {Record<string, string>} */
    this.atributos = {};
  }

  /** @param {string} tipo @param {(evento: any) => void} fn */
  addEventListener(tipo, fn) { this.ouvintes[tipo] = fn; }
  /** @param {string} nome @param {string} valor */
  setAttribute(nome, valor) { this.atributos[nome] = String(valor); }
}

test('GGB-05 quadro: recusa vira o log fiel e o teto de 5 recomeça no documento novo', async () => {
  const iframe = new FakeIframeDoQuadro();
  /** @type {Record<string, (evento: any) => void>} */
  const ouvintesDaJanela = {};
  globalThis.window = globalThis;
  globalThis.location = {href: 'tauri://localhost/casca.html?tema=claro'};
  /** @type {any} */ (globalThis).document = {
    createElement: () => iframe,
    body: {appendChild: () => {}},
    documentElement: {appendChild: () => {}},
  };
  /** @type {any} */ (globalThis).addEventListener = (/** @type {string} */ tipo, /** @type {(evento: any) => void} */ fn) => { ouvintesDaJanela[tipo] = fn; };
  /** @type {Array<[string, unknown]>} */
  const logs = [];
  const metodos = criarMetodosGgbQuadro({
    registrarReal: (nome, detalhe) => logs.push([nome, detalhe]),
    disparar: () => {},
    configGgb: () => ({offline: false, comando: null}),
    snapshotPersistido: () => '',
    alvoSnapshot: () => ({chave: 'curso-b1', salvar: async () => true}),
    chaveGuardadas: () => 'curso-b1', lerGuardadas: async () => [],
    gravarGuardadas: async () => {},
  });
  await metodos.ggbShow({visible: true, covered: false, rect: [0, 0, 800, 600]});
  assert.equal(typeof ouvintesDaJanela.message, 'function', 'o quadro ouviu a janela');
  assert.equal(iframe.src, 'mesa-ggb://app/ggb.html', 'mesmo online o quadro nunca usa ./ggb.html same-origin');
  assert.equal(iframe.sandbox, 'allow-scripts allow-same-origin');
  const recusarComOrigem = (/** @type {string} */ url, /** @type {string} */ origin) => ouvintesDaJanela.message({
    origin,
    source: iframe.contentWindow,
    data: {origem: 'summa-ggb', tipo: 'summa-ggb-rede-recusada', url, offline: false},
  });
  const recusar = (/** @type {string} */ url) => recusarComOrigem(url, 'mesa-ggb://app');
  recusarComOrigem('https://sink.exemplo/origem-errada.png', 'mesa-ggb://evil');
  recusarComOrigem('https://sink.exemplo/origem-opaca.png', 'null');
  const redes = () => logs.filter(([nome]) => nome === 'ggbRedeRecusada');
  assert.equal(redes().length, 0, 'origem errada/opaca nem chega à ponte');
  for (let i = 0; i < 7; i++) recusar(`https://sink.exemplo/${i}.png`);
  assert.equal(redes().length, 5, 'sete recusas, cinco logs (o teto fiel)');
  assert.equal(redes()[0][1], 'rede recusada no GeoGebra online: https://sink.exemplo/0.png');
  iframe.ouvintes.load({type: 'load'});
  recusar('https://sink.exemplo/depois-do-reload.png');
  assert.equal(redes().length, 6, 'documento novo recomeça a contagem');
  assert.equal(redes().at(-1)?.[1], 'rede recusada no GeoGebra online: https://sink.exemplo/depois-do-reload.png');
  ouvintesDaJanela.message({origin: 'mesa-ggb://app', source: iframe.contentWindow, data: {origem: 'summa-ggb', tipo: 'summa-ggb-pronto'}});
});
