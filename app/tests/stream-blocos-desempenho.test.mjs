// @ts-check
/* Regressões de desempenho e correção no stream incremental:
   1. Desigualdades dentro de fórmula (`$0<x + 1$ e $y>0$`) não desligam o corte
      como `raw-html`, enquanto HTML cru com fórmula (`<div $x$>`) continua
      bloqueando o corte.
   2. Dígito solto após lista (`1` depois de `- a\n\n`) não fixa corte prematuro
      antes de chegar `. b`, e `tailBreaksPrefix` detecta continuação de lista
      ou definição de referência.
   3. `paintMessageBody` reaproveita o prefixo sem re-escanear blocos estáveis
      e só chama `hydrateMathIn` quando há `.math-loading` nos nós novos.
   4. `paintMessage` durante `live=true` (sem imagens/anexos) não dispara
      `desk-media-painted` nem varre `img.shot` a cada 80 ms, mas faz ambos ao
      finalizar (`live=false`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import module from 'node:module';
import {instalarDeskFake, instalarDomRenderer, lerParagrafosDoHtml, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

let hydrateCalls = 0;
let markupCalls = [];
let nextHtmlContainsLoading = false;

const FAKE_MARKDOWN_URL = 'data:text/javascript,' + encodeURIComponent(`
export function markupLive(text) {
  globalThis.__streamTestHooks.markupCalls.push(String(text));
  const loading = globalThis.__streamTestHooks.nextHtmlContainsLoading ? '<span class="math-loading">x</span>' : '';
  return '<p>' + String(text).replace(/</g, '&lt;') + loading + '</p>';
}
export function markupCached(text) {
  globalThis.__streamTestHooks.markupCalls.push('FINAL:' + String(text));
  return '<p>' + String(text).replace(/</g, '&lt;') + '</p>';
}
export function decorateCode() {}
export function hydrateMathIn() { globalThis.__streamTestHooks.hydrateCalls += 1; }
export const ensureMath = async () => {};
export const markup = markupLive;
export const markupInline = markupLive;
export const attrValue = String;
export const assetSource = () => false;
export const assetLocalPath = () => '';
export const markupStats = () => ({calls: globalThis.__streamTestHooks.markupCalls.length});
export const resetMarkupStats = () => { globalThis.__streamTestHooks.markupCalls.length = 0; };
export const modelAttrsPresent = () => false;
export const stripModelAttrs = String;
`);

globalThis.__streamTestHooks = {
  get hydrateCalls() { return hydrateCalls; },
  set hydrateCalls(v) { hydrateCalls = v; },
  markupCalls,
  get nextHtmlContainsLoading() { return nextHtmlContainsLoading; },
  set nextHtmlContainsLoading(v) { nextHtmlContainsLoading = v; },
};

registrarGanchoNodeModules();
/** @type {any} */ (module).registerHooks({
  resolve(/** @type {string} */ recurso, /** @type {any} */ contexto, /** @type {any} */ proximo) {
    if (/(^|\/)markdown\.mjs$/.test(recurso) && contexto.parentURL?.includes('/casca-real/src/')) {
      return {url: FAKE_MARKDOWN_URL, shortCircuit: true};
    }
    return proximo(recurso, contexto);
  },
});

const documento = /** @type {any} */ (instalarDomRenderer());
lerParagrafosDoHtml();
window.getSelection = /** @type {any} */ (() => ({isCollapsed: true, rangeCount: 0}));
/** @type {Map<string, Function[]>} */ const ouvintes = new Map();
globalThis.addEventListener = /** @type {any} */ ((/** @type {string} */ tipo, /** @type {Function} */ fn) => {
  ouvintes.set(tipo, [...(ouvintes.get(tipo) || []), fn]);
});
globalThis.dispatchEvent = /** @type {any} */ ((/** @type {any} */ evento) => {
  for (const fn of ouvintes.get(evento.type) || []) fn(evento);
  return true;
});
instalarDeskFake();

const {splitStreamBlocks, tailBreaksPrefix} = await import('../casca-real/src/chat/stream-blocks.mjs');
const {paintMessageBody, resetStreamPaintStats, streamPaintStats} = await import('../casca-real/src/chat/chat-stream-view.mjs');
const {message, updateMessage} = await import('../casca-real/src/chat/chat-message-view.mjs');

test('desigualdades em fórmula não ativam raw-html, mas HTML real com fórmula continua bloqueando', () => {
  const comDesigualdade = 'Considere $0<x + 1$ e $y>0$ no domínio.\n\nSegundo parágrafo com $<u, v>$.\n\nTerceiro parágrafo.';
  const sp = splitStreamBlocks(comDesigualdade);
  assert.equal(sp.reusable, true, `esperado reusable=true, veio reason=${sp.reason}`);
  assert.equal(sp.reason, '');
  assert.ok(sp.stableEnd > 0);
  assert.equal(comDesigualdade.slice(sp.stableEnd), 'Terceiro parágrafo.');

  const comHtmlEFomula = 'Parágrafo 1.\n\n<div class="$x$">conteudo</div>\n\nParágrafo 3.';
  assert.equal(splitStreamBlocks(comHtmlEFomula).reason, 'raw-html');

  const comDetails = 'Parágrafo 1.\n\n<details>\n\nDentro\n\n</details>';
  assert.equal(splitStreamBlocks(comDetails).reason, 'raw-html');
});

test('dígito solto depois de lista não cria corte prematuro e tailBreaksPrefix barra referência/lista', () => {
  const parcial = '- item um\n\n1';
  assert.equal(splitStreamBlocks(parcial).reusable, false, 'dígito solto após lista pode virar 1. item');

  assert.equal(tailBreaksPrefix('1. segundo item', true), true);
  assert.equal(tailBreaksPrefix('- segundo item', true), true);
  assert.equal(tailBreaksPrefix('2', true), true);
  assert.equal(tailBreaksPrefix('Parágrafo novo.', true), false);
  assert.equal(tailBreaksPrefix('Texto normal\n[ref]: https://example.com', false), true);
  assert.equal(tailBreaksPrefix('    bloco indentado', false), true);
  assert.equal(tailBreaksPrefix('<div>html</div>', false), true);
});

test('paintMessageBody estende incrementalmente e só hidrata KaTeX quando há .math-loading', () => {
  const body = documento.createElement('div');
  documento.body.append(body);
  resetStreamPaintStats();
  hydrateCalls = 0;
  markupCalls.length = 0;
  nextHtmlContainsLoading = false;

  const p1 = 'Primeiro parágrafo com $0<x + 1$ e $y>0$.';
  const p2 = 'Segundo parágrafo explicando a derivada.';
  const p3 = 'Terceiro parágrafo em chegada.';

  paintMessageBody(body, `${p1}\n\n${p2.slice(0, 10)}`, [], true);
  assert.equal(hydrateCalls, 0, 'sem .math-loading, não chama hydrateMathIn');
  const firstNode = body.childNodes[0];

  paintMessageBody(body, `${p1}\n\n${p2}\n\n${p3.slice(0, 8)}`, [], true);
  assert.equal(body.childNodes[0], firstNode, 'primeiro parágrafo permanece o mesmo nó no DOM');
  assert.equal(hydrateCalls, 0);

  nextHtmlContainsLoading = true;
  paintMessageBody(body, `${p1}\n\n${p2}\n\n${p3}`, [], true);
  assert.equal(hydrateCalls, 1, 'quando surge .math-loading, hydrateMathIn é chamado');
  assert.equal(body.childNodes[0], firstNode);

  const st = streamPaintStats();
  assert.equal(st.fullPaints, 0);
  assert.equal(st.stableExtensions, 1);
  assert.equal(st.stableRebuilds, 1, 'apenas a montagem inicial do prefixo; extensões não reconstroem');
});

test('paintMessageBody refaz prefixo quando a cauda traz definição de referência', () => {
  const body = documento.createElement('div');
  documento.body.append(body);
  resetStreamPaintStats();
  nextHtmlContainsLoading = false;

  paintMessageBody(body, 'Veja [guia][g].\n\nSegundo parágrafo.', [], true);
  const st1 = streamPaintStats();
  assert.equal(st1.fullPaints, 0);

  paintMessageBody(body, 'Veja [guia][g].\n\nSegundo parágrafo.\n\n[g]: https://example.com', [], true);
  const st2 = streamPaintStats();
  assert.equal(st2.fullPaints, 1, 'definição de referência força pintura completa');
});

test('paintMessage pula desk-media-painted e querySelectorAll(img.shot) durante stream vivo de texto', async () => {
  const box = documento.createElement('div');
  box.id = 'messages';
  documento.body.append(box);
  let mediaEvents = 0;
  window.addEventListener('desk-media-painted', () => { mediaEvents += 1; });

  const el = message('assistant', '', [], box);
  const body = el.querySelector('.body');
  let shotQueries = 0;
  const origQsa = body.querySelectorAll.bind(body);
  body.querySelectorAll = (/** @type {string} */ sel) => {
    if (sel === 'img.shot') shotQueries += 1;
    return origQsa(sel);
  };

  mediaEvents = 0;
  shotQueries = 0;
  updateMessage(el, 'Parágrafo 1.\n\nParágrafo 2 em andamento', [], true);
  await new Promise((r) => setTimeout(r, 110));
  assert.ok(body.textContent.includes('Parágrafo 2 em andamento'), 'o timer de 80 ms pintou o corpo vivo');
  assert.equal(mediaEvents, 0, 'stream vivo sem imagens não dispara desk-media-painted');
  assert.equal(shotQueries, 0, 'stream vivo sem imagens não varre img.shot');

  updateMessage(el, 'Parágrafo 1.\n\nParágrafo 2 finalizado.', [], false);
  assert.equal(mediaEvents, 1, 'fechamento do turno dispara desk-media-painted');
  assert.ok(shotQueries >= 1, 'fechamento do turno varre img.shot');
});
