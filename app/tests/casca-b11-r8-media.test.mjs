// @ts-check
/* R8 (revisão geral B.11, P1): mídia local do histórico/conversa — no
   porte, `readImage` e `historyMediaRead` caíam no stub do Proxy:
   `chat-assets.mjs` trocava a figura gerada pelo fallback quebrado e
   `history-media.mjs` recusava a resposta vazia. Aqui a raiz isolada é
   uma fixture nomeada com PNG sintético gerado neste teste (crc32 +
   zlib locais) e um `history-media.json` na forma do registro fiel; o
   invoke fake (`InvokeMidiaFake`) lê esses arquivos reais como o Rust
   (`midia.rs`, provado no `cargo test`) e o `window.desk` é o shim-boot
   inteiro. O caminho do consumidor roda de verdade no loader do
   `history-media.mjs` (validação `responseError` + pintura do `img`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {deflateSync} from 'node:zlib';
import {ligarNodeModulesDaCasca} from './apoio-node-modules.mjs';

/* O renderer importa `../node_modules/...` (alias do Vite no build). */
ligarNodeModulesDaCasca();

/* ---- Fixture nomeada: raiz isolada + PNG sintético + registro ---- */

const RAIZ = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-r8-media-'));
const ID_IMAGEM = 'hm-0123456789abcdef0123456789abcdef';
const ID_SAIDA = 'hm-fedcba9876543210fedcba9876543210';

/** @param {Buffer} dados @returns {number} crc32 IEEE do PNG */
function crc32Png(dados) {
  let crc = 0xffffffff;
  for (const byte of dados) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** @param {string} tipo @param {Buffer} carga @returns {Buffer} chunk do PNG */
function chunkPng(tipo, carga) {
  const tipoBytes = Buffer.from(tipo, 'ascii');
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(carga.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32Png(Buffer.concat([tipoBytes, carga])), 0);
  return Buffer.concat([tamanho, tipoBytes, carga, crc]);
}

/** PNG 1×1 RGB sintético, montado aqui sem nenhuma biblioteca de imagem. @returns {Buffer} */
function gerarPngSintetico() {
  const assinatura = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const idat = deflateSync(Buffer.from([0, 255, 0, 0]));
  return Buffer.concat([assinatura, chunkPng('IHDR', ihdr), chunkPng('IDAT', idat), chunkPng('IEND', Buffer.alloc(0))]);
}

const PNG_BYTES = gerarPngSintetico();
const PNG_DATA_URL = `data:image/png;base64,${PNG_BYTES.toString('base64')}`;
const CAMINHO_PNG = path.join(RAIZ, 'saida', 'figura-r8.png');
fs.mkdirSync(path.dirname(CAMINHO_PNG), {recursive: true});
fs.writeFileSync(CAMINHO_PNG, PNG_BYTES);
fs.writeFileSync(
  path.join(RAIZ, 'history-media.json'),
  JSON.stringify({
    [ID_IMAGEM]: {kind: 'image', mime: 'image/png', bytes: PNG_BYTES.length, width: 1, height: 1, dataUrl: PNG_DATA_URL},
    [ID_SAIDA]: {kind: 'tool-output', mime: 'text/plain', bytes: 11, text: 'saida longa'},
  }),
);

/* ---- Invoke fake nomeado: lê a fixture como o `midia.rs` ---- */

const MIME_POR_EXTENSAO = {png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml'};
/** @type {Array<[string, any]>} */
const comandos = [];

/** Espelho do `casca_midia_imagem_ler`: sob a raiz + extensão + teto, senão null. @param {any} args @returns {any} */
function lerImagemFake(args) {
  const caminho = typeof args?.caminho === 'string' ? args.caminho : '';
  const raiz = fs.realpathSync(RAIZ);
  const resolvido = path.resolve(raiz, caminho);
  const mime = MIME_POR_EXTENSAO[path.extname(resolvido).slice(1).toLowerCase()];
  if (!mime) return null;
  let real;
  try {
    real = fs.realpathSync(resolvido);
  } catch {
    return null;
  }
  if (real === raiz || !real.startsWith(raiz + path.sep)) return null;
  const stat = fs.statSync(real);
  if (!stat.isFile() || stat.size > 25 * 1024 * 1024) return null;
  return {name: path.basename(real), dataUrl: `data:${mime};base64,${fs.readFileSync(real).toString('base64')}`};
}

/** Espelho do `casca_midia_historico_ler`: forma do id, registro, tetos. @param {any} args @returns {any} */
function lerHistoricoFake(args) {
  const id = args?.id;
  if (typeof id !== 'string' || !/^hm-[0-9a-f]{32}$/.test(id)) {
    throw new Error(`history-media-read: recebido id ${JSON.stringify(id)}; esperado id no formato "hm-<32 hex>".`);
  }
  const registro = JSON.parse(fs.readFileSync(path.join(RAIZ, 'history-media.json'), 'utf8'));
  const entrada = registro[id];
  if (!entrada) throw new Error(`history-media-read: recebido id ${JSON.stringify(id)}; esperado id de mídia do registro do histórico.`);
  const {kind, mime, bytes, width, height, dataUrl, text} = entrada;
  return {id, kind, mime, bytes, ...(width ? {width} : {}), ...(height ? {height} : {}), ...(kind === 'image' ? {dataUrl} : {text})};
}

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') return {dir: RAIZ, estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_midia_imagem_ler') return lerImagemFake(args);
    if (comando === 'casca_midia_historico_ler') return lerHistoricoFake(args);
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();

/* ---- Elementos fakes nomeados para o loader do histórico ---- */

/** Superfície mínima que o `createHistoryMediaLoader` usa do elemento. */
class ElementoMidiaFake {
  /** @param {string} tag */
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.dataset = {};
    this.style = {};
    this.classList = {added: [], add: (/** @type {string} */ c) => this.classList.added.push(c), remove: () => {}, contains: () => false, toggle: () => false};
    this.atributos = new Map();
    this.isConnected = true;
    this.substituidoPor = null;
    this.children = [];
  }
  /** @param {string} nome @returns {string|null} */
  getAttribute(nome) {
    return this.atributos.get(nome) ?? null;
  }
  /** @param {string} nome @param {string} valor */
  setAttribute(nome, valor) {
    this.atributos.set(nome, valor);
  }
  /** @param {...any} itens */
  append(...itens) {
    this.children.push(...itens);
  }
  replaceChildren() {
    this.children = [];
  }
  /** @returns {boolean} */
  hasAttribute() {
    return false;
  }
  /** @returns {any[]} */
  querySelectorAll() {
    return [];
  }
  addEventListener() {}
  removeEventListener() {}
  /** @returns {any} */
  querySelector() {
    return new ElementoMidiaFake('div');
  }
  /** @param {any} substituto */
  replaceWith(substituto) {
    this.substituidoPor = substituto;
  }
}

/** Escopo fake: um placeholder aguardando o id da imagem da fixture. */
class EscopoMidiaFake {
  constructor() {
    this.placeholder = new ElementoMidiaFake('span');
    this.placeholder.dataset.historyMediaId = ID_IMAGEM;
    this.placeholder.dataset.historyMediaState = 'pending';
    this.placeholder.setAttribute('aria-label', 'figura r8');
  }
  /** @param {string} seletor @returns {any[]} */
  querySelectorAll(seletor) {
    if (seletor === '[data-history-media-id]') return [this.placeholder];
    return [];
  }
}

test('R8: readImage com caminho dentro da raiz devolve {name, dataUrl} com os bytes do PNG sintético', async () => {
  comandos.length = 0;
  const hit = await desk.readImage(CAMINHO_PNG);
  assert.deepEqual(Object.keys(hit).sort(), ['dataUrl', 'name'], 'a forma que o chat-assets consome (hit.name/hit.dataUrl)');
  assert.equal(hit.name, 'figura-r8.png');
  assert.ok(hit.dataUrl.startsWith('data:image/png;base64,'));
  assert.deepEqual(Buffer.from(hit.dataUrl.split(',')[1], 'base64'), PNG_BYTES, 'os bytes atravessam iguais');
  const chamada = comandos.find(([c]) => c === 'casca_midia_imagem_ler');
  assert.ok(chamada, 'o comando do Rust foi chamado');
  assert.equal('dirCasca' in chamada[1], false, 'a pasta é a do host, não a que a janela manda');
  assert.equal(chamada[1].caminho, CAMINHO_PNG);
});

test('R8: readImage fora da raiz, ausente ou não-string devolve null sem lançar (fallback do consumidor decide)', async () => {
  assert.equal(await desk.readImage(path.join(path.dirname(RAIZ), 'fora-da-raiz.png')), null);
  assert.equal(await desk.readImage(path.join(RAIZ, 'saida', 'ausente-r8.png')), null);
  const antes = comandos.filter(([c]) => c === 'casca_midia_imagem_ler').length;
  assert.equal(await desk.readImage(42), null);
  assert.equal(comandos.filter(([c]) => c === 'casca_midia_imagem_ler').length, antes, 'não-string nem chama o Rust, como o readableImage fiel');
});

test('R8: historyMediaRead válido devolve a forma que o history-media aceita (imagem e saída)', async () => {
  const imagem = await desk.historyMediaRead(ID_IMAGEM);
  assert.equal(imagem.id, ID_IMAGEM);
  assert.equal(imagem.kind, 'image');
  assert.equal(imagem.mime, 'image/png');
  assert.equal(imagem.bytes, PNG_BYTES.length);
  assert.equal(imagem.width, 1);
  assert.equal(imagem.dataUrl, PNG_DATA_URL, 'data URL de imagem: passa no responseError do history-media.mjs');
  const saida = await desk.historyMediaRead(ID_SAIDA);
  assert.equal(saida.kind, 'tool-output');
  assert.equal(saida.text, 'saida longa');
});

test('R8: historyMediaRead malformado recusa no shim antes do invoke; bem-formado fora do registro recusa no Rust', async () => {
  const antes = comandos.filter(([c]) => c === 'casca_midia_historico_ler').length;
  await assert.rejects(() => desk.historyMediaRead('hm-XYZ'), /recebido "hm-XYZ"; esperado "hm-<32 hex>"/);
  await assert.rejects(() => desk.historyMediaRead('hm-0123456789ABCDEF0123456789ABCDEF'), /hm-<32 hex>/, 'maiúsculas recusam como no fiel');
  assert.equal(comandos.filter(([c]) => c === 'casca_midia_historico_ler').length, antes, 'o preload fiel lança antes de invocar');
  await assert.rejects(
    () => desk.historyMediaRead('hm-cccccccccccccccccccccccccccccccc'),
    /hm-cccccccccccccccccccccccccccccccc.*registro do histórico/,
  );
});

test('R8: o loader do histórico pinta o img com a dataUrl vinda do desk real (sem o "tentar de novo")', async () => {
  globalThis.addEventListener ??= () => {};
  globalThis.NodeFilter ??= {SHOW_TEXT: 4};
  globalThis.MutationObserver ??= class ObservadorMutacaoFake {
    observe() {}
    disconnect() {}
  };
  globalThis.ResizeObserver ??= class ObservadorRedimensionamentoFake {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  globalThis.document ??= {
    documentElement: new ElementoMidiaFake('html'),
    body: new ElementoMidiaFake('body'),
    querySelector: () => new ElementoMidiaFake('div'),
    getElementById: () => new ElementoMidiaFake('div'),
    createElement: (/** @type {string} */ tag) => new ElementoMidiaFake(tag),
    createTreeWalker: () => ({nextNode: () => null, currentNode: null}),
    addEventListener: () => {},
  };
  const {createHistoryMediaLoader} = await import('../casca-real/src/history/history-media.mjs');
  const escopo = new EscopoMidiaFake();
  const loader = createHistoryMediaLoader({
    wrap: (/** @type {any} */ img) => img,
    createElement: (/** @type {string} */ tag) => new ElementoMidiaFake(tag),
    observeClass: undefined,
    translate: (/** @type {string} */ chave) => chave,
  });
  loader.decorate(escopo);
  for (let i = 0; i < 50 && loader.stats().loaded === 0; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(loader.stats().loaded, 1, 'a leitura concluiu e entrou no cache do loader');
  const pintado = escopo.placeholder.substituidoPor;
  assert.ok(pintado, 'o placeholder foi trocado pela imagem, não pela falha com retry');
  assert.equal(pintado.tagName, 'IMG');
  assert.equal(pintado.src, PNG_DATA_URL);
  assert.equal(escopo.placeholder.dataset.historyMediaState, 'loading', 'passou pelo estado de leitura, nunca pelo de falha');
});

test('R8: fixture encerrada limpa a raiz isolada', () => {
  fs.rmSync(RAIZ, {recursive: true, force: true});
  assert.equal(fs.existsSync(RAIZ), false);
});
