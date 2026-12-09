/* O fechamento do popover do seletor do Livros (#548): Esc com o guard do
   leitor, clique fora e o `signal.abort` que leva só os listeners daquele
   tutor. O teste monta duas instâncias no mesmo documento falso: derrubar uma
   não pode fechar nem soltar a outra. */
import test from 'node:test';
import assert from 'node:assert/strict';

class FakeNode {
  constructor() {
    this.hidden = true;
    this.listeners = [];
    this.children = [];
  }
  addEventListener(type, fn, options = {}) {
    const entry = {type, fn};
    this.listeners.push(entry);
    options.signal?.addEventListener('abort', () => {
      const at = this.listeners.indexOf(entry);
      if (at >= 0) this.listeners.splice(at, 1);
    }, {once: true});
  }
  contains(node) {
    return !!node && (node === this || this.children.includes(node));
  }
  count(type) {
    return this.listeners.filter((entry) => entry.type === type).length;
  }
}

class FakeDocument {
  constructor() {
    this.listeners = [];
    this.activeElement = null;
    this.dialog = null;
  }
  addEventListener(type, fn, options = {}) {
    const entry = {type, fn};
    this.listeners.push(entry);
    options.signal?.addEventListener('abort', () => {
      const at = this.listeners.indexOf(entry);
      if (at >= 0) this.listeners.splice(at, 1);
    }, {once: true});
  }
  querySelector() {
    return this.dialog;
  }
  dispatch(type, event) {
    for (const entry of [...this.listeners]) if (entry.type === type) entry.fn(event);
  }
  count(type) {
    return this.listeners.filter((entry) => entry.type === type).length;
  }
}

const key = () => ({
  key: 'Escape',
  defaultPrevented: false,
  isComposing: false,
  preventDefault() { this.defaultPrevented = true; },
});

globalThis.Node = FakeNode;
globalThis.Element = FakeNode;
globalThis.NodeFilter = {SHOW_TEXT: 4};
globalThis.window = Object.assign(new EventTarget(), {desk: {initialLanguage: 'pt-BR'}});
/* `keys.mjs` roda `applyPlatformKeys()` na carga e lê o documento estático;
   este teste só usa os documentos falsos que passa para `wirePopoverDismiss`. */
globalThis.document = {
  readyState: 'complete',
  documentElement: {querySelectorAll: () => [], querySelector: () => null, hasAttribute: () => false},
  createTreeWalker: () => ({nextNode: () => false, currentNode: null}),
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  removeEventListener() {},
};

const {wirePopoverDismiss} = await import('../src/livros/tutor-escolha.mjs');

function montar(doc, signal) {
  const chip = new FakeNode();
  const pop = new FakeNode();
  let closed = 0;
  wirePopoverDismiss({chip, pop, signal, close: () => { closed += 1; pop.hidden = true; }, doc});
  return {chip, pop, closed: () => closed};
}

test('o signal.abort tira os três listeners do tutor (#548)', () => {
  const doc = new FakeDocument();
  const controller = new AbortController();
  const livro = montar(doc, controller.signal);
  assert.equal(doc.count('pointerdown'), 1);
  assert.equal(doc.count('keydown'), 1);
  assert.equal(livro.pop.count('focusout'), 1);
  controller.abort();
  assert.equal(doc.count('pointerdown'), 0, 'o clique fora do Livros saiu junto');
  assert.equal(doc.count('keydown'), 0, 'o Esc do Livros saiu junto');
  assert.equal(livro.pop.count('focusout'), 0, 'o foco do Livros saiu junto');
});

test('Esc e clique fora fecham só a instância que ainda tem listeners (#548)', () => {
  const doc = new FakeDocument();
  const livroSignal = new AbortController();
  const chatSignal = new AbortController();
  const livro = montar(doc, livroSignal.signal);
  const chat = montar(doc, chatSignal.signal);
  livro.pop.hidden = false;
  chat.pop.hidden = false;
  livroSignal.abort();
  doc.dispatch('keydown', key());
  assert.equal(chat.pop.hidden, true, 'o Esc fecha o chat');
  assert.equal(livro.pop.hidden, false, 'o tutor abortado não escuta mais o Esc');
  chat.pop.hidden = false;
  doc.dispatch('pointerdown', {target: new FakeNode()});
  assert.equal(chat.pop.hidden, true, 'o clique fora fecha o chat');
  assert.equal(livro.pop.hidden, false, 'o tutor abortado não escuta mais o clique fora');
  chatSignal.abort();
  assert.equal(doc.count('pointerdown'), 0);
  assert.equal(doc.count('keydown'), 0);
});

test('guardas do Esc e do clique: prevenido, compondo, escondido e alvo dentro não fecham', () => {
  const doc = new FakeDocument();
  const controller = new AbortController();
  const livro = montar(doc, controller.signal);
  livro.pop.hidden = false;
  const prevenido = {...key(), defaultPrevented: true};
  doc.dispatch('keydown', prevenido);
  assert.equal(livro.pop.hidden, false, 'Esc já prevenido fica com quem preveniu');
  doc.dispatch('keydown', {...key(), isComposing: true});
  assert.equal(livro.pop.hidden, false, 'Esc de IME compondo não fecha');
  doc.dispatch('keydown', {...key(), key: 'a'});
  assert.equal(livro.pop.hidden, false, 'outra tecla não fecha');
  const dentro = new FakeNode();
  livro.pop.children.push(dentro);
  doc.dispatch('pointerdown', {target: dentro});
  assert.equal(livro.pop.hidden, false, 'clique dentro do popover não fecha');
  const noChip = new FakeNode();
  livro.chip.children.push(noChip);
  doc.dispatch('pointerdown', {target: noChip});
  assert.equal(livro.pop.hidden, false, 'clique no chip não fecha por fora');
  const focusout = livro.pop.listeners.find((entry) => entry.type === 'focusout').fn;
  focusout({relatedTarget: dentro});
  assert.equal(livro.pop.hidden, false, 'foco dentro do popover não fecha');
  focusout({relatedTarget: null});
  assert.equal(livro.pop.hidden, false, 'foco sem destino não fecha');
  livro.pop.hidden = true;
  doc.dispatch('keydown', key());
  assert.equal(livro.closed(), 0, 'popover escondido ignora o Esc');
  controller.abort();
});

test('Esc com um diálogo aberto por cima não fecha o popover (#548)', () => {
  const doc = new FakeDocument();
  const controller = new AbortController();
  const livro = montar(doc, controller.signal);
  livro.pop.hidden = false;
  doc.dialog = {open: true};
  const event = key();
  doc.dispatch('keydown', event);
  assert.equal(livro.pop.hidden, false, 'o Esc das Configurações fica com as Configurações');
  assert.equal(event.defaultPrevented, false, 'o popover não roubou o Esc');
  doc.dialog = null;
  doc.dispatch('keydown', key());
  assert.equal(livro.pop.hidden, true, 'sem diálogo, o Esc fecha');
  controller.abort();
});
