// @ts-check
/* Etapa A3: leitura de PDFs grandes por faixas (`PDFDataRangeTransport` +
   `readPDFStart`/`readPDFRange` -> `ler_pdf_inicio`/`ler_pdf_faixa`), abertura
   em uma chamada para PDFs pequenos, fallback limpo quando `readPDFStart` não
   existe ou volta null, e reaproveitamento zero-copy de `Uint8Array`. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

import {
  PDF_RANGE_CHUNK_SIZE,
  createPdfRangeTransport,
  openPdfDocumentSource,
  ownUint8Array,
} from '../casca-real/src/pdf/pdf-range.mjs';
import {gerarPdfSintetico} from '../scripts/gerar-pdf-sintetico.mjs';

test('ownUint8Array reaproveita o mesmo buffer quando inteiro e copia só fatia parcial', () => {
  const full = new Uint8Array([1, 2, 3, 4]);
  assert.equal(ownUint8Array(full), full, 'Uint8Array alinhado volta sem cópia');
  const slice = full.subarray(1, 3);
  const owned = ownUint8Array(slice);
  assert.notEqual(owned.buffer, full.buffer, 'subarray ganha buffer próprio');
  assert.deepEqual([...owned], [2, 3]);
});

test('openPdfDocumentSource entrega data direto quando PDF cabe no trecho inicial (1 ida IPC)', async () => {
  const bytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
  let fullCalls = 0;
  let rangeCalls = 0;
  const desk = {
    readPDFStart: async () => ({total: bytes.byteLength, initial: bytes}),
    readPDFRange: async () => { rangeCalls++; return new Uint8Array(0); },
    readPDF: async () => { fullCalls++; return bytes; },
  };
  const fakePdfjs = {PDFDataRangeTransport: class { constructor(l, i) { this.length = l; this.initialData = i; } }};
  const out = await openPdfDocumentSource('/x/pequeno.pdf', desk, async () => fakePdfjs);
  assert.ok(out.source.data instanceof Uint8Array);
  assert.equal(out.source.range, undefined);
  assert.equal(fullCalls, 0);
  assert.equal(rangeCalls, 0);
});

test('openPdfDocumentSource usa PDFDataRangeTransport + disableAutoFetch quando total > initial', async () => {
  const full = new Uint8Array(gerarPdfSintetico());
  const initialSize = 256;
  /** @type {Array<[number, number]>} */
  const ranges = [];
  const pdfjs = await import(pathToFileURL(createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
  const desk = {
    readPDFStart: async () => ({total: full.byteLength, initial: full.slice(0, initialSize)}),
    readPDFRange: async (_file, begin, end) => {
      ranges.push([begin, end]);
      return full.slice(begin, end);
    },
    readPDF: async () => { throw new Error('não deveria ler o arquivo inteiro'); },
  };
  const {source, onRangeError} = await openPdfDocumentSource('/x/grande.pdf', desk, async () => pdfjs);
  assert.ok(source.range instanceof pdfjs.PDFDataRangeTransport);
  assert.equal(source.rangeChunkSize, PDF_RANGE_CHUNK_SIZE);
  assert.equal(source.disableAutoFetch, true);
  assert.equal(source.disableStream, true);

  const loading = pdfjs.getDocument({...source, verbosity: 0});
  onRangeError(() => { void loading.destroy(); });
  try {
    const doc = await loading.promise;
    assert.equal(doc.numPages, 3);
    assert.ok(ranges.length >= 1, 'pdf.js pediu pelo menos uma faixa de bytes (xref/páginas)');
    const p1 = await doc.getPage(1);
    const tc = await p1.getTextContent();
    const text = tc.items.map((it) => it.str || '').join(' ');
    assert.match(text, /Capitulo Um Fundamentos/);
    p1.cleanup();
  } finally {
    await loading.destroy();
  }
});

test('openPdfDocumentSource cai para readPDF quando readPDFStart não existe ou devolve null', async () => {
  const bytes = new Uint8Array([37, 80, 68, 70]);
  let reads = 0;
  const deskNull = {
    readPDFStart: async () => null,
    readPDFRange: async () => new Uint8Array(0),
    readPDF: async () => { reads++; return bytes; },
  };
  const out1 = await openPdfDocumentSource('/x/a.pdf', deskNull, async () => ({}));
  assert.equal(reads, 1);
  assert.equal(out1.source.data, bytes);

  const deskOld = {readPDF: async () => { reads++; return bytes; }};
  const out2 = await openPdfDocumentSource('/x/b.pdf', deskOld, async () => ({}));
  assert.equal(reads, 2);
  assert.equal(out2.source.data, bytes);
});

test('createPdfRangeTransport propaga erro de faixa sem travar e respeita abort()', async () => {
  /** @type {Array<{begin: number, len: number}>} */
  const delivered = [];
  class FakeBase {
    constructor(length, initial) { this.length = length; this.initialData = initial; }
    onDataRange(begin, chunk) { delivered.push({begin, len: chunk.byteLength}); }
  }
  let sawError = null;
  const transport = createPdfRangeTransport(
    {PDFDataRangeTransport: FakeBase},
    1000,
    new Uint8Array(10),
    async () => { throw new Error('disco falhou'); },
    (err) => { sawError = err; },
  );
  transport.requestDataRange(500, 1000);
  await new Promise((r) => setTimeout(r, 10));
  assert.match(String(sawError?.message || sawError), /disco falhou/);
  assert.deepEqual(delivered, [{begin: 500, len: 0}], 'entrega faixa vazia para encerrar o leitor sem pendurar');

  const delivered2 = [];
  class FakeBase2 {
    constructor(length, initial) { this.length = length; this.initialData = initial; }
    onDataRange(begin, chunk) { delivered2.push({begin, len: chunk.byteLength}); }
  }
  /** @type {(v: Uint8Array) => void} */
  let finish = () => {};
  const transport2 = createPdfRangeTransport(
    {PDFDataRangeTransport: FakeBase2},
    1000,
    new Uint8Array(10),
    () => new Promise((ok) => { finish = ok; }),
  );
  transport2.requestDataRange(100, 200);
  transport2.abort();
  finish(new Uint8Array(100));
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(delivered2, [], 'após abort() não entrega faixa atrasada');
});

test('sem a leitura por faixas o livro abre inteiro; com ela, cada faixa leva a versão do arquivo', async () => {
  const full = new Uint8Array([37, 80, 68, 70]);
  const recusado = await openPdfDocumentSource('/x/a.pdf', {
    readPDFStart: async () => { throw new Error('ler_pdf_inicio not allowed by ACL'); },
    readPDFRange: async () => new Uint8Array(0),
    readPDF: async () => full,
  }, async () => ({}));
  assert.equal(recusado.source.data, full);

  /** @type {any[]} */
  const pedidos = [];
  class Base { constructor(length, initial) { this.length = length; this.initialData = initial; } onDataRange() {} }
  const {source} = await openPdfDocumentSource('/x/b.pdf', {
    readPDFStart: async () => ({total: 9000, versao: 77, initial: full}),
    readPDFRange: async (...args) => { pedidos.push(args); return new Uint8Array(1); },
    readPDF: async () => full,
  }, async () => ({PDFDataRangeTransport: Base}));
  source.range.requestDataRange(100, 200);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(pedidos, [['/x/b.pdf', 100, 200, {total: 9000, versao: 77}]]);
});

test('a leitura por faixas tem permissão nas duas janelas (sem ela, livro grande não abria)', () => {
  const ler = (p) => readFileSync(new URL(`../src-tauri/${p}`, import.meta.url), 'utf8');
  const comandos = ler('comandos_app.rs'), principal = ler('capabilities/comandos-principal.json'), lateral = ler('capabilities/comandos-lateral.json');
  for (const nome of ['ler_pdf', 'ler_pdf_inicio', 'ler_pdf_faixa']) {
    assert.ok(comandos.includes(`"${nome}"`), nome);
    for (const cap of [principal, lateral]) assert.ok(cap.includes(`"allow-${nome.replaceAll('_', '-')}"`), nome);
  }
});
