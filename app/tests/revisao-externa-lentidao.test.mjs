// @ts-check
/* Achados da revisão externa sobre trabalho repetido. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {externalizarMensagensDaConversa} from '../casca-real/anexos-conversa.mjs';
import {splitStreamBlocks} from '../casca-real/src/chat/stream-blocks.mjs';

test('a imagem do turno aberto vai ao disco uma vez, não a cada gravação parcial', async () => {
  let gravacoes = 0;
  const invoke = async () => { gravacoes += 1; return '/tmp/anexo.png'; };
  const mensagens = [{role: 'user', content: [{type: 'image', data: 'AAAA', mimeType: 'image/png'}]}];
  const primeira = await externalizarMensagensDaConversa(invoke, 'opencode-a.json', mensagens);
  const segunda = await externalizarMensagensDaConversa(invoke, 'opencode-a.json', mensagens.slice());
  assert.equal(gravacoes, 1);
  assert.deepEqual(segunda, primeira);
  await externalizarMensagensDaConversa(invoke, 'opencode-b.json', mensagens);
  assert.equal(gravacoes, 2, 'outra conversa tem a própria pasta de anexos');
});

test('sinal de menor dentro de código não desliga o reaproveitamento dos blocos', () => {
  const texto = '```cpp\n#include <iostream>\n```\n\nUm parágrafo.\n\nOutro com `Array<number>`.\n\nFim';
  assert.equal(splitStreamBlocks(texto).reason, '');
  assert.ok(splitStreamBlocks(texto).stableEnd > 0);
  assert.equal(splitStreamBlocks('<details>\n\noi\n\nfim').reason, 'raw-html');
});
