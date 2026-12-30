// @ts-check
/* Críticas de quem testou, itens 10 e 11: clicar fora fecha o diálogo, menos quando
   há texto escrito, e a lista do seletor é a do app. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {initDialogOutside} from '../casca-real/src/dialog-outside.mjs';
import {initSelectMenus} from '../casca-real/src/select-menu.mjs';

class No extends EventTarget {
  tagName = 'DIV'; id = ''; open = false; fechou = 0; style = {}; textContent = '';
  /** @type {No[]} */ filhos = [];
  /** @type {Record<string, string>} */ atributos = {};
  /** @type {No|null} */ dono = null;
  /** @param {Record<string, any>} [dados] */
  constructor(dados = {}) { super(); Object.assign(this, dados); }
  append(/** @type {No[]} */ ...nos) { for (const no of nos) { no.dono = this; this.filhos.push(no); } }
  insertAdjacentHTML() {}
  remove() { if (this.dono) this.dono.filhos = this.dono.filhos.filter((no) => no !== this); this.dono = null; }
  setAttribute(/** @type {string} */ nome, /** @type {string} */ valor) { this.atributos[nome] = valor; }
  getAttribute(/** @type {string} */ nome) { return this.atributos[nome] ?? null; }
  contains(/** @type {No|null} */ no) { for (let at = no; at; at = at.dono) if (at === this) return true; return false; }
  matches() { return this.tagName === 'TEXTAREA'; }
  closest(/** @type {string} */ seletor) {
    const nome = seletor.replace(/\[.*/, '').toUpperCase();
    for (let at = /** @type {No|null} */ (this); at; at = at.dono) if (at.tagName === nome) return at;
    return null;
  }
  querySelectorAll() { return this.filhos; }
  querySelector(/** @type {string} */ seletor) { return (seletor === '.row-menu' ? this.filhos.find((no) => /** @type {any} */ (no).className === 'row-menu') : this.filhos[0]) ?? null; }
  getBoundingClientRect() { return {left: 100, right: 300, top: 100, bottom: 200, width: 200, height: 100}; }
  focus() { globalThis.document && Object.assign(globalThis.document, {activeElement: this}); }
  close() { this.open = false; this.fechou += 1; }
}

/** @param {import('node:test').TestContext} t */
function montar(t) {
  const antes = /** @type {any} */ ({document: globalThis.document, innerWidth: globalThis.innerWidth, innerHeight: globalThis.innerHeight, Element: globalThis.Element, HTMLElement: globalThis.HTMLElement});
  const doc = Object.assign(new EventTarget(), {body: new No(), activeElement: null, createElement: () => new No()});
  Object.assign(globalThis, {document: doc, innerWidth: 800, innerHeight: 600, Element: No, HTMLElement: No});
  t.after(() => { Object.assign(globalThis, antes); });
  /** @param {string} tipo @param {No} alvo @param {Record<string, any>} [dados] */
  const manda = (tipo, alvo, dados = {}) => {
    const evento = new Event(tipo, {cancelable: true});
    for (const [nome, value] of Object.entries({target: alvo, button: 0, clientX: 10, clientY: 10, ...dados})) Object.defineProperty(evento, nome, {value});
    doc.dispatchEvent(evento);
    return evento;
  };
  return {doc, manda, clica: (/** @type {No} */ alvo, /** @type {Record<string, any>} */ dados = {}) => { manda('pointerdown', alvo, dados); manda('click', alvo, dados); }};
}

test('clicar fora fecha o diálogo; clicar dentro ou arrastar para fora, não', (t) => {
  const {doc, manda, clica} = montar(t);
  initDialogOutside(/** @type {any} */ (doc));
  const dialogo = new No({tagName: 'DIALOG', open: true});
  clica(dialogo, {clientX: 150, clientY: 150});
  assert.equal(dialogo.fechou, 0);
  manda('pointerdown', dialogo, {clientX: 150, clientY: 150});
  manda('click', dialogo);
  assert.equal(dialogo.fechou, 0, 'uma seleção arrastada para fora não fecha');
  clica(dialogo);
  assert.equal(dialogo.fechou, 1);
});

test('com um menu aberto no diálogo, o clique fora fecha só o menu; edição cancelada não prende o diálogo', (t) => {
  const {doc, manda, clica} = montar(t);
  initDialogOutside(/** @type {any} */ (doc));
  const dialogo = new No({tagName: 'DIALOG', open: true}), menu = new No({className: 'row-menu'}), campo = new No({tagName: 'TEXTAREA', getClientRects: () => [1]});
  dialogo.append(menu, campo);
  clica(dialogo);
  assert.equal(dialogo.fechou, 0);
  menu.remove();
  manda('input', campo);
  clica(dialogo);
  assert.equal(dialogo.fechou, 0, 'com o campo à vista, o texto segura');
  Object.assign(campo, {getClientRects: () => []});
  clica(dialogo);
  assert.equal(dialogo.fechou, 1);
});

test('com texto escrito, com pedido do tutor ou com recusa ao Esc, o clique fora não fecha', (t) => {
  const {doc, manda, clica} = montar(t);
  initDialogOutside(/** @type {any} */ (doc));
  const escrito = new No({tagName: 'DIALOG', open: true}), campo = new No({tagName: 'TEXTAREA', getClientRects: () => [1]});
  escrito.append(campo);
  manda('input', campo);
  clica(escrito);
  assert.equal(escrito.fechou, 0);
  manda('close', escrito);
  clica(escrito);
  assert.equal(escrito.fechou, 1, 'reaberto sem escrever, volta a fechar');

  const pedido = new No({tagName: 'DIALOG', id: 'pi-dialog', open: true});
  clica(pedido);
  assert.equal(pedido.fechou, 0);

  const ocupado = new No({tagName: 'DIALOG', open: true});
  ocupado.addEventListener('cancel', (evento) => evento.preventDefault());
  clica(ocupado);
  assert.equal(ocupado.fechou, 0);
});

test('o seletor abre a lista do app, marca a opção atual e avisa a escolha', (t) => {
  const {doc, manda} = montar(t);
  initSelectMenus(/** @type {any} */ (doc));
  const opcoes = ['Todas', 'Cálculo'].map((label) => ({label, text: label, hidden: false, disabled: false, parentElement: null}));
  const seletor = new No({tagName: 'SELECT', size: 0, multiple: false, disabled: false, options: opcoes, selectedIndex: 1});
  let mudou = 0;
  seletor.addEventListener('change', () => { mudou += 1; });

  assert.ok(manda('mousedown', seletor).defaultPrevented, 'a lista do sistema não abre');
  assert.equal(doc.body.filhos.length, 0, 'abre no clique, não ao descer o botão');
  manda('click', seletor);
  const [menu] = doc.body.filhos;
  assert.deepEqual(menu.filhos.map((item) => item.atributos['aria-checked']), ['false', 'true']);
  menu.filhos[0].dispatchEvent(new Event('click'));
  assert.equal(/** @type {any} */ (seletor).selectedIndex, 0);
  assert.equal(mudou, 1);
  assert.equal(seletor.atributos['aria-expanded'], 'false');

  assert.ok(manda('keydown', seletor, {key: 'ArrowDown', ctrlKey: false, metaKey: false}).defaultPrevented);
  assert.equal(seletor.atributos['aria-expanded'], 'true', 'o teclado também abre');
  /** @type {any} */ (seletor).disabled = true;
  assert.equal(manda('mousedown', seletor).defaultPrevented, false);
});
