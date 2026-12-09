/* Caracterização das três superfícies do seletor de modelo (#718), antes de
   unificar a fiação chip+popover: Livros (`montarEscolhaDoLivro`), chat
   principal (instância do composer sobre as peças sem prefixo) e, quando o
   grafo carrega em Node, o aviso do chat lateral (`createSidechatFreeLimit`).
   Pina o que o chip mostra, o que o popover lista (Favoritos, Recentes e
   provedores), o que a escolha grava (descritor do livro via host, recentes
   compartilhados do chat, `sidechatSetModel` no lateral), o esforço e o
   teclado (clique, ArrowDown, setas na busca, Enter, Esc, clique fora e
   focusout). Árvore falsa no molde de `tutor-escolha.test.mjs`.
   Roda: node --test tests/model-picker-surface.test.mjs */
import test, {after} from 'node:test';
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
    this.ownerDocument = null;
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
  set className(value) { this._className = String(value); this.attributes.class = this._className; }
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
      const list = kid.tagName === 'FRAGMENT' ? [...kid.children] : [kid];
      for (const item of list) {
        const node = typeof item === 'string' ? Object.assign(new FakeNode('#text'), {_text: item}) : item;
        /* Como no DOM real: acrescentar MOVE o nó, nunca duplica. */
        if (node.parentNode) node.remove();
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
    if (node.parentNode) node.remove();
    const at = this.parentNode.children.indexOf(this);
    node.parentNode = this.parentNode;
    this.parentNode.children.splice(at, 0, node);
  }
  after(node) {
    if (!this.parentNode) return;
    if (node.parentNode) node.remove();
    const at = this.parentNode.children.indexOf(this);
    node.parentNode = this.parentNode;
    this.parentNode.children.splice(at + 1, 0, node);
  }
  replaceChildren(...kids) { for (const kid of this.children) kid.parentNode = null; this.children = []; this._text = ''; this.append(...kids); }
  remove() {
    if (!this.parentNode) return;
    const at = this.parentNode.children.indexOf(this);
    if (at >= 0) this.parentNode.children.splice(at, 1);
    this.parentNode = null;
  }
  replaceWith(node) {
    if (!this.parentNode) return;
    const at = this.parentNode.children.indexOf(this);
    if (at >= 0) this.parentNode.children.splice(at, 1, node);
    node.parentNode = this.parentNode;
    this.parentNode = null;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); if (name === 'id') this.id = String(value); if (name === 'class') this._className = String(value); }
  getAttribute(name) { return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null; }
  hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
  removeAttribute(name) { delete this.attributes[name]; }
  toggleAttribute(name, force) {
    const on = force === undefined ? !this.hasAttribute(name) : !!force;
    if (on) this.setAttribute(name, ''); else this.removeAttribute(name);
    return on;
  }
  addEventListener(type, fn, options = {}) {
    (this._listeners[type] ||= []).push(fn);
    options.signal?.addEventListener('abort', () => {
      const at = (this._listeners[type] || []).indexOf(fn);
      if (at >= 0) this._listeners[type].splice(at, 1);
    }, {once: true});
  }
  removeEventListener(type, fn) {
    const at = (this._listeners[type] || []).indexOf(fn);
    if (at >= 0) this._listeners[type].splice(at, 1);
  }
  dispatch(type, event = {}) {
    for (const fn of [...(this._listeners[type] || [])]) fn(event);
  }
  contains(node) { for (let cur = node; cur; cur = cur.parentNode) if (cur === this) return true; return false; }
  closest(selector) { for (let cur = this; cur; cur = cur.parentNode) if (matches(cur, selector)) return cur; return null; }
  querySelector(selector) { return findAll(this, selector)[0] || null; }
  querySelectorAll(selector) { return findAll(this, selector); }
  getBoundingClientRect() { return {top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0}; }
  getClientRects() { return []; }
  scrollIntoView() {}
  focus() { document.activeElement = this; }
  get innerHTML() {
    if (this._html !== undefined) return this._html;
    return this.children.map((kid) => kid.tagName === '#TEXT'
      ? kid._text
      : `<${kid.tagName.toLowerCase()}${kid._className ? ` class="${kid._className}"` : ''}>${kid.innerHTML}</${kid.tagName.toLowerCase()}>`).join('');
  }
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

function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0, quote = null, current = '';
  for (const ch of text) {
    if (quote) { current += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; current += ch; continue; }
    if (ch === '[') depth += 1;
    if (ch === ']') depth -= 1;
    if (ch === separator && depth === 0) { parts.push(current); current = ''; continue; }
    current += ch;
  }
  if (current) parts.push(current);
  return parts;
}

function matchesChain(node, chain, root) {
  if (!matches(node, chain[chain.length - 1])) return false;
  let need = chain.length - 2;
  for (let cur = node.parentNode; cur && need >= 0; cur = cur.parentNode) {
    if (matches(cur, chain[need])) need -= 1;
    if (cur === root) break;
  }
  return need < 0;
}

function findAll(root, selector) {
  const chains = splitTopLevel(selector, ',')
    .map((item) => splitTopLevel(item.trim(), ' ').map((part) => part.trim()).filter(Boolean))
    .filter((chain) => chain.length);
  const out = [];
  const walk = (node) => {
    for (const kid of node.children) {
      if (chains.some((chain) => matchesChain(kid, chain, root))) out.push(kid);
      walk(kid);
    }
  };
  walk(root);
  return out;
}

const docListeners = [];
const document = {
  body: new FakeNode('body'),
  documentElement: new FakeNode('html'),
  defaultView: {matchMedia: () => ({matches: false})},
  activeElement: null,
  createElement: (tag) => { const node = new FakeNode(tag); node.ownerDocument = document; return node; },
  createTextNode: (text) => Object.assign(new FakeNode('#text'), {_text: String(text)}),
  createDocumentFragment: () => new FakeNode('fragment'),
  querySelectorAll: (selector) => findAll(document.body, selector),
  querySelector: (selector) => findAll(document.body, selector)[0] || null,
  createTreeWalker: () => ({nextNode: () => false, currentNode: null}),
  getElementById: (id) => findAll(document.body, `#${id}`)[0] || null,
  addEventListener(type, fn, options = {}) {
    const entry = {type, fn};
    docListeners.push(entry);
    options.signal?.addEventListener('abort', () => {
      const at = docListeners.indexOf(entry);
      if (at >= 0) docListeners.splice(at, 1);
    }, {once: true});
  },
  removeEventListener(type, fn) {
    const at = docListeners.findIndex((entry) => entry.type === type && entry.fn === fn);
    if (at >= 0) docListeners.splice(at, 1);
  },
  dispatch(type, event) {
    for (const entry of [...docListeners]) if (entry.type === type) entry.fn(event);
  },
};
document.body.ownerDocument = document;
globalThis.document = document;
globalThis.Element = FakeNode;
globalThis.Node = FakeNode;
globalThis.getComputedStyle = () => ({paddingTop: '0px'});
globalThis.CSS = {escape: (value) => String(value)};
globalThis.NodeFilter = {SHOW_TEXT: 4};
globalThis.window = Object.assign(new EventTarget(), {
  desk: {initialLanguage: 'pt-BR', opencodeStatus: async () => ({saved: true})},
  innerWidth: 1400, innerHeight: 900, devicePixelRatio: 1,
});
document.documentElement.setAttribute('data-theme', 'light');
document.documentElement.setAttribute('data-accent', 'graphite');

const {montarEscolhaDoLivro} = await import('../src/livros/tutor-escolha.mjs');
const {modelRecentsSnapshot, modelFavoritesSnapshot, loadModelRecents, loadModelFavorites} = await import('../src/model-picker-ui.mjs');
const {mountModelPickerParts} = await import('../src/model-picker-parts.mjs');
const {createModelPicker} = await import('../src/model-picker-view.mjs');

/* Popover vazio do chat no documento: é a presença dele que liga a sincronia
   de recentes/favoritos do Livros (`temSeletorDoChat`). */
const popDoChat = new FakeNode('div');
popDoChat.id = 'model-pop';
document.body.append(popDoChat);

const catalogo = [
  {name: 'OpenAI: GPT 5.5', id: 'gpt-5.5', provider: 'opencode', free: {is: false, tail: []}, variants: ['high', 'max']},
  {name: 'DeepSeek V4.1 Flash Free', id: 'deepseek-v4.1-flash-free', provider: 'opencode', free: {is: true, tail: []}},
  {name: 'Grok 4', id: 'grok-4', provider: 'xai'},
];
const GPT = JSON.stringify(['opencode', 'gpt-5.5']);
const FLASH = JSON.stringify(['opencode', 'deepseek-v4.1-flash-free']);
const GROK = JSON.stringify(['xai', 'grok-4']);

const controllersVivos = [];
function montarLivros() {
  /* Um tutor por vez, como na tela: montar o próximo derruba os listeners do anterior. */
  for (const vivo of controllersVivos.splice(0)) vivo.abort();
  const controller = new AbortController();
  controllersVivos.push(controller);
  const picks = [], niveis = [];
  let guardados = 0;
  /** @type {ReturnType<typeof montarEscolhaDoLivro> | null} */
  let ref = null;
  const escolha = montarEscolhaDoLivro({
    signal: controller.signal,
    /* O host real confirma repintando a seleção (o wrapper só anota o recente
       depois da repinta): o fake confirma do mesmo jeito, zerando o esforço. */
    pick: (pick) => { picks.push(pick); ref?.mostrar({catalog: catalogo, model: `${pick.provider}/${pick.id}`, effort: '', disabled: false, online: true}); },
    pickEffort: (level) => niveis.push(level),
    guardar: () => { guardados += 1; },
  });
  ref = escolha;
  document.body.append(escolha.box);
  return {
    box: escolha.box, escolha, controller, picks, niveis,
    guardados: () => guardados,
    chip: () => escolha.box.querySelector('#livros-model-indicator'),
    pop: () => escolha.box.querySelector('#livros-model-pop'),
    lista: () => escolha.box.querySelector('#livros-model-list'),
    busca: () => escolha.box.querySelector('#livros-model-search'),
    linha: (key) => escolha.box.querySelectorAll('#livros-model-list [role="option"][data-key]').find((row) => row.dataset.key === key) || null,
    linhas: () => escolha.box.querySelectorAll('#livros-model-list [role="option"][data-key]'),
  };
}

const estadoLivros = (extra = {}) => ({catalog: catalogo, model: 'opencode/gpt-5.5', effort: 'high', disabled: false, online: true, ...extra});
const esc = () => ({key: 'Escape', defaultPrevented: false, isComposing: false, preventDefault() { this.defaultPrevented = true; }});
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/* ---------------- Livros: chip, lista, gravação, esforço, teclado ---------------- */

test('livros: o chip mostra nome curto e nível; sem modelo é automático sem nível; fora do catálogo é o id cru', () => {
  const a = montarLivros();
  a.escolha.mostrar(estadoLivros());
  assert.equal(a.box.hidden, false);
  assert.equal(a.chip().getAttribute('data-tip'), 'Tutor ligado: GPT 5.5 · alto. Trocar modelo e esforço.');
  assert.equal(a.chip().querySelector('.mi-text').textContent, 'GPT 5.5 · alto', 'modelo e nível em partes, com o separador do núcleo');
  assert.equal(a.chip().hasAttribute('data-logo'), true);
  const b = montarLivros();
  b.escolha.mostrar(estadoLivros({model: '', effort: 'high'}));
  assert.equal(b.chip().getAttribute('data-tip'), 'Tutor ligado: automático. Trocar modelo e esforço.', 'sem modelo, o nível some do chip mesmo com esforço guardado');
  assert.equal(b.chip().hasAttribute('data-logo'), false);
  const c = montarLivros();
  c.escolha.mostrar(estadoLivros({catalog: [], model: 'opencode/sumiu', effort: 'max'}));
  assert.equal(c.chip().getAttribute('data-tip'), 'Tutor ligado: sumiu · máximo. Trocar modelo e esforço.');
  const d = montarLivros();
  d.escolha.mostrar(estadoLivros({model: 'opencode/gpt-5.5', effort: ''}));
  assert.equal(d.chip().getAttribute('data-tip'), 'Tutor ligado: GPT 5.5 · automático. Trocar modelo e esforço.', 'com modelo e sem nível, o chip diz automático');
});

test('livros: o popover lista Favoritos, Recentes e provedores; com busca, favorito e recente saem', () => {
  loadModelFavorites({opencode: [['opencode', 'gpt-5.5']]});
  loadModelRecents({opencode: [['opencode', 'deepseek-v4.1-flash-free']]});
  const a = montarLivros();
  a.escolha.mostrar(estadoLivros());
  const texto = a.lista().textContent;
  assert.ok(texto.includes('Favoritos'), 'grupo de favoritos do chat aparece');
  assert.ok(texto.includes('Recentes'), 'grupo de recentes do chat aparece');
  assert.ok(texto.includes('OpenCode Zen'), 'grupo do provedor aparece');
  assert.ok(texto.includes('xAI'), 'outro provedor aparece');
  assert.equal(a.linhas()[0].dataset.key, GPT, 'a primeira linha é o favorito');
  assert.equal(a.linhas()[1].dataset.key, FLASH, 'a segunda é o recente');
  assert.equal(a.linhas().length, 5, 'favorito e recente somam às 3 linhas do catálogo');
  a.chip().dispatch('click', {detail: 1});
  assert.equal(a.pop().hidden, false);
  a.busca().value = 'grok';
  a.busca().dispatch('input', {});
  assert.equal(a.linhas().length, 1, 'a busca filtra');
  assert.equal(a.linhas()[0].dataset.key, GROK);
  assert.ok(!a.lista().textContent.includes('Recentes'), 'com busca, o grupo de recentes sai');
  a.chip().dispatch('click', {detail: 1});
  a.chip().dispatch('click', {detail: 1});
  assert.equal(a.busca().value, '', 'reabrir limpa a busca');
  assert.equal(a.linhas().length, 5, 'reabrir volta à lista cheia');
  loadModelFavorites({});
  loadModelRecents({});
});

test('livros: escolher entrega o par ao host, confirma nos recentes do chat e manda guardar', async () => {
  loadModelFavorites({});
  loadModelRecents({});
  const a = montarLivros();
  a.escolha.mostrar(estadoLivros());
  a.chip().dispatch('click', {detail: 1});
  a.lista().dispatch('click', {target: a.linha(FLASH)});
  assert.deepEqual(a.picks, [{provider: 'opencode', id: 'deepseek-v4.1-flash-free'}], 'o host recebe só o par');
  await flush();
  assert.deepEqual(modelRecentsSnapshot(), {opencode: [['opencode', 'deepseek-v4.1-flash-free']]}, 'o recente confirmado volta ao retrato do chat');
  assert.ok(a.guardados() >= 1, 'o host é mandado guardar o estado de interface');
  /* Favoritar no Livros sincroniza os favoritos do chat do mesmo jeito. */
  const estrela = a.linha(GROK).querySelector('.model-row-star');
  assert.ok(estrela, 'a linha tem estrela');
  a.lista().dispatch('click', {target: estrela});
  assert.deepEqual(modelFavoritesSnapshot(), {opencode: [['xai', 'grok-4']]}, 'o favorito do Livros volta ao retrato do chat');
  assert.equal(a.picks.length, 1, 'a estrela não escolhe a linha');
});

test('livros: a faixa de esforço aparece com variantes, entrega o nível e trava junto', () => {
  const a = montarLivros();
  a.escolha.mostrar(estadoLivros());
  const campo = a.box.querySelector('.effort-field');
  assert.equal(campo.hidden, false, 'com variantes, a faixa aparece');
  assert.deepEqual(a.box.querySelectorAll('[role="radio"][data-level]').map((r) => r.dataset.level), ['default', 'high', 'max']);
  const marcado = a.box.querySelector('[role="radio"][aria-checked="true"]');
  assert.equal(marcado.dataset.level, 'high', 'o nível em uso está marcado');
  const faixa = a.box.querySelector('#livros-effort-strip');
  faixa.dispatch('click', {target: a.box.querySelector('[role="radio"][data-level="max"]')});
  assert.deepEqual(a.niveis, ['max'], 'clicar entrega o nível ao host');
  const b = montarLivros();
  b.escolha.mostrar(estadoLivros({model: 'opencode/deepseek-v4.1-flash-free', effort: ''}));
  assert.equal(b.box.querySelector('.effort-field').hidden, true, 'sem variantes, sem faixa');
  const c = montarLivros();
  c.escolha.mostrar(estadoLivros({disabled: true}));
  assert.equal(c.box.querySelector('#livros-effort-strip').getAttribute('aria-disabled'), 'true', 'travado, a faixa trava junto');
  const d = montarLivros();
  d.escolha.mostrar(estadoLivros({model: '', effort: ''}));
  assert.equal(d.box.querySelector('.effort-field').hidden, true, 'sem modelo, sem faixa');
});

test('livros: teclado — clique alterna e foca por teclado, ArrowDown abre na busca, setas e Enter escolhem', async () => {
  const a = montarLivros();
  a.escolha.mostrar(estadoLivros());
  a.chip().dispatch('click', {detail: 0});
  assert.equal(a.pop().hidden, false, 'clique abre');
  assert.equal(a.chip().getAttribute('aria-expanded'), 'true');
  assert.equal(document.activeElement, a.busca(), 'aberto por teclado, o foco cai na busca');
  a.chip().dispatch('click', {detail: 1});
  assert.equal(a.pop().hidden, true, 'o segundo clique fecha');
  assert.equal(a.chip().getAttribute('aria-expanded'), 'false');
  a.chip().dispatch('keydown', {key: 'ArrowDown', preventDefault() {}});
  assert.equal(a.pop().hidden, false, 'ArrowDown no chip abre');
  assert.equal(document.activeElement, a.busca(), 'e põe o foco na busca');
  const antes = a.busca().getAttribute('aria-activedescendant');
  a.busca().dispatch('keydown', {key: 'ArrowDown', preventDefault() {}});
  assert.notEqual(a.busca().getAttribute('aria-activedescendant'), antes, 'ArrowDown na busca anda a linha ativa');
  a.busca().dispatch('keydown', {key: 'Enter', preventDefault() {}});
  await flush();
  assert.equal(a.picks.length, 1, 'Enter entrega a linha ativa ao host');
});

test('livros: Esc, clique fora e focusout fecham; foco preso no popover volta ao chip no Esc', () => {
  const a = montarLivros();
  a.escolha.mostrar(estadoLivros());
  const abrir = () => a.chip().dispatch('click', {detail: 1});
  abrir();
  document.dispatch('keydown', esc());
  assert.equal(a.pop().hidden, true, 'Esc fecha');
  abrir();
  document.dispatch('pointerdown', {target: a.linha(GPT)});
  assert.equal(a.pop().hidden, false, 'clique dentro não fecha');
  document.dispatch('pointerdown', {target: a.chip()});
  assert.equal(a.pop().hidden, false, 'clique no chip não fecha por fora');
  document.dispatch('pointerdown', {target: new FakeNode('textarea')});
  assert.equal(a.pop().hidden, true, 'clique fora fecha');
  abrir();
  a.pop().dispatch('focusout', {relatedTarget: a.chip()});
  assert.equal(a.pop().hidden, false, 'voltar ao chip mantém');
  a.pop().dispatch('focusout', {relatedTarget: new FakeNode('button')});
  assert.equal(a.pop().hidden, true, 'sair para fora fecha');
  a.chip().dispatch('keydown', {key: 'ArrowDown', preventDefault() {}});
  assert.equal(document.activeElement, a.busca());
  document.dispatch('keydown', esc());
  assert.equal(a.pop().hidden, true);
  assert.equal(document.activeElement, a.chip(), 'Esc com foco dentro devolve o foco ao chip');
  abrir();
  const prevenido = esc();
  prevenido.defaultPrevented = true;
  document.dispatch('keydown', prevenido);
  assert.equal(a.pop().hidden, false, 'Esc já prevenido fica com quem preveniu');
});

test('livros: travado, clique na lista não entrega; esconder some com tudo e o abort tira os listeners', async () => {
  const a = montarLivros();
  a.escolha.mostrar(estadoLivros({disabled: true}));
  a.chip().dispatch('click', {detail: 1});
  a.lista().dispatch('click', {target: a.linha(FLASH)});
  assert.equal(a.picks.length, 0, 'travado, a lista não entrega');
  a.escolha.mostrar(estadoLivros({disabled: false}));
  a.lista().dispatch('click', {target: a.linha(FLASH)});
  assert.equal(a.picks.length, 1, 'destravado, entrega');
  a.escolha.esconder();
  assert.equal(a.box.hidden, true, 'esconder some com a escolha inteira');
  assert.equal(a.pop().hidden, true, 'e fecha o popover');
  a.controller.abort();
  assert.equal((a.chip()._listeners.keydown || []).length, 0, 'o abort tira o teclado do chip');
  await flush();
});

/* ---------------- Chat principal: a instância do composer ---------------- */

function montarChat() {
  const host = new FakeNode('div');
  document.body.append(host);
  const parts = mountModelPickerParts(host, {idPrefix: '', variant: ''});
  const picker = createModelPicker({root: parts.pop, providerHint: false});
  const picks = [], defaults = [];
  picker.init({pick: (pick) => picks.push(pick), defaultChanged: () => defaults.push(picker.defaultSnapshot())});
  return {host, parts, picker, picks, defaults};
}
const keysDe = (parts) => parts.list.querySelectorAll('[role="option"][data-key]').map((row) => row.dataset.key);

test('chat: as peças sem prefixo têm esforço e a caixa do padrão mora no rodapé', () => {
  const {parts, picker} = montarChat();
  assert.equal(parts.pop.id, 'model-pop');
  assert.ok(parts.effortField, 'o chat tem a faixa de esforço');
  assert.equal(parts.effortStrip.id, 'effort-strip');
  picker.render({catalog: catalogo, engine: 'opencode', selected: ['opencode', 'gpt-5.5'], effort: 'high'});
  const campo = parts.pop.querySelector('.model-default-field');
  assert.ok(campo, 'a caixa do padrão das sessões novas existe só no chat');
  assert.equal(campo.hidden, false, 'com modelo em uso no OpenCode, a caixa aparece');
  picker.render({selected: null});
  assert.equal(campo.hidden, true, 'sem modelo em uso, a caixa some');
  picker.render({engine: 'claude', selected: ['anthropic', 'claude-sonnet']});
  assert.equal(campo.hidden, true, 'fora do OpenCode, a caixa some');
});

test('chat: Favoritos antes de Recentes antes dos provedores; busca tira os dois primeiros', () => {
  const {parts, picker} = montarChat();
  picker.loadFavorites({opencode: [['xai', 'grok-4']]});
  picker.loadRecents({opencode: [['opencode', 'deepseek-v4.1-flash-free'], ['opencode', 'gpt-5.5']]});
  picker.render({catalog: catalogo, engine: 'opencode', selected: ['opencode', 'gpt-5.5']});
  const keys = keysDe(parts);
  assert.equal(keys[0], GROK, 'favorito primeiro');
  assert.deepEqual(keys.slice(1, 3), [FLASH, GPT], 'recentes na ordem guardada');
  assert.ok(parts.list.textContent.includes('Favoritos'));
  assert.ok(parts.list.textContent.includes('Recentes'));
  assert.ok(parts.list.textContent.includes('xAI'));
  parts.search.value = 'gpt';
  parts.search.dispatch('input', {});
  assert.deepEqual(keysDe(parts), [GPT], 'a busca deixa só o resultado, sem favorito nem recente');
  picker.resetSearch();
  assert.equal(parts.search.value, '', 'resetSearch limpa a busca (o abrir do chat)');
  assert.equal(keysDe(parts)[0], GROK, 'e a lista volta com os grupos');
});

test('chat: escolha entrega provider/id com free e zenPaid; travado não entrega; linha em uso não reentrega', () => {
  const {parts, picker, picks} = montarChat();
  picker.render({catalog: catalogo, engine: 'opencode', selected: ['opencode', 'gpt-5.5'], effort: 'default'});
  picker.setDisabled(false);
  const linha = (key) => parts.list.querySelectorAll('[role="option"][data-key]').find((row) => row.dataset.key === key) || null;
  parts.list.dispatch('click', {target: linha(FLASH)});
  assert.deepEqual(picks, [{provider: 'opencode', id: 'deepseek-v4.1-flash-free', zenPaid: false, free: true}]);
  /* A linha em uso (`aria-selected`) não chama o host de novo. */
  parts.list.dispatch('click', {target: linha(GPT)});
  assert.equal(picks.length, 1, 'clicar no modelo em uso não entrega');
  picker.setDisabled(true);
  parts.list.dispatch('click', {target: linha(GROK)});
  assert.equal(picks.length, 1, 'travado, o clique não entrega');
});

test('chat: teclado da busca — setas andam, Enter escolhe, Mod+D favorita, Mod+Shift+D vira padrão', () => {
  const {parts, picker, picks, defaults} = montarChat();
  picker.render({catalog: catalogo, engine: 'opencode', selected: ['opencode', 'gpt-5.5'], effort: 'high'});
  picker.setDisabled(false);
  const busca = parts.search;
  const ativa = () => busca.getAttribute('aria-activedescendant');
  const inicial = ativa();
  assert.ok(inicial, 'ao pintar, a linha em uso é a ativa');
  busca.dispatch('keydown', {key: 'ArrowDown', preventDefault() {}});
  assert.notEqual(ativa(), inicial, 'ArrowDown anda');
  busca.dispatch('keydown', {key: 'ArrowUp', preventDefault() {}});
  assert.equal(ativa(), inicial, 'ArrowUp volta');
  busca.dispatch('keydown', {key: 'Enter', preventDefault() {}});
  assert.equal(picks.length, 0, 'Enter na linha em uso não entrega');
  busca.dispatch('keydown', {key: 'ArrowDown', preventDefault() {}});
  busca.dispatch('keydown', {key: 'Enter', preventDefault() {}});
  assert.equal(picks.length, 1, 'Enter na vizinha entrega');
  assert.notEqual(picks[0].id, 'gpt-5.5');
  busca.dispatch('keydown', {key: 'd', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, preventDefault() {}, stopPropagation() {}});
  assert.deepEqual(picker.favoritesSnapshot().opencode?.length >= 1, true, 'Mod+D favorita a linha ativa');
  assert.equal(picks.length, 1, 'favoritar não escolhe');
  busca.dispatch('keydown', {key: 'D', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false, preventDefault() {}, stopPropagation() {}});
  assert.ok(picker.defaultSnapshot(), 'Mod+Shift+D grava o padrão');
  assert.ok(defaults.length >= 1, 'o host é avisado da troca de padrão');
  const campo = parts.pop.querySelector('.model-default-field');
  assert.equal(campo.hidden, false);
});

test('chat: pick confirmado grava o recente e lembra o último modelo (noteModelPicked/noteModelUsed)', () => {
  const {picker} = montarChat();
  picker.loadRecents({});
  picker.render({catalog: catalogo, engine: 'opencode', selected: ['opencode', 'gpt-5.5'], effort: 'high'});
  assert.equal(picker.noteModelPicked('opencode', 'deepseek-v4.1-flash-free'), false, 'sem confirmar a seleção, nada entra');
  assert.equal(picker.noteModelPicked('opencode', 'gpt-5.5'), true);
  assert.deepEqual(picker.recentsSnapshot(), {opencode: [['opencode', 'gpt-5.5']]});
  assert.equal(picker.noteModelUsed({provider: 'opencode', id: 'gpt-5.5', effort: 'high'}), true);
  assert.deepEqual(picker.lastSnapshot(), {provider: 'opencode', id: 'gpt-5.5', effort: 'high'});
  assert.equal(picker.noteModelUsed({provider: 'opencode', id: 'gpt-5.5', effort: 'high'}), false, 'o mesmo fato não repete');
});

/* ---------------- Chat lateral: o aviso do limite do grátis ----------------
   O grafo real de `state.mjs` exige janela; o hook troca só esse import pelo
   fake nomeado. Chip, peças, view e a fiação são os de produção. */
const {registerHooks} = await import('node:module');
const lateralHooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith('/state.mjs') && context.parentURL?.includes('sidechat-free-limit')) {
      return {url: new URL('./fake-state.mjs', import.meta.url).href, shortCircuit: true};
    }
    return nextResolve(specifier, context);
  },
});
after(() => lateralHooks?.unregister?.());
const rootsLateral = [];

test('lateral: o chip mostra só o nome do modelo (nível sempre o padrão) e o popover não tem faixa de esforço', async () => {
  const a = await montarLateral();
  const {nota, chamadas} = a;
  assert.ok(nota && nota.hidden === false, 'com chave guardada, o aviso aparece');
  assert.equal(nota.querySelector('.free-limit-action').textContent, 'Escolher outro modelo');
  nota.querySelector('.free-limit-action').onclick({stopPropagation() {}});
  const chip = a.chip();
  assert.ok(chip, 'o aviso monta o chip do seletor');
  assert.equal(chip.querySelector('.mi-text').textContent, 'DeepSeek V4.1 Flash Free', 'sem faixa de esforço, o chip mostra só o nome');
  assert.equal(chip.getAttribute('data-tip'), 'Tutor ligado: DeepSeek V4.1 Flash Free · automático. Trocar modelo e esforço.', 'a dica é a do par com o nível padrão, como no chat');
  const pop = a.pop();
  assert.ok(pop && pop.hidden === false, 'o botão abre o popover');
  assert.equal(pop.dataset.variant, 'footer');
  assert.equal(pop.querySelector('.effort-field'), null, 'sem faixa de esforço no popover do lateral');
  const lista = a.lista();
  assert.equal(lista.querySelectorAll('[role="option"][data-key]').length, 3, 'a lista é o catálogo, sem duplicar recente');
  assert.ok(!lista.textContent.includes('Recentes'), 'o lateral não carrega os recentes do chat: sem grupo de recentes');
  assert.equal(document.body.contains(pop), true, 'aberto, o popover mora no corpo da página (portal)');
  assert.deepEqual(chamadas, [], 'abrir não grava nada');
});

/** Monta o aviso do lateral com o catálogo do fake de estado e a chave guardada. */
async function montarLateral({apiImpl} = {}) {
  /* Um aviso por documento, como na tela: o anterior sai do corpo, inclusive
     o popover que a abertura anterior portalizou direto no body. */
  for (const antigo of rootsLateral.splice(0)) antigo.remove();
  for (const pop of document.querySelectorAll('#sidechat-model-pop')) { pop.hidden = true; pop.remove(); }
  const fake = await import('./fake-state.mjs');
  const {createSidechatFreeLimit} = await import('../src/sidechat/sidechat-free-limit.mjs');
  fake.resetFakeState();
  fake.S.modelCatalog = catalogo;
  const root = new FakeNode('div');
  root.ownerDocument = document;
  const composer = new FakeNode('div');
  composer.id = 'sidechat-composer';
  root.append(composer);
  document.body.append(root);
  rootsLateral.push(root);
  const state = {id: 'sessao-lateral', model: 'opencode/deepseek-v4.1-flash-free', engine: 'opencode'};
  const chamadas = [];
  const api = {sidechatSetModel: apiImpl || (async (payload) => { chamadas.push(payload); return {model: `${payload.model.provider}/${payload.model.id}`}; })};
  const livre = createSidechatFreeLimit({state, api: () => api, root: () => root});
  await livre.paint();
  const nota = root.querySelector('#sidechat-free-limit-note');
  return {
    fake, root, state, chamadas, livre, nota,
    abrirPeloAviso: () => nota.querySelector('.free-limit-action').onclick({stopPropagation() {}}),
    chip: () => nota.querySelector('.sidechat-free-limit-modelo'),
    pop: () => document.querySelector('#sidechat-model-pop'),
    lista: () => document.querySelector('#sidechat-model-list'),
    busca: () => document.querySelector('#sidechat-model-search'),
    linha: (key) => document.querySelectorAll('#sidechat-model-list [role="option"][data-key]').find((row) => row.dataset.key === key) || null,
  };
}

test('lateral: escolher grava só na sessão lateral, esconde o aviso e não toca nos recentes do chat', async () => {
  loadModelRecents({opencode: [['opencode', 'gpt-5.5']]});
  const a = await montarLateral();
  a.abrirPeloAviso();
  a.lista().dispatch('click', {target: a.linha(GROK)});
  await flush();
  assert.deepEqual(a.chamadas, [{id: 'sessao-lateral', model: {provider: 'xai', id: 'grok-4'}}], 'a troca vai para a sessão lateral');
  assert.equal(a.state.model, 'xai/grok-4', 'a sessão lateral assume o modelo escolhido');
  assert.equal(a.nota.hidden, true, 'o aviso some depois da troca');
  assert.equal(a.pop().hidden, true, 'o popover fecha com o aviso');
  assert.deepEqual(modelRecentsSnapshot(), {opencode: [['opencode', 'gpt-5.5']]}, 'os recentes do chat não mudam');
});

test('lateral: erro ao gravar avisa, mantém o modelo e reabilita; troca de sessão durante o voo não grava', async () => {
  const a = await montarLateral({apiImpl: async () => { throw new Error('falha simulada do lateral'); }});
  a.abrirPeloAviso();
  a.lista().dispatch('click', {target: a.linha(GPT)});
  await flush();
  assert.deepEqual(a.fake.toasts, ['falha simulada do lateral'], 'o erro chega ao toast');
  assert.equal(a.state.model, 'opencode/deepseek-v4.1-flash-free', 'o modelo fica como estava');
  assert.equal(a.pop().querySelector('.model-picker').dataset.disabled, '', 'o seletor volta a funcionar');

  let resolver = null;
  const b = await montarLateral({apiImpl: () => new Promise((resolve) => { resolver = () => resolve({model: 'opencode/gpt-5.5'}); })});
  b.abrirPeloAviso();
  b.lista().dispatch('click', {target: b.linha(GPT)});
  assert.equal(b.pop().querySelector('.model-picker').dataset.disabled, '1', 'enquanto grava, o seletor trava');
  b.state.id = 'outra-sessao';
  resolver();
  await flush();
  assert.equal(b.state.model, 'opencode/deepseek-v4.1-flash-free', 'a resposta vale só para a sessão que pediu');
});

test('lateral: teclado — ArrowDown abre na busca, Esc fecha, reabrir limpa a busca; clique no chip alterna', async () => {
  const a = await montarLateral();
  a.abrirPeloAviso();
  const pop = a.pop();
  a.busca().value = 'grok';
  a.busca().dispatch('input', {});
  assert.equal(a.linha(GPT), null, 'a busca filtra a lista');
  document.dispatch('keydown', esc());
  assert.equal(pop.hidden, true, 'Esc fecha o popover do lateral');
  a.abrirPeloAviso();
  assert.equal(pop.hidden, false, 'o aviso reabre');
  assert.equal(a.busca().value, '', 'reabrir limpa a busca');
  assert.ok(a.linha(GPT), 'e a lista volta cheia');
  a.chip().dispatch('keydown', {key: 'ArrowDown', preventDefault() {}});
  assert.equal(pop.hidden, false);
  a.chip().dispatch('click', {detail: 1});
  assert.equal(pop.hidden, true, 'o clique no chip alterna (fecha)');
  a.chip().dispatch('click', {detail: 1});
  assert.equal(pop.hidden, false, 'o clique no chip alterna (abre)');
  assert.equal(a.chip().getAttribute('aria-expanded'), 'true');
  a.livre.hide();
  assert.equal(pop.hidden, true, 'hide() fecha o popover');
  assert.equal(a.chip().getAttribute('aria-expanded'), 'false');
  assert.equal(a.nota.hidden, true, 'hide() some com o aviso');
});

