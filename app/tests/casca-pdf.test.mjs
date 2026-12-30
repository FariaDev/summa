// @ts-check
/* Shim B.2: o subconjunto desk.* do leitor real — init abre o sintético
   configurado (library/preferred/pdfS), readPDF decodifica o base64 do
   Rust, openPDF/rótulos/courseLibrary falam com os comandos casca_*. O
   invoke do Tauri é fakeado como no teste B.1, com mapa de rótulos em
   memória. */
import test from 'node:test';
import assert from 'node:assert/strict';

const comandos = [];
const rotulos = new Map();
const PDF = '/tmp/casca-teste-b2/sintetico-1000.pdf';
const ESCOLHIDO = '/tmp/casca-teste-b2/escolhido-no-dialogo.pdf';
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (comando, args) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') return {dir: '/tmp/casca-teste-b2', estadoJson: null, pdf: PDF, medir: true};
    if (comando === 'ler_pdf') return Buffer.from('%PDF-fake-bytes').toString('base64');
    if (comando === 'casca_abrir_pdf') return {name: 'escolhido-no-dialogo.pdf', path: ESCOLHIDO};
    if (comando === 'casca_rotulos_get') return {offset: rotulos.get(args.caminho) ?? null};
    if (comando === 'casca_rotulos_save') {
      if (args.offset === null) rotulos.delete(args.caminho);
      else rotulos.set(args.caminho, args.offset);
      return {offset: args.offset ?? null};
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('init com pdf configurado semeia library, preferred e state.pdfs[0]', async () => {
  const dados = await desk.init();
  assert.deepEqual(dados.library, [{name: 'sintetico-1000.pdf', path: PDF, folder: ''}]);
  assert.deepEqual(dados.preferred, [PDF, null]);
  assert.equal(dados.state.pdfs[0].path, PDF);
  assert.equal(dados.state.pdfs[0].page, 1);
  assert.equal(dados.state.theme, 'light');
});

test('readPDF decodifica o base64 do ler_pdf em Uint8Array', async () => {
  const bytes = await desk.readPDF(PDF);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(new TextDecoder().decode(bytes), '%PDF-fake-bytes');
  assert.ok(comandos.some(([c, a]) => c === 'ler_pdf' && a.caminho === PDF));
  assert.ok(globalThis.window.__deskChamadasBoot.some((l) => l.includes('REAL desk.readPDF')));
});

test('readPDF aceita ArrayBuffer, Array de bytes (fallback postMessage) e base64 do ler_pdf', async () => {
  const anterior = globalThis.__TAURI_INTERNALS__.invoke;
  const esperado = [...Buffer.from('%PDF-tres-formas')];
  const bruto = new Uint8Array(esperado).buffer;
  const formas = [
    ['ArrayBuffer', bruto, true],
    ['Array', esperado, false],
    ['base64', Buffer.from(esperado).toString('base64'), false],
  ];
  try {
    for (const [rotulo, resposta, zeroCopy] of formas) {
      globalThis.__TAURI_INTERNALS__.invoke = async (comando, args) => (comando === 'ler_pdf' ? resposta : anterior(comando, args));
      const bytes = await desk.readPDF(PDF);
      assert.ok(bytes instanceof Uint8Array, `${rotulo}: devolve Uint8Array`);
      if (zeroCopy) assert.equal(bytes.buffer, bruto, 'ArrayBuffer reaproveita o buffer sem cópia');
      assert.equal(new TextDecoder().decode(bytes), '%PDF-tres-formas', `${rotulo}: conteúdo preservado`);
    }
  } finally {
    globalThis.__TAURI_INTERNALS__.invoke = anterior;
  }
});

test('openPDF devolve a escolha do diálogo (nunca o sintético configurado) e a concede', async () => {
  assert.deepEqual(await desk.openPDF(), {name: 'escolhido-no-dialogo.pdf', path: ESCOLHIDO});
  const bytes = await desk.readPDF(ESCOLHIDO);
  assert.equal(new TextDecoder().decode(bytes), '%PDF-fake-bytes');
});

test('pdfPageLabelsGet/Save fazem roundtrip pelo comando de rótulos', async () => {
  assert.deepEqual(await desk.pdfPageLabelsGet(PDF), {offset: null});
  assert.deepEqual(await desk.pdfPageLabelsSave({path: PDF, offset: -10}), {offset: -10});
  assert.deepEqual(await desk.pdfPageLabelsGet(PDF), {offset: -10});
  assert.ok(comandos.some(([c]) => c === 'casca_rotulos_save'));
});

test('courseLibrary devolve o mesmo recorte de library/preferred do init', async () => {
  const fresco = await desk.courseLibrary();
  assert.equal(fresco.courseId, 'curso-b1');
  assert.equal(fresco.library[0].path, PDF);
  assert.deepEqual(fresco.preferred, [PDF, null]);
});
