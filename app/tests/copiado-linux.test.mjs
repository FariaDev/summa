// @ts-check
/* "Copiado" só aparece se copiou. No Linux quem copia é o app, que lê a área
   de volta; o `navigator.clipboard` de lá diz sim mesmo quando nada chegou. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {copyPng, copyText} from '../casca-real/src/copy.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';

/** @type {any[]} */ let pedidos = [];
/** @type {any[]} */ let navegador = [];
/** @type {(dados: any) => Promise<boolean>} */ let responder = async () => true;
const global = /** @type {any} */ (globalThis);
global.window = global;
global.desk = {copyToClipboard: async (/** @type {any} */ dados) => { pedidos.push(dados); return responder(dados); }};
Object.defineProperty(global, 'navigator', {configurable: true, value: {clipboard: {writeText: async (/** @type {string} */ t) => { navegador.push(t); }}}});
const plataforma = (/** @type {string} */ platform) => { global.document = {documentElement: {dataset: platform ? {platform} : {}}}; pedidos = []; navegador = []; };

test('no Linux, a cópia passa pelo app e só vale quando ele confirma', async () => {
  plataforma('linux');
  await copyText('ação');
  assert.deepEqual(pedidos, [{text: 'ação'}]);
  assert.deepEqual(navegador, []);
  for (const falha of [async () => false, async () => { throw Error('caiu'); }]) {
    responder = falha;
    await assert.rejects(copyText('x'), (/** @type {any} */ e) => parseMessage(e.message)?.key === 'copy.failed');
  }
  responder = async () => true;
});

test('no Linux, a imagem chega inteira ao app', async () => {
  plataforma('linux');
  const bytes = Uint8Array.from({length: 70000}, (_, i) => i % 256);
  await copyPng(Promise.resolve(new Blob([bytes])));
  assert.deepEqual(new Uint8Array(Buffer.from(pedidos[0].png, 'base64')), bytes);
});

test('no Mac e no Windows nada muda', async () => {
  for (const nome of ['', 'win32']) {
    plataforma(nome);
    await copyText('a');
    assert.deepEqual([navegador, pedidos], [['a'], []]);
  }
});
