// @ts-check
/* Comportamento do calço do Electron: o que o usuário dos módulos copiados
   observa — bytes do PDF decodificados, ajuste de numeração impressa que
   volta, erro com o valor recebido e o formato esperado. O `invoke` é um
   fake com nome (caminho inverso do comando Rust `ler_pdf`). */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bytesDeBase64, criarCalcoDesk} from '../src/calco-electron.js';

/** Fake do `invoke` do Tauri: responde `ler_pdf` com os bytes conhecidos. */
function invokeFalso({bytesPdf, chamadas}) {
  return async (comando, args) => {
    chamadas.push([comando, args]);
    if (comando === 'ler_pdf') return Buffer.from(bytesPdf).toString('base64');
    if (comando === 'registrar_log') return null;
    throw new Error(`comando inesperado: ${comando}`);
  };
}

test('readPDF devolve os bytes do comando ler_pdf, decodificados', async () => {
  const chamadas = [];
  const desk = criarCalcoDesk(invokeFalso({bytesPdf: [0, 1, 2, 250, 255], chamadas}));
  const bytes = await desk.readPDF('/tmp/livro.pdf');
  assert.deepEqual([...bytes], [0, 1, 2, 250, 255]);
  assert.deepEqual(chamadas, [['ler_pdf', {caminho: '/tmp/livro.pdf'}]]);
});

test('readPDF aceita ArrayBuffer, Array de bytes (fallback postMessage) e base64', async () => {
  const esperado = [37, 80, 68, 70, 45];
  const bruto = new Uint8Array(esperado).buffer;
  const casos = [
    ['ArrayBuffer', bruto, true],
    ['Array', esperado, false],
    ['base64', Buffer.from(esperado).toString('base64'), false],
  ];
  for (const [rotulo, resposta, zeroCopy] of casos) {
    const desk = criarCalcoDesk(async () => resposta);
    const bytes = await desk.readPDF('/tmp/binario.pdf');
    assert.ok(bytes instanceof Uint8Array, `${rotulo}: devolve Uint8Array`);
    if (zeroCopy) assert.equal(bytes.buffer, bruto, 'ArrayBuffer sem cópia');
    assert.deepEqual([...bytes], esperado, `${rotulo}: bytes iguais`);
  }
});

test('readPDF recusa caminho sem .pdf dizendo recebido e esperado', async () => {
  const desk = criarCalcoDesk(invokeFalso({bytesPdf: [], chamadas: []}));
  await assert.rejects(() => desk.readPDF('/tmp/livro.docx'), /recebido "\/tmp\/livro\.docx"; esperado caminho de arquivo \.pdf/);
  await assert.rejects(() => desk.readPDF(''), /recebido ""; esperado caminho de arquivo \.pdf/);
});

test('bytesDeBase64 cobre os quatro restos e vetor conhecido', () => {
  assert.deepEqual([...bytesDeBase64('')], []);
  assert.deepEqual([...bytesDeBase64('Zg==')], [102]);
  assert.deepEqual([...bytesDeBase64('Zm8=')], [102, 111]);
  assert.deepEqual([...bytesDeBase64('Zm9v')], [102, 111, 111]);
  assert.equal(Buffer.from(bytesDeBase64('aGVsbG8=')).toString('utf8'), 'hello');
});

test('pdfPageLabelsGet/Save fazem ida e volta por caminho, isolados', async () => {
  const desk = criarCalcoDesk(invokeFalso({bytesPdf: [], chamadas: []}));
  assert.deepEqual(await desk.pdfPageLabelsGet('/a.pdf'), {offset: null});
  assert.deepEqual(await desk.pdfPageLabelsSave({path: '/a.pdf', offset: -10}), {offset: -10});
  assert.deepEqual(await desk.pdfPageLabelsGet('/a.pdf'), {offset: -10});
  assert.deepEqual(await desk.pdfPageLabelsGet('/b.pdf'), {offset: null});
  assert.deepEqual(await desk.pdfPageLabelsSave({path: '/a.pdf', offset: null}), {offset: null});
});

test('pdfPageLabelsSave recusa offset fora do formato', async () => {
  const desk = criarCalcoDesk(invokeFalso({bytesPdf: [], chamadas: []}));
  await assert.rejects(() => desk.pdfPageLabelsSave({path: '/a.pdf', offset: 1.5}), /esperado \{path: string não vazia, offset: inteiro \| null\}/);
  await assert.rejects(() => desk.pdfPageLabelsSave({path: '', offset: 0}), /esperado \{path: string não vazia, offset: inteiro \| null\}/);
});

test('logError encaminha a mensagem ao comando registrar_log', async () => {
  const chamadas = [];
  const desk = criarCalcoDesk(invokeFalso({bytesPdf: [], chamadas}));
  await desk.logError('KaTeX: import falhou');
  assert.deepEqual(chamadas, [['registrar_log', {mensagem: 'KaTeX: import falhou'}]]);
});
