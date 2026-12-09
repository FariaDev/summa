/* O chip de modelo e esforço do tutor do Livros (`montarEscolhaDoLivro`):
   `mostrar` pinta o nome curto do modelo escolhido (ou o automático, sem
   modelo) e o nível no chip que o aluno lê. Árvore de mentira no mesmo molde
   de `model-picker-view.test.mjs`, com `toggleAttribute`/`before`/`childNodes`
   para a pintura do indicador. Roda: node --test tests/tutor-escolha.test.mjs */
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
  get childNodes() { return this.children; }
  get firstChild() { return this.children[0] || null; }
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
  before(node) {
    if (!this.parentNode) return;
    const at = this.parentNode.children.indexOf(this);
    node.parentNode = this.parentNode;
    this.parentNode.children.splice(at, 0, node);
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
  toggleAttribute(name, force) {
    const on = force === undefined ? !this.hasAttribute(name) : !!force;
    if (on) this.setAttribute(name, ''); else this.removeAttribute(name);
    return on;
  }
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

const documentListeners = [];
const document = {
  body: new FakeNode('body'),
  documentElement: new FakeNode('html'),
  defaultView: {matchMedia: () => ({matches: false})},
  activeElement: null,
  createElement: (tag) => new FakeNode(tag),
  createTextNode: (text) => Object.assign(new FakeNode('#text'), {_text: String(text)}),
  createDocumentFragment: () => new FakeNode('fragment'),
  querySelectorAll: () => [],
  querySelector: () => null,
  createTreeWalker: () => ({nextNode: () => false, currentNode: null}),
  getElementById: (id) => findAll(document.body, `#${id}`)[0] || null,
  addEventListener(type, fn, options = {}) {
    const entry = {type, fn};
    documentListeners.push(entry);
    options.signal?.addEventListener('abort', () => {
      const at = documentListeners.indexOf(entry);
      if (at >= 0) documentListeners.splice(at, 1);
    }, {once: true});
  },
  removeEventListener() {},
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

const {montarEscolhaDoLivro} = await import('../src/livros/tutor-escolha.mjs');

const catalogo = [
  {name: 'OpenAI: GPT 5.5', id: 'gpt-5.5', provider: 'opencode', free: {is: false, tail: []}, variants: ['high']},
  {name: 'DeepSeek V4.1 Flash Free', id: 'deepseek-v4.1-flash-free', provider: 'opencode', free: {is: true, tail: []}},
];

function montarEscolha() {
  const controller = new AbortController();
  const picks = [];
  const escolha = montarEscolhaDoLivro({signal: controller.signal, pick: (pick) => picks.push(pick), pickEffort: () => {}});
  document.body.append(escolha.box);
  return {box: escolha.box, chip: escolha.box.querySelector('#livros-model-indicator'), escolha, controller, picks};
}

function chipDe(box) {
  return box.querySelector('#livros-model-indicator');
}

/* online:true é o tutor ligado (link online, como o caller real manda em
   tutor-view); disabled é só a trava de UI. Sem online o chip pinta
   desligado mesmo destravado (#654). */
test('mostrar pinta o nome curto do modelo e o nível no chip do aluno', () => {
  const montada = montarEscolha();
  montada.escolha.mostrar({catalog: catalogo, model: 'opencode/gpt-5.5', effort: 'high', disabled: false, online: true});
  const chip = chipDe(montada.box);
  assert.equal(montada.box.hidden, false, 'com estado, o chip aparece');
  assert.equal(chip.getAttribute('data-tip'), 'Tutor ligado: GPT 5.5 · alto. Trocar modelo e esforço.',
    'o nome vem sem o fabricante e o nível traduzido');
  assert.equal(chip.getAttribute('aria-label'), chip.getAttribute('data-tip'));
  assert.equal(chip.hasAttribute('data-logo'), true, 'com provedor, o logo aparece');
  assert.equal(montada.box.querySelectorAll('[role="option"][data-key]').length, 2, 'a lista do popover pinta o catálogo');
});

test('mostrar: modelo fora do catálogo mostra o id cru; sem nome no catálogo vale o id; sem modelo é automático', () => {
  const fora = montarEscolha();
  fora.escolha.mostrar({catalog: [], model: 'opencode/sumiu', effort: 'max', disabled: false, online: true});
  assert.equal(chipDe(fora.box).getAttribute('data-tip'), 'Tutor ligado: sumiu · máximo. Trocar modelo e esforço.');
  const semNome = montarEscolha();
  semNome.escolha.mostrar({catalog: [{id: 'gpt-5.5', provider: 'opencode'}], model: 'opencode/gpt-5.5', effort: '', disabled: false, online: true});
  assert.equal(chipDe(semNome.box).getAttribute('data-tip'), 'Tutor ligado: gpt-5.5 · automático. Trocar modelo e esforço.');
  const automatico = montarEscolha();
  automatico.escolha.mostrar({catalog: catalogo, model: '', effort: 'high', disabled: false, online: true});
  const chipAuto = chipDe(automatico.box);
  assert.equal(chipAuto.getAttribute('data-tip'), 'Tutor ligado: automático. Trocar modelo e esforço.',
    'sem modelo escolhido o nível não entra no chip');
  assert.equal(chipAuto.hasAttribute('data-logo'), false, 'sem provedor, sem logo');
});

test('mostrar repetido com o mesmo estado não repinta a lista; com outro modelo repinta o chip', () => {
  const montada = montarEscolha();
  const estado = {catalog: catalogo, model: 'opencode/gpt-5.5', effort: 'high', disabled: false, online: true};
  montada.escolha.mostrar(estado);
  const lista = montada.box.querySelector('#livros-model-list');
  const linhaAntes = lista.querySelectorAll('[role="option"][data-key]')[0];
  montada.escolha.mostrar(estado);
  assert.equal(lista.querySelectorAll('[role="option"][data-key]')[0], linhaAntes, 'o mesmo estado não reconstrói a lista');
  montada.escolha.mostrar({catalog: catalogo, model: 'opencode/deepseek-v4.1-flash-free', effort: '', disabled: false, online: true});
  assert.equal(chipDe(montada.box).getAttribute('data-tip'), 'Tutor ligado: DeepSeek V4.1 Flash Free · automático. Trocar modelo e esforço.');
});

test('a faixa de esforço só aparece quando o modelo escolhido tem variantes', () => {
  const comVariantes = montarEscolha();
  comVariantes.escolha.mostrar({catalog: catalogo, model: 'opencode/gpt-5.5', effort: 'high', disabled: false, online: true});
  assert.equal(comVariantes.box.querySelector('.effort-field').hidden, false);
  assert.deepEqual(
    comVariantes.box.querySelectorAll('[role="radio"][data-level]').map((radio) => radio.dataset.level),
    ['default', 'high'],
  );
  const semVariantes = montarEscolha();
  semVariantes.escolha.mostrar({catalog: [{id: 'gpt-5.5', provider: 'opencode'}], model: 'opencode/gpt-5.5', effort: '', disabled: false, online: true});
  assert.equal(semVariantes.box.querySelector('.effort-field').hidden, true);
  const automatico = montarEscolha();
  automatico.escolha.mostrar({catalog: catalogo, model: '', effort: '', disabled: false, online: true});
  assert.equal(automatico.box.querySelector('.effort-field').hidden, true, 'sem modelo, sem faixa');
});

test('esconder some com o chip; clique e seta para baixo abrem e fecham o popover', () => {
  const montada = montarEscolha();
  const pop = montada.box.querySelector('#livros-model-pop');
  const chip = chipDe(montada.box);
  montada.escolha.mostrar({catalog: catalogo, model: 'opencode/gpt-5.5', effort: 'high', disabled: false, online: true});
  montada.escolha.esconder();
  assert.equal(montada.box.hidden, true, 'esconder some com a escolha inteira');
  montada.escolha.mostrar({catalog: catalogo, model: 'opencode/gpt-5.5', effort: 'high', disabled: false, online: true});
  assert.equal(montada.box.hidden, false);
  chip._listeners.click[0]({detail: 1});
  assert.equal(pop.hidden, false, 'o clique abre o popover');
  assert.equal(chip.getAttribute('aria-expanded'), 'true');
  chip._listeners.click[0]({detail: 1});
  assert.equal(pop.hidden, true, 'o segundo clique fecha');
  chip._listeners.keydown[0]({key: 'ArrowDown', preventDefault() {}});
  assert.equal(pop.hidden, false, 'a seta para baixo abre');
  assert.equal(document.activeElement, montada.box.querySelector('#livros-model-search'), 'e joga o foco na busca');
});

test('mostrar com só a trava mudada repinta: travado, o clique na lista não entrega escolha', () => {
  const montada = montarEscolha();
  const lista = montada.box.querySelector('#livros-model-list');
  const linha = () => lista.querySelectorAll('[role="option"][data-key]')[0];
  montada.escolha.mostrar({catalog: catalogo, model: 'opencode/gpt-5.5', effort: 'high', disabled: false, online: true});
  lista._listeners.click[0]({target: linha()});
  assert.equal(montada.picks.length, 1, 'destrava, o clique entrega a escolha');
  montada.escolha.mostrar({catalog: catalogo, model: 'opencode/gpt-5.5', effort: 'high', disabled: true, online: true});
  lista._listeners.click[0]({target: linha()});
  assert.equal(montada.picks.length, 1, 'só a trava mudou e a lista já não entrega');
});

test('o foco que sai do popover para fora fecha; de volta ao chip, não', () => {
  const montada = montarEscolha();
  const pop = montada.box.querySelector('#livros-model-pop');
  const chip = chipDe(montada.box);
  montada.escolha.mostrar({catalog: catalogo, model: 'opencode/gpt-5.5', effort: 'high', disabled: false, online: true});
  chip._listeners.click[0]({detail: 1});
  pop._listeners.focusout[0]({relatedTarget: chip});
  assert.equal(pop.hidden, false, 'voltar ao chip mantém o popover');
  pop._listeners.focusout[0]({relatedTarget: new FakeNode('button')});
  assert.equal(pop.hidden, true, 'sair para fora fecha');
});
