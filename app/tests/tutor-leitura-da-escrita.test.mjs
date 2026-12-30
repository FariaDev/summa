// @ts-check
/* "Li na sua letra": a instrução que vai ao servidor reconhece a linha da
   captura que a própria mensagem leva, em português e em inglês. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';
import {contextoDaMensagem} from '../casca-real/contexto-estudo.mjs';
import {instrucoesCompletasTutor} from '../casca-real/instrucoes-tutor.mjs';

const {desk} = await P.abrirApp();
test.after(P.encerrar);
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const instrucoesPublicadas = () => String(P.serve.requests
  .filter((/** @type {any} */ r) => r.method === 'PUT' && r.url.includes('/instructions/entries/')).at(-1)?.body?.value);

test('a captura do Conferir chega marcada, e as instruções pedem a leitura antes da correção', async () => {
  const enviado = await P.perguntar(desk, {text: 'está certo?', images: [{type: 'image', data: PNG, mimeType: 'image/png', capturedAt: Date.now(), app: 'Xournal++'}]});
  const marca = enviado.match(/^(captura[^:\n]*): janela/m)?.[1];
  assert.ok(marca, enviado);
  const instrucoes = instrucoesPublicadas();
  const pedido = instrucoes.match(new RegExp(`Quando a mensagem [^.]*"${marca}"[^.]*\\.`))?.[0] || '';
  assert.match(pedido, /comece com uma linha curta dizendo o que você leu, como "Li: /, instrucoes.slice(0, 2500));
});

test('a marca em inglês também é reconhecida, na matéria e na lateral; o livro não tem escrita', () => {
  const {bloco} = contextoDaMensagem({payload: {images: [{capturedAt: 1, app: 'Xournal++'}]}, chaveAnterior: '', estudo: {idioma: 'en'}});
  const marca = String(bloco.split('\n').at(-1)).split(':')[0];
  for (const opcoes of [{tutorLanguage: 'en'}, {tutorLanguage: 'en', sidechat: true}]) {
    const texto = instrucoesCompletasTutor(opcoes);
    assert.ok(texto.includes(`"${marca}"`) && texto.includes('"I read: '), marca);
  }
  assert.ok(!instrucoesCompletasTutor({livro: true}).includes(marca));
});
