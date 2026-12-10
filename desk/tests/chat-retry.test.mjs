/* "Tentar de novo" no turno falhado (#868, rodada 3): `errorKindOf` classifica
   o log fechado (erro, recusa do modelo) e `decorateFailedTurn`/`markRetryAnswer`
   põem um botão só por conversa — o do diário manda até nascer resposta nova
   depois dele. DOM falso navegável (árvore real), sem Electron; a pintura
   completa do chat segue em `chat-error-actions-ui.mjs`.
   Rodar: node --test --test-force-exit tests/chat-retry.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

installDom();

function matchSimple(el, part) {
  const [head, ...classes] = part.split('.');
  if (head.startsWith('#')) return el.id === head.slice(1);
  if (head && el.tag !== head.toUpperCase()) return false;
  return classes.every((name) => name && el.className.split(/\s+/).includes(name));
}
function matchChain(el, parts) {
  if (!matchSimple(el, parts.at(-1))) return false;
  let ancestor = el.parent;
  for (let i = parts.length - 2; i >= 0; i -= 1) {
    while (ancestor && !matchSimple(ancestor, parts[i])) ancestor = ancestor.parent;
    if (!ancestor) return false;
    ancestor = ancestor.parent;
  }
  return true;
}
class FakeEl extends EventTarget {
  constructor(tag) {
    super();
    this.tag = String(tag).toUpperCase();
    this.children = [];
    this.parent = null;
    this.dataset = {};
    this.attrs = new Map();
    this.className = '';
    this.id = '';
    this._text = '';
    this._html = '';
    this.value = '';
    this.hidden = false;
    this.disabled = false;
    this.title = '';
    this.type = '';
    this.clicks = 0;
  }
  get classList() {
    const el = this;
    const tokens = () => new Set(el.className.split(/\s+/).filter(Boolean));
    return {
      add: (...names) => { const set = tokens(); names.forEach((n) => set.add(n)); el.className = [...set].join(' '); },
      remove: (...names) => { const set = tokens(); names.forEach((n) => set.delete(n)); el.className = [...set].join(' '); },
      contains: (name) => tokens().has(name),
    };
  }
  setAttribute(name, value) { this.attrs.set(String(name), String(value)); if (name === 'id') this.id = String(value); }
  getAttribute(name) { return this.attrs.get(String(name)) ?? null; }
  hasAttribute(name) { return this.attrs.has(String(name)); }
  removeAttribute(name) { this.attrs.delete(String(name)); }
  append(...nodes) {
    for (const node of nodes.flat()) {
      if (!node || typeof node !== 'object') continue;
      node.remove?.();
      node.parent = this;
      this.children.push(node);
    }
  }
  appendChild(node) { this.append(node); return node; }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((kid) => kid !== this);
    this.parent = null;
  }
  contains(other) {
    for (let node = other; node; node = node.parent) if (node === this) return true;
    return false;
  }
  get textContent() { return this._text + this.children.map((kid) => kid.textContent).join(''); }
  set textContent(value) { this._text = String(value ?? ''); this.children = []; }
  set innerHTML(value) { this._html = String(value ?? ''); }
  get innerHTML() { return this._html; }
  matches(selector) { return selector.split(',').some((alt) => matchChain(this, alt.trim().split(/\s+/))); }
  querySelectorAll(selector) {
    const parts = selector.trim().split(/\s+/);
    const found = [];
    const walk = (node) => { for (const kid of node.children) { if (matchChain(kid, parts)) found.push(kid); walk(kid); } };
    walk(this);
    return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  get nextElementSibling() {
    if (!this.parent) return null;
    return this.parent.children[this.parent.children.indexOf(this) + 1] ?? null;
  }
  compareDocumentPosition(other) {
    let root = this;
    while (root.parent) root = root.parent;
    const order = [];
    const walk = (node) => { order.push(node); node.children.forEach(walk); };
    walk(root);
    return order.indexOf(other) > order.indexOf(this) ? 4 : 2;
  }
  click() {
    this.clicks += 1;
    const event = new Event('click', {bubbles: true, cancelable: true});
    this.dispatchEvent(event);
  }
  focus() {}
}

const rootEl = new FakeEl('html');
const body = new FakeEl('body');
rootEl.append(body);
const messages = new FakeEl('main');
messages.id = 'messages';
const modelIndicator = new FakeEl('button');
modelIndicator.id = 'model-indicator';
const modelPop = new FakeEl('div');
modelPop.id = 'model-pop';
modelPop.hidden = true;
body.append(messages, modelIndicator, modelPop);

const retryCalls = [];
let retryGate = null;
const fakeWindow = new EventTarget();
/* Como o `dom-shim`: qualquer canal não nomeado vira promessa resolvida — a
   cadeia do renderer registra ouvintes no import inteiro. */
fakeWindow.desk = new Proxy({
  retryLastTurn: async () => { retryCalls.push(1); if (retryGate) await retryGate; return {ok: true}; },
}, {
  get: (target, key) => (key in target ? target[key] : () => Promise.resolve(undefined)),
  set: (target, key, value) => { target[key] = value; return true; },
});
globalThis.window = fakeWindow;
/* A cadeia do renderer (state → chat) toca elementos do casco estático já no
   import; como o `dom-shim`, um `#id` ausente nasce vazio no documento — os
   seletores de subtree continuam honestos (null quando não existe). */
const NO_VIVIFY = new Set();
globalThis.document = {
  createElement: (tag) => new FakeEl(tag),
  querySelector: (sel) => {
    const found = rootEl.querySelector(sel);
    if (found || !sel.startsWith('#') || sel.includes(' ') || NO_VIVIFY.has(sel)) return found;
    const el = new FakeEl('div');
    el.id = sel.slice(1);
    body.append(el);
    return el;
  },
  querySelectorAll: (sel) => rootEl.querySelectorAll(sel),
  getElementById: (id) => rootEl.querySelector(`#${id}`),
  createTreeWalker: () => ({nextNode: () => null, currentNode: null}),
  documentElement: rootEl,
  body,
  activeElement: null,
  addEventListener() {},
  removeEventListener() {},
};
globalThis.Node = {DOCUMENT_POSITION_FOLLOWING: 4, DOCUMENT_POSITION_PRECEDING: 2};

const {S} = await import('../src/state.mjs');
const {errorKindOf, decorateFailedTurn, markRetryAnswer, clearRetryAnswer} = await import('../src/chat/chat-retry.mjs');

function resetScene({canRetry = true, busy = false} = {}) {
  for (const kid of [...messages.children]) kid.remove();
  S.capabilities = {retryLastTurn: canRetry};
  S.busy = busy;
  modelPop.hidden = true;
  modelIndicator.clicks = 0;
  retryCalls.length = 0;
  retryGate = null;
}
function workTurn() {
  const el = new FakeEl('article');
  el.className = 'work';
  messages.append(el);
  return el;
}
function answerBubble() {
  const el = new FakeEl('div');
  el.className = 'message assistant';
  const actions = new FakeEl('div');
  actions.className = 'message-actions';
  el.append(actions);
  messages.append(el);
  return {el, actions};
}
const ERRO = {reason: 'error', steps: [{id: 'passo-1', status: 'error'}]};
const RECUSA = {reason: 'error', steps: [{id: 'marca-modelo', status: 'error'}]};

test('errorKindOf: fechado em error é falha; recusa só com marca ou modelRefusal', () => {
  assert.deepEqual(errorKindOf(null), {failed: false, modelRefusal: false});
  assert.deepEqual(errorKindOf(undefined), {failed: false, modelRefusal: false});
  assert.deepEqual(errorKindOf({}), {failed: false, modelRefusal: false});
  assert.deepEqual(errorKindOf(ERRO), {failed: true, modelRefusal: false});
  assert.deepEqual(errorKindOf(RECUSA), {failed: true, modelRefusal: true});
  assert.deepEqual(errorKindOf({reason: 'error', steps: [{modelRefusal: true}]}), {failed: true, modelRefusal: true});
  assert.deepEqual(errorKindOf({reason: 'error', steps: [{modelRefusal: false}]}), {failed: true, modelRefusal: false});
  assert.deepEqual(errorKindOf({reason: 'error', steps: 'nao-lista'}), {failed: true, modelRefusal: false});
});

test('errorKindOf: sem motivo, o passo de erro marca a falha; com motivo bom, não', () => {
  assert.deepEqual(errorKindOf({steps: [{status: 'error'}]}), {failed: true, modelRefusal: false});
  assert.deepEqual(errorKindOf({steps: [null, {status: 'error'}]}), {failed: true, modelRefusal: false});
  assert.deepEqual(errorKindOf({steps: [{status: 'done'}]}), {failed: false, modelRefusal: false});
  assert.deepEqual(errorKindOf({reason: 'done', steps: [{status: 'error'}]}), {failed: false, modelRefusal: false});
  assert.deepEqual(errorKindOf({reason: 'done', steps: [{id: 'marca-modelo', status: 'error'}]}), {failed: false, modelRefusal: false});
});

test('decorateFailedTurn: turno vivo, limite do grátis ou sem falha não ganham ação', () => {
  resetScene();
  const live = workTurn();
  decorateFailedTurn(live, ERRO, true);
  assert.equal(live.querySelector('.work-error-actions'), null, 'vivo não ganha saída');
  const free = workTurn();
  decorateFailedTurn(free, ERRO, false, {isFreeLimit: true});
  assert.equal(free.querySelector('.work-error-actions'), null, 'limite do grátis fica fora');
  const ok = workTurn();
  decorateFailedTurn(ok, {reason: 'done', steps: []}, false);
  assert.equal(ok.querySelector('.work-error-actions'), null, 'sem falha, sem faixa');
});

test('decorateFailedTurn: falha com refazer disponível ganha o botão no diário', () => {
  resetScene();
  const {actions} = answerBubble();
  const old = document.createElement('button');
  old.className = 'msg-retry';
  actions.append(old);
  const turn = workTurn();
  decorateFailedTurn(turn, ERRO, false);
  const faixa = turn.querySelector('.work-error-actions');
  assert.ok(faixa, 'a faixa de saída nasce no diário');
  assert.equal(turn.querySelector('.model-connect'), null, 'erro comum não ganha o atalho do modelo');
  const botoes = faixa.querySelectorAll('.msg-retry');
  assert.equal(botoes.length, 1);
  assert.equal(botoes[0].getAttribute('aria-label'), 'Tentar de novo');
  assert.equal(botoes[0].title, 'Tentar de novo');
  assert.equal(messages.querySelectorAll('.msg-retry').length, 1, 'o botão da resposta anterior sai: um só por conversa');
  assert.equal(old.parent, null);
});

test('decorateFailedTurn: sem refazer e sem recusa, nada nasce; repintar troca a faixa', () => {
  resetScene({canRetry: false});
  const turn = workTurn();
  const cabeca = new FakeEl('div');
  turn.append(cabeca);
  decorateFailedTurn(turn, ERRO, false);
  assert.equal(turn.querySelector('.work-error-actions'), null);
  decorateFailedTurn(turn, RECUSA, false);
  assert.ok(turn.querySelector('.work-error-actions'), 'a recusa abre o atalho mesmo sem refazer');
  assert.equal(turn.querySelector('.msg-retry'), null, 'sem refazer, o atalho do modelo vem sozinho');
  decorateFailedTurn(turn, ERRO, false);
  assert.equal(turn.querySelector('.work-error-actions'), null, 'repintar sem saída remove a faixa anterior');
  assert.equal(cabeca.parent, turn, 'a remoção da faixa não toca no resto do turno');
});

test('decorateFailedTurn: recusa ganha o atalho do modelo, que clica o indicador uma vez', () => {
  resetScene();
  const turn = workTurn();
  decorateFailedTurn(turn, RECUSA, false);
  const modelo = turn.querySelector('.model-connect');
  assert.ok(modelo, 'o atalho do modelo existe');
  assert.equal(modelo.type, 'button');
  assert.equal(modelo.className, 'model-connect work-model-action');
  assert.equal(modelo.textContent, 'Modelo e esforço');
  modelo.click();
  assert.equal(modelIndicator.clicks, 1, 'o clique abre pelo indicador que já existe');
  modelPop.hidden = false;
  modelo.click();
  assert.equal(modelIndicator.clicks, 1, 'popover já aberto não fecha por engano');
});

test('decorateFailedTurn: recusa sem indicador de modelo não ganha atalho', () => {
  resetScene({canRetry: false});
  modelIndicator.remove();
  NO_VIVIFY.add('#model-indicator');
  try {
    const turn = workTurn();
    decorateFailedTurn(turn, RECUSA, false);
    assert.equal(turn.querySelector('.work-error-actions'), null, 'sem indicador, o atalho não tem para onde ir');
  } finally {
    NO_VIVIFY.delete('#model-indicator');
    body.append(modelIndicator);
  }
});

test('decorateFailedTurn: clicar o atalho depois que o indicador sai não lança', () => {
  resetScene();
  const turn = workTurn();
  decorateFailedTurn(turn, RECUSA, false);
  const modelo = turn.querySelector('.model-connect');
  modelIndicator.remove();
  NO_VIVIFY.add('#model-indicator');
  try {
    modelo.click();
  } finally {
    NO_VIVIFY.delete('#model-indicator');
    body.append(modelIndicator);
  }
});

test('markRetryAnswer: o refazer do erro manda até nascer resposta depois dele', () => {
  resetScene();
  const antes = answerBubble();
  const turn = workTurn();
  decorateFailedTurn(turn, ERRO, false);
  assert.equal(markRetryAnswer(antes.el), null, 'resposta anterior ao erro não retoma o botão');
  const depois = answerBubble();
  const botao = markRetryAnswer(depois.el);
  assert.ok(botao, 'resposta nova depois do erro volta a ter o botão');
  assert.equal(botao.parent, depois.actions);
  assert.equal(messages.querySelectorAll('.msg-retry').length, 1, 'o botão se muda, não duplica');
});

test('markRetryAnswer: sem capacidade limpa os botões; sem ações retorna nulo', () => {
  resetScene();
  const comAcoes = answerBubble();
  assert.ok(markRetryAnswer(comAcoes.el));
  assert.equal(messages.querySelectorAll('.msg-retry').length, 1);
  S.capabilities = {retryLastTurn: false};
  const outra = answerBubble();
  assert.equal(markRetryAnswer(outra.el), null);
  assert.equal(messages.querySelectorAll('.msg-retry').length, 0, 'troca sem refazer tira os botões');
  resetScene();
  const semAcoes = new FakeEl('div');
  semAcoes.className = 'message assistant';
  messages.append(semAcoes);
  assert.equal(markRetryAnswer(semAcoes.el), null);
  assert.equal(markRetryAnswer(null), null);
});

test('markRetryAnswer: ocupado desabilita o botão no lugar', () => {
  resetScene({busy: true});
  const {el} = answerBubble();
  const botao = markRetryAnswer(el);
  assert.equal(botao.disabled, true, 'durante o turno o botão fica desabilitado, não some');
});

test('clearRetryAnswer tira o refazer de qualquer lugar da conversa', () => {
  resetScene();
  const turn = workTurn();
  decorateFailedTurn(turn, ERRO, false);
  assert.equal(messages.querySelectorAll('.msg-retry').length, 1);
  clearRetryAnswer();
  assert.equal(messages.querySelectorAll('.msg-retry').length, 0, 'inclusive o do diário do erro');
});

test('clique no refazer do erro chama o serviço uma vez enquanto refaz', async () => {
  resetScene();
  const user = new FakeEl('div');
  user.className = 'message user';
  messages.append(user);
  const turn = workTurn();
  decorateFailedTurn(turn, ERRO, false);
  let release;
  retryGate = new Promise((resolve) => { release = resolve; });
  const botao = turn.querySelector('.msg-retry');
  botao.click();
  botao.click();
  assert.equal(retryCalls.length, 1, 'segundo clique durante o refazer não chama de novo');
  release();
  await new Promise((resolve) => setImmediate(resolve));
});
