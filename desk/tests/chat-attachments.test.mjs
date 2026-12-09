/* Anexo de imagem (#690-2): falha de canvas durante a redução avisa
   `image.convertFailed` e recusa o anexo, como os irmãos `chat-assets`/
   `chat-quote`; `null` (não precisa reduzir) segue anexando o original.
   Rodar: node --test --test-force-exit tests/chat-attachments.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

const {document, elFor} = installDom();
await import('../src/state.mjs'); /* o grafo inicializa por aqui, como no app */
const {loadImageAttachment} = await import('../src/chat/chat-attachments.mjs');

const createElement = document.createElement.bind(document);
function fakeCanvas({withContext = true, blob = {size: 100, type: 'image/png'} } = {}) {
  return {
    width: 0,
    height: 0,
    getContext: () => (withContext ? {fillStyle: '', fillRect() {}, drawImage() {}} : null),
    toBlob: (resolve) => resolve(blob),
  };
}
function useCanvas(options) {
  document.createElement = (tag) => (tag === 'canvas' ? fakeCanvas(options) : createElement(tag));
}
function fakeBitmap(width, height) {
  globalThis.createImageBitmap = async () => ({width, height, close() {}});
}
globalThis.FileReader = class FakeFileReader {
  readAsDataURL() {
    this.result = 'data:image/png;base64,AAA';
    this.onload?.();
  }
};
const bigPng = {name: 'foto.png', type: 'image/png', size: 5000};
const notStale = () => false;
function toastChildren() {
  return elFor('#toast').children.length;
}

test('#690-2: contexto de canvas nulo na redução recusa com aviso, sem anexar o original', async () => {
  fakeBitmap(3000, 2000);
  useCanvas({withContext: false});
  elFor('#toast').replaceChildren();
  assert.equal(await loadImageAttachment(bigPng, notStale), null);
  assert.ok(toastChildren() > 0, 'o aviso image.convertFailed saiu');
});

test('#690-2: toBlob nulo na redução recusa com aviso', async () => {
  fakeBitmap(3000, 2000);
  useCanvas({blob: null});
  elFor('#toast').replaceChildren();
  assert.equal(await loadImageAttachment(bigPng, notStale), null);
  assert.ok(toastChildren() > 0);
});

test('#690-2: imagem pequena não reduz e anexa o original', async () => {
  fakeBitmap(100, 80);
  useCanvas({});
  const item = await loadImageAttachment(bigPng, notStale);
  assert.equal(item?.mimeType, 'image/png');
  assert.match(item?.dataUrl ?? '', /^data:image\//);
});

test('#690-2: redução que alivia usa o blob reduzido', async () => {
  fakeBitmap(3000, 2000);
  useCanvas({blob: {size: 100, type: 'image/webp'}});
  const item = await loadImageAttachment(bigPng, notStale);
  assert.equal(item?.mimeType, 'image/webp');
});
