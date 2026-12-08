/* O seletor de modelo como instância (#548): as peças montadas pelo componente
   (ids prefixados, variante do rodapé) e a view pintando/escolhendo numa árvore
   de mentira. Prova que a segunda instância não colide com a do chat e que o
   clique entrega o par ao host. Roda: node --test tests/model-picker-view.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.attributes = {};
    this.style = {setProperty: (name, value) => { this.style[name] = value; }};
    this._listeners = {};
    this._text = '';
    this._className = '';
    this.value = '';
    this.hidden = false;
    this.disabled = false;
    this.readOnly = false;
    this.id = '';
    this.parentNode = null;
    this.scrollTop = 0;
  }
  get dataset() {
    if (!this._dataset) {
      const self = this;
      this._dataset = new Proxy({}, {
        get: (_target, key) => self.getAttribute(`data-${String(key).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`) || '',
        set: (_target, key, value) => { self.setAttribute(`data-${String(key).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`, value); return true; },
      });
    }
    return this._dataset;
  }
  get textContent() {
    if (this._text) return this._text;
    return this.children.map((kid) => kid.textContent).join('');
  }
  set textContent(value) { this.children = []; this._text = String(value); }
  get className() { return this._className; }
  set className(value) { this._className = String(value); }
  get classList() {
    const self = this;
    return {
      add: (...names) => { self._className = [...new Set([...self._className.split(/\s+/).filter(Boolean), ...names])].join(' '); },
      remove: (name) => { self._className = self._className.split(/\s+/).filter((item) => item && item !== name).join(' '); },
      contains: (name) => self._className.split(/\s+/).includes(name),
      toggle: (name, force) => {
        const on = force === undefined ? !self.classList.contains(name) : !!force;
        if (on) self.classList.add(name); else self.classList.remove(name);
        return on;
      },
    };
  }
  set title(value) { this.setAttribute('title', value); }
  get title() { return this.getAttribute('title') || ''; }
  append(...kids) {
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      const list = kid.tagName === 'FRAGMENT' ? kid.children : [kid];
      for (const item of list) {
        const node = typeof item === 'string' ? Object.assign(new FakeNode('#text'), {_text: item}) : item;
        node.parentNode = this;
        this.children.push(node);
      }
    }
  }
  prepend(...kids) {
    const before = this.children;
    this.children = [];
    this.append(...kids);
    for (const kid of before) { kid.parentNode = this; this.children.push(kid); }
  }
  after(node) {
    if (!this.parentNode) return;
    const at = this.parentNode.children.indexOf(this);
    node.parentNode = this.parentNode;
    this.parentNode.children.splice(at + 1, 0, node);
  }
  replaceChildren(...kids) { for (const kid of this.children) kid.parentNode = null; this.children = []; this._text = ''; this.append(...kids); }
  setAttribute(name, value) { this.attributes[name] = String(value); if (name === 'id') this.id = String(value); }
  getAttribute(name) { return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null; }
  hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
  contains(node) { for (let cur = node; cur; cur = cur.parentNode) if (cur === this) return true; return false; }
  closest(selector) { for (let cur = this; cur; cur = cur.parentNode) if (matches(cur, selector)) return cur; return null; }
  querySelector(selector) { return findAll(this, selector)[0] || null; }
  querySelectorAll(selector) { return findAll(this, selector); }
  getBoundingClientRect() { return {top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0}; }
  scrollIntoView() {}
  focus() { document.activeElement = this; }
  get innerHTML() { return this._html || ''; }
  set innerHTML(value) { this._html = String(value); }
}

function parse(selector) {
  const parts = [];
  const re = /([.#])([\w-]+)|\[([^\]=]+)(?:="([^"]*)")?\]|([A-Za-z][\w-]*)/g;
  let match;
  while ((match = re.exec(selector))) parts.push({kind: match[1] ? (match[1] === '.' ? 'class' : 'id') : match[3] ? 'attr' : 'tag', name: match[2] || match[3] || match[5], value: match[4]});
  return parts;
}

function matches(node, selector) {
  return parse(selector).every((part) => {
    if (part.kind === 'class') return node.classList.contains(part.name);
    if (part.kind === 'id') return node.id === part.name;
    if (part.kind === 'attr') return node.hasAttribute(part.name) && (part.value === undefined || node.getAttribute(part.name) === part.value);
    return node.tagName === part.name.toUpperCase();
  });
}

function findAll(root, selector) {
  const selectors = selector.split(',').map((item) => item.trim()).filter(Boolean);
  const out = [];
  const walk = (node) => {
    for (const kid of node.children) {
      if (selectors.some((item) => matches(kid, item))) out.push(kid);
      walk(kid);
    }
  };
  walk(root);
  return out;
}

const document = {
  body: new FakeNode('body'),
  documentElement: new FakeNode('html'),
  defaultView: {matchMedia: () => ({matches: false})},
  activeElement: null,
  createElement: (tag) => new FakeNode(tag),
  createTextNode: (text) => Object.assign(new FakeNode('#text'), {_text: String(text)}),
  createDocumentFragment: () => new FakeNode('fragment'),
  querySelectorAll: () => [],
  createTreeWalker: () => ({nextNode: () => false, currentNode: null}),
  getElementById: (id) => findAll(document.body, `#${id}`)[0] || null,
};
globalThis.document = document;
globalThis.Element = FakeNode;
globalThis.Node = FakeNode;
globalThis.getComputedStyle = () => ({paddingTop: '0px'});
globalThis.CSS = {escape: (value) => String(value)};
globalThis.NodeFilter = {SHOW_TEXT: 4};
globalThis.window = Object.assign(new EventTarget(), {desk: {initialLanguage: 'pt-BR'}});
document.documentElement.setAttribute('data-theme', 'light');
document.documentElement.setAttribute('data-accent', 'graphite');

const {mountModelPickerParts} = await import('../src/model-picker-parts.mjs');
const {createModelPicker} = await import('../src/model-picker-view.mjs');

const catalog = [
  {name: 'DeepSeek V4.1 Flash Free', id: 'deepseek-v4.1-flash-free', provider: 'opencode', free: {is: true, tail: []}},
  {name: 'GPT 5.5', id: 'gpt-5.5', provider: 'opencode', free: {is: false, tail: []}, variants: ['high']},
  {name: 'Grok 4', id: 'grok-4', provider: 'xai'},
];

function montar({prefix = 'livros-', variant = 'footer'} = {}) {
  const host = new FakeNode('div');
  document.body.append(host);
  const parts = mountModelPickerParts(host, {idPrefix: prefix, variant});
  const view = createModelPicker({root: parts.pop, idPrefix: prefix, defaultField: false, providerHint: false});
  return {host, parts, view};
}

test('as peças do rodapé usam o prefixo e a variante, sem o campo de padrão (#548)', () => {
  const {parts} = montar();
  assert.equal(parts.pop.id, 'livros-model-pop');
  assert.equal(parts.pop.dataset.variant, 'footer');
  assert.equal(parts.pop.getAttribute('role'), 'dialog');
  assert.equal(parts.pop.hidden, true);
  assert.equal(parts.search.id, 'livros-model-search');
  assert.equal(parts.search.className, 'model-search');
  assert.equal(parts.search.getAttribute('aria-controls'), 'livros-model-list');
  assert.equal(parts.list.id, 'livros-model-list');
  assert.equal(parts.empty.id, 'livros-model-empty');
  assert.equal(parts.effortField.id, '');
  assert.equal(parts.effortStrip.id, 'livros-effort-strip');
  assert.equal(parts.pop.querySelector('.model-default-field'), null, 'o padrão das sessões novas é só do chat');
});

test('a view pinta a lista com ids prefixados e entrega o par escolhido (#548)', () => {
  const {parts, view} = montar();
  const picks = [];
  view.init({pick: (pick) => picks.push(pick)});
  view.render({catalog, engine: 'opencode', selected: ['opencode', 'gpt-5.5'], effort: 'high'});
  view.setDisabled(false);
  const rows = parts.list.querySelectorAll('[role="option"][data-key]');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row.id), ['livros-model-opt-0', 'livros-model-opt-1', 'livros-model-opt-2']);
  const selected = rows.find((row) => row.dataset.key === JSON.stringify(['opencode', 'gpt-5.5']));
  assert.equal(selected?.getAttribute('aria-selected'), 'true');
  assert.equal(parts.search.getAttribute('aria-activedescendant'), selected?.id);
  const deepseek = rows.find((row) => row.dataset.key === JSON.stringify(['opencode', 'deepseek-v4.1-flash-free']));
  parts.list._listeners.click[0]({target: deepseek});
  assert.deepEqual(picks, [{provider: 'opencode', id: 'deepseek-v4.1-flash-free', zenPaid: false, free: true}]);
  view.setDisabled(true);
  parts.list._listeners.click[0]({target: deepseek});
  assert.equal(picks.length, 1, 'travado, o clique não entrega escolha');
});

test('duas instâncias na mesma janela não repetem ids de linha (#548)', () => {
  const chat = montar({prefix: '', variant: ''});
  const livro = montar();
  chat.view.init({pick() {}});
  livro.view.init({pick() {}});
  chat.view.render({catalog, engine: 'opencode', selected: ['opencode', 'gpt-5.5']});
  livro.view.render({catalog, engine: 'opencode', selected: ['opencode', 'gpt-5.5']});
  const chatIds = chat.parts.list.querySelectorAll('[role="option"][data-key]').map((row) => row.id);
  const livroIds = livro.parts.list.querySelectorAll('[role="option"][data-key]').map((row) => row.id);
  assert.deepEqual(chatIds, ['model-opt-0', 'model-opt-1', 'model-opt-2']);
  assert.deepEqual(livroIds, ['livros-model-opt-0', 'livros-model-opt-1', 'livros-model-opt-2']);
  assert.equal(new Set([...chatIds, ...livroIds]).size, 6);
});
