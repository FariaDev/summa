// @ts-check
/* Colar um print. No Linux, com uma imagem na área de transferência, o WebKitGTK
   entrega o evento vazio, sem a imagem e sem o texto copiado junto. Os ouvintes de
   verdade do tutor e da conversa à parte precisam pedir ao app o que ele escondeu. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
const PNG = Buffer.from('iVBORw0KGgo=', 'base64');
/** O que o app lê da área. @type {any} */ let area = {};
let leituras = 0;
instalarDeskFake({readClipboard: async () => { leituras++; return area; }});
for (const id of ['chat', 'attachments', 'attach-input']) {
  const el = doc.createElement('div'); el.id = id; doc.body.append(el);
}
const {S} = await import('../casca-real/src/state.mjs');
const {installAttachmentListeners} = await import('../casca-real/src/chat/chat-attachments.mjs');
const {bindSidechatAttach, sidechatAttachParts} = await import('../casca-real/src/sidechat/sidechat-attach.mjs');

/** @type {any} */ let colarNoDocumento = null;
const ouvir = doc.addEventListener.bind(doc);
doc.addEventListener = (/** @type {string} */ tipo, /** @type {any} */ fn, /** @type {any} */ op) => { if (tipo === 'paste') colarNoDocumento = fn; return ouvir(tipo, fn, op); };
installAttachmentListeners();
/** @type {any} */ let colarNoLateral = null;
const campo = doc.createElement('textarea');
campo.addEventListener = (/** @type {string} */ tipo, /** @type {any} */ fn) => { if (tipo === 'paste') colarNoLateral = fn; };
const lateral = bindSidechatAttach(sidechatAttachParts(), {prompt: campo, root: doc.createElement('div')});

const plataforma = (/** @type {string} */ nome) => { doc.documentElement.dataset.platform = nome; area = {}; leituras = 0; S.attachments = []; lateral.clear(); };
/** @type {string[]} */ let inserido = [];
const compositor = {insertText: (/** @type {string} */ texto) => inserido.push(texto)};
async function colar(/** @type {any} */ ouvinte, /** @type {{texto?: string, arquivos?: File[], noCompositor?: boolean}} */ {texto = '', arquivos = [], noCompositor = true} = {}) {
  inserido = [];
  const evento = {
    barrado: false, parado: false,
    preventDefault() { this.barrado = true; }, stopPropagation() { this.parado = true; },
    target: {closest: (/** @type {string} */ s) => noCompositor && s === 'summa-composer' ? compositor : null},
    clipboardData: {items: arquivos.map((f) => ({kind: 'file', type: f.type, getAsFile: () => f})), getData: (/** @type {string} */ tipo) => tipo === 'text/plain' ? texto : ''},
  };
  ouvinte(evento);
  await new Promise((pronto) => setTimeout(pronto, 30));
  return evento;
}

test('no Linux, o print que o evento esconde entra na bandeja do tutor', async () => {
  plataforma('linux');
  area = {png: PNG.toString('base64')};
  await colar(colarNoDocumento);
  assert.equal(S.attachments.length, 1);
  assert.equal(S.attachments[0].dataUrl, `data:image/png;base64,${PNG.toString('base64')}`);
});

test('no Linux, o print colado na conversa à parte fica nela, não no tutor', async () => {
  plataforma('linux');
  area = {png: PNG.toString('base64')};
  const evento = await colar(colarNoLateral);
  assert.equal(lateral.snapshot().images?.length, 1);
  assert.ok(evento.parado, 'não chega ao ouvinte do tutor');
});

test('no Linux, texto copiado junto com imagem cola como texto', async () => {
  plataforma('linux');
  area = {texto: 'célula'};
  await colar(colarNoDocumento);
  assert.deepEqual([inserido, S.attachments.length], [['célula'], 0]);
  /* Fora da caixa do tutor, e no campo da conversa à parte, quem cola é o próprio campo. */
  const fora = await colar(colarNoDocumento, {noCompositor: false});
  assert.deepEqual([inserido, fora.barrado], [[], false]);
  const noLateral = await colar(colarNoLateral);
  assert.deepEqual([noLateral.barrado, lateral.snapshot().images?.length || 0], [false, 0]);
});

test('trocar de conversa antes da resposta não anexa na conversa errada', async () => {
  plataforma('linux');
  area = {png: PNG.toString('base64')};
  const antes = colar(colarNoDocumento);
  S.attachGen++;
  await antes;
  assert.equal(S.attachments.length, 0);
});

test('com texto no evento, e no Mac e no Windows, o app não lê a área', async () => {
  plataforma('linux');
  await colar(colarNoDocumento, {texto: 'oi'});
  for (const nome of ['', 'win32']) {
    plataforma(nome);
    await colar(colarNoDocumento);
    await colar(colarNoLateral);
    assert.equal(leituras, 0);
    const evento = await colar(colarNoDocumento, {arquivos: [new File([PNG], 'image.png', {type: 'image/png'})]});
    assert.deepEqual([S.attachments.length, evento.barrado], [1, true]);
  }
  assert.equal(leituras, 0);
});
